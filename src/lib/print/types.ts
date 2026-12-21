/** Shared print settings — paper only (independent of on-screen list prefs). */

export type PrintEntityType = "contacts" | "requests" | "campaigns" | "groups";

export type PrintDensity = "ultra" | "compact" | "normal" | "comfortable";
export type PrintGridLines = "full" | "horizontal" | "none";
export type PrintFontFamily = "arial" | "georgia" | "times" | "monospace";
export type PrintPageSize = "A4" | "A3" | "Letter";
export type PrintOrientation = "landscape" | "portrait";
export type PrintMargins = "narrow" | "normal" | "wide";
export type PrintPageColumns = 1 | 2 | 3;
export type PrintRowsPerPage = "auto" | 25 | 40 | 60 | 80;
export type PrintGroupsMax = 1 | 2 | 3 | "all";
export type PrintSortKey =
  | "last_name_asc"
  | "last_name_desc"
  | "first_name_asc"
  | "municipality_asc"
  | "created_at_asc"
  | "created_at_desc"
  | "request_code_asc"
  | "status_asc";
export type PrintGroupBy = "none" | "municipality" | "group" | "last_name_initial";
export type PrintRangeMode = "all" | "current_page" | "first_n" | "from_to" | "selected";

export type PrintColumnId =
  | "row_number"
  | "last_name"
  | "first_name"
  | "father_name"
  | "phone"
  | "phone2"
  | "municipality"
  | "area"
  | "groups"
  | "political_stance"
  | "call_status"
  | "notes"
  | "note_blank"
  | "checkbox_blank"
  | "request_code"
  | "contact_name"
  | "category"
  | "status"
  | "assignee"
  | "created_at"
  | "campaign_status"
  | "call_count";

export type PrintColumnDef = {
  id: PrintColumnId;
  label: string;
  /** DB / API field keys needed when this column is enabled. */
  fields: string[];
  defaultWidth?: string;
};

export type PrintColumnState = {
  id: PrintColumnId;
  enabled: boolean;
};

export type PrintOptions = {
  columns: PrintColumnState[];
  density: PrintDensity;
  rowsPerPage: PrintRowsPerPage;
  zebra: boolean;
  gridLines: PrintGridLines;
  singleLine: boolean;
  fontFamily: PrintFontFamily;
  fontSizePx: number;
  boldLastName: boolean;
  boldHeader: boolean;
  pageSize: PrintPageSize;
  orientation: PrintOrientation;
  margins: PrintMargins;
  pageColumns: PrintPageColumns;
  showPageNumbers: boolean;
  showFooterDateTime: boolean;
  title: string;
  subtitle: string;
  showFilterSummary: boolean;
  showTotal: boolean;
  showDate: boolean;
  showOfficeName: boolean;
  sort: PrintSortKey;
  groupBy: PrintGroupBy;
  groupPageBreak: boolean;
  groupSubtotals: boolean;
  rangeMode: PrintRangeMode;
  firstN: number;
  fromRow: number;
  toRow: number;
  groupsMax: PrintGroupsMax;
};

export type PrintPreset = {
  id: string;
  name: string;
  builtin?: boolean;
  entityType: PrintEntityType;
  options: Partial<PrintOptions>;
};

export type PrintRow = Record<string, unknown> & { id?: string };

export type BuildPrintHtmlInput = {
  rows: PrintRow[];
  options: PrintOptions;
  columnDefs: PrintColumnDef[];
  filterSummary?: string;
  officeName?: string;
  entityLabel?: string;
};

export type PrintPageEstimate = {
  rowCount: number;
  estimatedPages: number;
  warnHeavy: boolean;
};