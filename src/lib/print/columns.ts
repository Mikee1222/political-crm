import type { PrintColumnDef, PrintColumnId, PrintEntityType } from "@/lib/print/types";

export const CONTACT_PRINT_COLUMNS: PrintColumnDef[] = [
  { id: "row_number", label: "Α/Α", fields: [] },
  { id: "last_name", label: "Επώνυμο", fields: ["last_name"] },
  { id: "first_name", label: "Όνομα", fields: ["first_name"] },
  { id: "father_name", label: "Πατρώνυμο", fields: ["father_name"] },
  { id: "phone", label: "Τηλέφωνο", fields: ["phone"] },
  { id: "phone2", label: "Τηλέφωνο 2", fields: ["phone2"] },
  { id: "municipality", label: "Δήμος", fields: ["municipality"] },
  { id: "area", label: "Περιοχή", fields: ["area"] },
  { id: "groups", label: "Ομάδες", fields: ["groups"] },
  { id: "political_stance", label: "Πολιτική στάση", fields: ["political_stance"] },
  { id: "call_status", label: "Κατάσταση κλήσης", fields: ["call_status"] },
  { id: "notes", label: "Σημειώσεις", fields: ["notes"] },
  { id: "note_blank", label: "Σημείωση (κενό)", fields: [] },
  { id: "checkbox_blank", label: "☐", fields: [] },
];

export const REQUEST_PRINT_COLUMNS: PrintColumnDef[] = [
  { id: "row_number", label: "Α/Α", fields: [] },
  { id: "request_code", label: "Κωδικός", fields: ["request_code"] },
  { id: "contact_name", label: "Επαφή", fields: ["contact_name"] },
  { id: "category", label: "Κατηγορία", fields: ["category"] },
  { id: "status", label: "Κατάσταση", fields: ["status"] },
  { id: "assignee", label: "Υπεύθυνος", fields: ["assignee"] },
  { id: "created_at", label: "Ημ/νία", fields: ["created_at"] },
  { id: "notes", label: "Τίτλος", fields: ["title"] },
];

export const CAMPAIGN_PRINT_COLUMNS: PrintColumnDef[] = [
  { id: "row_number", label: "Α/Α", fields: [] },
  { id: "last_name", label: "Επώνυμο", fields: ["last_name"] },
  { id: "first_name", label: "Όνομα", fields: ["first_name"] },
  { id: "phone", label: "Τηλέφωνο", fields: ["phone"] },
  { id: "phone2", label: "Τηλέφωνο 2", fields: ["phone2"] },
  { id: "campaign_status", label: "Κατάσταση", fields: ["campaign_status"] },
  { id: "call_count", label: "Κλήσεις", fields: ["call_count"] },
  { id: "municipality", label: "Δήμος", fields: ["municipality"] },
  { id: "note_blank", label: "Σημείωση (κενό)", fields: [] },
  { id: "checkbox_blank", label: "☐", fields: [] },
];

/** Groups reuse contact columns (member lists). */
export const GROUP_PRINT_COLUMNS = CONTACT_PRINT_COLUMNS;

export function columnsForEntity(entity: PrintEntityType): PrintColumnDef[] {
  switch (entity) {
    case "requests":
      return REQUEST_PRINT_COLUMNS;
    case "campaigns":
      return CAMPAIGN_PRINT_COLUMNS;
    case "groups":
      return GROUP_PRINT_COLUMNS;
    case "contacts":
    default:
      return CONTACT_PRINT_COLUMNS;
  }
}

export const DEFAULT_CONTACT_COLUMN_IDS: PrintColumnId[] = [
  "last_name",
  "first_name",
  "father_name",
  "phone",
  "municipality",
];

export const DEFAULT_REQUEST_COLUMN_IDS: PrintColumnId[] = [
  "request_code",
  "contact_name",
  "category",
  "status",
  "assignee",
  "created_at",
];

export const DEFAULT_CAMPAIGN_COLUMN_IDS: PrintColumnId[] = [
  "last_name",
  "first_name",
  "phone",
  "campaign_status",
  "call_count",
];

export function defaultColumnIds(entity: PrintEntityType): PrintColumnId[] {
  switch (entity) {
    case "requests":
      return DEFAULT_REQUEST_COLUMN_IDS;
    case "campaigns":
      return DEFAULT_CAMPAIGN_COLUMN_IDS;
    case "groups":
    case "contacts":
    default:
      return DEFAULT_CONTACT_COLUMN_IDS;
  }
}

/** Map enabled print columns → API `fields=` list (unique, no blank/row cols). */
export function apiFieldsFromColumns(
  enabledIds: PrintColumnId[],
  defs: PrintColumnDef[],
): string[] {
  const byId = new Map(defs.map((d) => [d.id, d]));
  const out = new Set<string>();
  for (const id of enabledIds) {
    const def = byId.get(id);
    if (!def) continue;
    for (const f of def.fields) out.add(f);
  }
  // Always include id for stable keys.
  out.add("id");
  return [...out];
}