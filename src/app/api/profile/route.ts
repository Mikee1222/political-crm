import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { nextJsonError } from "@/lib/api-resilience";
import { AUTH_CACHE_COOKIE, parseAuthCacheCookie } from "@/lib/auth-cache-cookie";
import { checkCRMAccess } from "@/lib/crm-api-access";
import { parseListDisplayPrefs, parseUiPrefs, type UiPrefs } from "@/lib/list-display-prefs";
import { ALL_PERMISSION_KEYS } from "@/lib/permissions";
import { isPortalOnlyUser } from "@/lib/portal-user-status";
import { createServiceClient } from "@/lib/supabase/admin";
import { isInvalidRefreshTokenError } from "@/lib/supabase/auth-errors";
import { createClient } from "@/lib/supabase/server";
import { mergePreferences, type UserPreferences } from "@/lib/user-preferences";

export const dynamic = "force-dynamic";

const CRM_FORBIDDEN_MSG = "Η πρόσβαση στο CRM δεν επιτρέπεται";

function mergeUiPrefs(existing: unknown, patch: Partial<UiPrefs> | null | undefined): UiPrefs {
  const base = parseUiPrefs(existing);
  if (!patch) return base;
  return {
    ...base,
    list: patch.list != null ? parseListDisplayPrefs(patch.list) : base.list,
    print: patch.print !== undefined ? patch.print : base.print,
  };
}

async function isPortalBlocked(userId: string): Promise<boolean> {
  try {
    const jar = await cookies();
    const cached = parseAuthCacheCookie(jar.get(AUTH_CACHE_COOKIE)?.value);
    if (cached && cached.userId === userId) return cached.isPortal;
  } catch {
    /* ignore */
  }
  return isPortalOnlyUser(userId);
}

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError && isInvalidRefreshTokenError(authError)) {
      try {
        await supabase.auth.signOut();
      } catch {
        /* ignore */
      }
    }
    if (authError || !user) {
      return NextResponse.json({ error: "Μη εξουσιοδότηση" }, { status: 401 });
    }

    const [portalBlocked, profileResult] = await Promise.all([
      isPortalBlocked(user.id),
      supabase
        .from("profiles")
        .select("full_name, role, avatar_url, preferences, ui_prefs, is_portal, theme")
        .eq("id", user.id)
        .maybeSingle(),
    ]);

    const row = profileResult.data;
    if (portalBlocked || Boolean((row as { is_portal?: boolean } | null)?.is_portal)) {
      return NextResponse.json({ error: CRM_FORBIDDEN_MSG }, { status: 403 });
    }

    const roleName = (row?.role as string) ?? "caller";
    const permissions: Record<string, boolean> = {};
    for (const k of ALL_PERMISSION_KEYS) permissions[k] = false;
    let accessTier: string | undefined;

    try {
      const admin = createServiceClient();
      const [tierResult, permResult] = await Promise.all([
        admin.from("roles").select("access_tier").eq("name", roleName).maybeSingle(),
        admin
          .from("role_permissions")
          .select("permission_key, allowed")
          .eq("role_name", roleName)
          .eq("allowed", true),
      ]);
      const t = (tierResult.data as { access_tier?: string } | null)?.access_tier;
      if (t === "caller" || t === "manager" || t === "admin") accessTier = t;
      for (const r of permResult.data ?? []) {
        permissions[r.permission_key as string] = true;
      }
    } catch {
      /* migration not applied */
    }

    if (!accessTier && (roleName === "caller" || roleName === "manager" || roleName === "admin")) {
      accessTier = roleName;
    }

    const th = (row as { theme?: string } | null)?.theme;
    const res = NextResponse.json({
      profile: {
        id: user.id,
        full_name: row?.full_name ?? null,
        role: roleName,
        access_tier: accessTier,
        is_portal: false,
        email: user.email ?? null,
        avatar_url: row?.avatar_url ?? null,
        theme: th === "light" || th === "dark" ? th : (th ?? "dark"),
        preferences: mergePreferences(
          (row as { preferences?: UserPreferences } | null)?.preferences ?? null,
          null,
        ),
        ui_prefs: parseUiPrefs((row as { ui_prefs?: unknown } | null)?.ui_prefs ?? null),
        permissions,
      },
    });
    res.headers.set("Cache-Control", "private, max-age=30, stale-while-revalidate=60");
    return res;
  } catch (e) {
    console.error("[api/profile GET]", e);
    return nextJsonError();
  }
}

export async function PUT(request: NextRequest) {
  try {
    const crm = await checkCRMAccess();
    if (!crm.allowed) return crm.response;
    const { user, supabase } = crm;
    const body = (await request.json()) as {
      full_name?: string | null;
      avatar_url?: string | null;
      theme?: "dark" | "light" | string;
      preferences?: Partial<UserPreferences>;
      ui_prefs?: Partial<UiPrefs>;
    };
    const { data: row } = await supabase
      .from("profiles")
      .select("preferences, ui_prefs")
      .eq("id", user.id)
      .maybeSingle();
    const mergedPrefs =
      body.preferences != null
        ? mergePreferences(
            (row as { preferences?: UserPreferences } | null)?.preferences ?? null,
            body.preferences,
          )
        : undefined;
    const mergedUiPrefs =
      body.ui_prefs != null
        ? mergeUiPrefs((row as { ui_prefs?: unknown } | null)?.ui_prefs ?? null, body.ui_prefs)
        : undefined;
    const patch: Record<string, unknown> = {};
    if (body.full_name !== undefined) patch.full_name = body.full_name;
    if (body.avatar_url !== undefined) patch.avatar_url = body.avatar_url;
    if (body.theme === "light" || body.theme === "dark") patch.theme = body.theme;
    if (mergedPrefs) patch.preferences = mergedPrefs;
    if (mergedUiPrefs) patch.ui_prefs = mergedUiPrefs;
    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ ok: true });
    }
    const { error } = await supabase.from("profiles").update(patch as never).eq("id", user.id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[api/profile PUT]", e);
    return nextJsonError();
  }
}
