import { createDefaultPrintOptions, mergePrintOptions } from "@/lib/print/options";
import type { PrintEntityType, PrintOptions, PrintPreset } from "@/lib/print/types";

export const PRINT_PRESETS_STORAGE_KEY = "crm-print-presets-v1";

function contactPreset(
  id: string,
  name: string,
  patch: Partial<PrintOptions>,
): PrintPreset {
  return {
    id,
    name,
    builtin: true,
    entityType: "contacts",
    options: patch,
  };
}

/** Built-in Greek-labelled presets for contacts (also reused for groups). */
export const BUILTIN_CONTACT_PRESETS: PrintPreset[] = [
  contactPreset("phonebook", "Τηλεφωνικός κατάλογος", {
    columns: [
      { id: "last_name", enabled: true },
      { id: "first_name", enabled: true },
      { id: "phone", enabled: true },
      { id: "father_name", enabled: false },
      { id: "municipality", enabled: false },
      { id: "groups", enabled: false },
      { id: "phone2", enabled: false },
      { id: "area", enabled: false },
      { id: "political_stance", enabled: false },
      { id: "call_status", enabled: false },
      { id: "row_number", enabled: false },
      { id: "notes", enabled: false },
      { id: "note_blank", enabled: false },
      { id: "checkbox_blank", enabled: false },
    ],
    pageColumns: 3,
    fontSizePx: 9,
    density: "ultra",
    singleLine: true,
    orientation: "portrait",
    margins: "narrow",
    groupsMax: 1,
  }),
  contactPreset("full", "Πλήρης λίστα", {
    columns: [
      { id: "last_name", enabled: true },
      { id: "first_name", enabled: true },
      { id: "father_name", enabled: true },
      { id: "phone", enabled: true },
      { id: "phone2", enabled: true },
      { id: "municipality", enabled: true },
      { id: "area", enabled: true },
      { id: "groups", enabled: true },
      { id: "political_stance", enabled: true },
      { id: "call_status", enabled: true },
      { id: "row_number", enabled: false },
      { id: "notes", enabled: false },
      { id: "note_blank", enabled: false },
      { id: "checkbox_blank", enabled: false },
    ],
    orientation: "landscape",
    pageColumns: 1,
    fontSizePx: 9,
    density: "compact",
    groupsMax: 2,
    singleLine: true,
    margins: "narrow",
  }),
  contactPreset("calls", "Λίστα για κλήσεις", {
    columns: [
      { id: "row_number", enabled: true },
      { id: "last_name", enabled: true },
      { id: "first_name", enabled: true },
      { id: "phone", enabled: true },
      { id: "checkbox_blank", enabled: true },
      { id: "note_blank", enabled: true },
      { id: "father_name", enabled: false },
      { id: "municipality", enabled: false },
      { id: "groups", enabled: false },
      { id: "phone2", enabled: false },
      { id: "area", enabled: false },
      { id: "political_stance", enabled: false },
      { id: "call_status", enabled: false },
      { id: "notes", enabled: false },
    ],
    orientation: "landscape",
    pageColumns: 1,
    fontSizePx: 10,
    density: "normal",
    singleLine: true,
    margins: "narrow",
  }),
  contactPreset("minimal", "Ελάχιστο", {
    columns: [
      { id: "last_name", enabled: true },
      { id: "first_name", enabled: true },
      { id: "phone", enabled: true },
      { id: "father_name", enabled: false },
      { id: "municipality", enabled: false },
      { id: "groups", enabled: false },
      { id: "phone2", enabled: false },
      { id: "area", enabled: false },
      { id: "political_stance", enabled: false },
      { id: "call_status", enabled: false },
      { id: "row_number", enabled: false },
      { id: "notes", enabled: false },
      { id: "note_blank", enabled: false },
      { id: "checkbox_blank", enabled: false },
    ],
    pageColumns: 2,
    fontSizePx: 10,
    density: "ultra",
    orientation: "portrait",
    margins: "narrow",
  }),
];

export function builtinPresetsFor(entity: PrintEntityType): PrintPreset[] {
  if (entity === "contacts" || entity === "groups") return BUILTIN_CONTACT_PRESETS;
  if (entity === "campaigns") {
    return [
      {
        id: "campaign-calls",
        name: "Λίστα για κλήσεις",
        builtin: true,
        entityType: "campaigns",
        options: {
          columns: [
            { id: "row_number", enabled: true },
            { id: "last_name", enabled: true },
            { id: "first_name", enabled: true },
            { id: "phone", enabled: true },
            { id: "checkbox_blank", enabled: true },
            { id: "note_blank", enabled: true },
          ],
          density: "normal",
          fontSizePx: 10,
          orientation: "landscape",
          margins: "narrow",
          singleLine: true,
        },
      },
      {
        id: "campaign-minimal",
        name: "Ελάχιστο",
        builtin: true,
        entityType: "campaigns",
        options: {
          columns: [
            { id: "last_name", enabled: true },
            { id: "first_name", enabled: true },
            { id: "phone", enabled: true },
          ],
          pageColumns: 2,
          density: "ultra",
          fontSizePx: 10,
          orientation: "portrait",
          margins: "narrow",
          singleLine: true,
        },
      },
    ];
  }
  return [
    {
      id: "requests-default",
      name: "Πλήρης λίστα",
      builtin: true,
      entityType: "requests",
      options: {
        columns: [
          { id: "request_code", enabled: true },
          { id: "contact_name", enabled: true },
          { id: "category", enabled: true },
          { id: "status", enabled: true },
          { id: "assignee", enabled: true },
          { id: "created_at", enabled: true },
        ],
        orientation: "landscape",
        density: "compact",
      },
    },
  ];
}

export type StoredPrintPrefs = {
  lastOptions?: Partial<Record<PrintEntityType, Partial<PrintOptions>>>;
  customPresets?: PrintPreset[];
};

export function parseStoredPrintPrefs(raw: unknown): StoredPrintPrefs {
  if (!raw || typeof raw !== "object") return {};
  const o = raw as Record<string, unknown>;
  const customPresets = Array.isArray(o.customPresets)
    ? (o.customPresets as PrintPreset[]).filter(
        (p) => p && typeof p.id === "string" && typeof p.name === "string",
      )
    : [];
  const lastOptions =
    o.lastOptions && typeof o.lastOptions === "object"
      ? (o.lastOptions as StoredPrintPrefs["lastOptions"])
      : undefined;
  return { lastOptions, customPresets };
}

export function readPrintPrefsFromStorage(): StoredPrintPrefs {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(PRINT_PRESETS_STORAGE_KEY);
    if (!raw) return {};
    return parseStoredPrintPrefs(JSON.parse(raw) as unknown);
  } catch {
    return {};
  }
}

export function writePrintPrefsToStorage(prefs: StoredPrintPrefs): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PRINT_PRESETS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

export function applyPresetToOptions(
  entity: PrintEntityType,
  current: PrintOptions,
  preset: PrintPreset,
): PrintOptions {
  return mergePrintOptions(current, preset.options);
}

export function optionsFromStoredLast(
  entity: PrintEntityType,
  stored: StoredPrintPrefs,
): PrintOptions {
  const base = createDefaultPrintOptions(entity);
  const patch = stored.lastOptions?.[entity];
  return mergePrintOptions(base, patch);
}

export function saveLastOptions(
  entity: PrintEntityType,
  options: PrintOptions,
  stored: StoredPrintPrefs,
): StoredPrintPrefs {
  return {
    ...stored,
    lastOptions: {
      ...(stored.lastOptions ?? {}),
      [entity]: options,
    },
  };
}

export function saveCustomPreset(
  stored: StoredPrintPrefs,
  preset: PrintPreset,
): StoredPrintPrefs {
  const list = [...(stored.customPresets ?? []).filter((p) => p.id !== preset.id), preset];
  return { ...stored, customPresets: list };
}