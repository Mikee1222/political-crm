const portalUserCache = new Map<string, { value: boolean; expiry: number }>();
const PORTAL_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

export function getCachedPortalStatus(userId: string): boolean | null {
  const entry = portalUserCache.get(userId);
  if (!entry) return null;
  if (Date.now() > entry.expiry) {
    portalUserCache.delete(userId);
    return null;
  }
  return entry.value;
}

export function setCachedPortalStatus(userId: string, isPortal: boolean) {
  portalUserCache.set(userId, { value: isPortal, expiry: Date.now() + PORTAL_CACHE_TTL });
}
