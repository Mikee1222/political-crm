import { cellValue } from "@/lib/print/transform";
import type {
  PrintColumnDef,
  PrintColumnId,
  PrintMargins,
  PrintOptions,
  PrintOrientation,
  PrintPageSize,
  PrintRow,
} from "@/lib/print/types";

/** Character-count min/max per column type (Greek caps ≈ wide). */
export const COLUMN_CHAR_BOUNDS: Record<
  PrintColumnId,
  { min: number; max: number }
> = {
  row_number: { min: 4, max: 5 },
  checkbox_blank: { min: 3, max: 3 },
  last_name: { min: 10, max: 22 },
  first_name: { min: 8, max: 16 },
  father_name: { min: 8, max: 14 },
  phone: { min: 11, max: 13 },
  phone2: { min: 11, max: 13 },
  municipality: { min: 12, max: 24 },
  area: { min: 8, max: 18 },
  groups: { min: 12, max: 40 },
  political_stance: { min: 8, max: 14 },
  call_status: { min: 10, max: 14 },
  notes: { min: 15, max: 40 },
  note_blank: { min: 15, max: 40 },
  request_code: { min: 6, max: 12 },
  contact_name: { min: 12, max: 24 },
  category: { min: 10, max: 18 },
  status: { min: 8, max: 14 },
  assignee: { min: 10, max: 18 },
  created_at: { min: 9, max: 12 },
  campaign_status: { min: 10, max: 16 },
  call_count: { min: 4, max: 8 },
};

/** Drop order when auto-fixing overflow (least important first). */
export const AUTO_HIDE_COLUMN_PRIORITY: PrintColumnId[] = [
  "phone2",
  "area",
  "call_status",
  "political_stance",
  "notes",
  "groups",
  "father_name",
  "campaign_status",
  "call_count",
  "category",
  "assignee",
  "created_at",
];

const PAGE_MM: Record<PrintPageSize, { w: number; h: number }> = {
  A4: { w: 210, h: 297 },
  A3: { w: 297, h: 420 },
  Letter: { w: 215.9, h: 279.4 },
};

const MARGIN_MM: Record<PrintMargins, number> = {
  narrow: 8,
  normal: 12,
  wide: 18,
};

const MM_TO_PX = 96 / 25.4;

export type ColumnWidthResult = {
  /** Percent widths summing to ~100. */
  percents: number[];
  /** Pixel widths at 96dpi for the content area. */
  pxWidths: number[];
  /** Content area width in px (one page column). */
  contentWidthPx: number;
  /** Content area width in mm. */
  contentWidthMm: number;
  /** True when min char widths × charPx exceed available width. */
  overflows: boolean;
  /** Sum of min px required. */
  minRequiredPx: number;
};

export function pageContentSizeMm(
  pageSize: PrintPageSize,
  orientation: PrintOrientation,
  margins: PrintMargins,
): { widthMm: number; heightMm: number } {
  const page = PAGE_MM[pageSize];
  const m = MARGIN_MM[margins];
  const w = orientation === "landscape" ? page.h : page.w;
  const h = orientation === "landscape" ? page.w : page.h;
  return {
    widthMm: Math.max(40, w - 2 * m),
    heightMm: Math.max(40, h - 2 * m),
  };
}

export function pageContentWidthPx(
  pageSize: PrintPageSize,
  orientation: PrintOrientation,
  margins: PrintMargins,
  pageColumns: number,
): { contentWidthPx: number; contentWidthMm: number; sheetWidthMm: number; sheetHeightMm: number } {
  const { widthMm, heightMm } = pageContentSizeMm(pageSize, orientation, margins);
  const gapMm = pageColumns > 1 ? 3 * (pageColumns - 1) : 0;
  const perColMm = (widthMm - gapMm) / Math.max(1, pageColumns);
  return {
    contentWidthPx: perColMm * MM_TO_PX,
    contentWidthMm: perColMm,
    sheetWidthMm: widthMm,
    sheetHeightMm: heightMm,
  };
}

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx] ?? 0;
}

function charPxFactor(fontSizePx: number): number {
  // Greek uppercase ≈ 0.7 × fontSize; mix of cases ≈ 0.62.
  return Math.max(4, fontSizePx * 0.62);
}

function sampleLengths(
  col: PrintColumnDef,
  rows: PrintRow[],
  options: PrintOptions,
): number[] {
  const lengths: number[] = [col.label.length];
  const limit = Math.min(rows.length, 200);
  for (let i = 0; i < limit; i++) {
    const row = rows[i]!;
    const text = cellValue(row, col.id, options, i + 1);
    lengths.push(text.length);
  }
  lengths.sort((a, b) => a - b);
  return lengths;
}

/**
 * Compute percent + px column widths from content (95th percentile lengths),
 * clamped to per-column char min/max, normalized to 100%.
 */
export function computeColumnWidths(
  columns: PrintColumnDef[],
  rows: PrintRow[],
  fontSizePx: number,
  options: PrintOptions,
): ColumnWidthResult {
  const { contentWidthPx, contentWidthMm } = pageContentWidthPx(
    options.pageSize,
    options.orientation,
    options.margins,
    options.pageColumns,
  );
  const factor = charPxFactor(fontSizePx);

  if (!columns.length) {
    return {
      percents: [],
      pxWidths: [],
      contentWidthPx,
      contentWidthMm,
      overflows: false,
      minRequiredPx: 0,
    };
  }

  // Fixed narrow columns as % of table (then re-normalized with content cols).
  const fixedPct: Partial<Record<PrintColumnId, number>> = {
    row_number: 5,
    checkbox_blank: 4,
  };

  const rawChars: number[] = [];
  const minChars: number[] = [];
  for (const col of columns) {
    const bounds = COLUMN_CHAR_BOUNDS[col.id] ?? { min: 8, max: 20 };
    minChars.push(bounds.min);
    if (fixedPct[col.id] != null) {
      rawChars.push(bounds.min);
      continue;
    }
    const lens = sampleLengths(col, rows, options);
    const p95 = percentile(lens, 95);
    const clamped = Math.min(bounds.max, Math.max(bounds.min, p95 || bounds.min));
    // Phone never shrinks below 11 chars.
    if (col.id === "phone" || col.id === "phone2") {
      rawChars.push(Math.max(11, clamped));
    } else {
      rawChars.push(clamped);
    }
  }

  const minRequiredPx = minChars.reduce((s, c) => s + c * factor, 0) + columns.length * 4;
  const overflows = minRequiredPx > contentWidthPx + 1;

  // Convert to weights: fixed cols use target %, others use char estimate.
  const weights = columns.map((col, i) => {
    const fixed = fixedPct[col.id];
    if (fixed != null) return fixed;
    return Math.max(1, (rawChars[i] ?? 8) * factor);
  });

  // If we have fixed % columns, allocate those first then distribute remainder.
  let fixedSum = 0;
  let flexWeight = 0;
  columns.forEach((col, i) => {
    if (fixedPct[col.id] != null) fixedSum += fixedPct[col.id]!;
    else flexWeight += weights[i]!;
  });
  fixedSum = Math.min(fixedSum, 40);

  const percents = columns.map((col, i) => {
    if (fixedPct[col.id] != null) return fixedPct[col.id]!;
    if (flexWeight <= 0) return (100 - fixedSum) / Math.max(1, columns.length);
    return ((100 - fixedSum) * weights[i]!) / flexWeight;
  });

  // Normalize to exactly 100.
  const sum = percents.reduce((a, b) => a + b, 0) || 1;
  const normalized = percents.map((p) => (p / sum) * 100);
  // Fix rounding drift on last column.
  const round = normalized.map((p) => Math.round(p * 10) / 10);
  const roundSum = round.reduce((a, b) => a + b, 0);
  if (round.length) {
    round[round.length - 1] = Math.round((round[round.length - 1]! + (100 - roundSum)) * 10) / 10;
  }

  const pxWidths = round.map((p) => (p / 100) * contentWidthPx);

  return {
    percents: round,
    pxWidths,
    contentWidthPx,
    contentWidthMm,
    overflows,
    minRequiredPx,
  };
}

export function columnsOverflow(
  columns: PrintColumnDef[],
  fontSizePx: number,
  options: PrintOptions,
): boolean {
  const empty = computeColumnWidths(columns, [], fontSizePx, options);
  return empty.overflows;
}

/**
 * Auto-fix: landscape → hide low-priority cols → shrink font to 8px.
 * Returns updated options (does not mutate input).
 */
export function autoFixPrintOverflow(
  options: PrintOptions,
  activeCols: PrintColumnDef[],
): PrintOptions {
  let next: PrintOptions = { ...options, columns: options.columns.map((c) => ({ ...c })) };

  const stillOverflows = () => {
    const enabled = new Set(next.columns.filter((c) => c.enabled).map((c) => c.id));
    const cols = activeCols.filter((c) => enabled.has(c.id));
    return columnsOverflow(cols, next.fontSizePx, next);
  };

  if (next.orientation !== "landscape") {
    next = { ...next, orientation: "landscape" };
  }
  if (!stillOverflows()) return next;

  for (const hideId of AUTO_HIDE_COLUMN_PRIORITY) {
    if (!stillOverflows()) break;
    const col = next.columns.find((c) => c.id === hideId);
    if (col?.enabled) {
      next = {
        ...next,
        columns: next.columns.map((c) =>
          c.id === hideId ? { ...c, enabled: false } : c,
        ),
      };
    }
  }

  while (stillOverflows() && next.fontSizePx > 8) {
    next = { ...next, fontSizePx: next.fontSizePx - 1 };
  }

  return next;
}

export function colgroupHtml(percents: number[]): string {
  if (!percents.length) return "";
  return `<colgroup>${percents
    .map((p) => `<col style="width:${p}%" />`)
    .join("")}</colgroup>`;
}