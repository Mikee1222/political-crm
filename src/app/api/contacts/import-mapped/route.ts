import { checkCRMAccess } from "@/lib/crm-api-access";
import { NextResponse } from "next/server";
import { z } from "zod";
import { forbidden } from "@/lib/auth-helpers";
import { hasMinRole } from "@/lib/roles";
import { hasPermissionFlexible } from "@/lib/permission-check";
import { nextJsonError } from "@/lib/api-resilience";
import { nextPaddedCode } from "@/lib/codes";
import { nameDayDateStringFromFirstName } from "@/lib/greek-namedays";
import {
  buildImportDedupIndex,
  findDuplicateForRow,
  type DuplicateMatch,
  type ImportContactRow,
} from "@/lib/import-dedup";
import { resolveDuplicateMode } from "@/lib/chunked-contact-import";
import { addContactGroupMembership } from "@/lib/contact-group-members";
import { cleanPhone } from "@/lib/spreadsheet-import";
import type { SupabaseClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

const CATALOG_SOURCE = "Εκλογικός κατάλογος";
const DECEASED_GROUP_ID = "24f9be31-d694-4cb9-b878-31f01a47bc3d";

const rowSchema = z.object({
  first_name: z.string().min(1).max(400),
  last_name: z.string().min(1).max(400),
  phone: z
    .string()
    .max(40)
    .nullish()
    .transform((v) => (v == null ? "" : v)),
  phone2: z.string().max(40).nullish().transform((v) => (v == null || v === "" ? null : v)),
  landline: z.string().max(40).nullish().transform((v) => (v == null || v === "" ? null : v)),
  email: z.string().max(400).nullish().transform((v) => (v == null || v === "" ? null : v)),
  area: z.string().max(400).nullish().transform((v) => (v == null || v === "" ? null : v)),
  municipality: z.string().max(400).nullish().transform((v) => (v == null || v === "" ? null : v)),
  electoral_district: z.string().max(400).nullish().transform((v) => (v == null || v === "" ? null : v)),
  toponym: z.string().max(400).nullish().transform((v) => (v == null || v === "" ? null : v)),
  political_stance: z.string().max(500).nullish().transform((v) => (v == null || v === "" ? null : v)),
  notes: z.string().max(10000).nullish().transform((v) => (v == null || v === "" ? null : v)),
  father_name: z.string().max(400).nullish().transform((v) => (v == null || v === "" ? null : v)),
  mother_name: z.string().max(400).nullish().transform((v) => (v == null || v === "" ? null : v)),
  tags: z.array(z.string().max(200)).nullish(),
  group: z.string().max(400).nullish().transform((v) => (v == null || v === "" ? null : v)),
  call_status: z.enum(["Pending", "Positive", "Negative", "No Answer"]).optional(),
  priority: z.enum(["High", "Medium", "Low"]).optional(),
  eea: z.string().max(80).nullish().transform((v) => (v == null || v === "" ? null : v)),
  gender: z.string().max(40).nullish().transform((v) => (v == null || v === "" ? null : v)),
  source: z.string().max(200).nullish().transform((v) => (v == null || v === "" ? null : v)),
  import_note: z.string().max(2000).nullish().transform((v) => (v == null || v === "" ? null : v)),
  no_auto_contact: z.boolean().nullish(),
  is_dead: z.boolean().nullish(),
  needs_confirmation: z.boolean().nullish(),
});

const bodySchema = z.object({
  contacts: z.array(rowSchema).min(1).max(200),
  dry_run: z.boolean().optional(),
  duplicate_mode: z.enum(["skip", "update"]).optional(),
  skip_duplicates: z.boolean().optional(),
  update_existing: z.boolean().optional(),
});

type CatalogRow = z.infer<typeof rowSchema>;

type InsertRow = {
  first_name: string;
  last_name: string;
  phone: string | null;
  phone2: string | null;
  landline: string | null;
  email: string | null;
  area: string | null;
  municipality: string | null;
  electoral_district: string | null;
  toponym: string | null;
  political_stance: string | null;
  notes: string | null;
  father_name: string | null;
  mother_name: string | null;
  call_status: string;
  priority: string;
  tags: string[] | null;
  group_id: string | null;
  eea?: string | null;
  gender?: string | null;
  source?: string | null;
  import_note?: string | null;
  no_auto_contact?: boolean | null;
  is_dead?: boolean | null;
  needs_confirmation?: boolean | null;
};

type ExistingCatalogContact = {
  id: string;
  first_name: string;
  last_name: string;
  father_name: string | null;
  phone: string | null;
  phone2: string | null;
  landline: string | null;
  eea: string | null;
  contact_code: string | null;
  import_note: string | null;
  source: string | null;
  gender: string | null;
  toponym: string | null;
  electoral_district: string | null;
  is_dead: boolean | null;
  needs_confirmation: boolean | null;
  no_auto_contact: boolean | null;
};

type CatalogDuplicate = DuplicateMatch & { contact_code?: string | null };

const UPDATE_FIELDS = [
  "first_name",
  "last_name",
  "father_name",
  "mother_name",
  "phone2",
  "landline",
  "email",
  "area",
  "municipality",
  "electoral_district",
  "toponym",
  "political_stance",
  "notes",
  "call_status",
  "priority",
  "tags",
] as const;

export const maxDuration = 120;

function isCatalogRow(r: CatalogRow): boolean {
  return String(r.source ?? "").trim() === CATALOG_SOURCE;
}

function asPhoneString(v: unknown): string {
  if (v == null) return "";
  return String(v).trim();
}

function cleanedOrRaw(v: unknown): string {
  const raw = asPhoneString(v);
  if (!raw) return "";
  return cleanPhone(raw) || raw;
}

function toImportContactRow(r: CatalogRow): ImportContactRow {
  return {
    first_name: r.first_name.trim(),
    last_name: r.last_name.trim(),
    phone: r.phone.trim(),
    phone2: r.phone2,
    landline: r.landline,
    father_name: r.father_name,
  };
}

async function resolveGroupId(
  supabase: SupabaseClient,
  name: string | null | undefined,
): Promise<string | null> {
  if (!name?.trim()) return null;
  const t = name.trim();
  const { data } = await supabase.from("contact_groups").select("id,name").ilike("name", t).limit(5);
  const exact = (data ?? []).find((r) => String((r as { name: string }).name).trim().toLowerCase() === t.toLowerCase());
  if (exact) return String((exact as { id: string }).id);
  const first = (data ?? [])[0] as { id: string } | undefined;
  return first?.id ?? null;
}

async function loadContactsByEea(
  supabase: SupabaseClient,
  eeas: string[],
): Promise<Map<string, ExistingCatalogContact>> {
  const found = new Map<string, ExistingCatalogContact>();
  const unique = [...new Set(eeas.map((e) => e.trim()).filter(Boolean))];
  for (let i = 0; i < unique.length; i += 80) {
    const chunk = unique.slice(i, i + 80);
    if (!chunk.length) continue;
    const { data } = await supabase
      .from("contacts")
      .select(
        "id, first_name, last_name, father_name, phone, phone2, landline, eea, contact_code, import_note, source, gender, toponym, electoral_district, is_dead, needs_confirmation, no_auto_contact",
      )
      .in("eea", chunk);
    for (const row of data ?? []) {
      const c = row as ExistingCatalogContact;
      if (c.eea) found.set(String(c.eea).trim(), c);
    }
  }
  return found;
}

async function loadContactsByIds(
  supabase: SupabaseClient,
  ids: string[],
): Promise<Map<string, ExistingCatalogContact>> {
  const found = new Map<string, ExistingCatalogContact>();
  const unique = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 80) {
    const chunk = unique.slice(i, i + 80);
    if (!chunk.length) continue;
    const { data } = await supabase
      .from("contacts")
      .select(
        "id, first_name, last_name, father_name, phone, phone2, landline, eea, contact_code, import_note, source, gender, toponym, electoral_district, is_dead, needs_confirmation, no_auto_contact",
      )
      .in("id", chunk);
    for (const row of data ?? []) {
      const c = row as ExistingCatalogContact;
      found.set(c.id, c);
    }
  }
  return found;
}

function fillEmptyPhoneSlots(
  existing: { phone: string | null; phone2: string | null; landline: string | null },
  incoming: { phone: string; phone2: string | null; landline: string | null },
): Record<string, string> {
  const patch: Record<string, string> = {};
  const current = {
    phone: cleanedOrRaw(existing.phone),
    phone2: cleanedOrRaw(existing.phone2),
    landline: cleanedOrRaw(existing.landline),
  };
  const have = new Set([current.phone, current.phone2, current.landline].filter(Boolean));
  const incomingPhones = [incoming.phone, incoming.phone2, incoming.landline]
    .map((p) => cleanedOrRaw(p))
    .filter(Boolean);

  for (const p of incomingPhones) {
    if (have.has(p)) continue;
    if (!current.phone) {
      current.phone = p;
      patch.phone = p;
      have.add(p);
      continue;
    }
    if (!current.phone2 && p.startsWith("69")) {
      current.phone2 = p;
      patch.phone2 = p;
      have.add(p);
      continue;
    }
    if (!current.landline && p.startsWith("2")) {
      current.landline = p;
      patch.landline = p;
      have.add(p);
      continue;
    }
    if (!current.phone2) {
      current.phone2 = p;
      patch.phone2 = p;
      have.add(p);
    }
  }
  return patch;
}

function emptyToNull(v: string | null | undefined): string | null {
  const t = v?.trim() ?? "";
  return t ? t : null;
}

async function applyDeceasedGroup(supabase: SupabaseClient, contactId: string, isDead: boolean) {
  if (!isDead) return;
  try {
    await addContactGroupMembership(supabase, contactId, DECEASED_GROUP_ID);
  } catch (e) {
    console.error("[api/contacts/import-mapped] deceased group", e);
  }
}

export async function POST(request: Request) {
  try {
    const crm = await checkCRMAccess();
    if (!crm.allowed) return crm.response;
    const { user, profile, supabase } = crm;

    const raw = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "Άκυρα δεδομένα" }, { status: 400 });
    }
    const { contacts: rows, dry_run } = parsed.data;
    const catalogFlags = rows.map(isCatalogRow);
    const anyCatalog = catalogFlags.some(Boolean);
    const anyStandard = catalogFlags.some((v) => !v);

    if (anyStandard && !hasMinRole(profile?.role, "manager")) {
      return forbidden();
    }
    if (anyCatalog) {
      const legacyStaff = hasMinRole(profile?.role, "caller", profile?.access_tier);
      const canCreate = await hasPermissionFlexible(user.id, "contacts_create", legacyStaff);
      const canImport = await hasPermissionFlexible(
        user.id,
        "contacts_import",
        hasMinRole(profile?.role, "manager", profile?.access_tier),
      );
      if (!canCreate && !canImport) return forbidden();
    } else if (!hasMinRole(profile?.role, "manager")) {
      return forbidden();
    }

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]!;
      if (!isCatalogRow(r) && !r.phone.trim()) {
        return NextResponse.json({ error: "Άκυρα δεδομένα" }, { status: 400 });
      }
    }

    const dupMode = resolveDuplicateMode(parsed.data);

    const index = await buildImportDedupIndex(
      supabase,
      rows.map(toImportContactRow),
    );

    const eeaMap = anyCatalog
      ? await loadContactsByEea(
          supabase,
          rows.map((r) => r.eea?.trim() || "").filter(Boolean),
        )
      : new Map<string, ExistingCatalogContact>();

    const duplicates: CatalogDuplicate[] = [];
    const dupByRow = new Map<number, CatalogDuplicate>();

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]!;
      const eea = r.eea?.trim() || "";
      if (isCatalogRow(r) && eea && eeaMap.has(eea)) {
        const existing = eeaMap.get(eea)!;
        const dup: CatalogDuplicate = {
          row_index: i + 1,
          contact_id: existing.id,
          matched_field: "name_father",
          matched_value: eea,
          name_hint: [r.first_name, r.last_name].filter(Boolean).join(" "),
          existing_name: [existing.last_name, existing.first_name].filter(Boolean).join(" "),
          contact_code: existing.contact_code,
        };
        duplicates.push(dup);
        dupByRow.set(i, dup);
        continue;
      }
      const dup = findDuplicateForRow(toImportContactRow(r), i + 1, index);
      if (dup) {
        duplicates.push(dup);
        dupByRow.set(i, dup);
      }
    }

    if (anyCatalog && duplicates.length) {
      const extra = await loadContactsByIds(
        supabase,
        duplicates.map((d) => d.contact_id),
      );
      for (const d of duplicates) {
        if (!d.contact_code) d.contact_code = extra.get(d.contact_id)?.contact_code ?? null;
      }
    }

    if (dry_run) {
      return NextResponse.json({
        duplicates,
        would_insert: rows.length - duplicates.length,
        would_update: dupMode === "update" ? duplicates.length : 0,
        would_skip: dupMode === "skip" ? duplicates.length : 0,
        processed: rows.length,
      });
    }

    let inserted = 0;
    let updated = 0;
    let skipped_duplicates = 0;
    let errorCount = 0;
    const lastErrors: { phone: string; message: string }[] = [];

    const existingById = anyCatalog
      ? await loadContactsByIds(
          supabase,
          duplicates.map((d) => d.contact_id),
        )
      : new Map<string, ExistingCatalogContact>();

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]!;
      const catalog = isCatalogRow(r);
      const dup = dupByRow.get(i) ?? null;

      if (dup) {
        if (dupMode === "skip") {
          skipped_duplicates += 1;
          continue;
        }

        if (catalog) {
          const existing = existingById.get(dup.contact_id);
          const patch: Record<string, unknown> = fillEmptyPhoneSlots(
            {
              phone: existing?.phone ?? null,
              phone2: existing?.phone2 ?? null,
              landline: existing?.landline ?? null,
            },
            { phone: r.phone, phone2: r.phone2, landline: r.landline },
          );
          if (!existing?.eea && r.eea) patch.eea = r.eea;
          if (!existing?.source) patch.source = CATALOG_SOURCE;
          if (r.no_auto_contact === true || r.no_auto_contact == null) patch.no_auto_contact = true;
          if (r.is_dead === true) patch.is_dead = true;
          if (r.needs_confirmation === true) patch.needs_confirmation = true;
          if (r.import_note && !existing?.import_note) patch.import_note = r.import_note;
          if (r.gender && !existing?.gender) patch.gender = r.gender;
          if (r.toponym && !existing?.toponym) patch.toponym = r.toponym;
          if (r.electoral_district && !existing?.electoral_district) {
            patch.electoral_district = r.electoral_district;
          }
          const { error } =
            Object.keys(patch).length > 0
              ? await supabase.from("contacts").update(patch).eq("id", dup.contact_id)
              : { error: null };
          if (error) {
            errorCount += 1;
            if (lastErrors.length < 12) {
              lastErrors.push({ phone: r.phone || r.eea || "", message: error.message });
            }
          } else {
            updated += 1;
            if (r.is_dead === true) await applyDeceasedGroup(supabase, dup.contact_id, true);
          }
          continue;
        }

        const patch: Record<string, unknown> = {};
        for (const k of UPDATE_FIELDS) {
          const v = r[k as keyof typeof r];
          if (v !== undefined && v !== null && v !== "") {
            patch[k] = v;
          }
        }
        const group_id = await resolveGroupId(supabase, r.group);
        if (group_id) patch.group_id = group_id;
        const { error } = await supabase.from("contacts").update(patch).eq("id", dup.contact_id);
        if (error) {
          errorCount += 1;
          if (lastErrors.length < 12) {
            lastErrors.push({ phone: r.phone, message: error.message });
          }
        } else {
          updated += 1;
        }
        continue;
      }

      const code = await nextPaddedCode(supabase, "contacts", "contact_code", "EP");
      const autoNd = nameDayDateStringFromFirstName(r.first_name);
      const group_id = catalog && r.is_dead === true ? DECEASED_GROUP_ID : await resolveGroupId(supabase, r.group);
      const rec: InsertRow & { contact_code: string; name_day: string | null } = {
        first_name: r.first_name.trim() || "—",
        last_name: r.last_name.trim() || "—",
        phone: catalog ? emptyToNull(cleanedOrRaw(r.phone) || r.phone) : r.phone.trim(),
        phone2: catalog ? emptyToNull(cleanedOrRaw(r.phone2) || r.phone2) : r.phone2?.trim() || null,
        landline: catalog ? emptyToNull(cleanedOrRaw(r.landline) || r.landline) : r.landline?.trim() || null,
        email: r.email,
        area: r.area,
        municipality: r.municipality,
        electoral_district: r.electoral_district,
        toponym: r.toponym,
        political_stance: r.political_stance,
        notes: r.notes,
        father_name: r.father_name,
        mother_name: r.mother_name,
        call_status: r.call_status ?? "Pending",
        priority: r.priority ?? "Medium",
        tags: r.tags && r.tags.length ? r.tags : null,
        group_id,
        contact_code: code,
        name_day: autoNd,
      };
      if (catalog) {
        rec.eea = r.eea;
        rec.gender = r.gender;
        rec.source = CATALOG_SOURCE;
        rec.import_note = r.import_note;
        rec.no_auto_contact = true;
        rec.is_dead = r.is_dead === true;
        rec.needs_confirmation = r.needs_confirmation === true;
      }
      const { data: insertedRow, error } = await supabase.from("contacts").insert(rec).select("id").maybeSingle();
      if (error) {
        errorCount += 1;
        if (lastErrors.length < 12) {
          lastErrors.push({ phone: r.phone || r.eea || "", message: error.message });
        }
      } else {
        inserted += 1;
        const newId = (insertedRow as { id?: string } | null)?.id;
        if (catalog && r.is_dead === true && newId) {
          await applyDeceasedGroup(supabase, newId, true);
        }
      }
    }

    return NextResponse.json({
      inserted,
      updated,
      skipped_duplicates,
      errors: errorCount,
      errorDetails: lastErrors,
      duplicates: duplicates.slice(0, 20),
      processed: rows.length,
    });
  } catch (e) {
    console.error("[api/contacts/import-mapped]", e);
    return nextJsonError();
  }
}
