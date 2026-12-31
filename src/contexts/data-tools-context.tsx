"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import {
  getDataToolsServerSnapshot,
  getDataToolsSnapshot,
  subscribeDataTools,
  updateDataToolsSnapshot,
  type DataToolsPhoneTab,
  type DataToolsSnapshot,
  type DataToolsToolId,
} from "@/lib/data-tools-session";

type DataToolsContextValue = DataToolsSnapshot & {
  setOpenTools: Dispatch<SetStateAction<Record<DataToolsToolId, boolean>>>;
  setResultsOpen: Dispatch<SetStateAction<Record<DataToolsToolId, boolean>>>;
  setApiError: Dispatch<SetStateAction<Partial<Record<DataToolsToolId, string>>>>;
  setDups: Dispatch<SetStateAction<DataToolsSnapshot["dups"]>>;
  setScanProgress: Dispatch<SetStateAction<string | null>>;
  setPhoneAudit: Dispatch<SetStateAction<DataToolsSnapshot["phoneAudit"]>>;
  setPredList: Dispatch<SetStateAction<DataToolsSnapshot["predList"]>>;
  setSelectedIds: Dispatch<SetStateAction<string[]>>;
  setDupSearch: Dispatch<SetStateAction<string>>;
  setDupPage: Dispatch<SetStateAction<number>>;
  setPhoneSearch: Dispatch<SetStateAction<string>>;
  setPhonePage: Dispatch<SetStateAction<number>>;
  setPhoneTab: Dispatch<SetStateAction<DataToolsPhoneTab>>;
  setPredictSearch: Dispatch<SetStateAction<string>>;
  setPredictPage: Dispatch<SetStateAction<number>>;
  setImportUnlocked: Dispatch<SetStateAction<boolean>>;
  markRan: (tool: "dup" | "phone" | "predict") => void;
};

const DataToolsContext = createContext<DataToolsContextValue | null>(null);

function resolve<T>(action: SetStateAction<T>, prev: T): T {
  return typeof action === "function" ? (action as (p: T) => T)(prev) : action;
}

export function DataToolsProvider({ children }: { children: ReactNode }) {
  const snap = useSyncExternalStore(subscribeDataTools, getDataToolsSnapshot, getDataToolsServerSnapshot);

  const setOpenTools = useCallback<Dispatch<SetStateAction<Record<DataToolsToolId, boolean>>>>((action) => {
    updateDataToolsSnapshot((prev) => ({ ...prev, openTools: resolve(action, prev.openTools) }));
  }, []);
  const setResultsOpen = useCallback<Dispatch<SetStateAction<Record<DataToolsToolId, boolean>>>>((action) => {
    updateDataToolsSnapshot((prev) => ({ ...prev, resultsOpen: resolve(action, prev.resultsOpen) }));
  }, []);
  const setApiError = useCallback<Dispatch<SetStateAction<Partial<Record<DataToolsToolId, string>>>>>((action) => {
    updateDataToolsSnapshot((prev) => ({ ...prev, apiError: resolve(action, prev.apiError) }));
  }, []);
  const setDups = useCallback<Dispatch<SetStateAction<DataToolsSnapshot["dups"]>>>((action) => {
    updateDataToolsSnapshot((prev) => ({ ...prev, dups: resolve(action, prev.dups) }));
  }, []);
  const setScanProgress = useCallback<Dispatch<SetStateAction<string | null>>>((action) => {
    updateDataToolsSnapshot((prev) => ({ ...prev, scanProgress: resolve(action, prev.scanProgress) }));
  }, []);
  const setPhoneAudit = useCallback<Dispatch<SetStateAction<DataToolsSnapshot["phoneAudit"]>>>((action) => {
    updateDataToolsSnapshot((prev) => ({ ...prev, phoneAudit: resolve(action, prev.phoneAudit) }));
  }, []);
  const setPredList = useCallback<Dispatch<SetStateAction<DataToolsSnapshot["predList"]>>>((action) => {
    updateDataToolsSnapshot((prev) => ({ ...prev, predList: resolve(action, prev.predList) }));
  }, []);
  const setSelectedIds = useCallback<Dispatch<SetStateAction<string[]>>>((action) => {
    updateDataToolsSnapshot((prev) => ({ ...prev, selectedIds: resolve(action, prev.selectedIds) }));
  }, []);
  const setDupSearch = useCallback<Dispatch<SetStateAction<string>>>((action) => {
    updateDataToolsSnapshot((prev) => ({ ...prev, dupSearch: resolve(action, prev.dupSearch) }));
  }, []);
  const setDupPage = useCallback<Dispatch<SetStateAction<number>>>((action) => {
    updateDataToolsSnapshot((prev) => ({ ...prev, dupPage: resolve(action, prev.dupPage) }));
  }, []);
  const setPhoneSearch = useCallback<Dispatch<SetStateAction<string>>>((action) => {
    updateDataToolsSnapshot((prev) => ({ ...prev, phoneSearch: resolve(action, prev.phoneSearch) }));
  }, []);
  const setPhonePage = useCallback<Dispatch<SetStateAction<number>>>((action) => {
    updateDataToolsSnapshot((prev) => ({ ...prev, phonePage: resolve(action, prev.phonePage) }));
  }, []);
  const setPhoneTab = useCallback<Dispatch<SetStateAction<DataToolsPhoneTab>>>((action) => {
    updateDataToolsSnapshot((prev) => ({ ...prev, phoneTab: resolve(action, prev.phoneTab) }));
  }, []);
  const setPredictSearch = useCallback<Dispatch<SetStateAction<string>>>((action) => {
    updateDataToolsSnapshot((prev) => ({ ...prev, predictSearch: resolve(action, prev.predictSearch) }));
  }, []);
  const setPredictPage = useCallback<Dispatch<SetStateAction<number>>>((action) => {
    updateDataToolsSnapshot((prev) => ({ ...prev, predictPage: resolve(action, prev.predictPage) }));
  }, []);
  const setImportUnlocked = useCallback<Dispatch<SetStateAction<boolean>>>((action) => {
    updateDataToolsSnapshot((prev) => ({ ...prev, importUnlocked: resolve(action, prev.importUnlocked) }));
  }, []);
  const markRan = useCallback((tool: "dup" | "phone" | "predict") => {
    updateDataToolsSnapshot((prev) => ({
      ...prev,
      ranAt: { ...prev.ranAt, [tool]: Date.now() },
    }));
  }, []);

  const value = useMemo<DataToolsContextValue>(
    () => ({
      ...snap,
      setOpenTools,
      setResultsOpen,
      setApiError,
      setDups,
      setScanProgress,
      setPhoneAudit,
      setPredList,
      setSelectedIds,
      setDupSearch,
      setDupPage,
      setPhoneSearch,
      setPhonePage,
      setPhoneTab,
      setPredictSearch,
      setPredictPage,
      setImportUnlocked,
      markRan,
    }),
    [
      snap,
      setOpenTools,
      setResultsOpen,
      setApiError,
      setDups,
      setScanProgress,
      setPhoneAudit,
      setPredList,
      setSelectedIds,
      setDupSearch,
      setDupPage,
      setPhoneSearch,
      setPhonePage,
      setPhoneTab,
      setPredictSearch,
      setPredictPage,
      setImportUnlocked,
      markRan,
    ],
  );

  return <DataToolsContext.Provider value={value}>{children}</DataToolsContext.Provider>;
}

export function useDataTools(): DataToolsContextValue {
  const ctx = useContext(DataToolsContext);
  if (!ctx) {
    throw new Error("useDataTools must be used within DataToolsProvider");
  }
  return ctx;
}

export function useOptionalDataTools(): DataToolsContextValue | null {
  return useContext(DataToolsContext);
}
