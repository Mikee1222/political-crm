"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Printer,
  RotateCcw,
  Save,
  Wand2,
  X,
} from "lucide-react";
import { CenteredModal } from "@/components/ui/centered-modal";
import { buildPreviewTableHtml } from "@/lib/print/build-print-html";
import { autoFixPrintOverflow } from "@/lib/print/column-widths";
import { apiFieldsFromColumns, columnsForEntity } from "@/lib/print/columns";
import { executePrint } from "@/lib/print/execute-print";
import {
  createDefaultPrintOptions,
  estimatePrintPages,
  mergePrintOptions,
} from "@/lib/print/options";
import {
  applyPresetToOptions,
  builtinPresetsFor,
  optionsFromStoredLast,
  parseStoredPrintPrefs,
  readPrintPrefsFromStorage,
  saveCustomPreset,
  saveLastOptions,
  writePrintPrefsToStorage,
  type StoredPrintPrefs,
} from "@/lib/print/presets";
import type {
  PrintColumnId,
  PrintEntityType,
  PrintOptions,
  PrintPreset,
  PrintRow,
} from "@/lib/print/types";
import { lux } from "@/lib/luxury-styles";
import { cn } from "@/lib/utils";

export type PrintOptionsDialogProps = {
  open: boolean;
  onClose: () => void;
  entityType: PrintEntityType;
  /** Sample rows for live preview (e.g. current page). */
  sampleRows: PrintRow[];
  /** Total matching results (for estimate + loading text). */
  totalCount: number;
  /** Current page size for range "current_page" estimate. */
  currentPageCount?: number;
  filterSummary?: string;
  officeName?: string;
  selectedIds?: string[];
  /** Load full dataset for print given final options. */
  fetchRows: (options: PrintOptions) => Promise<PrintRow[]>;
  onToast?: (message: string, type?: "success" | "error") => void;
};

function Section({
  title,
  children,
  defaultOpen = true,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]/40">
      <button
        type="button"
        className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-gold)]">
          {title}
        </span>
        {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
      </button>
      {open ? <div className="space-y-3 border-t border-[var(--border)] px-3 py-3">{children}</div> : null}
    </section>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <span className={cn(lux.label, "!mb-1")}>{children}</span>;
}

export function PrintOptionsDialog({
  open,
  onClose,
  entityType,
  sampleRows,
  totalCount,
  currentPageCount,
  filterSummary,
  officeName,
  selectedIds,
  fetchRows,
  onToast,
}: PrintOptionsDialogProps) {
  const columnDefs = useMemo(() => columnsForEntity(entityType), [entityType]);
  const [options, setOptions] = useState<PrintOptions>(() => createDefaultPrintOptions(entityType));
  const [stored, setStored] = useState<StoredPrintPrefs>({});
  const [previewOpen, setPreviewOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [dragId, setDragId] = useState<PrintColumnId | null>(null);
  const [previewScale, setPreviewScale] = useState(1);
  const previewFrameRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const local = readPrintPrefsFromStorage();
    setStored(local);
    setOptions(optionsFromStoredLast(entityType, local));
    setSaveName("");
    setBusy(false);
  }, [open, entityType]);

  const persist = useCallback(
    (next: StoredPrintPrefs) => {
      setStored(next);
      writePrintPrefsToStorage(next);
      void fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ui_prefs: { print: next } }),
      }).catch(() => {
        /* local already saved */
      });
    },
    [],
  );

  // Hydrate from profile once when dialog opens.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/profile");
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { profile?: { ui_prefs?: { print?: unknown } } };
        const remote = parseStoredPrintPrefs(data.profile?.ui_prefs?.print);
        if (cancelled) return;
        if (remote.customPresets?.length || remote.lastOptions) {
          const merged: StoredPrintPrefs = {
            lastOptions: { ...(stored.lastOptions ?? {}), ...(remote.lastOptions ?? {}) },
            customPresets: [
              ...(remote.customPresets ?? []),
              ...(stored.customPresets ?? []).filter(
                (p) => !(remote.customPresets ?? []).some((r) => r.id === p.id),
              ),
            ],
          };
          writePrintPrefsToStorage(merged);
          setStored(merged);
          setOptions(optionsFromStoredLast(entityType, merged));
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
    // intentionally only on open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, entityType]);

  const patch = useCallback((partial: Partial<PrintOptions>) => {
    setOptions((prev) => mergePrintOptions(prev, partial));
  }, []);

  const estimateCount = useMemo(() => {
    switch (options.rangeMode) {
      case "current_page":
        return currentPageCount ?? sampleRows.length;
      case "first_n":
        return Math.min(totalCount, options.firstN);
      case "from_to":
        return Math.max(0, Math.min(totalCount, options.toRow) - Math.max(1, options.fromRow) + 1);
      case "selected":
        return selectedIds?.length ?? 0;
      case "all":
      default:
        return totalCount;
    }
  }, [options, totalCount, currentPageCount, sampleRows.length, selectedIds]);

  const estimate = useMemo(
    () => estimatePrintPages(estimateCount, options),
    [estimateCount, options],
  );

  const preview = useMemo(
    () => buildPreviewTableHtml(sampleRows, options, columnDefs, 10),
    [sampleRows, options, columnDefs],
  );

  useEffect(() => {
    const el = previewFrameRef.current;
    if (!el) return;
    const update = () => {
      const avail = Math.max(80, el.clientWidth - 12);
      const sheetPx = (preview.sheetWidthMm / 25.4) * 96;
      setPreviewScale(sheetPx > 0 ? Math.min(1, avail / sheetPx) : 1);
    };
    update();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [preview.sheetWidthMm, preview.html, previewOpen]);

  const presets = useMemo(() => {
    const builtin = builtinPresetsFor(entityType);
    const custom = (stored.customPresets ?? []).filter((p) => p.entityType === entityType);
    return [...builtin, ...custom];
  }, [entityType, stored.customPresets]);

  const toggleColumn = (id: PrintColumnId) => {
    setOptions((prev) => ({
      ...prev,
      columns: prev.columns.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c)),
    }));
  };

  const moveColumn = (fromId: PrintColumnId, toId: PrintColumnId) => {
    if (fromId === toId) return;
    setOptions((prev) => {
      const cols = [...prev.columns];
      const from = cols.findIndex((c) => c.id === fromId);
      const to = cols.findIndex((c) => c.id === toId);
      if (from < 0 || to < 0) return prev;
      const [item] = cols.splice(from, 1);
      if (!item) return prev;
      cols.splice(to, 0, item);
      return { ...prev, columns: cols };
    });
  };

  const applyPreset = (preset: PrintPreset) => {
    setOptions((prev) => applyPresetToOptions(entityType, prev, preset));
  };

  const handleReset = () => {
    setOptions(createDefaultPrintOptions(entityType));
  };

  const handleAutoFixOverflow = () => {
    setOptions((prev) => autoFixPrintOverflow(prev, columnDefs));
  };

  const handleSavePreset = () => {
    const name = saveName.trim();
    if (!name) {
      onToast?.("Δώστε όνομα στο σχέδιο.", "error");
      return;
    }
    const preset: PrintPreset = {
      id: `custom-${Date.now()}`,
      name,
      entityType,
      options,
    };
    const next = saveCustomPreset(stored, preset);
    persist(next);
    setSaveName("");
    onToast?.("Το σχέδιο αποθηκεύτηκε.", "success");
  };

  const handlePrint = async () => {
    const enabled = options.columns.filter((c) => c.enabled);
    if (!enabled.length) {
      onToast?.("Επιλέξτε τουλάχιστον μία στήλη.", "error");
      return;
    }
    setBusy(true);
    const withLast = saveLastOptions(entityType, options, stored);
    persist(withLast);

    const result = await executePrint({
      options,
      columnDefs,
      filterSummary,
      officeName,
      selectedIds: selectedIds?.length ? new Set(selectedIds) : undefined,
      expectedCount: estimateCount,
      fetchRows,
    });
    setBusy(false);
    if (!result.ok) {
      onToast?.(result.error ?? "Αποτυχία εκτύπωσης.", "error");
      return;
    }
    onClose();
  };

  const selectCls = cn(lux.select, "!h-11 !min-h-[44px] !text-base lg:!text-sm");
  const inputCls = cn(lux.input, "!h-11 !min-h-[44px] !text-base lg:!text-sm");

  const settingsPanel = (
    <div className="space-y-3">
      <Section title="Έτοιμα σχέδια" defaultOpen>
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              className={cn(
                lux.btnSecondary,
                "!h-11 !min-h-[44px] !rounded-lg !px-3 !py-0 text-xs font-semibold",
              )}
              onClick={() => applyPreset(p)}
            >
              {p.name}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            className={cn(inputCls, "flex-1")}
            placeholder="Όνομα νέου σχεδίου"
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
          />
          <button
            type="button"
            className={cn(lux.btnSecondary, "!h-11 !min-h-[44px] gap-1.5 !px-3")}
            onClick={handleSavePreset}
          >
            <Save className="h-4 w-4" />
            Αποθήκευση ως σχέδιο
          </button>
          <button
            type="button"
            className={cn(lux.btnSecondary, "!h-11 !min-h-[44px] gap-1.5 !px-3")}
            onClick={handleReset}
          >
            <RotateCcw className="h-4 w-4" />
            Επαναφορά
          </button>
        </div>
      </Section>

      <Section title="Στήλες">
        <ul className="space-y-1">
          {options.columns.map((col) => {
            const def = columnDefs.find((d) => d.id === col.id);
            if (!def) return null;
            return (
              <li
                key={col.id}
                draggable
                onDragStart={() => setDragId(col.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragId) moveColumn(dragId, col.id);
                  setDragId(null);
                }}
                className="flex min-h-[44px] items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-2"
              >
                <GripVertical className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden />
                <label className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-2 text-sm text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--accent-gold)]"
                    checked={col.enabled}
                    onChange={() => toggleColumn(col.id)}
                  />
                  {def.label}
                </label>
              </li>
            );
          })}
        </ul>
        {options.columns.some((c) => c.id === "groups" && c.enabled) ? (
          <div>
            <FieldLabel>Μέγ. ομάδες ανά κελί</FieldLabel>
            <select
              className={selectCls}
              value={String(options.groupsMax)}
              onChange={(e) => {
                const v = e.target.value;
                patch({
                  groupsMax: v === "all" ? "all" : (Number(v) as 1 | 2 | 3),
                });
              }}
            >
              <option value="1">1</option>
              <option value="2">2</option>
              <option value="3">3</option>
              <option value="all">Όλες</option>
            </select>
          </div>
        ) : null}
      </Section>

      <Section title="Γραμμές">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Πυκνότητα</FieldLabel>
            <select
              className={selectCls}
              value={options.density}
              onChange={(e) => patch({ density: e.target.value as PrintOptions["density"] })}
            >
              <option value="ultra">Πολύ συμπαγής</option>
              <option value="compact">Συμπαγής</option>
              <option value="normal">Κανονική</option>
              <option value="comfortable">Άνετη</option>
            </select>
          </div>
          <div>
            <FieldLabel>Γραμμές ανά σελίδα</FieldLabel>
            <select
              className={selectCls}
              value={String(options.rowsPerPage)}
              onChange={(e) => {
                const v = e.target.value;
                patch({
                  rowsPerPage: v === "auto" ? "auto" : (Number(v) as 25 | 40 | 60 | 80),
                });
              }}
            >
              <option value="auto">Αυτόματο</option>
              <option value="25">25</option>
              <option value="40">40</option>
              <option value="60">60</option>
              <option value="80">80</option>
            </select>
          </div>
          <div>
            <FieldLabel>Γραμμές πλέγματος</FieldLabel>
            <select
              className={selectCls}
              value={options.gridLines}
              onChange={(e) => patch({ gridLines: e.target.value as PrintOptions["gridLines"] })}
            >
              <option value="full">Πλήρες</option>
              <option value="horizontal">Μόνο οριζόντιες</option>
              <option value="none">Καμία</option>
            </select>
          </div>
          <div className="flex flex-col justify-end gap-2">
            <label className="flex min-h-[44px] items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--accent-gold)]"
                checked={options.zebra}
                onChange={(e) => patch({ zebra: e.target.checked })}
              />
              Zebra (εναλλασσόμενο φόντο)
            </label>
            <label className="flex min-h-[44px] items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--accent-gold)]"
                checked={options.singleLine}
                onChange={(e) => patch({ singleLine: e.target.checked })}
              />
              Μία γραμμή ανά επαφή (ellipsis)
            </label>
          </div>
        </div>
      </Section>

      <Section title="Γράμματα" defaultOpen={false}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Οικογένεια</FieldLabel>
            <select
              className={selectCls}
              value={options.fontFamily}
              onChange={(e) => patch({ fontFamily: e.target.value as PrintOptions["fontFamily"] })}
            >
              <option value="arial">Arial</option>
              <option value="georgia">Georgia</option>
              <option value="times">Times</option>
              <option value="monospace">Monospace</option>
            </select>
          </div>
          <div>
            <FieldLabel>Μέγεθος ({options.fontSizePx}px)</FieldLabel>
            <input
              type="range"
              min={8}
              max={16}
              value={options.fontSizePx}
              onChange={(e) => patch({ fontSizePx: Number(e.target.value) })}
              className="mt-3 w-full accent-[var(--accent-gold)]"
            />
          </div>
          <label className="flex min-h-[44px] items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[var(--accent-gold)]"
              checked={options.boldLastName}
              onChange={(e) => patch({ boldLastName: e.target.checked })}
            />
            Έντονα επώνυμα
          </label>
          <label className="flex min-h-[44px] items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[var(--accent-gold)]"
              checked={options.boldHeader}
              onChange={(e) => patch({ boldHeader: e.target.checked })}
            />
            Έντονη κεφαλίδα στηλών
          </label>
        </div>
      </Section>

      <Section title="Σελίδα" defaultOpen={false}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Μέγεθος</FieldLabel>
            <select
              className={selectCls}
              value={options.pageSize}
              onChange={(e) => patch({ pageSize: e.target.value as PrintOptions["pageSize"] })}
            >
              <option value="A4">A4</option>
              <option value="A3">A3</option>
              <option value="Letter">Letter</option>
            </select>
          </div>
          <div>
            <FieldLabel>Προσανατολισμός</FieldLabel>
            <select
              className={selectCls}
              value={options.orientation}
              onChange={(e) =>
                patch({ orientation: e.target.value as PrintOptions["orientation"] })
              }
            >
              <option value="landscape">Οριζόντιος</option>
              <option value="portrait">Κατακόρυφος</option>
            </select>
          </div>
          <div>
            <FieldLabel>Περιθώρια</FieldLabel>
            <select
              className={selectCls}
              value={options.margins}
              onChange={(e) => patch({ margins: e.target.value as PrintOptions["margins"] })}
            >
              <option value="narrow">Στενά</option>
              <option value="normal">Κανονικά</option>
              <option value="wide">Πλατιά</option>
            </select>
          </div>
          <div>
            <FieldLabel>Στήλες σελίδας</FieldLabel>
            <select
              className={selectCls}
              value={options.pageColumns}
              onChange={(e) =>
                patch({ pageColumns: Number(e.target.value) as PrintOptions["pageColumns"] })
              }
            >
              <option value={1}>1</option>
              <option value={2}>2</option>
              <option value={3}>3</option>
            </select>
          </div>
          <label className="flex min-h-[44px] items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[var(--accent-gold)]"
              checked={options.showPageNumbers}
              onChange={(e) => patch({ showPageNumbers: e.target.checked })}
            />
            Αρίθμηση «Σελίδα Χ από Υ»
          </label>
          <label className="flex min-h-[44px] items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[var(--accent-gold)]"
              checked={options.showFooterDateTime}
              onChange={(e) => patch({ showFooterDateTime: e.target.checked })}
            />
            Ημ/νία-ώρα στο υποσέλιδο
          </label>
        </div>
      </Section>

      <Section title="Φίλτρα & τίτλος" defaultOpen={false}>
        <div>
          <FieldLabel>Τίτλος</FieldLabel>
          <input
            className={inputCls}
            value={options.title}
            onChange={(e) => patch({ title: e.target.value })}
          />
        </div>
        <div>
          <FieldLabel>Υπότιτλος</FieldLabel>
          <input
            className={inputCls}
            value={options.subtitle}
            onChange={(e) => patch({ subtitle: e.target.value })}
          />
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ["showFilterSummary", "Περίληψη φίλτρων"],
              ["showTotal", "Σύνολο αποτελεσμάτων"],
              ["showDate", "Ημερομηνία"],
              ["showOfficeName", "Όνομα γραφείου"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex min-h-[44px] items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--accent-gold)]"
                checked={options[key]}
                onChange={(e) => patch({ [key]: e.target.checked })}
              />
              {label}
            </label>
          ))}
        </div>
      </Section>

      <Section title="Διάταξη & ομαδοποίηση" defaultOpen={false}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Ταξινόμηση</FieldLabel>
            <select
              className={selectCls}
              value={options.sort}
              onChange={(e) => patch({ sort: e.target.value as PrintOptions["sort"] })}
            >
              <option value="last_name_asc">Επώνυμο Α-Ω</option>
              <option value="last_name_desc">Επώνυμο Ω-Α</option>
              <option value="first_name_asc">Όνομα</option>
              <option value="municipality_asc">Δήμος</option>
              <option value="created_at_asc">Ημ/νία (παλαιά→νέα)</option>
              <option value="created_at_desc">Ημ/νία (νέα→παλαιά)</option>
              {entityType === "requests" ? (
                <>
                  <option value="request_code_asc">Κωδικός</option>
                  <option value="status_asc">Κατάσταση</option>
                </>
              ) : null}
            </select>
          </div>
          <div>
            <FieldLabel>Ομαδοποίηση</FieldLabel>
            <select
              className={selectCls}
              value={options.groupBy}
              onChange={(e) => patch({ groupBy: e.target.value as PrintOptions["groupBy"] })}
            >
              <option value="none">Καμία</option>
              <option value="municipality">Ανά Δήμο</option>
              <option value="group">Ανά Ομάδα</option>
              <option value="last_name_initial">Ανά αρχικό επωνύμου</option>
            </select>
          </div>
          <label className="flex min-h-[44px] items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[var(--accent-gold)]"
              checked={options.groupPageBreak}
              onChange={(e) => patch({ groupPageBreak: e.target.checked })}
              disabled={options.groupBy === "none"}
            />
            Αλλαγή σελίδας ανά ομάδα
          </label>
          <label className="flex min-h-[44px] items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[var(--accent-gold)]"
              checked={options.groupSubtotals}
              onChange={(e) => patch({ groupSubtotals: e.target.checked })}
              disabled={options.groupBy === "none"}
            />
            Υποσύνολο ανά ομάδα
          </label>
        </div>
      </Section>

      <Section title="Εύρος" defaultOpen={false}>
        <div>
          <FieldLabel>Εύρος εκτύπωσης</FieldLabel>
          <select
            className={selectCls}
            value={options.rangeMode}
            onChange={(e) => patch({ rangeMode: e.target.value as PrintOptions["rangeMode"] })}
          >
            <option value="all">Όλα τα αποτελέσματα</option>
            <option value="current_page">Μόνο η τρέχουσα σελίδα</option>
            <option value="first_n">Πρώτες Ν γραμμές</option>
            <option value="from_to">Από γραμμή Χ έως Υ</option>
            {selectedIds && selectedIds.length > 0 ? (
              <option value="selected">Μόνο επιλεγμένες ({selectedIds.length})</option>
            ) : null}
          </select>
        </div>
        {options.rangeMode === "first_n" ? (
          <div>
            <FieldLabel>Ν</FieldLabel>
            <input
              type="number"
              min={1}
              className={inputCls}
              value={options.firstN}
              onChange={(e) => patch({ firstN: Number(e.target.value) || 1 })}
            />
          </div>
        ) : null}
        {options.rangeMode === "from_to" ? (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <FieldLabel>Από</FieldLabel>
              <input
                type="number"
                min={1}
                className={inputCls}
                value={options.fromRow}
                onChange={(e) => patch({ fromRow: Number(e.target.value) || 1 })}
              />
            </div>
            <div>
              <FieldLabel>Έως</FieldLabel>
              <input
                type="number"
                min={1}
                className={inputCls}
                value={options.toRow}
                onChange={(e) => patch({ toRow: Number(e.target.value) || 1 })}
              />
            </div>
          </div>
        ) : null}
      </Section>

      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 py-3 text-sm text-[var(--text-body)]">
        <p>
          Σύνολο:{" "}
          <strong className="text-[var(--text-primary)]">
            {estimate.rowCount.toLocaleString("el-GR")}
          </strong>{" "}
          · Εκτιμώμενες σελίδες:{" "}
          <strong className="text-[var(--text-primary)]">~{estimate.estimatedPages}</strong>
        </p>
        {preview.overflows ? (
          <div className="mt-2 space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2">
            <p className="flex items-start gap-2 text-xs text-amber-700 [data-theme='dark']:text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              Οι στήλες δεν χωράνε. Δοκιμάστε Οριζόντια σελίδα, λιγότερες στήλες ή μικρότερα
              γράμματα.
            </p>
            <button
              type="button"
              className={cn(
                lux.btnSecondary,
                "!h-11 !min-h-[44px] w-full gap-1.5 !px-3 text-xs font-semibold",
              )}
              onClick={handleAutoFixOverflow}
            >
              <Wand2 className="h-4 w-4" />
              Διόρθωσέ το αυτόματα
            </button>
          </div>
        ) : null}
        {estimate.warnHeavy ? (
          <p className="mt-2 flex items-start gap-2 text-xs text-amber-600 [data-theme='dark']:text-amber-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            Πολλές σελίδες. Δοκιμάστε λιγότερες στήλες, μικρότερα γράμματα, 2–3 στήλες σελίδας, ή
            εξαγωγή Excel.
          </p>
        ) : null}
      </div>
    </div>
  );

  const previewPanel = (
    <div className="flex h-full min-h-0 flex-col rounded-xl border border-[var(--border)] bg-slate-100 text-black shadow-inner">
      <button
        type="button"
        className="flex min-h-[44px] items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-slate-600 lg:cursor-default"
        onClick={() => setPreviewOpen((v) => !v)}
      >
        Προεπισκόπηση 1ης σελίδας
        <span className="lg:hidden">
          {previewOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>
      <div
        ref={previewFrameRef}
        className={cn(
          "min-h-0 flex-1 overflow-hidden p-3",
          !previewOpen && "hidden lg:block",
        )}
      >
        <div
          style={{
            height: `calc(${preview.sheetHeightMm}mm * ${previewScale})`,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              transform: `scale(${previewScale})`,
              transformOrigin: "top left",
              width: `${preview.sheetWidthMm}mm`,
            }}
            dangerouslySetInnerHTML={{ __html: preview.html }}
          />
        </div>
      </div>
    </div>
  );

  return (
    <CenteredModal
      open={open}
      onClose={onClose}
      title={
        <span className="inline-flex items-center gap-2">
          <Printer className="h-5 w-5 text-[var(--accent-gold)]" aria-hidden />
          Ρυθμίσεις εκτύπωσης
        </span>
      }
      sheetOnMobile
      className="w-[min(1100px,calc(100vw-1.5rem))] sm:max-w-[1100px]"
      bodyClassName="!p-0"
      closeOnBackdrop={!busy}
      footer={
        <>
          <button
            type="button"
            className={cn(lux.btnSecondary, "w-full sm:w-auto")}
            onClick={onClose}
            disabled={busy}
          >
            <X className="h-4 w-4" />
            Άκυρο
          </button>
          <button
            type="button"
            className={cn(lux.btnPrimary, "w-full sm:w-auto")}
            onClick={() => void handlePrint()}
            disabled={busy || estimateCount <= 0}
          >
            <Printer className="h-4 w-4" />
            {busy ? "Προετοιμασία…" : "Εκτύπωση"}
          </button>
        </>
      }
    >
      <div className="grid min-h-0 gap-0 lg:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)]">
        <div className="max-h-[min(58dvh,560px)] space-y-0 overflow-y-auto p-4 sm:p-5 lg:max-h-[min(70dvh,640px)]">
          {settingsPanel}
        </div>
        <div className="border-t border-[var(--border)] p-3 lg:border-l lg:border-t-0 lg:p-4">
          <div className="h-[min(220px,40dvh)] lg:h-full lg:min-h-[420px]">{previewPanel}</div>
        </div>
      </div>
    </CenteredModal>
  );
}

/** Helper for contacts export `fields=` from options. */
export function contactPrintApiFields(options: PrintOptions): string[] {
  const defs = columnsForEntity("contacts");
  const enabled = options.columns.filter((c) => c.enabled).map((c) => c.id);
  return apiFieldsFromColumns(enabled, defs);
}