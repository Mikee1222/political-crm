import type { SupabaseClient } from "@supabase/supabase-js";
import { logFetchTimings, timedFetch } from "@/lib/server-timing";

export type DashboardPayload = {
  totalContacts: number;
  totalCallsToday: number;
  positiveRate: number;
  pendingContacts: number;
  notCalled30Count: number;
  overdueRequestCount: number;
  contactsWithoutPhoneCount: number;
  supporterCount: number;
  totalSupportAmount: number;
  recentActivity: Array<{ id: string; type: string; text: string; created_at: string }>;
};

export const EMPTY_DASHBOARD_PAYLOAD: DashboardPayload = {
  totalContacts: 0,
  totalCallsToday: 0,
  positiveRate: 0,
  pendingContacts: 0,
  notCalled30Count: 0,
  overdueRequestCount: 0,
  contactsWithoutPhoneCount: 0,
  supporterCount: 0,
  totalSupportAmount: 0,
  recentActivity: [],
};

type RecentCallRow = {
  id: string;
  called_at: string | null;
  outcome: string | null;
  contacts:
    | { first_name: string; last_name: string }
    | Array<{ first_name: string; last_name: string }>
    | null;
};

/**
 * Single RPC for aggregate counts + one query for recent calls (2 round-trips).
 */
export async function fetchDashboardPayload(
  supabase: SupabaseClient,
): Promise<{ payload: DashboardPayload; queryMs: number; ok: boolean }> {
  const queriesStarted = Date.now();

  const [countsResult, recentCallsResult] = await Promise.all([
    timedFetch("dashboard_counts_rpc", supabase.rpc("get_dashboard_counts")),
    timedFetch(
      "recent_calls",
      supabase
        .from("calls")
        .select("id, called_at, outcome, contacts(first_name,last_name)")
        .order("called_at", { ascending: false })
        .limit(8),
    ),
  ]);

  logFetchTimings("dashboard", [countsResult, recentCallsResult]);
  const queryMs = Date.now() - queriesStarted;

  const counts = countsResult.value;
  const recent = recentCallsResult.value;

  if (counts.error || recent.error) {
    console.error("[dashboard-counts]", counts.error?.message ?? recent.error?.message);
    return { payload: EMPTY_DASHBOARD_PAYLOAD, queryMs, ok: false };
  }

  const rpcData = (counts.data ?? {}) as Record<string, number>;
  const recentCalls = (recent.data ?? []) as RecentCallRow[];

  const recentActivity = recentCalls.map((c) => {
    const contact = Array.isArray(c.contacts) ? c.contacts[0] : c.contacts;
    return {
      id: c.id,
      type: "call",
      text: `${contact?.first_name ?? ""} ${contact?.last_name ?? ""} - ${c.outcome ?? "-"}`,
      created_at: c.called_at ?? new Date().toISOString(),
    };
  });

  const payload: DashboardPayload = {
    totalContacts: rpcData.totalContacts ?? 0,
    totalCallsToday: rpcData.totalCallsToday ?? 0,
    positiveRate: rpcData.positiveRate ?? 0,
    pendingContacts: rpcData.pendingContacts ?? 0,
    notCalled30Count: rpcData.notCalled30Count ?? 0,
    overdueRequestCount: rpcData.overdueRequestCount ?? 0,
    contactsWithoutPhoneCount: rpcData.contactsWithoutPhoneCount ?? 0,
    supporterCount: rpcData.supporterCount ?? 0,
    totalSupportAmount: rpcData.totalSupportAmount ?? 0,
    recentActivity,
  };

  return { payload, queryMs, ok: true };
}
