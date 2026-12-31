"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  GitMerge,
  Pencil,
  Phone,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { ListDisplayControl } from "@/components/lists/list-display-control";
import { useOptionalListDisplayPrefs } from "@/components/providers/list-display-provider";
import { DEFAULT_LIST_DISPLAY_PREFS } from "@/lib/list-display-prefs";
import { fetchWithTimeout } from "@/lib/client-fetch";
import { lux } from "@/lib/luxury-styles";
import { cn } from "@/lib/utils";
import type { ContactGroupRow } from "@/lib/contact-groups";
import { useProfile } from "@/contexts/profile-context";
import { CenteredModal } from "@/components/ui/centered-modal";
import { DATA_TOOLS_PAGE_SIZE, Pagination } from "@/components/ui/pagination";
import {
  ResultsSearchBar,
  normalizeResultSearch,
  resultSearchHaystack,
} from "@/components/ui/results-search-bar";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { useFormToast } from "@/contexts/form-toast-context";
import { useDataTools } from "@/contexts/data-tools-context";
import { ImportPinGate } from "@/components/data-tools/import-pin-gate";
import { hasMinRole } from "@/lib/roles";
import type { MergePreview } from "@/lib/contact-merge";

const ContactsImportWizard = dynamic(
  () => import("@/components/contacts-import-wizard").then((mod) => mod.ContactsImportWizard),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm text-[var(--text-muted)]">
        Φόρτωση οδηγού εισαγωγής...
      </div>
    ),
  },
);

const CatalogImportWizard = dynamic(
  () => import("@/components/catalog-import-wizard").then((mod) => mod.CatalogImportWizard),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm text-[var(--text-muted)]">
        Φόρτωση οδηγού εισαγωγής καταλόγου...
      </div>
    ),
  },
);

type C = {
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

function contactHaystack(c: {
  first_name?: string | null;
  last_name?: string | null;
  phone?: string | null;
  phone2?: string | null;
  landline?: string | null;
  municipality?: string | null;
  area?: string | null;
  contact_code?: string | null;
}): string {
  return resultSearchHaystack([
    c.first_name,
    c.last_name,
    c.phone,
    c.phone2,
    c.landline,
    c.municipality,
    c.area,
    c.contact_code,
  ]);
}

function matchesSearch(haystack: string, query: string): boolean {
  const q = normalizeResultSearch(query.trim());
  if (!q) return true;
  return haystack.includes(q);
}

function paginate<T>(items: T[], page: number, pageSize = DATA_TOOLS_PAGE_SIZE): T[] {
  const from = (page - 1) * pageSize;
  return items.slice(from, from + pageSize);
}

type DupPair = { contactA: C; contactB: C; score: number; reasons: string[] };

type ToolId = "dup" | "phone" | "predict" | "export" | "merge" | "import";

type PhoneIssue = "missing" | "invalid" | "duplicate";

type PhoneAudit = {
  empty: C[];
  invalid: Array<C & { problem: string; field?: string }>;
  phoneDuplicates: Array<{ normalized: string; contacts: C[] }>;
  counts?: {
    missing: number;
    invalid: number;
    duplicate_groups: number;
    duplicate_contacts: number;
  };
};

type PredRow = {
  rank: number;
  contact_id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  municipality: string | null;
  score: number;
  breakdown: { points: number; reason: string }[];
};

const GOLD_ICON =
  "flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#E8C96B] via-[#C9A84C] to-[#8b6914] text-[#0A1628] shadow-[0_8px_28px_rgba(201,168,76,0.35)] ring-2 ring-white/10";

const TOOL_META: Record<
  ToolId,
  { title: string; description: string; icon: ReactNode }
> = {
  dup: {
    title: "Διπλότυπα",
    description: "Ίδιο επίθετο + παρόμοιο όνομα, ίδιο τηλέφωνο, ή συνδυασμός. Συγχώνευση / Οικογένεια / Αγνόηση.",
    icon: <Copy className="h-6 w-6" strokeWidth={2} />,
  },
  phone: {
    title: "Τηλέφωνα",
    description: "Κενά (phone+phone2+σταθερό), μη έγκυρα (10 ψηφία, 6…/2…) και διπλά νούμερα.",
    icon: <Phone className="h-6 w-6" strokeWidth={2} />,
  },
  predict: {
    title: "Προβλεπτική λίστα",
    description: "Επαφές για κλήση σήμερα με σκορ πειθούς 0–100 και λόγους.",
    icon: <Sparkles className="h-6 w-6" strokeWidth={2} />,
  },
  export: {
    title: "Εξαγωγή",
    description: "Excel επαφών / αιτημάτων και πλήρες ZIP (επαφές, αιτήματα, σημειώσεις, ομάδες).",
    icon: <Download className="h-6 w-6" strokeWidth={2} />,
  },
  merge: {
    title: "Συγχώνευση Επαφών",
    description: "Συγχώνευση με κωδικό EP-XXXXXX. Προεπισκόπηση πλευρά-πλευρά και επιβεβαίωση μεταφορών.",
    icon: <GitMerge className="h-6 w-6" strokeWidth={2} />,
  },
  import: {
    title: "Εισαγωγή επαφών",
    description: "Μαζική εισαγωγή επαφών από αρχείο (CSV / Excel)",
    icon: <Upload className="h-6 w-6" strokeWidth={2} />,
  },
};

async function downloadAuthenticated(url: string, fallbackName: string) {
  const res = await fetchWithTimeout(url, { timeoutMs: 300_000 });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error ?? `Σφάλμα λήψης (${res.status})`);
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition");
  const match = cd?.match(/filename="?([^"]+)"?/i);
  const name = match?.[1] ?? fallbackName;
  const a = document.createElement("a");
  const href = URL.createObjectURL(blob);
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}

export default function DataToolsPage() {
  const { profile } = useProfile();
  const can = hasMinRole(profile?.role, "manager");
  const { showToast } = useFormToast();
  const {
    openTools,
    setOpenTools,
    resultsOpen,
    setResultsOpen,
    apiError,
    setApiError,
    dups,
    setDups,
    scanProgress,
    setScanProgress,
    phoneAudit,
    setPhoneAudit,
    predList,
    setPredList,
    selectedIds,
    setSelectedIds,
    dupSearch,
    setDupSearch,
    dupPage,
    setDupPage,
    phoneSearch,
    setPhoneSearch,
    phonePage,
    setPhonePage,
    phoneTab,
    setPhoneTab,
    predictSearch,
    setPredictSearch,
    predictPage,
    setPredictPage,
    importUnlocked,
    setImportUnlocked,
    markRan,
  } = useDataTools();

  const selectedContacts = useMemo(() => new Set(selectedIds), [selectedIds]);
  const setSelectedContacts = useCallback(
    (action: Set<string> | ((prev: Set<string>) => Set<string>)) => {
      setSelectedIds((prevIds) => {
        const prev = new Set(prevIds);
        const next = typeof action === "function" ? action(prev) : action;
        return [...next];
      });
    },
    [setSelectedIds],
  );

  const [scanning, setScanning] = useState(false);
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [predLoading, setPredLoading] = useState(false);

  const [mergeTarget, setMergeTarget] = useState<DupPair | null>(null);
  const [keepSide, setKeepSide] = useState<"a" | "b">("a");
  const [mergeBusy, setMergeBusy] = useState(false);

  const [mergePrimaryCode, setMergePrimaryCode] = useState("");
  const [mergeSecondaryCode, setMergeSecondaryCode] = useState("");
  const [codeMergeBusy, setCodeMergeBusy] = useState(false);
  const [mergePreview, setMergePreview] = useState<MergePreview | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [confirmMergeOpen, setConfirmMergeOpen] = useState(false);

  const [exportBusy, setExportBusy] = useState<string | null>(null);

  const [showBulkEdit, setShowBulkEdit] = useState(false);
  const [bulkEditField, setBulkEditField] = useState("call_status");
  const [bulkEditValue, setBulkEditValue] = useState("");
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkEditBusy, setBulkEditBusy] = useState(false);
  const [groups, setGroups] = useState<ContactGroupRow[]>([]);

  useEffect(() => {
    void fetchWithTimeout("/api/groups")
      .then(async (r) => {
        if (!r.ok) return;
        const d = (await r.json()) as { groups?: ContactGroupRow[] };
        setGroups(d.groups ?? []);
      })
      .catch(() => setGroups([]));
  }, []);

  const toggleTool = (id: ToolId) => {
    setOpenTools((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const expandTool = useCallback(
    (id: ToolId) => {
      setOpenTools((prev) => ({ ...prev, [id]: true }));
      setResultsOpen((prev) => ({ ...prev, [id]: true }));
    },
    [setOpenTools, setResultsOpen],
  );

  const toggleSelect = useCallback((id: string) => {
    setSelectedContacts((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, [setSelectedContacts]);

  const toggleSelectAll = useCallback((ids: string[]) => {
    setSelectedContacts((prev) => {
      const next = new Set(prev);
      const allOnPage = ids.length > 0 && ids.every((id) => next.has(id));
      if (allOnPage) {
        for (const id of ids) next.delete(id);
      } else {
        for (const id of ids) next.add(id);
      }
      return next;
    });
  }, [setSelectedContacts]);

  const runDup = useCallback(async () => {
    expandTool("dup");
    setScanning(true);
    setDups(null);
    setDupSearch("");
    setDupPage(1);
    setApiError((e) => ({ ...e, dup: undefined }));
    setScanProgress("Φόρτωση επαφών και σάρωση υποψηφίων…");
    try {
      const res = await fetchWithTimeout("/api/data-tools/duplicates/scan", {
        method: "POST",
        timeoutMs: 180_000,
      });
      const data = (await res.json().catch(() => ({}))) as {
        pairs?: DupPair[];
        error?: string;
        scanned?: number;
      };
      if (!res.ok) {
        setApiError((e) => ({ ...e, dup: data.error ?? `Σφάλμα ${res.status}` }));
        setDups([]);
        return;
      }
      setDups(data.pairs ?? []);
      markRan("dup");
      setScanProgress(
        typeof data.scanned === "number" ? `Σαρώθηκαν ${data.scanned.toLocaleString("el-GR")} επαφές` : null,
      );
    } catch {
      setApiError((e) => ({ ...e, dup: "Σφάλμα δικτύου ή timeout κατά τη σάρωση" }));
      setDups([]);
    } finally {
      setScanning(false);
    }
  }, [expandTool, markRan, setApiError, setDupPage, setDupSearch, setDups, setScanProgress]);

  const runPhone = useCallback(async () => {
    expandTool("phone");
    setPhoneLoading(true);
    setPhoneAudit(null);
    setPhoneSearch("");
    setPhonePage(1);
    setPhoneTab("missing");
    setApiError((e) => ({ ...e, phone: undefined }));
    try {
      const res = await fetchWithTimeout("/api/data-tools/phone-check", { timeoutMs: 180_000 });
      const data = (await res.json().catch(() => ({}))) as PhoneAudit & { error?: string };
      if (!res.ok) {
        setApiError((e) => ({ ...e, phone: data.error ?? `Σφάλμα ${res.status}` }));
        setPhoneAudit({ empty: [], invalid: [], phoneDuplicates: [] });
        return;
      }
      setPhoneAudit(data);
      markRan("phone");
    } catch {
      setApiError((e) => ({ ...e, phone: "Σφάλμα δικτύου ή timeout" }));
      setPhoneAudit({ empty: [], invalid: [], phoneDuplicates: [] });
    } finally {
      setPhoneLoading(false);
    }
  }, [expandTool, markRan, setApiError, setPhoneAudit, setPhonePage, setPhoneSearch, setPhoneTab]);

  const runPredict = useCallback(async (mode: "create" | "load") => {
    expandTool("predict");
    setPredLoading(true);
    setApiError((e) => ({ ...e, predict: undefined }));
    try {
      const res = await fetchWithTimeout("/api/data-tools/predictive-list", {
        method: mode === "create" ? "POST" : "GET",
        timeoutMs: 180_000,
      });
      const j = (await res.json().catch(() => ({}))) as { list?: PredRow[]; error?: string };
      if (!res.ok) {
        setApiError((e) => ({ ...e, predict: j.error ?? `Σφάλμα ${res.status}` }));
        return;
      }
      setPredList(j.list ?? []);
      markRan("predict");
    } catch {
      setApiError((e) => ({ ...e, predict: "Σφάλμα δικτύου ή timeout" }));
    } finally {
      setPredLoading(false);
    }
  }, [expandTool, markRan, setApiError, setPredList]);

  const dismissPair = async (a: C, b: C) => {
    const res = await fetchWithTimeout("/api/data-tools/duplicates/dismiss", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contactId1: a.id, contactId2: b.id }),
    });
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      showToast(j.error ?? "Αποτυχία αγνόησης", "error");
      return;
    }
    setDups((list) => (list ?? []).filter((p) => !(p.contactA.id === a.id && p.contactB.id === b.id)));
    showToast("Το ζεύγος αγνοήθηκε οριστικά.", "success");
  };

  const familyPair = async (a: C, b: C) => {
    const res = await fetchWithTimeout("/api/data-tools/duplicates/family", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contactId1: a.id, contactId2: b.id }),
    });
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      showToast(j.error ?? "Αποτυχία", "error");
      return;
    }
    setDups((list) => (list ?? []).filter((p) => !(p.contactA.id === a.id && p.contactB.id === b.id)));
    showToast("Προστέθηκε σχέση οικογένειας.", "success");
  };

  const doMerge = async () => {
    if (!mergeTarget) return;
    const { contactA, contactB } = mergeTarget;
    const keepId = keepSide === "a" ? contactA.id : contactB.id;
    const mergeId = keepSide === "a" ? contactB.id : contactA.id;
    setMergeBusy(true);
    try {
      const res = await fetchWithTimeout("/api/data-tools/duplicates/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keepId, mergeId }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(j.error ?? "Αποτυχία συγχώνευσης", "error");
        return;
      }
      showToast("Η συγχώνευση ολοκληρώθηκε.", "success");
      setMergeTarget(null);
      setDups((list) =>
        (list ?? []).filter(
          (p) =>
            !(
              (p.contactA.id === contactA.id && p.contactB.id === contactB.id) ||
              (p.contactA.id === contactB.id && p.contactB.id === contactA.id)
            ),
        ),
      );
    } catch {
      showToast("Σφάλμα δικτύου.", "error");
    } finally {
      setMergeBusy(false);
    }
  };

  const loadMergePreview = async () => {
    const primary = mergePrimaryCode.trim();
    const secondary = mergeSecondaryCode.trim();
    if (!primary || !secondary) {
      showToast("Συμπληρώστε και τους δύο κωδικούς.", "error");
      return;
    }
    setPreviewBusy(true);
    setMergePreview(null);
    setApiError((e) => ({ ...e, merge: undefined }));
    try {
      const res = await fetchWithTimeout("/api/contacts/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ primary_id: primary, secondary_id: secondary, preview: true }),
      });
      const j = (await res.json().catch(() => ({}))) as MergePreview & { error?: string; ok?: boolean };
      if (!res.ok) {
        setApiError((e) => ({ ...e, merge: j.error ?? `Σφάλμα ${res.status}` }));
        return;
      }
      setMergePreview(j);
      expandTool("merge");
    } catch {
      setApiError((e) => ({ ...e, merge: "Σφάλμα δικτύου" }));
    } finally {
      setPreviewBusy(false);
    }
  };

  const doCodeMerge = async () => {
    if (!mergePreview) return;
    setCodeMergeBusy(true);
    try {
      const res = await fetchWithTimeout("/api/contacts/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          primary_id: mergePrimaryCode.trim(),
          secondary_id: mergeSecondaryCode.trim(),
        }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(j.error ?? "Αποτυχία συγχώνευσης", "error");
        return;
      }
      showToast("Η συγχώνευση ολοκληρώθηκε.", "success");
      setMergePrimaryCode("");
      setMergeSecondaryCode("");
      setMergePreview(null);
      setConfirmMergeOpen(false);
    } catch {
      showToast("Σφάλμα δικτύου.", "error");
    } finally {
      setCodeMergeBusy(false);
    }
  };

  const runExport = async (kind: "contacts" | "requests" | "backup" | "vcf") => {
    const map = {
      contacts: { url: "/api/export/contacts", name: "contacts.xlsx" },
      requests: { url: "/api/export/requests", name: "requests.xlsx" },
      backup: { url: "/api/export/full-backup", name: "kk-backup.zip" },
      vcf: { url: "/api/contacts/export-vcf", name: "contacts.vcf" },
    } as const;
    const { url, name } = map[kind];
    setExportBusy(kind);
    setApiError((e) => ({ ...e, export: undefined }));
    try {
      await downloadAuthenticated(url, name);
      showToast("Η λήψη ξεκίνησε.", "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Αποτυχία εξαγωγής";
      setApiError((e) => ({ ...e, export: msg }));
      showToast(msg, "error");
    } finally {
      setExportBusy(null);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedContacts.size === 0) return;
    if (!confirm(`Να διαγραφούν ${selectedContacts.size} επαφές; Η ενέργεια δεν αναιρείται.`)) return;
    setBulkDeleting(true);
    try {
      const ids = Array.from(selectedContacts);
      const res = await fetchWithTimeout("/api/contacts/manager-bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_confirmed: true, contact_ids: ids }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string; deleted?: number };
      if (!res.ok) {
        showToast(j.error ?? "Σφάλμα διαγραφής", "error");
        return;
      }
      const sel = selectedContacts;
      setPhoneAudit((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          empty: prev.empty.filter((c) => !sel.has(c.id)),
          invalid: prev.invalid.filter((c) => !sel.has(c.id)),
          phoneDuplicates: prev.phoneDuplicates
            .map((g) => ({ ...g, contacts: g.contacts.filter((c) => !sel.has(c.id)) }))
            .filter((g) => g.contacts.length > 0),
        };
      });
      setDups((prev) => (prev ?? []).filter((p) => !sel.has(p.contactA.id) && !sel.has(p.contactB.id)));
      setPredList((prev) => (prev ?? []).filter((r) => !sel.has(r.contact_id)));
      setSelectedContacts(new Set());
      showToast(`Διαγράφηκαν ${j.deleted ?? ids.length} επαφές.`, "success");
    } catch {
      showToast("Σφάλμα δικτύου", "error");
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleBulkEdit = async () => {
    if (!bulkEditValue || selectedContacts.size === 0) return;
    setBulkEditBusy(true);
    try {
      const res = await fetchWithTimeout("/api/contacts/bulk-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_field",
          contact_ids: Array.from(selectedContacts),
          field: bulkEditField,
          value: bulkEditValue,
        }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(j.error ?? "Σφάλμα ενημέρωσης", "error");
        return;
      }
      setShowBulkEdit(false);
      setBulkEditValue("");
      setSelectedContacts(new Set());
      showToast("Οι επαφές ενημερώθηκαν.", "success");
    } catch {
      showToast("Σφάλμα δικτύου", "error");
    } finally {
      setBulkEditBusy(false);
    }
  };

  if (!can) {
    return (
      <p className="rounded-[12px] border border-amber-500/35 bg-amber-500/10 p-4 text-sm text-amber-100/95">
        Δεν έχετε πρόσβαση.
      </p>
    );
  }

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <header className="max-w-3xl">
        <h1 className={lux.pageTitle}>Εργαλεία δεδομένων</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          Έλεγχος ποιότητας, διπλοτύπων και λιστών κλήσεων. Κάθε εργαλείο ανοίγει με κλικ — οι ενέργειες είναι δικές σας αποφάσεις.
        </p>
      </header>

      <div className="space-y-4">
        {(Object.keys(TOOL_META) as ToolId[]).map((id) => {
          const meta = TOOL_META[id];
          const open = openTools[id];
          return (
            <section
              key={id}
              className={cn(
                "rounded-2xl border bg-[var(--bg-card)] shadow-[0_12px_40px_rgba(0,0,0,0.28)] transition",
                open ? "border-[#C9A84C]/45" : "border-[var(--border)]",
              )}
            >
              <button
                type="button"
                className="flex w-full items-center gap-4 px-4 py-4 text-left sm:px-5"
                onClick={() => toggleTool(id)}
                aria-expanded={open}
              >
                <div className={GOLD_ICON}>{meta.icon}</div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-bold text-[var(--text-primary)]">{meta.title}</h2>
                  <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{meta.description}</p>
                </div>
                <ChevronDown
                  className={cn(
                    "h-5 w-5 shrink-0 text-[#C9A84C] transition-transform",
                    open && "rotate-180",
                  )}
                />
              </button>

              {(
                <div
                  className={cn(
                    "border-t border-[var(--border)] px-4 py-4 sm:px-5 sm:py-5",
                    !open && "hidden",
                  )}
                >
                  {apiError[id] ? (
                    <p className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
                      {apiError[id]}
                    </p>
                  ) : null}

                  {id === "dup" && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className={lux.btnPrimary} disabled={scanning} onClick={() => void runDup()}>
                          {scanning ? "Έλεγχος…" : "Έλεγχος διπλοτύπων"}
                        </button>
                        <button
                          type="button"
                          className={lux.btnSecondary}
                          onClick={() => setResultsOpen((p) => ({ ...p, dup: !p.dup }))}
                        >
                          {resultsOpen.dup ? "Σύμπτυξη" : "Προβολή αποτελεσμάτων"}
                        </button>
                        <ListDisplayControl compactOnMobile className="ml-auto" />
                      </div>
                      {scanning && (
                        <ProgressBanner text={scanProgress ?? "Σάρωση σε εξέλιξη…"} />
                      )}
                      {!scanning && scanProgress && dups && (
                        <p className="text-xs text-[var(--accent-gold)]">{scanProgress}</p>
                      )}
                      <div className={cn("space-y-3", !resultsOpen.dup && "hidden")}>
                        <DupResults
                          dups={dups}
                          scanning={scanning}
                          search={dupSearch}
                          onSearch={setDupSearch}
                          page={dupPage}
                          onPageChange={setDupPage}
                          selected={selectedContacts}
                          onToggle={toggleSelect}
                          onToggleAll={toggleSelectAll}
                          onMerge={(p) => {
                            setKeepSide("a");
                            setMergeTarget(p);
                          }}
                          onFamily={(a, b) => void familyPair(a, b)}
                          onDismiss={(a, b) => void dismissPair(a, b)}
                          onBulkEdit={() => {
                            setBulkEditField("call_status");
                            setBulkEditValue("");
                            setShowBulkEdit(true);
                          }}
                          onBulkDelete={() => void handleBulkDelete()}
                          onClear={() => setSelectedContacts(new Set())}
                          bulkDeleting={bulkDeleting}
                        />
                      </div>
                    </div>
                  )}

                  {id === "phone" && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={lux.btnPrimary}
                          disabled={phoneLoading}
                          onClick={() => void runPhone()}
                        >
                          {phoneLoading ? "Έλεγχος…" : "Έλεγχος τηλεφώνων"}
                        </button>
                        <button
                          type="button"
                          className={lux.btnSecondary}
                          onClick={() => setResultsOpen((p) => ({ ...p, phone: !p.phone }))}
                        >
                          {resultsOpen.phone ? "Σύμπτυξη" : "Προβολή αποτελεσμάτων"}
                        </button>
                        <ListDisplayControl compactOnMobile className="ml-auto" />
                      </div>
                      {phoneLoading && <ProgressBanner text="Έλεγχος τηλεφώνων σε ~70k επαφές…" />}
                      <div className={cn(!resultsOpen.phone && "hidden")}>
                        {phoneAudit ? (
                          <PhoneResults
                            audit={phoneAudit}
                            search={phoneSearch}
                            onSearch={setPhoneSearch}
                            page={phonePage}
                            onPageChange={setPhonePage}
                            tab={phoneTab}
                            onTabChange={setPhoneTab}
                            selected={selectedContacts}
                            onToggle={toggleSelect}
                            onToggleAll={toggleSelectAll}
                            onBulkEdit={() => {
                              setBulkEditField("call_status");
                              setBulkEditValue("");
                              setShowBulkEdit(true);
                            }}
                            onBulkDelete={() => void handleBulkDelete()}
                            onClear={() => setSelectedContacts(new Set())}
                            bulkDeleting={bulkDeleting}
                          />
                        ) : null}
                        {!phoneAudit && !phoneLoading && (
                          <p className="text-sm text-[var(--text-secondary)]">Πατήστε «Έλεγχος τηλεφώνων».</p>
                        )}
                      </div>
                    </div>
                  )}

                  {id === "predict" && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={lux.btnPrimary}
                          disabled={predLoading}
                          onClick={() => void runPredict("create")}
                        >
                          {predLoading ? "…" : "Δημιουργία λίστας σήμερα"}
                        </button>
                        <button
                          type="button"
                          className={lux.btnSecondary}
                          disabled={predLoading}
                          onClick={() => void runPredict("load")}
                        >
                          Φόρτωση σημερινής
                        </button>
                        <button
                          type="button"
                          className={lux.btnSecondary}
                          onClick={() => setResultsOpen((p) => ({ ...p, predict: !p.predict }))}
                        >
                          {resultsOpen.predict ? "Σύμπτυξη" : "Προβολή αποτελεσμάτων"}
                        </button>
                        <ListDisplayControl compactOnMobile className="ml-auto" />
                      </div>
                      {predLoading && <ProgressBanner text="Υπολογισμός σκορ πειθούς…" />}
                      <div className={cn(!resultsOpen.predict && "hidden")}>
                        <PredictResults
                          list={predList}
                          search={predictSearch}
                          onSearch={setPredictSearch}
                          page={predictPage}
                          onPageChange={setPredictPage}
                          selected={selectedContacts}
                          onToggle={toggleSelect}
                          onToggleAll={toggleSelectAll}
                          onSkip={async (contactId) => {
                            await fetchWithTimeout("/api/data-tools/predictive-list/skip", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ contact_id: contactId }),
                            });
                            setPredList((p) => (p ?? []).filter((x) => x.contact_id !== contactId));
                          }}
                          onBulkEdit={() => {
                            setBulkEditField("call_status");
                            setBulkEditValue("");
                            setShowBulkEdit(true);
                          }}
                          onBulkDelete={() => void handleBulkDelete()}
                          onClear={() => setSelectedContacts(new Set())}
                          bulkDeleting={bulkDeleting}
                        />
                      </div>
                    </div>
                  )}

                  {id === "export" && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={lux.btnSecondary}
                          onClick={() => setResultsOpen((p) => ({ ...p, export: !p.export }))}
                        >
                          {resultsOpen.export ? "Σύμπτυξη" : "Εμφάνιση συνδέσμων"}
                        </button>
                      </div>
                      <div className={cn("space-y-3", !resultsOpen.export && "hidden")}>
                          <p className="text-sm text-[var(--text-secondary)]">
                            Λήψη μέσω ασφαλούς συνεδρίας. Το ZIP περιλαμβάνει επαφές, αιτήματα, σημειώσεις και ομάδες.
                          </p>
                          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                            <button
                              type="button"
                              className={lux.btnPrimary}
                              disabled={!!exportBusy}
                              onClick={() => void runExport("contacts")}
                            >
                              {exportBusy === "contacts" ? "Λήψη…" : "Excel επαφές"}
                            </button>
                            <button
                              type="button"
                              className={lux.btnSecondary}
                              disabled={!!exportBusy}
                              onClick={() => void runExport("requests")}
                            >
                              {exportBusy === "requests" ? "Λήψη…" : "Excel αιτήματα"}
                            </button>
                            <button
                              type="button"
                              className={lux.btnGold}
                              disabled={!!exportBusy}
                              onClick={() => void runExport("backup")}
                            >
                              {exportBusy === "backup" ? "Λήψη…" : "ZIP backup"}
                            </button>
                            <button
                              type="button"
                              className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-50"
                              disabled={!!exportBusy}
                              onClick={() => void runExport("vcf")}
                            >
                              <Smartphone className="h-4 w-4 text-primary" />
                              {exportBusy === "vcf" ? "Λήψη…" : "vCard (.vcf)"}
                            </button>
                          </div>
                        </div>
                    </div>
                  )}

                  {id === "merge" && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={lux.btnSecondary}
                          onClick={() => setResultsOpen((p) => ({ ...p, merge: !p.merge }))}
                        >
                          {resultsOpen.merge ? "Σύμπτυξη" : "Προβολή φόρμας"}
                        </button>
                      </div>
                      <div className={cn("mx-auto max-w-3xl space-y-4", !resultsOpen.merge && "hidden")}>
                          <p className="text-sm text-[var(--text-secondary)]">
                            Κύρια επαφή (A) παραμένει · δευτερεύουσα (B) διαγράφεται μετά τη μεταφορά.
                          </p>
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <input
                              placeholder="Κύρια EP-XXXXXX"
                              className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--input-bg)] px-3 py-2.5 text-sm text-[var(--text-input)]"
                              value={mergePrimaryCode}
                              onChange={(e) => setMergePrimaryCode(e.target.value)}
                            />
                            <input
                              placeholder="Δευτερεύουσα EP-XXXXXX"
                              className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--input-bg)] px-3 py-2.5 text-sm text-[var(--text-input)]"
                              value={mergeSecondaryCode}
                              onChange={(e) => setMergeSecondaryCode(e.target.value)}
                            />
                          </div>
                          <FormSubmitButton
                            type="button"
                            variant="gold"
                            className="w-full sm:w-auto"
                            loading={previewBusy}
                            onClick={() => void loadMergePreview()}
                          >
                            Προεπισκόπηση
                          </FormSubmitButton>

                          {mergePreview && (
                            <div className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]/30 p-4">
                              <div className="grid gap-4 md:grid-cols-2">
                                <MergeSide label="Κύρια (παραμένει)" c={mergePreview.primary} />
                                <MergeSide label="Δευτερεύουσα (διαγράφεται)" c={mergePreview.secondary} />
                              </div>
                              <div className="rounded-lg border border-[#C9A84C]/35 bg-[#C9A84C]/08 p-3 text-sm text-[var(--text-primary)]">
                                <p className="font-semibold text-[#E8C96B]">Θα μεταφερθούν:</p>
                                <ul className="mt-2 list-inside list-disc space-y-1 text-[var(--text-secondary)]">
                                  <li>Σημειώσεις: {mergePreview.transfers.contact_notes}</li>
                                  <li>Αιτήματα: {mergePreview.transfers.requests}</li>
                                  <li>Ομάδες (νέες): {mergePreview.transfers.groups_to_add}</li>
                                  <li>Σχέσεις: {mergePreview.transfers.relations_to_rewire}</li>
                                  <li>Κλήσεις / tasks: {mergePreview.transfers.calls} / {mergePreview.transfers.tasks}</li>
                                  {mergePreview.transfers.fill_fields.length > 0 && (
                                    <li>
                                      Συμπλήρωση κενών πεδίων: {mergePreview.transfers.fill_fields.join(", ")}
                                    </li>
                                  )}
                                </ul>
                              </div>
                              <FormSubmitButton
                                type="button"
                                variant="gold"
                                onClick={() => setConfirmMergeOpen(true)}
                              >
                                Συγχώνευση
                              </FormSubmitButton>
                            </div>
                          )}
                        </div>
                    </div>
                  )}

                  {id === "import" && (
                    <div className="space-y-6">
                      {importUnlocked ? (
                        <>
                          <ContactsImportWizard onImported={() => undefined} />
                          <div className="space-y-3 border-t border-[var(--border)] pt-5">
                            <div>
                              <h3 className="text-base font-semibold text-[var(--text-primary)]">Εισαγωγή Καταλόγου</h3>
                              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                                Φωτογραφίες εκλογικού καταλόγου: ανάλυση AI, έλεγχος και εισαγωγή επαφών
                              </p>
                            </div>
                            <CatalogImportWizard />
                          </div>
                        </>
                      ) : (
                        <ImportPinGate onUnlock={() => setImportUnlocked(true)} />
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {showBulkEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <h3 className="mb-4 font-semibold text-foreground">
              Μαζική Επεξεργασία ({selectedContacts.size} επαφές)
            </h3>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium uppercase tracking-widest text-muted-foreground">
                  Πεδίο
                </label>
                <select
                  value={bulkEditField}
                  onChange={(e) => {
                    setBulkEditField(e.target.value);
                    setBulkEditValue("");
                  }}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
                >
                  <option value="call_status">Κατάσταση Κλήσης</option>
                  <option value="group_id">Ομάδα</option>
                  <option value="priority">Προτεραιότητα</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium uppercase tracking-widest text-muted-foreground">
                  Τιμή
                </label>
                {bulkEditField === "call_status" && (
                  <select
                    value={bulkEditValue}
                    onChange={(e) => setBulkEditValue(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
                  >
                    <option value="">Επιλέξτε...</option>
                    <option value="Positive">Θετική</option>
                    <option value="Negative">Αρνητική</option>
                    <option value="No Answer">Δεν απαντά</option>
                    <option value="Pending">Σε αναμονή</option>
                  </select>
                )}
                {bulkEditField === "group_id" && (
                  <select
                    value={bulkEditValue}
                    onChange={(e) => setBulkEditValue(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
                  >
                    <option value="">Επιλέξτε...</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                )}
                {bulkEditField === "priority" && (
                  <select
                    value={bulkEditValue}
                    onChange={(e) => setBulkEditValue(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
                  >
                    <option value="">Επιλέξτε...</option>
                    <option value="Low">Χαμηλή</option>
                    <option value="Medium">Μεσαία</option>
                    <option value="High">Υψηλή</option>
                    <option value="Urgent">Επείγον</option>
                  </select>
                )}
              </div>
            </div>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setShowBulkEdit(false)}
                className="flex-1 rounded-xl border border-border py-2.5 text-sm text-foreground"
                disabled={bulkEditBusy}
              >
                Άκυρο
              </button>
              <button
                type="button"
                onClick={() => void handleBulkEdit()}
                disabled={!bulkEditValue || bulkEditBusy}
                className="flex-1 rounded-xl bg-[var(--accent-gold)] py-2.5 text-sm font-semibold text-[var(--text-badge-on-gold)] disabled:opacity-50"
              >
                {bulkEditBusy ? "…" : "Εφαρμογή"}
              </button>
            </div>
          </div>
        </div>
      )}

      <CenteredModal
        open={!!mergeTarget}
        onClose={() => setMergeTarget(null)}
        title="Συγχώνευση"
        className="max-w-md"
        ariaLabel="Συγχώνευση επαφών"
        footer={
          <>
            <button type="button" className={lux.btnSecondary} onClick={() => setMergeTarget(null)} disabled={mergeBusy}>
              Άκυρο
            </button>
            <FormSubmitButton type="button" variant="gold" loading={mergeBusy} onClick={() => void doMerge()}>
              Συγχώνευση
            </FormSubmitButton>
          </>
        }
      >
        {mergeTarget ? (
          <>
            <p className="text-sm text-[var(--text-secondary)]">
              Ποια εγγραφή να κρατήσουμε; Σημειώσεις, αιτήματα, ομάδες και σχέσεις μεταφέρονται· συμπληρώνονται κενά τηλέφωνα/email.
            </p>
            <div className="mt-4 grid gap-4">
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] p-3">
                <input type="radio" name="k" checked={keepSide === "a"} onChange={() => setKeepSide("a")} />
                <span>
                  {mergeTarget.contactA.first_name} {mergeTarget.contactA.last_name}
                </span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] p-3">
                <input type="radio" name="k" checked={keepSide === "b"} onChange={() => setKeepSide("b")} />
                <span>
                  {mergeTarget.contactB.first_name} {mergeTarget.contactB.last_name}
                </span>
              </label>
            </div>
          </>
        ) : null}
      </CenteredModal>

      <CenteredModal
        open={confirmMergeOpen && !!mergePreview}
        onClose={() => setConfirmMergeOpen(false)}
        title="Επιβεβαίωση συγχώνευσης"
        className="max-w-md"
        ariaLabel="Επιβεβαίωση συγχώνευσης"
        footer={
          <>
            <button
              type="button"
              className={lux.btnSecondary}
              onClick={() => setConfirmMergeOpen(false)}
              disabled={codeMergeBusy}
            >
              Άκυρο
            </button>
            <FormSubmitButton type="button" variant="gold" loading={codeMergeBusy} onClick={() => void doCodeMerge()}>
              Ναι, συγχώνευση
            </FormSubmitButton>
          </>
        }
      >
        {mergePreview ? (
          <p className="text-sm text-[var(--text-secondary)]">
            Η επαφή{" "}
            <strong>
              {mergePreview.secondary.first_name} {mergePreview.secondary.last_name}
            </strong>{" "}
            θα διαγραφεί. Θα μεταφερθούν {mergePreview.transfers.contact_notes} σημειώσεις,{" "}
            {mergePreview.transfers.requests} αιτήματα, {mergePreview.transfers.groups_to_add} ομάδες
            {mergePreview.transfers.fill_fields.length
              ? ` · συμπλήρωση: ${mergePreview.transfers.fill_fields.join(", ")}`
              : ""}
            .
          </p>
        ) : null}
      </CenteredModal>
    </div>
  );
}

function ProgressBanner({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-[#C9A84C]/35 bg-[#C9A84C]/10 px-4 py-3">
      <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#C9A84C] border-t-transparent" />
      <span className="text-sm text-[#E8C96B]">{text}</span>
    </div>
  );
}

function MergeSide({
  label,
  c,
}: {
  label: string;
  c: MergePreview["primary"];
}) {
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)]/60 p-3 text-sm">
      <p className="mb-2 text-xs font-semibold uppercase text-[var(--text-secondary)]">{label}</p>
      <p className="font-semibold text-[var(--text-primary)]">
        {c.first_name} {c.last_name}
      </p>
      <p className="font-mono text-xs text-[var(--text-secondary)]">{c.contact_code ?? c.id.slice(0, 8)}</p>
      <p className="mt-1 text-[var(--text-secondary)]">{c.phone ?? "—"}</p>
      <p className="text-[var(--text-secondary)]">{c.email ?? "—"}</p>
      <p className="text-[var(--text-secondary)]">{c.municipality ?? "—"}</p>
    </div>
  );
}

function DupResults({
  dups,
  scanning,
  search,
  onSearch,
  page,
  onPageChange,
  selected,
  onToggle,
  onToggleAll,
  onMerge,
  onFamily,
  onDismiss,
  onBulkEdit,
  onBulkDelete,
  onClear,
  bulkDeleting,
}: {
  dups: DupPair[] | null;
  scanning: boolean;
  search: string;
  onSearch: (value: string) => void;
  page: number;
  onPageChange: (page: number) => void;
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: (ids: string[]) => void;
  onMerge: (p: DupPair) => void;
  onFamily: (a: C, b: C) => void;
  onDismiss: (a: C, b: C) => void;
  onBulkEdit: () => void;
  onBulkDelete: () => void;
  onClear: () => void;
  bulkDeleting: boolean;
}) {

  const filtered = useMemo(() => {
    if (!dups) return [];
    return dups.filter(
      (p) => matchesSearch(contactHaystack(p.contactA), search) || matchesSearch(contactHaystack(p.contactB), search),
    );
  }, [dups, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / DATA_TOOLS_PAGE_SIZE));
  const skipDupPageReset = useRef(true);
  useEffect(() => {
    if (skipDupPageReset.current) {
      skipDupPageReset.current = false;
      return;
    }
    onPageChange(1);
  }, [search, onPageChange]);
  useEffect(() => {
    if (page > totalPages) onPageChange(totalPages);
  }, [page, totalPages, onPageChange]);

  const pageItems = paginate(filtered, page);
  const pageIds = [...new Set(pageItems.flatMap((p) => [p.contactA.id, p.contactB.id]))];

  if (dups === null && !scanning) {
    return <p className="text-sm text-[var(--text-secondary)]">Πατήστε «Έλεγχος διπλοτύπων».</p>;
  }
  if (dups && dups.length === 0) {
    return <p className="text-sm text-[#16A34A]">Δεν βρέθηκαν ύποπτα ζεύγη.</p>;
  }
  if (!dups) return null;

  return (
    <>
      <ResultsSearchBar
        value={search}
        onChange={onSearch}
        resultCount={filtered.length}
        totalCount={dups.length}
      />
      {filtered.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">Κανένα ζεύγος δεν ταιριάζει στην αναζήτηση.</p>
      ) : (
        <>
          <BulkActionBar
            count={selected.size}
            onEdit={onBulkEdit}
            onDelete={onBulkDelete}
            onClear={onClear}
            deleting={bulkDeleting}
          />
          <SelectAllHeader ids={pageIds} count={pageIds.length} selected={selected} onToggleAll={onToggleAll} />
          {pageItems.map((p) => (
            <DupPairCard
              key={`${p.contactA.id}-${p.contactB.id}`}
              pair={p}
              selectedA={selected.has(p.contactA.id)}
              selectedB={selected.has(p.contactB.id)}
              onToggle={onToggle}
              onMerge={onMerge}
              onFamily={onFamily}
              onDismiss={onDismiss}
            />
          ))}
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            onPageChange={onPageChange}
            totalItems={filtered.length}
          />
        </>
      )}
    </>
  );
}

const DupPairCard = memo(function DupPairCard({
  pair: p,
  selectedA,
  selectedB,
  onToggle,
  onMerge,
  onFamily,
  onDismiss,
}: {
  pair: DupPair;
  selectedA: boolean;
  selectedB: boolean;
  onToggle: (id: string) => void;
  onMerge: (p: DupPair) => void;
  onFamily: (a: C, b: C) => void;
  onDismiss: (a: C, b: C) => void;
}) {
  return (
    <div className="grid gap-4 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]/30 p-4 md:grid-cols-2">
      <div>
        <p className="mb-2 text-xs font-semibold uppercase text-[var(--text-secondary)]">Επαφή Α</p>
        <DupContactPick c={p.contactA} selected={selectedA} onToggle={onToggle} />
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase text-[var(--text-secondary)]">Επαφή Β</p>
        <DupContactPick c={p.contactB} selected={selectedB} onToggle={onToggle} />
      </div>
      <div className="flex flex-col gap-2 border-t border-[var(--border)] pt-3 md:col-span-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-[#C9A84C]/50 bg-[#C9A84C]/15 px-2.5 py-0.5 text-xs font-bold text-[#E8C96B]">
            Σκορ: {p.score}/100
          </span>
          {p.reasons.map((r) => (
            <span key={r} className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">
              {r}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={lux.btnPrimary + " !py-2 text-xs"} onClick={() => onMerge(p)}>
            Συγχώνευση
          </button>
          <button type="button" className={lux.btnGold + " !py-2 text-xs"} onClick={() => onFamily(p.contactA, p.contactB)}>
            Οικογένεια
          </button>
          <button
            type="button"
            className={lux.btnSecondary + " !py-2 text-xs"}
            onClick={() => onDismiss(p.contactA, p.contactB)}
          >
            Αγνόηση
          </button>
        </div>
      </div>
    </div>
  );
});

type PhoneTab = "missing" | "invalid" | "duplicate";

function PhoneResults({
  audit,
  search,
  onSearch,
  page,
  onPageChange,
  tab,
  onTabChange,
  selected,
  onToggle,
  onToggleAll,
  onBulkEdit,
  onBulkDelete,
  onClear,
  bulkDeleting,
}: {
  audit: PhoneAudit;
  search: string;
  onSearch: (value: string) => void;
  page: number;
  onPageChange: (page: number) => void;
  tab: PhoneTab;
  onTabChange: (tab: PhoneTab) => void;
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: (ids: string[]) => void;
  onBulkEdit: () => void;
  onBulkDelete: () => void;
  onClear: () => void;
  bulkDeleting: boolean;
}) {

  const counts = audit.counts ?? {
    missing: audit.empty.length,
    invalid: audit.invalid.length,
    duplicate_groups: audit.phoneDuplicates.length,
    duplicate_contacts: audit.phoneDuplicates.reduce((n, g) => n + g.contacts.length, 0),
  };

  const filteredEmpty = useMemo(
    () => audit.empty.filter((c) => matchesSearch(contactHaystack(c), search)),
    [audit.empty, search],
  );
  const filteredInvalid = useMemo(
    () => audit.invalid.filter((c) => matchesSearch(contactHaystack(c), search)),
    [audit.invalid, search],
  );
  const filteredDupGroups = useMemo(
    () =>
      audit.phoneDuplicates.filter((g) => g.contacts.some((c) => matchesSearch(contactHaystack(c), search))),
    [audit.phoneDuplicates, search],
  );

  const tabTotal =
    tab === "missing" ? filteredEmpty.length : tab === "invalid" ? filteredInvalid.length : filteredDupGroups.length;
  const unfilteredTotal =
    tab === "missing" ? audit.empty.length : tab === "invalid" ? audit.invalid.length : audit.phoneDuplicates.length;
  const totalPages = Math.max(1, Math.ceil(tabTotal / DATA_TOOLS_PAGE_SIZE));
  const skipPhonePageReset = useRef(true);

  useEffect(() => {
    if (skipPhonePageReset.current) {
      skipPhonePageReset.current = false;
      return;
    }
    onPageChange(1);
  }, [search, tab, onPageChange]);
  useEffect(() => {
    if (page > totalPages) onPageChange(totalPages);
  }, [page, totalPages, onPageChange]);

  const pageEmpty = paginate(filteredEmpty, page);
  const pageInvalid = paginate(filteredInvalid, page);
  const pageDupGroups = paginate(filteredDupGroups, page);
  const pageIds =
    tab === "missing"
      ? pageEmpty.map((c) => c.id)
      : tab === "invalid"
        ? pageInvalid.map((c) => c.id)
        : [...new Set(pageDupGroups.flatMap((g) => g.contacts.map((c) => c.id)))];

  const allIds = [
    ...audit.empty.map((c) => c.id),
    ...audit.invalid.map((c) => c.id),
    ...audit.phoneDuplicates.flatMap((g) => g.contacts.map((c) => c.id)),
  ];
  const uniqueIds = [...new Set(allIds)];

  if (uniqueIds.length === 0) {
    return <p className="text-sm text-[#16A34A]">Δεν βρέθηκαν προβλήματα τηλεφώνου.</p>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-red-500/15 px-2.5 py-1 text-red-300">Χωρίς: {counts.missing}</span>
        <span className="rounded-full bg-orange-500/15 px-2.5 py-1 text-orange-300">
          Μη έγκυρα: {counts.invalid}
        </span>
        <span className="rounded-full bg-yellow-500/15 px-2.5 py-1 text-yellow-200">
          Διπλά: {counts.duplicate_groups} ομάδες ({counts.duplicate_contacts})
        </span>
      </div>
      <ResultsSearchBar value={search} onChange={onSearch} resultCount={tabTotal} totalCount={unfilteredTotal} />
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["missing", `Χωρίς (${filteredEmpty.length})`],
            ["invalid", `Μη έγκυρα (${filteredInvalid.length})`],
            ["duplicate", `Διπλά (${filteredDupGroups.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => onTabChange(id)}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-semibold",
              tab === id
                ? "bg-[#C9A84C] text-[#0A1628]"
                : "border border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <BulkActionBar
        count={selected.size}
        onEdit={onBulkEdit}
        onDelete={onBulkDelete}
        onClear={onClear}
        deleting={bulkDeleting}
      />
      <SelectAllHeader ids={pageIds} count={pageIds.length} selected={selected} onToggleAll={onToggleAll} />

      {tab === "missing" && (
        <PhoneIssueGroup title="Χωρίς τηλέφωνο" issue="missing" contacts={pageEmpty} selected={selected} onToggle={onToggle} />
      )}
      {tab === "invalid" && (
        <PhoneIssueGroup
          title="Μη έγκυρα"
          issue="invalid"
          contacts={pageInvalid}
          selected={selected}
          onToggle={onToggle}
          subtitle={(c) => {
            const row = c as C & { problem?: string; field?: string };
            const fieldLabel = row.field === "landline" ? "σταθερό" : row.field === "phone2" ? "τηλ2" : row.field;
            return [row.problem, fieldLabel].filter(Boolean).join(" · ");
          }}
        />
      )}
      {tab === "duplicate" &&
        pageDupGroups.map((g) => (
          <div key={g.normalized} className="space-y-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Διπλό νούμερο · {g.normalized} ({g.contacts.length})
            </h3>
            {g.contacts.map((c) => (
              <PhoneRow
                key={`${g.normalized}-${c.id}`}
                contact={c}
                issue="duplicate"
                selected={selected.has(c.id)}
                onToggle={onToggle}
              />
            ))}
          </div>
        ))}
      {tabTotal === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">Κανένα αποτέλεσμα σε αυτή την κατηγορία.</p>
      ) : (
        <Pagination currentPage={page} totalPages={totalPages} onPageChange={onPageChange} totalItems={tabTotal} />
      )}
    </div>
  );
}

function PhoneIssueGroup({
  title,
  issue,
  contacts,
  selected,
  onToggle,
  subtitle,
}: {
  title: string;
  issue: PhoneIssue;
  contacts: C[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  subtitle?: (c: C) => string | undefined;
}) {
  if (contacts.length === 0) return null;
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
        {title} ({contacts.length})
      </h3>
      {contacts.map((c) => (
        <PhoneRow
          key={`${issue}-${c.id}-${subtitle?.(c) ?? ""}`}
          contact={c}
          issue={issue}
          selected={selected.has(c.id)}
          onToggle={onToggle}
          hint={subtitle?.(c)}
        />
      ))}
    </div>
  );
}

const PhoneRow = memo(function PhoneRow({
  contact,
  issue,
  selected,
  onToggle,
  hint,
}: {
  contact: C;
  issue: PhoneIssue;
  selected: boolean;
  onToggle: (id: string) => void;
  hint?: string;
}) {
  const display = useOptionalListDisplayPrefs()?.prefs ?? DEFAULT_LIST_DISPLAY_PREFS;
  const editHref =
    issue === "missing" ? `/contacts/${contact.id}?edit=phone` : `/contacts/${contact.id}?edit=phone`;
  const details = [
    display.showPhone ? contact.phone || "Χωρίς τηλέφωνο" : null,
    contact.landline ? `Σταθερό: ${contact.landline}` : null,
    contact.phone2 ? `Τηλ2: ${contact.phone2}` : null,
    display.showMunicipality ? contact.municipality ?? "—" : null,
    hint,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div
      className={cn(
        "crm-list-row !items-start rounded-xl border px-3",
        selected
          ? "border-[var(--accent-gold)] bg-[color-mix(in_srgb,var(--accent-gold)_8%,var(--bg-card))]"
          : "border-border bg-card",
      )}
    >
      <CheckboxMark checked={selected} onToggle={() => onToggle(contact.id)} />
      <div className="min-w-0 flex-1">
        <Link
          href={`/contacts/${contact.id}`}
          className="crm-list-title font-semibold text-[#E8C96B] underline-offset-2 hover:underline"
        >
          {contact.first_name} {contact.last_name}
        </Link>
        {details ? <div className="crm-list-meta mt-0.5 text-muted-foreground">{details}</div> : null}
      </div>
      <Link href={editHref} className={lux.btnSecondary + " !py-1.5 !text-xs shrink-0"}>
        Διόρθωση
      </Link>
    </div>
  );
});

function PredictResults({
  list,
  search,
  onSearch,
  page,
  onPageChange,
  selected,
  onToggle,
  onToggleAll,
  onSkip,
  onBulkEdit,
  onBulkDelete,
  onClear,
  bulkDeleting,
}: {
  list: PredRow[] | null;
  search: string;
  onSearch: (value: string) => void;
  page: number;
  onPageChange: (page: number) => void;
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: (ids: string[]) => void;
  onSkip: (id: string) => Promise<void>;
  onBulkEdit: () => void;
  onBulkDelete: () => void;
  onClear: () => void;
  bulkDeleting: boolean;
}) {
  const filtered = useMemo(() => {
    if (!list) return [];
    return list.filter((row) =>
      matchesSearch(
        resultSearchHaystack([row.first_name, row.last_name, row.phone, row.municipality]),
        search,
      ),
    );
  }, [list, search]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / DATA_TOOLS_PAGE_SIZE));
  const skipPredictPageReset = useRef(true);
  useEffect(() => {
    if (skipPredictPageReset.current) {
      skipPredictPageReset.current = false;
      return;
    }
    onPageChange(1);
  }, [search, onPageChange]);
  useEffect(() => {
    if (page > totalPages) onPageChange(totalPages);
  }, [page, totalPages, onPageChange]);
  const pageItems = paginate(filtered, page);
  const pageIds = pageItems.map((r) => r.contact_id);

  if (list === null) {
    return <p className="text-sm text-[var(--text-muted)]">Πατήστε δημιουργία ή φόρτωση.</p>;
  }
  if (list.length === 0) {
    return <p className="text-sm text-[var(--text-muted)]">Καμία επαφή στη λίστα σήμερα.</p>;
  }
  return (
    <div className="space-y-3">
      <ResultsSearchBar value={search} onChange={onSearch} resultCount={filtered.length} totalCount={list.length} />
      <BulkActionBar
        count={selected.size}
        onEdit={onBulkEdit}
        onDelete={onBulkDelete}
        onClear={onClear}
        deleting={bulkDeleting}
      />
      <SelectAllHeader ids={pageIds} count={pageIds.length} selected={selected} onToggleAll={onToggleAll} />
      {filtered.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">Καμία επαφή δεν ταιριάζει στην αναζήτηση.</p>
      ) : (
        <>
          <ul className="space-y-2">
            {pageItems.map((row) => (
              <li key={row.contact_id}>
                <PredictRowItem
                  row={row}
                  selected={selected.has(row.contact_id)}
                  onToggle={onToggle}
                  onSkip={onSkip}
                />
              </li>
            ))}
          </ul>
          <Pagination currentPage={page} totalPages={totalPages} onPageChange={onPageChange} totalItems={filtered.length} />
        </>
      )}
    </div>
  );
}

const PredictRowItem = memo(function PredictRowItem({
  row,
  selected,
  onToggle,
  onSkip,
}: {
  row: PredRow;
  selected: boolean;
  onToggle: (id: string) => void;
  onSkip: (id: string) => Promise<void>;
}) {
  const display = useOptionalListDisplayPrefs()?.prefs ?? DEFAULT_LIST_DISPLAY_PREFS;
  return (
    <div
      className={cn(
        "crm-list-row !items-start rounded-xl border px-3",
        selected
          ? "border-[var(--accent-gold)] bg-[color-mix(in_srgb,var(--accent-gold)_8%,var(--bg-card))]"
          : "border-border bg-card",
      )}
    >
      <div className="flex w-full min-w-0 items-start gap-[var(--list-row-gap)]">
        <CheckboxMark checked={selected} onToggle={() => onToggle(row.contact_id)} />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href={`/contacts/${row.contact_id}`}
              className="crm-list-title font-medium text-[#E8C96B] underline-offset-2 hover:underline"
            >
              #{row.rank} {row.first_name} {row.last_name}
            </Link>
            <span className="text-xs font-bold text-[var(--accent-gold)]">{row.score}/100</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#8b6914] to-[#E8C96B]"
              style={{ width: `${Math.min(100, Math.max(0, row.score))}%` }}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {row.breakdown.map((b) => (
              <span
                key={`${b.reason}-${b.points}`}
                className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]"
              >
                {b.reason} (+{b.points})
              </span>
            ))}
          </div>
          {display.showPhone ? <p className="crm-list-meta font-mono">{row.phone ?? "—"}</p> : null}
          {row.municipality ? <p className="crm-list-meta">{row.municipality}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={lux.btnPrimary + " !py-1.5 !text-xs"}
              onClick={() =>
                void fetchWithTimeout("/api/retell/call", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ contact_id: row.contact_id }),
                })
              }
            >
              Κλήση
            </button>
            <button
              type="button"
              className={lux.btnSecondary + " !py-1.5 !text-xs"}
              onClick={() => void onSkip(row.contact_id)}
            >
              Παράλειψη
            </button>
          </div>
        </div>
        <Link
          href={`/contacts/${row.contact_id}`}
          className="shrink-0 rounded-lg p-1.5 text-muted-foreground hover:text-[var(--accent-gold)]"
          aria-label="Άνοιγμα επαφής"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
});

function CheckboxMark({ checked, onToggle }: { checked: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors",
        checked
          ? "border-[var(--accent-gold)] bg-[var(--accent-gold)]"
          : "border-border hover:border-[var(--accent-gold)]/60",
      )}
      aria-pressed={checked}
    >
      {checked ? <Check className="h-3 w-3 text-[var(--text-badge-on-gold)]" aria-hidden /> : null}
    </button>
  );
}

function SelectAllHeader({
  ids,
  count,
  selected,
  onToggleAll,
}: {
  ids: string[];
  count: number;
  selected: Set<string>;
  onToggleAll: (ids: string[]) => void;
}) {
  const allSelected = ids.length > 0 && ids.every((id) => selected.has(id));
  return (
    <div className="mb-2 flex items-center gap-2 px-1">
      <button
        type="button"
        onClick={() => onToggleAll(ids)}
        className={cn(
          "flex h-5 w-5 cursor-pointer items-center justify-center rounded-md border-2 transition-colors",
          allSelected
            ? "border-[var(--accent-gold)] bg-[var(--accent-gold)]"
            : "border-border hover:border-[var(--accent-gold)]/60",
        )}
        aria-label={allSelected ? "Αποεπιλογή όλων" : "Επιλογή όλων"}
      >
        {allSelected ? <Check className="h-3 w-3 text-[var(--text-badge-on-gold)]" aria-hidden /> : null}
      </button>
      <span className="text-xs text-muted-foreground">Επιλογή όλων ({count})</span>
    </div>
  );
}

function BulkActionBar({
  count,
  onEdit,
  onDelete,
  onClear,
  deleting,
}: {
  count: number;
  onEdit: () => void;
  onDelete: () => void;
  onClear: () => void;
  deleting: boolean;
}) {
  if (count <= 0) return null;
  return (
    <div className="sticky top-0 z-10 mb-3 flex items-center gap-3 rounded-xl border border-[color-mix(in_srgb,var(--accent-gold)_35%,var(--border))] bg-[color-mix(in_srgb,var(--accent-gold)_10%,var(--bg-card))] px-4 py-3">
      <div className="flex flex-1 items-center gap-2">
        <div className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent-gold)]">
          <span className="text-[10px] font-bold text-[var(--text-badge-on-gold)]">{count}</span>
        </div>
        <span className="text-sm font-medium text-foreground">{count} επαφές επιλεγμένες</span>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onEdit}
          className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium"
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden />
          Επεξεργασία
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={deleting}
          className="flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-sm font-medium text-red-600 disabled:opacity-50 dark:text-red-400"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
          {deleting ? "…" : "Διαγραφή"}
        </button>
        <button type="button" onClick={onClear} className="rounded-lg border border-border px-3 py-1.5" aria-label="Καθαρισμός">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

const DupContactPick = memo(function DupContactPick({
  c,
  selected,
  onToggle,
}: {
  c: C;
  selected: boolean;
  onToggle: (id: string) => void;
}) {
  const display = useOptionalListDisplayPrefs()?.prefs ?? DEFAULT_LIST_DISPLAY_PREFS;
  return (
    <div
      className={cn(
        "crm-list-row !items-start rounded-lg border px-3",
        selected
          ? "border-[var(--accent-gold)] bg-[color-mix(in_srgb,var(--accent-gold)_8%,transparent)]"
          : "border-[var(--border)] bg-[var(--bg-card)]/50",
      )}
    >
      <CheckboxMark checked={selected} onToggle={() => onToggle(c.id)} />
      <div className="min-w-0 flex-1">
        <Link
          href={`/contacts/${c.id}`}
          className="crm-list-title font-semibold text-[#E8C96B] underline-offset-2 hover:underline"
        >
          {c.first_name} {c.last_name}
        </Link>
        {display.showPhone ? <p className="crm-list-meta mt-1 font-mono">{c.phone ?? "—"}</p> : null}
        {c.landline ? <p className="crm-list-meta font-mono">Σταθερό: {c.landline}</p> : null}
        {c.phone2 ? <p className="crm-list-meta font-mono">Τηλ2: {c.phone2}</p> : null}
        <p className="crm-list-meta">Περιοχή: {c.area ?? "—"}</p>
        {display.showMunicipality ? <p className="crm-list-meta">Δήμος: {c.municipality ?? "—"}</p> : null}
      </div>
      <Link
        href={`/contacts/${c.id}`}
        className="shrink-0 rounded-lg p-1.5 text-muted-foreground hover:text-[var(--accent-gold)]"
        aria-label="Άνοιγμα επαφής"
      >
        <ExternalLink className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
});
