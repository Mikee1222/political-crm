import type { SupabaseClient } from "@supabase/supabase-js";
import { getContactIdsForNameDay } from "@/lib/nameday-celebrating";
import { todayYmdAthens, pad2 } from "@/lib/athens-ranges";
import { parseInstant } from "@/lib/date-format";
import { analyzeGreekPhone } from "@/lib/phone-validation";
import {
  getRequestStatusQueryValues,
  REQUEST_STATUS_OPEN,
} from "@/lib/request-statuses";
import { fetchRowsInBatches } from "@/lib/supabase-batch";
import { isEligibleForAutomatedOutreach } from "@/lib/contact-outreach-eligibility";

export type ScoreBreakdown = { points: number; reason: string };

export type PredictiveRow = {
  rank: number;
  contact_id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  municipality: string | null;
  score: number;
  breakdown: ScoreBreakdown[];
};

function daysBetween(a: Date, b: Date): number {
  return Math.floor((a.getTime() - b.getTime()) / (24 * 60 * 60 * 1000));
}

function parseYmd(ymd: string): { year: number; month: number; day: number } {
  const [y, m, d] = ymd.split("-").map((x) => parseInt(x, 10));
  return { year: y!, month: m!, day: d! };
}

function ymdAddDays(ymd: string, days: number): string {
  const { year, month, day } = parseYmd(ymd);
  const dt = new Date(Date.UTC(year, month - 1, day));
  dt.setUTCDate(dt.getUTCDate() + days);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function birthdayMatchesYmd(birthday: string | null | undefined, ymd: string): boolean {
  if (!birthday) return false;
  const raw = String(birthday).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  return raw.slice(5) === ymd.slice(5);
}

function hasValidPhone(phone: string | null | undefined): boolean {
  return analyzeGreekPhone(phone).valid;
}

/**
 * Contacts to call TODAY — persuasion score 0–100:
 * Nameday today/tomorrow +30, Θετικός +20, open request +15,
 * not called 30d +10, valid phone +10, birthday today +15.
 */
export async function buildPredictiveCallList(
  supabase: SupabaseClient,
  options?: { skipContactIds?: Set<string>; limit?: number },
): Promise<PredictiveRow[]> {
  const ymd = todayYmdAthens();
  const tomorrow = ymdAddDays(ymd, 1);
  const todayMd = parseYmd(ymd);
  const tomMd = parseYmd(tomorrow);

  const [todayNameday, tomorrowNameday] = await Promise.all([
    getContactIdsForNameDay(supabase, todayMd.month, todayMd.day),
    getContactIdsForNameDay(supabase, tomMd.month, tomMd.day),
  ]);
  const namedayToday = new Set(todayNameday);
  const namedayTomorrow = new Set(tomorrowNameday);

  const openStatuses = getRequestStatusQueryValues(REQUEST_STATUS_OPEN);
  const { rows: openReqRows, error: openErr } = await fetchRowsInBatches<{ contact_id: string }>(
    (from, to) =>
      supabase
        .from("requests")
        .select("contact_id")
        .in("status", openStatuses)
        .not("contact_id", "is", null)
        .range(from, to),
  );
  if (openErr) console.error("[predictive open requests]", openErr);
  const openRequestIds = new Set((openReqRows ?? []).map((r) => r.contact_id).filter(Boolean));

  const { rows: contacts, error: cErr } = await fetchRowsInBatches<{
    id: string;
    first_name: string;
    last_name: string;
    phone: string | null;
    phone2: string | null;
    landline: string | null;
    municipality: string | null;
    call_status: string | null;
    birthday: string | null;
    last_contacted_at: string | null;
    is_dead: boolean | null;
    no_auto_contact: boolean | null;
  }>((from, to) =>
    supabase
      .from("contacts")
      .select(
        "id, first_name, last_name, phone, phone2, landline, municipality, call_status, birthday, last_contacted_at, is_dead, no_auto_contact",
      )
      .range(from, to),
  );
  if (cErr) {
    console.error("[predictive]", cErr);
    return [];
  }

  const { rows: callRows, error: callErr } = await fetchRowsInBatches<{
    contact_id: string;
    called_at: string | null;
  }>((from, to) => supabase.from("calls").select("contact_id, called_at").range(from, to));
  if (callErr) console.error("[predictive calls]", callErr);

  const lastCallByContact = new Map<string, string>();
  for (const r of callRows ?? []) {
    if (!r.called_at) continue;
    const cur = lastCallByContact.get(r.contact_id);
    if (!cur || r.called_at > cur) lastCallByContact.set(r.contact_id, r.called_at);
  }

  const now = new Date();
  const out: PredictiveRow[] = [];

  for (const c of contacts) {
    if (options?.skipContactIds?.has(c.id)) continue;
    if (!isEligibleForAutomatedOutreach(c)) continue;

    const dialPhone = c.phone || c.phone2 || c.landline;
    const breakdown: ScoreBreakdown[] = [];
    let score = 0;

    if (namedayToday.has(c.id) || namedayTomorrow.has(c.id)) {
      const reason = namedayToday.has(c.id) ? "Γιορτή σήμερα" : "Γιορτή αύριο";
      breakdown.push({ points: 30, reason });
      score += 30;
    }

    if ((c.call_status ?? "") === "Positive") {
      breakdown.push({ points: 20, reason: "Θετική κατάσταση κλήσης" });
      score += 20;
    }

    if (openRequestIds.has(c.id)) {
      breakdown.push({ points: 15, reason: "Ανοικτό αίτημα" });
      score += 15;
    }

    const lastIso = lastCallByContact.get(c.id) ?? c.last_contacted_at;
    if (!lastIso) {
      breakdown.push({ points: 10, reason: "Χωρίς κλήση 30 ημερών" });
      score += 10;
    } else {
      const dLast = parseInstant(lastIso);
      if (dLast && daysBetween(now, dLast) >= 30) {
        breakdown.push({ points: 10, reason: "Χωρίς κλήση 30 ημερών" });
        score += 10;
      }
    }

    if (hasValidPhone(c.phone) || hasValidPhone(c.phone2) || hasValidPhone(c.landline)) {
      breakdown.push({ points: 10, reason: "Έγκυρο τηλέφωνο" });
      score += 10;
    }

    if (birthdayMatchesYmd(c.birthday, ymd)) {
      breakdown.push({ points: 15, reason: "Γενέθλια σήμερα" });
      score += 15;
    }

    if (score <= 0 || breakdown.length === 0) continue;
    // Prefer contacts we can actually call
    if (!dialPhone?.trim()) continue;

    out.push({
      rank: 0,
      contact_id: c.id,
      first_name: c.first_name,
      last_name: c.last_name,
      phone: dialPhone,
      municipality: c.municipality,
      score: Math.min(100, score),
      breakdown,
    });
  }

  out.sort((a, b) => b.score - a.score || a.last_name.localeCompare(b.last_name, "el"));
  const limit = options?.limit ?? 50;
  return out.slice(0, limit).map((r, i) => ({ ...r, rank: i + 1 }));
}
