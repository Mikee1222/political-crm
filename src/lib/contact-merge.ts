import type { SupabaseClient } from "@supabase/supabase-js";
import { stablePairId } from "@/lib/duplicate-detection";

export type MergeContactSnapshot = {
  id: string;
  contact_code: string | null;
  first_name: string;
  last_name: string;
  phone: string | null;
  phone2: string | null;
  landline: string | null;
  email: string | null;
  municipality: string | null;
  area: string | null;
  notes: string | null;
  tags: unknown;
};

export type MergePreview = {
  primary: MergeContactSnapshot;
  secondary: MergeContactSnapshot;
  transfers: {
    contact_notes: number;
    requests: number;
    request_persons: number;
    groups_to_add: number;
    relations_to_rewire: number;
    calls: number;
    tasks: number;
    fill_fields: string[];
  };
};

const SNAPSHOT_SELECT =
  "id, contact_code, first_name, last_name, phone, phone2, landline, email, municipality, area, notes, tags";

function asSnapshot(row: Record<string, unknown>): MergeContactSnapshot {
  return {
    id: String(row.id),
    contact_code: (row.contact_code as string | null) ?? null,
    first_name: String(row.first_name ?? ""),
    last_name: String(row.last_name ?? ""),
    phone: (row.phone as string | null) ?? null,
    phone2: (row.phone2 as string | null) ?? null,
    landline: (row.landline as string | null) ?? null,
    email: (row.email as string | null) ?? null,
    municipality: (row.municipality as string | null) ?? null,
    area: (row.area as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    tags: row.tags,
  };
}

function emptyish(v: string | null | undefined): boolean {
  return v == null || !String(v).trim();
}

function fillMissingFields(
  keep: MergeContactSnapshot,
  merge: MergeContactSnapshot,
): { patch: Record<string, string>; fill_fields: string[] } {
  const patch: Record<string, string> = {};
  const fill_fields: string[] = [];
  const fields = [
    ["phone", "Τηλέφωνο"],
    ["phone2", "Κινητό 2"],
    ["landline", "Σταθερό"],
    ["email", "Email"],
  ] as const;
  for (const [key, label] of fields) {
    if (emptyish(keep[key]) && !emptyish(merge[key])) {
      patch[key] = String(merge[key]).trim();
      fill_fields.push(label);
    }
  }
  return { patch, fill_fields };
}

async function countEq(
  supabase: SupabaseClient,
  table: string,
  column: string,
  value: string,
): Promise<number> {
  const { count, error } = await supabase
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq(column, value);
  if (error) return 0;
  return count ?? 0;
}

export async function buildMergePreview(
  supabase: SupabaseClient,
  keepId: string,
  mergeId: string,
): Promise<{ preview: MergePreview } | { error: string }> {
  const { data: keepRaw, error: e1 } = await supabase
    .from("contacts")
    .select(SNAPSHOT_SELECT)
    .eq("id", keepId)
    .maybeSingle();
  const { data: mergeRaw, error: e2 } = await supabase
    .from("contacts")
    .select(SNAPSHOT_SELECT)
    .eq("id", mergeId)
    .maybeSingle();
  if (e1 || e2 || !keepRaw || !mergeRaw) {
    return { error: "Η επαφή δεν βρέθηκε" };
  }

  const primary = asSnapshot(keepRaw as Record<string, unknown>);
  const secondary = asSnapshot(mergeRaw as Record<string, unknown>);
  const { fill_fields } = fillMissingFields(primary, secondary);

  const [contact_notes, requests, request_persons, calls, tasks] = await Promise.all([
    countEq(supabase, "contact_notes", "contact_id", mergeId),
    countEq(supabase, "requests", "contact_id", mergeId),
    countEq(supabase, "request_persons", "contact_id", mergeId),
    countEq(supabase, "calls", "contact_id", mergeId),
    countEq(supabase, "tasks", "contact_id", mergeId),
  ]);

  const { data: mergeGroups } = await supabase
    .from("contact_group_members")
    .select("group_id")
    .eq("contact_id", mergeId);
  const { data: keepGroups } = await supabase
    .from("contact_group_members")
    .select("group_id")
    .eq("contact_id", keepId);
  const keepSet = new Set((keepGroups ?? []).map((g) => (g as { group_id: string }).group_id));
  let groups_to_add = 0;
  for (const row of mergeGroups ?? []) {
    if (!keepSet.has((row as { group_id: string }).group_id)) groups_to_add += 1;
  }

  const { data: relationsToMerge } = await supabase
    .from("contact_relations")
    .select("id, contact_id_1, contact_id_2")
    .or(`contact_id_1.eq.${mergeId},contact_id_2.eq.${mergeId}`);
  let relations_to_rewire = 0;
  for (const rel of relationsToMerge ?? []) {
    const r = rel as { contact_id_1: string; contact_id_2: string };
    const otherId = r.contact_id_1 === mergeId ? r.contact_id_2 : r.contact_id_1;
    if (otherId !== keepId) relations_to_rewire += 1;
  }

  return {
    preview: {
      primary,
      secondary,
      transfers: {
        contact_notes,
        requests,
        request_persons,
        groups_to_add,
        relations_to_rewire,
        calls,
        tasks,
        fill_fields,
      },
    },
  };
}

export async function mergeContacts(
  supabase: SupabaseClient,
  keepId: string,
  mergeId: string,
): Promise<{ ok: true; contact: { id: string } } | { error: string }> {
  if (!keepId || !mergeId || keepId === mergeId) {
    return { error: "Άκυρα αναγνωριστικά" };
  }

  const { data: keep, error: e1 } = await supabase.from("contacts").select("*").eq("id", keepId).single();
  const { data: merge, error: e2 } = await supabase.from("contacts").select("*").eq("id", mergeId).single();
  if (e1 || e2 || !keep || !merge) {
    return { error: "Η επαφή δεν βρέθηκε" };
  }

  const keepSnap = asSnapshot(keep as Record<string, unknown>);
  const mergeSnap = asSnapshot(merge as Record<string, unknown>);
  const { patch: fillPatch } = fillMissingFields(keepSnap, mergeSnap);

  const { error: notesErr } = await supabase
    .from("contact_notes")
    .update({ contact_id: keepId })
    .eq("contact_id", mergeId);
  if (notesErr) return { error: notesErr.message };

  const { error: reqErr } = await supabase
    .from("requests")
    .update({ contact_id: keepId })
    .eq("contact_id", mergeId);
  if (reqErr) return { error: reqErr.message };

  const { error: reqAffErr } = await supabase
    .from("requests")
    .update({ affected_contact_id: keepId })
    .eq("affected_contact_id", mergeId);
  if (reqAffErr) return { error: reqAffErr.message };

  await supabase.from("request_persons").update({ contact_id: keepId }).eq("contact_id", mergeId);

  const { data: mergeGroups } = await supabase
    .from("contact_group_members")
    .select("group_id")
    .eq("contact_id", mergeId);
  const { data: keepGroups } = await supabase
    .from("contact_group_members")
    .select("group_id")
    .eq("contact_id", keepId);
  const keepSet = new Set((keepGroups ?? []).map((g) => (g as { group_id: string }).group_id));
  for (const row of mergeGroups ?? []) {
    const gid = (row as { group_id: string }).group_id;
    if (!keepSet.has(gid)) {
      await supabase.from("contact_group_members").insert({ contact_id: keepId, group_id: gid });
      keepSet.add(gid);
    }
  }
  await supabase.from("contact_group_members").delete().eq("contact_id", mergeId);

  const { data: relationsToMerge } = await supabase
    .from("contact_relations")
    .select("id, contact_id_1, contact_id_2, relation_type")
    .or(`contact_id_1.eq.${mergeId},contact_id_2.eq.${mergeId}`);
  for (const rel of relationsToMerge ?? []) {
    const r = rel as {
      contact_id_1: string;
      contact_id_2: string;
      relation_type: string | null;
    };
    const otherId = r.contact_id_1 === mergeId ? r.contact_id_2 : r.contact_id_1;
    if (otherId === keepId) continue;
    const { small, big } = stablePairId(keepId, otherId);
    await supabase.from("contact_relations").upsert(
      {
        contact_id_1: small,
        contact_id_2: big,
        relation_type: r.relation_type,
      },
      { onConflict: "contact_id_1,contact_id_2", ignoreDuplicates: true },
    );
  }
  await supabase
    .from("contact_relations")
    .delete()
    .or(`contact_id_1.eq.${mergeId},contact_id_2.eq.${mergeId}`);

  await supabase.from("calls").update({ contact_id: keepId }).eq("contact_id", mergeId);
  await supabase.from("tasks").update({ contact_id: keepId }).eq("contact_id", mergeId);

  const parts = [keep.notes, merge.notes].filter(Boolean) as string[];
  const mergedNotes = parts.length ? parts.join("\n\n---\n\n") : null;
  const tagSet = new Set([
    ...(Array.isArray(keep.tags) ? keep.tags : []),
    ...(Array.isArray(merge.tags) ? merge.tags : []),
  ]);

  const { error: uErr } = await supabase
    .from("contacts")
    .update({
      notes: mergedNotes,
      tags: tagSet.size ? Array.from(tagSet) : keep.tags,
      ...fillPatch,
    })
    .eq("id", keepId);
  if (uErr) return { error: uErr.message };

  const { error: dErr } = await supabase.from("contacts").delete().eq("id", mergeId);
  if (dErr) return { error: dErr.message };

  return { ok: true, contact: { id: keepId } };
}
