import { checkCRMAccess } from "@/lib/crm-api-access";
import { NextResponse } from "next/server";
import { forbidden } from "@/lib/auth-helpers";
import { hasMinRole } from "@/lib/roles";
import { fetchBriefingTodayData } from "@/lib/briefing-data";
import { EMPTY_DASHBOARD_PAYLOAD, fetchDashboardPayload } from "@/lib/dashboard-counts";
import {
  fetchDashboardGroups,
  fetchDashboardWidgetsFast,
} from "@/lib/dashboard-widgets-data";
import { createServiceClient } from "@/lib/supabase/admin";
import { activityGreekLine, firstNameFromFull, formatTimeAgo } from "@/lib/activity-descriptions";
import type { ActivityAction } from "@/lib/activity-log";
import { createTtlCache } from "@/lib/ttl-cache";
import { createServerTiming, withServerTimingHeaders } from "@/lib/server-timing";

export const dynamic = "force-dynamic";

const bundleCache = createTtlCache<Record<string, unknown>>(30_000);

const emptyBriefing = {
  namedays: { names: [] as string[], matchingContactsCount: 0, contactNames: [] as string[] },
  namedayContacts: [] as Array<{ id: string; name: string; phone: string }>,
  overdueTop5: [] as Array<{
    id: string;
    request_code: string | null;
    title: string | null;
    created_at: string;
    status: string | null;
  }>,
  birthdayContacts: [] as Array<{
    id: string;
    first_name: string;
    last_name: string;
    phone: string | null;
    birthday: string | null;
  }>,
  tasksDueToday: [] as Array<{ id: string; title: string; contact: string }>,
  pendingTasksCount: 0,
  openRequestsCount: 0,
  contactsAddedThisWeek: 0,
  campaigns: [] as Array<{
    id: string;
    name: string;
    started_at: string | null;
    callsTotal: number;
    positive: number;
  }>,
  calendar: {
    connected: false as boolean,
    events: [] as Array<{ title: string | null; start: string | null; end: string | null }>,
  },
  stalledOpenRequestCount: 0,
  callsYesterday: { total: 0, positive: 0, negative: 0, noAnswer: 0 },
  overdueRequestCount: 0,
};

async function fetchRecentActivityPayload() {
  const admin = createServiceClient();
  const { data: rows, error } = await admin
    .from("activity_log")
    .select("id, user_id, action, entity_type, entity_id, entity_name, details, created_at")
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) return { activities: [] as Array<Record<string, unknown>> };

  const list = (rows ?? []) as Array<{
    id: string;
    user_id: string | null;
    action: string;
    entity_type: string;
    entity_id: string | null;
    entity_name: string | null;
    details: Record<string, unknown> | null;
    created_at: string;
  }>;

  const userIds = [...new Set(list.map((r) => r.user_id).filter(Boolean))] as string[];
  const { data: profs } =
    userIds.length > 0
      ? await admin.from("profiles").select("id, full_name").in("id", userIds)
      : { data: [] as { id: string; full_name: string | null }[] };
  const pmap = new Map((profs ?? []).map((p) => [p.id, p.full_name] as [string, string | null]));

  const activities = list.map((r) => {
    const fullName = r.user_id ? (pmap.get(r.user_id) ?? null) : null;
    const first = firstNameFromFull(
      (r.details as { system?: boolean; actor_name?: string } | null)?.actor_name
        ? String((r.details as { actor_name?: string }).actor_name)
        : fullName,
    );
    const action = r.action as ActivityAction;
    const name = r.entity_name ?? "—";
    const text = activityGreekLine({ action, actorFirstName: first, entityName: name });
    const timeAgo = formatTimeAgo(r.created_at);
    const initials = fullName
      ? fullName
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((p) => p[0] ?? "")
          .join("")
          .toUpperCase() || "Κ"
      : "•";
    return {
      id: r.id,
      text,
      timeAgo,
      created_at: r.created_at,
      user_id: r.user_id,
      avatar: initials || "ΚΚ",
    };
  });

  return { activities };
}

export async function GET() {
  const timing = createServerTiming();
  try {
    const crm = await timing.time("auth", () => checkCRMAccess());
    if (!crm.allowed) return withServerTimingHeaders(crm.response, timing);
    const { user, profile, supabase } = crm;
    if (!hasMinRole(profile?.role, "manager")) {
      return withServerTimingHeaders(forbidden(), timing);
    }

    const cached = bundleCache.get();
    if (cached.hit) {
      timing.mark("cache", 0, `hit age=${cached.ageMs}ms`);
      return withServerTimingHeaders(NextResponse.json(cached.value), timing);
    }

    // One auth, then fan out to internal loaders (no nested HTTP / double auth).
    const [dashResult, briefingData, activity, widgetsFast, groups] = await Promise.all([
      timing.time("dashboard", () => fetchDashboardPayload(supabase)),
      timing.time("briefing", () => fetchBriefingTodayData(supabase, user.id)),
      timing.time("activity", () => fetchRecentActivityPayload()),
      timing.time("widgets_fast", () => fetchDashboardWidgetsFast(supabase, user.id)),
      timing.time("widgets_groups", () => fetchDashboardGroups(supabase)),
    ]);

    const dashboard = dashResult.ok ? dashResult.payload : EMPTY_DASHBOARD_PAYLOAD;
    const briefing = {
      namedays: briefingData.namedays,
      namedayContacts: briefingData.namedayContacts,
      overdueTop5: briefingData.overdueTop5,
      birthdayContacts: briefingData.birthdayContacts,
      tasksDueToday: briefingData.tasksDueToday,
      pendingTasksCount: briefingData.pendingTasksCount,
      openRequestsCount: briefingData.openRequestsCount,
      contactsAddedThisWeek: briefingData.contactsAddedThisWeek,
      campaigns: briefingData.campaigns,
      calendar: briefingData.calendar,
      stalledOpenRequestCount: briefingData.stalledOpenRequestCount,
      callsYesterday: briefingData.callsYesterday,
      overdueRequestCount: briefingData.overdueRequestCount,
    };

    const bundle = {
      dashboard,
      briefing: briefing ?? emptyBriefing,
      activity,
      widgetsFast,
      widgetsGroups: { groups },
    };
    bundleCache.set(bundle);

    return withServerTimingHeaders(NextResponse.json(bundle), timing);
  } catch (e) {
    console.error("[api/dashboard/bundle]", e);
    return NextResponse.json({ error: "bundle failed" }, { status: 500 });
  }
}
