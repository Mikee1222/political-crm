/** Shared CRM auth cache cookie — middleware writes, API routes may read. */

export const AUTH_CACHE_COOKIE = "crm_auth_cache";
export const AUTH_CACHE_TTL_SEC = 60;

export type AuthCachePayload = {
  userId: string;
  role: string;
  isPortal: boolean;
  navTier: "caller" | "manager" | "admin";
  /** Permission keys (optional — empty means unknown / use legacy tier). */
  keys: string[] | null;
  exp: number;
};

export function parseAuthCacheCookie(raw: string | undefined | null): AuthCachePayload | null {
  if (!raw) return null;
  try {
    const cached = JSON.parse(raw) as AuthCachePayload;
    if (!cached?.userId || typeof cached.exp !== "number") return null;
    if (cached.exp <= Date.now()) return null;
    return cached;
  } catch {
    return null;
  }
}

export function serializeAuthCacheCookie(payload: AuthCachePayload): string {
  return JSON.stringify(payload);
}

export function authCacheCookieOptions(maxAgeSec = AUTH_CACHE_TTL_SEC) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    maxAge: maxAgeSec,
    path: "/",
  };
}
