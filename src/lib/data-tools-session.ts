/**
 * In-memory snapshot for Data Tools results.
 * Survives client-side navigation away from /data-tools; cleared on full refresh.
 */

export type DataToolsToolId = "dup" | "phone" | "predict" | "export" | "merge" | "import";

export type DataToolsPhoneTab = "missing" | "invalid" | "duplicate";

export type DataToolsDupPair = {
  contactA: {
    id: string;
    first_name: string;
    last_name: string;
    phone: string | null;
    phone2?: string | null;
    landline?: string | null;
    area: string | null;
    municipality: string | null;
    contact_code?: string | null;
  };
  contactB: {
    id: string;
    first_name: string;
    last_name: string;
    phone: string | null;
    phone2?: string | null;
    landline?: string | null;
    area: string | null;
    municipality: string | null;
    contact_code?: string | null;
  };
  score: number;
  reasons: string[];
};

export type DataToolsPhoneAudit = {
  empty: DataToolsDupPair["contactA"][];
  invalid: Array<DataToolsDupPair["contactA"] & { problem: string; field?: string }>;
  phoneDuplicates: Array<{ normalized: string; contacts: DataToolsDupPair["contactA"][] }>;
  counts?: {
    missing: number;
    invalid: number;
    duplicate_groups: number;
    duplicate_contacts: number;
  };
};

export type DataToolsPredRow = {
  rank: number;
  contact_id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  municipality: string | null;
  score: number;
  breakdown: { points: number; reason: string }[];
};

export type DataToolsSnapshot = {
  openTools: Record<DataToolsToolId, boolean>;
  resultsOpen: Record<DataToolsToolId, boolean>;
  apiError: Partial<Record<DataToolsToolId, string>>;
  dups: DataToolsDupPair[] | null;
  scanProgress: string | null;
  phoneAudit: DataToolsPhoneAudit | null;
  predList: DataToolsPredRow[] | null;
  selectedIds: string[];
  dupSearch: string;
  dupPage: number;
  phoneSearch: string;
  phonePage: number;
  phoneTab: DataToolsPhoneTab;
  predictSearch: string;
  predictPage: number;
  importUnlocked: boolean;
  ranAt: { dup: number | null; phone: number | null; predict: number | null };
};

export function emptyDataToolsSnapshot(): DataToolsSnapshot {
  return {
    openTools: { dup: false, phone: false, predict: false, export: false, merge: false, import: false },
    resultsOpen: { dup: true, phone: true, predict: true, export: true, merge: true, import: true },
    apiError: {},
    dups: null,
    scanProgress: null,
    phoneAudit: null,
    predList: null,
    selectedIds: [],
    dupSearch: "",
    dupPage: 1,
    phoneSearch: "",
    phonePage: 1,
    phoneTab: "missing",
    predictSearch: "",
    predictPage: 1,
    importUnlocked: false,
    ranAt: { dup: null, phone: null, predict: null },
  };
}

const SERVER_SNAPSHOT = emptyDataToolsSnapshot();
let clientSnapshot: DataToolsSnapshot = emptyDataToolsSnapshot();
const listeners = new Set<() => void>();

export function getDataToolsServerSnapshot(): DataToolsSnapshot {
  return SERVER_SNAPSHOT;
}

export function getDataToolsSnapshot(): DataToolsSnapshot {
  return clientSnapshot;
}

export function subscribeDataTools(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function patchDataToolsSnapshot(partial: Partial<DataToolsSnapshot>): void {
  clientSnapshot = { ...clientSnapshot, ...partial };
  for (const listener of listeners) listener();
}

export function updateDataToolsSnapshot(updater: (prev: DataToolsSnapshot) => DataToolsSnapshot): void {
  clientSnapshot = updater(clientSnapshot);
  for (const listener of listeners) listener();
}
