"use client";

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { isInvalidRefreshTokenError } from "@/lib/supabase/auth-errors";
import { fetchWithTimeout, CLIENT_FETCH_TIMEOUT_MS } from "@/lib/client-fetch";
import type { Role } from "@/lib/roles";
import type { UiPrefs } from "@/lib/list-display-prefs";
import type { UserPreferences } from "@/lib/user-preferences";

export type Profile = {
  id: string;
  full_name: string | null;
  role: Role | string;
  /** Navigation tier for custom roles (`roles.access_tier`). */
  access_tier?: Role | string;
  is_portal?: boolean;
  created_at?: string;
  email?: string | null;
  avatar_url?: string | null;
  theme?: "dark" | "light" | string;
  preferences?: UserPreferences;
  /** Display / shell UI prefs (list density, etc.). */
  ui_prefs?: UiPrefs;
  /** Allowed permission keys for this user's role (from `role_permissions`). */
  permissions?: Record<string, boolean>;
};

type Ctx = {
  profile: Profile | null;
  /** True while /api/profile is in flight (after session is known for CRM). */
  loading: boolean;
  /** False until first Supabase getUser() completes for CRM routes (initial session check). */
  sessionResolved: boolean;
  refresh: () => Promise<void>;
};

const ProfileContext = createContext<Ctx | null>(null);

const PROFILE_CACHE_KEY = "crm_profile_cache";
const PROFILE_CACHE_TTL = 60_000;

function getCachedProfile(): Profile | null {
  try {
    const cached = sessionStorage.getItem(PROFILE_CACHE_KEY);
    if (!cached) return null;
    const { data, timestamp } = JSON.parse(cached) as { data: Profile; timestamp: number };
    if (Date.now() - timestamp > PROFILE_CACHE_TTL) return null;
    return data;
  } catch {
    return null;
  }
}

function setCachedProfile(data: Profile) {
  try {
    sessionStorage.setItem(
      PROFILE_CACHE_KEY,
      JSON.stringify({ data, timestamp: Date.now() }),
    );
  } catch {
    /* ignore quota */
  }
}

function clearCachedProfile() {
  try {
    sessionStorage.removeItem(PROFILE_CACHE_KEY);
  } catch {
    /* ignore */
  }
}

function isPortalPath(path: string) {
  return path === "/portal" || path.startsWith("/portal/");
}

function isCrmAppPath(path: string) {
  return path !== "/login" && !isPortalPath(path);
}

export function ProfileProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionResolved, setSessionResolved] = useState(() => !isCrmAppPath(pathname));
  const crmSessionReadyRef = useRef(false);

  const applyProfile = useCallback((p: Profile | null) => {
    setProfile(p);
    if (p) setCachedProfile(p);
    else clearCachedProfile();
  }, []);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchWithTimeout("/api/profile", {
        timeoutMs: CLIENT_FETCH_TIMEOUT_MS,
        credentials: "same-origin",
      });
      if (!res.ok) {
        applyProfile(null);
        return;
      }
      const data = (await res.json()) as { profile: Profile };
      applyProfile(data.profile);
    } catch {
      applyProfile(null);
    } finally {
      setLoading(false);
    }
  }, [applyProfile]);

  const refreshProfileInBackground = useCallback(async () => {
    try {
      const res = await fetchWithTimeout("/api/profile", {
        timeoutMs: CLIENT_FETCH_TIMEOUT_MS,
        credentials: "same-origin",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { profile: Profile };
      applyProfile(data.profile);
    } catch {
      /* keep cached */
    }
  }, [applyProfile]);

  const refresh = useCallback(async () => {
    await loadProfile();
  }, [loadProfile]);

  useLayoutEffect(() => {
    if (pathname === "/login") {
      crmSessionReadyRef.current = false;
      setSessionResolved(true);
      applyProfile(null);
      setLoading(false);
      return;
    }
    if (isPortalPath(pathname)) {
      setSessionResolved(true);
      setLoading(false);
      return;
    }
    if (!isCrmAppPath(pathname)) {
      return;
    }

    if (crmSessionReadyRef.current) {
      return;
    }

    let cancelled = false;
    void (async () => {
      setSessionResolved(false);

      // Instant paint from sessionStorage when warm.
      const cached = getCachedProfile();
      if (cached) {
        setProfile(cached);
        setLoading(false);
        crmSessionReadyRef.current = true;
        setSessionResolved(true);
        void refreshProfileInBackground();
        return;
      }

      setLoading(true);
      const supabase = getSupabaseBrowserClient();

      // Parallel: session check + profile fetch (profile 401 if unauthenticated).
      const [authResult, profileRes] = await Promise.all([
        supabase.auth.getUser(),
        fetchWithTimeout("/api/profile", {
          timeoutMs: CLIENT_FETCH_TIMEOUT_MS,
          credentials: "same-origin",
        }).catch(() => null),
      ]);

      if (cancelled) return;

      const sessionErr = authResult.error;
      const user = authResult.data.user;

      if (sessionErr && isInvalidRefreshTokenError(sessionErr)) {
        try {
          await supabase.auth.signOut();
        } catch {
          /* ignore */
        }
        crmSessionReadyRef.current = false;
        setSessionResolved(true);
        applyProfile(null);
        setLoading(false);
        window.location.assign("/login");
        return;
      }

      crmSessionReadyRef.current = true;
      setSessionResolved(true);

      if (!user) {
        applyProfile(null);
        setLoading(false);
        window.location.assign("/login");
        return;
      }

      if (profileRes?.ok) {
        try {
          const data = (await profileRes.json()) as { profile: Profile };
          if (!cancelled) applyProfile(data.profile);
        } catch {
          if (!cancelled) applyProfile(null);
        }
      } else if (!cancelled) {
        await loadProfile();
        return;
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [pathname, loadProfile, applyProfile, refreshProfileInBackground]);

  const value = useMemo(
    () => ({ profile, loading, sessionResolved, refresh }),
    [profile, loading, sessionResolved, refresh],
  );

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile() {
  const c = useContext(ProfileContext);
  if (!c) {
    throw new Error("useProfile outside ProfileProvider");
  }
  return c;
}
