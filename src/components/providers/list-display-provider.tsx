"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useProfile } from "@/contexts/profile-context";
import { fetchWithTimeout } from "@/lib/client-fetch";
import {
  applyListDisplayAttrs,
  DEFAULT_LIST_DISPLAY_PREFS,
  parseListDisplayPrefs,
  parseUiPrefs,
  readListDisplayPrefsFromStorage,
  writeListDisplayPrefsToStorage,
  type ListDisplayPrefs,
} from "@/lib/list-display-prefs";

type Ctx = {
  prefs: ListDisplayPrefs;
  setPrefs: (next: ListDisplayPrefs | ((prev: ListDisplayPrefs) => ListDisplayPrefs)) => void;
  patchPrefs: (partial: Partial<ListDisplayPrefs>) => void;
  resetPrefs: () => void;
};

const ListDisplayContext = createContext<Ctx | null>(null);

const SYNC_DEBOUNCE_MS = 600;

export function ListDisplayProvider({ children }: { children: ReactNode }) {
  const { profile } = useProfile();
  const [prefs, setPrefsState] = useState<ListDisplayPrefs>(() => {
    return readListDisplayPrefsFromStorage() ?? DEFAULT_LIST_DISPLAY_PREFS;
  });
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hydratedFromProfileRef = useRef(false);
  const lastSyncedJsonRef = useRef("");

  useLayoutEffect(() => {
    applyListDisplayAttrs(prefs);
  }, [prefs]);

  // Profile wins over localStorage once loaded.
  useEffect(() => {
    if (!profile?.id) return;
    const ui = parseUiPrefs(profile.ui_prefs ?? null);
    if (ui.list) {
      const next = parseListDisplayPrefs(ui.list);
      hydratedFromProfileRef.current = true;
      lastSyncedJsonRef.current = JSON.stringify(next);
      setPrefsState(next);
      writeListDisplayPrefsToStorage(next);
      applyListDisplayAttrs(next);
      return;
    }
    if (!hydratedFromProfileRef.current) {
      hydratedFromProfileRef.current = true;
      const local = readListDisplayPrefsFromStorage();
      if (local) {
        lastSyncedJsonRef.current = JSON.stringify(local);
        setPrefsState(local);
      }
    }
  }, [profile?.id, profile?.ui_prefs]);

  const persistToServer = useCallback(async (next: ListDisplayPrefs) => {
    const json = JSON.stringify(next);
    if (json === lastSyncedJsonRef.current) return;
    try {
      const res = await fetchWithTimeout("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ ui_prefs: { list: next } }),
      });
      if (res.ok) {
        lastSyncedJsonRef.current = json;
      }
    } catch {
      /* offline / network — localStorage already updated */
    }
  }, []);

  const scheduleSync = useCallback(
    (next: ListDisplayPrefs) => {
      writeListDisplayPrefsToStorage(next);
      applyListDisplayAttrs(next);
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      syncTimerRef.current = setTimeout(() => {
        void persistToServer(next);
      }, SYNC_DEBOUNCE_MS);
    },
    [persistToServer],
  );

  useEffect(() => {
    return () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    };
  }, []);

  const setPrefs = useCallback(
    (next: ListDisplayPrefs | ((prev: ListDisplayPrefs) => ListDisplayPrefs)) => {
      setPrefsState((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        const parsed = parseListDisplayPrefs(resolved);
        scheduleSync(parsed);
        return parsed;
      });
    },
    [scheduleSync],
  );

  const patchPrefs = useCallback(
    (partial: Partial<ListDisplayPrefs>) => {
      setPrefs((prev) => ({ ...prev, ...partial }));
    },
    [setPrefs],
  );

  const resetPrefs = useCallback(() => {
    setPrefs(DEFAULT_LIST_DISPLAY_PREFS);
  }, [setPrefs]);

  const value = useMemo(
    () => ({ prefs, setPrefs, patchPrefs, resetPrefs }),
    [prefs, setPrefs, patchPrefs, resetPrefs],
  );

  return <ListDisplayContext.Provider value={value}>{children}</ListDisplayContext.Provider>;
}

export function useListDisplayPrefs(): Ctx {
  const ctx = useContext(ListDisplayContext);
  if (!ctx) {
    throw new Error("useListDisplayPrefs outside ListDisplayProvider");
  }
  return ctx;
}

/** Safe for components that may render outside the CRM shell (e.g. login). */
export function useOptionalListDisplayPrefs(): Ctx | null {
  return useContext(ListDisplayContext);
}
