import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getSessionWithProfile, type UserProfile } from "@/lib/auth-helpers";
import { isPortalOnlyUser } from "@/lib/portal-user-status";
import { createClient } from "@/lib/supabase/server";
import { AUTH_CACHE_COOKIE, parseAuthCacheCookie } from "@/lib/auth-cache-cookie";
import { isInvalidRefreshTokenError } from "@/lib/supabase/auth-errors";

export { isPortalUserFromServiceReads } from "@/lib/portal-user-status";

export type CrmAccessResult =
  | { allowed: true; user: User; profile: UserProfile; supabase: SupabaseClient }
  | { allowed: false; response: NextResponse };

const CRM_FORBIDDEN_MSG = "Η πρόσβαση στο CRM δεν επιτρέπεται";

async function portalBlockedForUser(userId: string, profileIsPortal?: boolean): Promise<boolean> {
  // Prefer middleware auth cookie (0 DB) when present and matching.
  try {
    const jar = await cookies();
    const cached = parseAuthCacheCookie(jar.get(AUTH_CACHE_COOKIE)?.value);
    if (cached && cached.userId === userId) {
      return cached.isPortal;
    }
  } catch {
    /* cookies() unavailable outside request context */
  }
  try {
    return await isPortalOnlyUser(userId);
  } catch (e) {
    console.error("[crm-api-access] isPortalOnlyUser failed; falling back to RLS profile", e);
    return profileIsPortal === true;
  }
}

/**
 * For CRM /api/* handlers: require a signed-in user; 401 if not; 403 if the account is portal-only
 * (including missing profile with a row in `portal_users`).
 * Pass `Request` for forward compatibility; session is read from cookies via the server client.
 */
export async function checkCRMAccess(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _request?: Request,
): Promise<CrmAccessResult> {
  const s = await getSessionWithProfile();
  if (!s.user) {
    return {
      allowed: false,
      response: NextResponse.json({ error: "Μη εξουσιοδότηση" }, { status: 401 }),
    };
  }
  if (await portalBlockedForUser(s.user.id, s.profile?.is_portal === true)) {
    return {
      allowed: false,
      response: NextResponse.json({ error: CRM_FORBIDDEN_MSG }, { status: 403 }),
    };
  }
  return { allowed: true, user: s.user, profile: s.profile, supabase: s.supabase };
}

/**
 * Lightweight auth for handlers that do not need the full profile row.
 * Still blocks portal-only accounts (cookie / cached isPortalOnlyUser).
 */
export async function quickAuthCheck(): Promise<
  | { allowed: true; user: User; supabase: SupabaseClient }
  | { allowed: false; response: NextResponse }
> {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error && isInvalidRefreshTokenError(error)) {
    try {
      await supabase.auth.signOut();
    } catch {
      /* ignore */
    }
  }
  if (error || !user) {
    return {
      allowed: false,
      response: NextResponse.json({ error: "Μη εξουσιοδότηση" }, { status: 401 }),
    };
  }
  if (await portalBlockedForUser(user.id)) {
    return {
      allowed: false,
      response: NextResponse.json({ error: CRM_FORBIDDEN_MSG }, { status: 403 }),
    };
  }
  return { allowed: true, user, supabase };
}

/**
 * Canonical guard for CRM-only API routes.
 * Portal users always receive 403, authenticated CRM users pass through.
 */
export async function requireCRMAccess(request?: Request): Promise<CrmAccessResult> {
  return checkCRMAccess(request);
}

/**
 * Optional-auth routes: only block session users who are portal-only. Call with `void _request` if needed.
 */
export async function forbidCrmForPortalUserIfSignedIn(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _request?: Request,
): Promise<NextResponse | null> {
  const s = await getSessionWithProfile();
  if (!s.user) return null;
  if (await portalBlockedForUser(s.user.id, s.profile?.is_portal === true)) {
    return NextResponse.json({ error: CRM_FORBIDDEN_MSG }, { status: 403 });
  }
  return null;
}
