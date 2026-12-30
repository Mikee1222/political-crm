import type { SupabaseClient } from "@supabase/supabase-js";

export type ContactOutreachFlags = {
  is_dead?: boolean | null;
  no_auto_contact?: boolean | null;
};

const ID_CHUNK = 500;

export function isContactDeadFlag(contact: ContactOutreachFlags | null | undefined): boolean {
  return contact?.is_dead === true;
}

export function isNoAutoContactFlag(contact: ContactOutreachFlags | null | undefined): boolean {
  return contact?.no_auto_contact === true;
}

/** Call lists, dial queues, and campaigns never include deceased contacts. */
export function isEligibleForCallList(contact: ContactOutreachFlags | null | undefined): boolean {
  return !isContactDeadFlag(contact);
}

/** Automated calls, predictive dialing, and bulk SMS/email skip these contacts. */
export function isEligibleForAutomatedOutreach(
  contact: ContactOutreachFlags | null | undefined,
): boolean {
  return isEligibleForCallList(contact) && !isNoAutoContactFlag(contact);
}

export function automatedOutreachBlockReason(
  contact: ContactOutreachFlags | null | undefined,
): string | null {
  if (isContactDeadFlag(contact)) {
    return "Η επαφή έχει σημειωθεί ως απεβιώσασα";
  }
  if (isNoAutoContactFlag(contact)) {
    return "Η επαφή έχει σήμανση χωρίς αυτόματη επικοινωνία";
  }
  return null;
}

type FlagRow = {
  id: string;
  is_dead: boolean | null;
  no_auto_contact: boolean | null;
};

export async function fetchContactOutreachFlagsByIds(
  supabase: SupabaseClient,
  ids: string[],
): Promise<{ flags: Map<string, ContactOutreachFlags>; error: string | null }> {
  const unique = [...new Set(ids.map((x) => String(x).trim()).filter(Boolean))];
  const flags = new Map<string, ContactOutreachFlags>();
  for (let i = 0; i < unique.length; i += ID_CHUNK) {
    const slice = unique.slice(i, i + ID_CHUNK);
    const { data, error } = await supabase
      .from("contacts")
      .select("id, is_dead, no_auto_contact")
      .in("id", slice);
    if (error) return { flags, error: error.message };
    for (const row of (data ?? []) as FlagRow[]) {
      flags.set(row.id, {
        is_dead: row.is_dead,
        no_auto_contact: row.no_auto_contact,
      });
    }
  }
  return { flags, error: null };
}

/** Keep IDs that are neither deceased nor flagged no-auto-contact. Missing rows are dropped. */
export async function filterContactIdsForAutomatedCampaign(
  supabase: SupabaseClient,
  ids: string[],
): Promise<{ ids: string[]; error: string | null }> {
  const unique = [...new Set(ids.map((x) => String(x).trim()).filter(Boolean))];
  if (!unique.length) return { ids: [], error: null };
  const { flags, error } = await fetchContactOutreachFlagsByIds(supabase, unique);
  if (error) return { ids: [], error };
  return {
    ids: unique.filter((id) => isEligibleForAutomatedOutreach(flags.get(id))),
    error: null,
  };
}

export async function attachNoAutoContactFlags<T extends { id: string }>(
  supabase: SupabaseClient,
  rows: T[],
): Promise<Array<T & { no_auto_contact: boolean | null }>> {
  if (!rows.length) return [];
  const needsFetch = rows.some((r) => !("no_auto_contact" in r));
  if (!needsFetch) {
    return rows.map((r) => ({
      ...r,
      no_auto_contact: (r as T & { no_auto_contact?: boolean | null }).no_auto_contact ?? null,
    }));
  }
  const { flags, error } = await fetchContactOutreachFlagsByIds(
    supabase,
    rows.map((r) => r.id),
  );
  if (error) {
    console.error("[attachNoAutoContactFlags]", error);
    return rows.map((r) => ({
      ...r,
      no_auto_contact: (r as T & { no_auto_contact?: boolean | null }).no_auto_contact ?? null,
    }));
  }
  return rows.map((r) => ({
    ...r,
    no_auto_contact:
      flags.get(r.id)?.no_auto_contact ??
      (r as T & { no_auto_contact?: boolean | null }).no_auto_contact ??
      null,
  }));
}
