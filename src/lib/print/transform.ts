import { callStatusLabel } from "@/lib/luxury-styles";
import type {
  PrintColumnDef,
  PrintColumnId,
  PrintGroupBy,
  PrintGroupsMax,
  PrintOptions,
  PrintRangeMode,
  PrintRow,
  PrintSortKey,
} from "@/lib/print/types";

const collator = new Intl.Collator("el", { sensitivity: "base", numeric: true });

function str(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return "";
}

function groupsList(row: PrintRow): string[] {
  const g = row.groups;
  if (Array.isArray(g)) return g.map((x) => str(x).trim()).filter(Boolean);
  if (typeof g === "string") return g.split(/[,;]/).map((x) => x.trim()).filter(Boolean);
  return [];
}

export function formatGroupsCell(row: PrintRow, max: PrintGroupsMax): string {
  const list = groupsList(row);
  if (!list.length) return "";
  if (max === "all") return list.join(", ");
  const n = typeof max === "number" ? max : 2;
  if (list.length <= n) return list.join(", ");
  return `${list.slice(0, n).join(", ")} +${list.length - n}`;
}

export function cellValue(
  row: PrintRow,
  colId: PrintColumnId,
  options: PrintOptions,
  rowIndex1Based: number,
): string {
  switch (colId) {
    case "row_number":
      return String(rowIndex1Based);
    case "checkbox_blank":
      return "☐";
    case "note_blank":
      return "";
    case "groups":
      return formatGroupsCell(row, options.groupsMax);
    case "call_status":
      return callStatusLabel(str(row.call_status) || null);
    case "campaign_status":
      return str(row.campaign_status);
    case "call_count": {
      const n = row.call_count;
      if (n == null || n === "") return "";
      return String(n);
    }
    case "contact_name":
      return str(row.contact_name) || [str(row.first_name), str(row.last_name)].filter(Boolean).join(" ");
    case "assignee":
      return str(row.assignee) || str(row.assigned_to_name) || str(row.assigned_to);
    case "created_at": {
      const raw = str(row.created_at);
      if (!raw) return "";
      try {
        return new Intl.DateTimeFormat("el-GR", { dateStyle: "short" }).format(new Date(raw));
      } catch {
        return raw;
      }
    }
    case "request_code":
      return str(row.request_code);
    case "notes":
      return str(row.notes) || str(row.title);
    default:
      return str(row[colId]);
  }
}

function sortKeyValue(row: PrintRow, sort: PrintSortKey): string {
  switch (sort) {
    case "last_name_asc":
    case "last_name_desc":
      return str(row.last_name);
    case "first_name_asc":
      return str(row.first_name);
    case "municipality_asc":
      return str(row.municipality);
    case "created_at_asc":
    case "created_at_desc":
      return str(row.created_at);
    case "request_code_asc":
      return str(row.request_code);
    case "status_asc":
      return str(row.status) || str(row.campaign_status) || str(row.call_status);
    default:
      return str(row.last_name);
  }
}

export function sortPrintRows(rows: PrintRow[], sort: PrintSortKey): PrintRow[] {
  const desc = sort === "last_name_desc" || sort === "created_at_desc";
  const copy = [...rows];
  copy.sort((a, b) => {
    const cmp = collator.compare(sortKeyValue(a, sort), sortKeyValue(b, sort));
    if (cmp !== 0) return desc ? -cmp : cmp;
    return collator.compare(str(a.last_name) + str(a.first_name), str(b.last_name) + str(b.first_name));
  });
  return copy;
}

export function groupKeyForRow(row: PrintRow, groupBy: PrintGroupBy): string {
  switch (groupBy) {
    case "municipality":
      return str(row.municipality).trim() || "Χωρίς δήμο";
    case "group": {
      const g = groupsList(row);
      return g[0] || "Χωρίς ομάδα";
    }
    case "last_name_initial": {
      const ln = str(row.last_name).trim();
      return ln ? ln.charAt(0).toLocaleUpperCase("el") : "#";
    }
    case "none":
    default:
      return "";
  }
}

export type PrintGroupBucket = {
  key: string;
  rows: PrintRow[];
};

export function groupPrintRows(rows: PrintRow[], groupBy: PrintGroupBy): PrintGroupBucket[] {
  if (groupBy === "none") return [{ key: "", rows }];
  const map = new Map<string, PrintRow[]>();
  for (const row of rows) {
    const key = groupKeyForRow(row, groupBy);
    const list = map.get(key) ?? [];
    list.push(row);
    map.set(key, list);
  }
  const keys = [...map.keys()].sort((a, b) => collator.compare(a, b));
  return keys.map((key) => ({ key, rows: map.get(key) ?? [] }));
}

export function applyPrintRange(
  rows: PrintRow[],
  mode: PrintRangeMode,
  opts: { firstN: number; fromRow: number; toRow: number; selectedIds?: Set<string> },
): PrintRow[] {
  switch (mode) {
    case "current_page":
      return rows;
    case "first_n":
      return rows.slice(0, Math.max(0, opts.firstN));
    case "from_to": {
      const from = Math.max(1, opts.fromRow);
      const to = Math.max(from, opts.toRow);
      return rows.slice(from - 1, to);
    }
    case "selected": {
      if (!opts.selectedIds?.size) return [];
      return rows.filter((r) => r.id != null && opts.selectedIds!.has(String(r.id)));
    }
    case "all":
    default:
      return rows;
  }
}

export function activeColumns(
  options: PrintOptions,
  defs: PrintColumnDef[],
): PrintColumnDef[] {
  const byId = new Map(defs.map((d) => [d.id, d]));
  const out: PrintColumnDef[] = [];
  for (const c of options.columns) {
    if (!c.enabled) continue;
    const def = byId.get(c.id);
    if (def) out.push(def);
  }
  return out;
}

export function preparePrintRows(
  rows: PrintRow[],
  options: PrintOptions,
  opts?: { selectedIds?: Set<string>; skipRange?: boolean },
): PrintGroupBucket[] {
  let working = opts?.skipRange
    ? rows
    : applyPrintRange(rows, options.rangeMode, {
        firstN: options.firstN,
        fromRow: options.fromRow,
        toRow: options.toRow,
        selectedIds: opts?.selectedIds,
      });
  working = sortPrintRows(working, options.sort);
  return groupPrintRows(working, options.groupBy);
}