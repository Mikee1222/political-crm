import { checkCRMAccess } from "@/lib/crm-api-access";
import { NextResponse } from "next/server";
import { API_RACE_MS, runWithTimeCap } from "@/lib/api-resilience";
import { forbidden } from "@/lib/auth-helpers";
import { hasMinRole } from "@/lib/roles";
import {
  EMPTY_DASHBOARD_PAYLOAD,
  fetchDashboardPayload,
  type DashboardPayload,
} from "@/lib/dashboard-counts";
import { createTtlCache } from "@/lib/ttl-cache";
import { createServerTiming, withServerTimingHeaders } from "@/lib/server-timing";

export const dynamic = "force-dynamic";

const DASHBOARD_CACHE_TTL_MS = 60_000;

const empty: DashboardPayload = EMPTY_DASHBOARD_PAYLOAD;

const dashboardCountsCache = createTtlCache<DashboardPayload>(DASHBOARD_CACHE_TTL_MS);

export async function GET() {
  const timing = createServerTiming();
  try {
    const crm = await timing.time("auth", () => checkCRMAccess());
    if (!crm.allowed) return withServerTimingHeaders(crm.response, timing);
    const { profile, supabase } = crm;
    if (!hasMinRole(profile?.role, "manager")) {
      return withServerTimingHeaders(forbidden(), timing);
    }

    const cached = dashboardCountsCache.get();
    if (cached.hit) {
      timing.mark("cache", 0, `hit age=${cached.ageMs}ms`);
      console.log(`[api/dashboard] counts cache HIT age=${cached.ageMs}ms`);
      return withServerTimingHeaders(NextResponse.json(cached.value), timing);
    }

    return await runWithTimeCap(
      API_RACE_MS,
      async () => {
        const { payload, queryMs, ok } = await fetchDashboardPayload(supabase);
        timing.mark("queries", queryMs, "rpc + recent_calls");

        if (!ok) {
          return withServerTimingHeaders(NextResponse.json(empty), timing);
        }

        dashboardCountsCache.set(payload);
        console.log("[api/dashboard] counts cache MISS — stored 60s TTL");
        timing.mark("cache", 0, "miss stored");

        return withServerTimingHeaders(NextResponse.json(payload), timing);
      },
      withServerTimingHeaders(NextResponse.json(empty), timing),
    );
  } catch (e) {
    console.error("[api/dashboard]", e);
    return withServerTimingHeaders(NextResponse.json(empty), timing);
  }
}
