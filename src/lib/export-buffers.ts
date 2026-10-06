import JSZip from "jszip";
import * as XLSX from "xlsx";
import { createServiceClient } from "@/lib/supabase/admin";
import { fetchRowsInBatches } from "@/lib/supabase-batch";

function sheetFromRows(rows: Record<string, unknown>[], sheetName: string): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ note: "empty" }]);
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  return wb;
}

function xlsxBuffer(rows: Record<string, unknown>[], sheetName: string): Buffer {
  const wb = sheetFromRows(rows, sheetName);
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

async function fetchAllTable(table: string, columns = "*"): Promise<Record<string, unknown>[]> {
  const admin = createServiceClient();
  const { rows, error } = await fetchRowsInBatches<Record<string, unknown>>((from, to) =>
    admin.from(table).select(columns).range(from, to),
  );
  if (error) throw new Error(error);
  return rows;
}

export async function buildContactsXlsxBuffer(): Promise<Buffer> {
  const rows = await fetchAllTable("contacts");
  return xlsxBuffer(rows, "Contacts");
}

export async function buildRequestsXlsxBuffer(): Promise<Buffer> {
  const rows = await fetchAllTable("requests");
  return xlsxBuffer(rows, "Requests");
}

export async function buildFullBackupZipBuffer(): Promise<Buffer> {
  const [contacts, requests, notes, groupMembers, groups] = await Promise.all([
    fetchAllTable("contacts"),
    fetchAllTable("requests"),
    fetchAllTable("contact_notes"),
    fetchAllTable("contact_group_members"),
    fetchAllTable("contact_groups"),
  ]);

  const zip = new JSZip();
  zip.file("contacts.xlsx", xlsxBuffer(contacts, "Contacts"));
  zip.file("requests.xlsx", xlsxBuffer(requests, "Requests"));
  zip.file("notes.xlsx", xlsxBuffer(notes, "Notes"));
  zip.file("groups.xlsx", xlsxBuffer(groups, "Groups"));
  zip.file("group_members.xlsx", xlsxBuffer(groupMembers, "GroupMembers"));
  const out = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return out as Buffer;
}
