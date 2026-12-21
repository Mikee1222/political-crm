import { columnsForEntity, defaultColumnIds } from "@/lib/print/columns";
import type {
  PrintColumnState,
  PrintDensity,
  PrintEntityType,
  PrintFontFamily,
  PrintGridLines,
  PrintGroupBy,
  PrintGroupsMax,
  PrintMargins,
  PrintOptions,
  PrintOrientation,
  PrintPageColumns,
  PrintPageEstimate,
  PrintPageSize,
  PrintRangeMode,
  PrintRowsPerPage,
  PrintSortKey,
} from "@/lib/print/types";

const DENSITIES: readonly PrintDensity[] = ["ultra", "compact", "normal", "comfortable"];
const GRIDS: readonly PrintGridLines[] = ["full", "horizontal", "none"];
const FONTS: readonly PrintFontFamily[] = ["arial", "georgia", "times", "monospace"];
const PAGES: readonly PrintPageSize[] = ["A4", "A3", "Letter"];
const ORIENT: readonly PrintOrientation[] = ["landscape", "portrait"];
const MARGINS: readonly PrintMargins[] = ["narrow", "normal", "wide"];
const PAGE_COLS: readonly PrintPageColumns[] = [1, 2, 3];
const ROWS_PP: readonly (PrintRowsPerPage)[] = ["auto", 25, 40, 60, 80];
const GROUPS_MAX: readonly PrintGroupsMax[] = [1, 2, 3, "all"];
const SORTS: readonly PrintSortKey[] = [
  "last_name_asc",
  "last_name_desc",
  "first_name_asc",
  "municipality_asc",
  "created_at_asc",
  "created_at_desc",
  "request_code_asc",
  "status_asc",
];
const GROUP_BY: readonly PrintGroupBy[] = ["none", "municipality", "group", "last_name_initial"];
const RANGES: readonly PrintRangeMode[] = ["all", "current_page", "first_n", "from_to", "selected"];

function asBool(v: unknown, fb: boolean): boolean {
  return typeof v === "boolean" ? v : fb;
}

function asNum(v: unknown, fb: number, min: number, max: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fb;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function inList<T extends string | number>(v: unknown, list: readonly T[], fb: T): T {
  return (list as readonly (string | number)[]).includes(v as string | number) ? (v as T) : fb;
}

export function defaultTitle(entity: PrintEntityType): string {
  switch (entity) {
    case "requests":
      return "Αποτελέσματα Αναζήτησης Αιτημάτων";
    case "campaigns":
      return "Λίστα Εκστρατείας";
    case "groups":
      return "Μέλη Ομάδας";
    case "contacts":
    default:
      return "Αποτελέσματα Αναζήτησης Επαφών";
  }
}

export function createDefaultPrintOptions(entity: PrintEntityType): PrintOptions {
  const defs = columnsForEntity(entity);
  const enabled = new Set(defaultColumnIds(entity));
  const columns: PrintColumnState[] = defs.map((d) => ({
    id: d.id,
    enabled: enabled.has(d.id),
  }));

  return {
    columns,
    density: "compact",
    rowsPerPage: "auto",
    zebra: true,
    gridLines: "horizontal",
    singleLine: true,
    fontFamily: "arial",
    fontSizePx: 10,
    boldLastName: true,
    boldHeader: true,
    pageSize: "A4",
    orientation: "landscape",
    margins: "narrow",
    pageColumns: 1,
    showPageNumbers: true,
    showFooterDateTime: true,
    title: defaultTitle(entity),
    subtitle: "",
    showFilterSummary: true,
    showTotal: true,
    showDate: true,
    showOfficeName: false,
    sort: entity === "requests" ? "request_code_asc" : "last_name_asc",
    groupBy: "none",
    groupPageBreak: false,
    groupSubtotals: false,
    rangeMode: "all",
    firstN: 100,
    fromRow: 1,
    toRow: 100,
    groupsMax: 2,
  };
}

export function mergePrintOptions(
  base: PrintOptions,
  patch: Partial<PrintOptions> | null | undefined,
): PrintOptions {
  if (!patch) return base;
  const next: PrintOptions = { ...base, ...patch };
  if (patch.columns) {
    const byId = new Map(patch.columns.map((c) => [c.id, c]));
    next.columns = base.columns.map((c) => {
      const p = byId.get(c.id);
      return p ? { id: c.id, enabled: Boolean(p.enabled) } : c;
    });
    // Append any extra columns from patch that aren't in base (order from patch).
    for (const c of patch.columns) {
      if (!next.columns.some((x) => x.id === c.id)) {
        next.columns.push({ id: c.id, enabled: Boolean(c.enabled) });
      }
    }
    // Reorder to match patch order when provided fully.
    if (patch.columns.length >= base.columns.length * 0.5) {
      const order = patch.columns.map((c) => c.id);
      next.columns.sort((a, b) => {
        const ia = order.indexOf(a.id);
        const ib = order.indexOf(b.id);
        if (ia < 0 && ib < 0) return 0;
        if (ia < 0) return 1;
        if (ib < 0) return -1;
        return ia - ib;
      });
    }
  }
  next.density = inList(next.density, DENSITIES, base.density);
  next.gridLines = inList(next.gridLines, GRIDS, base.gridLines);
  next.fontFamily = inList(next.fontFamily, FONTS, base.fontFamily);
  next.pageSize = inList(next.pageSize, PAGES, base.pageSize);
  next.orientation = inList(next.orientation, ORIENT, base.orientation);
  next.margins = inList(next.margins, MARGINS, base.margins);
  next.pageColumns = inList(next.pageColumns, PAGE_COLS, base.pageColumns);
  next.rowsPerPage = inList(next.rowsPerPage, ROWS_PP, base.rowsPerPage);
  next.groupsMax = inList(next.groupsMax, GROUPS_MAX, base.groupsMax);
  next.sort = inList(next.sort, SORTS, base.sort);
  next.groupBy = inList(next.groupBy, GROUP_BY, base.groupBy);
  next.rangeMode = inList(next.rangeMode, RANGES, base.rangeMode);
  next.fontSizePx = asNum(next.fontSizePx, base.fontSizePx, 8, 16);
  next.firstN = asNum(next.firstN, base.firstN, 1, 50_000);
  next.fromRow = asNum(next.fromRow, base.fromRow, 1, 50_000);
  next.toRow = asNum(next.toRow, base.toRow, 1, 50_000);
  next.zebra = asBool(next.zebra, base.zebra);
  next.singleLine = asBool(next.singleLine, base.singleLine);
  next.boldLastName = asBool(next.boldLastName, base.boldLastName);
  next.boldHeader = asBool(next.boldHeader, base.boldHeader);
  next.showPageNumbers = asBool(next.showPageNumbers, base.showPageNumbers);
  next.showFooterDateTime = asBool(next.showFooterDateTime, base.showFooterDateTime);
  next.showFilterSummary = asBool(next.showFilterSummary, base.showFilterSummary);
  next.showTotal = asBool(next.showTotal, base.showTotal);
  next.showDate = asBool(next.showDate, base.showDate);
  next.showOfficeName = asBool(next.showOfficeName, base.showOfficeName);
  next.groupPageBreak = asBool(next.groupPageBreak, base.groupPageBreak);
  next.groupSubtotals = asBool(next.groupSubtotals, base.groupSubtotals);
  next.title = typeof next.title === "string" ? next.title : base.title;
  next.subtitle = typeof next.subtitle === "string" ? next.subtitle : base.subtitle;
  return next;
}

export function parsePrintOptions(raw: unknown, entity: PrintEntityType): PrintOptions {
  const base = createDefaultPrintOptions(entity);
  if (!raw || typeof raw !== "object") return base;
  return mergePrintOptions(base, raw as Partial<PrintOptions>);
}

/** Rough printable rows per page for estimate (accounts for density, font, page cols). */
export function estimatedRowsPerPage(options: PrintOptions): number {
  if (options.rowsPerPage !== "auto") return options.rowsPerPage;

  const densityPad: Record<PrintDensity, number> = {
    ultra: 0.55,
    compact: 0.7,
    normal: 1,
    comfortable: 1.35,
  };
  const marginFactor: Record<PrintMargins, number> = {
    narrow: 1.12,
    normal: 1,
    wide: 0.88,
  };
  const orientBase =
    options.orientation === "landscape"
      ? options.pageSize === "A3"
        ? 55
        : 42
      : options.pageSize === "A3"
        ? 70
        : 52;

  const fontFactor = 10 / Math.max(8, options.fontSizePx);
  const perCol = Math.max(
    8,
    Math.round(orientBase * fontFactor * marginFactor[options.margins] / densityPad[options.density]),
  );
  return perCol * options.pageColumns;
}

export function estimatePrintPages(
  rowCount: number,
  options: PrintOptions,
): PrintPageEstimate {
  const rpp = Math.max(1, estimatedRowsPerPage(options));
  // Group headers / page breaks inflate pages slightly.
  const groupFactor = options.groupBy !== "none" ? (options.groupPageBreak ? 1.15 : 1.05) : 1;
  const estimatedPages = Math.max(1, Math.ceil((rowCount * groupFactor) / rpp));
  return {
    rowCount,
    estimatedPages,
    warnHeavy: estimatedPages > 200,
  };
}

export function enabledColumnIds(options: PrintOptions): string[] {
  return options.columns.filter((c) => c.enabled).map((c) => c.id);
}

export const DENSITY_ROW_PAD: Record<PrintDensity, string> = {
  ultra: "1px 4px",
  compact: "2px 5px",
  normal: "4px 6px",
  comfortable: "7px 8px",
};

export const FONT_CSS: Record<PrintFontFamily, string> = {
  arial: "Arial, Helvetica, sans-serif",
  georgia: "Georgia, 'Times New Roman', serif",
  times: "'Times New Roman', Times, serif",
  monospace: "'Courier New', Courier, monospace",
};

export const MARGIN_CSS: Record<PrintMargins, string> = {
  narrow: "8mm",
  normal: "12mm",
  wide: "18mm",
};