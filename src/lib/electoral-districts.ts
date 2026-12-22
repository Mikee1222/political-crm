import type { SupabaseClient } from "@supabase/supabase-js";

export type ElectoralDistrictOption = {
  id: string;
  name: string;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Canonical district labels such as "1Ο ΑΓΡΙΝΙΟΥ" — excludes imported legacy junk rows. */
const CANONICAL_DISTRICT_NAME_RE = "^[1-9][0-9]*Ο ";

export async function fetchElectoralDistricts(
  supabase: SupabaseClient,
): Promise<ElectoralDistrictOption[]> {
  const { data, error } = await supabase
    .from("electoral_districts")
    .select("id, name")
    .filter("name", "match", CANONICAL_DISTRICT_NAME_RE)
    .order("name");
  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []) as ElectoralDistrictOption[];
}

export function normalizeElectoralDistrictId(raw: unknown): string | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  return UUID_RE.test(s) ? s : null;
}

/** Keep the legacy text column in sync so list/search/export keep working. */
export async function applyElectoralDistrictToContactPayload(
  supabase: SupabaseClient,
  body: Record<string, unknown>,
): Promise<string | null> {
  if (!("electoral_district_id" in body)) return null;
  const id = normalizeElectoralDistrictId(body.electoral_district_id);
  if (body.electoral_district_id != null && String(body.electoral_district_id).trim() !== "" && !id) {
    return "Μη έγκυρο εκλογικό διαμέρισμα";
  }
  body.electoral_district_id = id;
  if (!id) {
    if (!("electoral_district" in body)) body.electoral_district = null;
    return null;
  }
  const { data, error } = await supabase
    .from("electoral_districts")
    .select("name")
    .eq("id", id)
    .maybeSingle();
  if (error) return error.message;
  if (!data?.name) return "Το εκλογικό διαμέρισμα δεν βρέθηκε";
  body.electoral_district = data.name;
  return null;
}
