"use client";

import { Camera, ImagePlus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { clientChunkedImportMapped, IMPORT_CHUNK_SIZE, IMPORT_FETCH_TIMEOUT_MS } from "@/lib/chunked-contact-import";
import { type DuplicateMatch } from "@/lib/import-dedup";
import { fetchWithTimeout } from "@/lib/client-fetch";
import { getElectoralDistrictsCached } from "@/lib/geo-lists-cache";
import type { ElectoralDistrictOption } from "@/lib/electoral-districts";
import { lux } from "@/lib/luxury-styles";
import { HqSelect } from "@/components/ui/hq-select";
import { useFormToast } from "@/contexts/form-toast-context";
import { cleanPhone } from "@/lib/spreadsheet-import";

const STEPS = [
  { id: 1, title: "Φωτογραφίες" },
  { id: 2, title: "Ανάλυση AI" },
  { id: 3, title: "Προεπισκόπηση" },
  { id: 4, title: "Διπλότυπα" },
  { id: 5, title: "Εισαγωγή" },
] as const;

const MAX_PHOTOS = 30;
const MAX_BYTES = 20 * 1024 * 1024;
const PARSE_TIMEOUT_MS = 180_000;
const ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif";
const CATALOG_SOURCE = "Εκλογικός κατάλογος";

type DuplicateMode = "skip" | "update";

type CatalogRow = {
  id: string;
  last_name: string;
  first_name: string;
  father_name: string;
  mother_name: string;
  eea: string;
  phone: string;
  phone2: string;
  landline: string;
  gender: string;
  note: string;
  toponym: string;
  selected: boolean;
};

type PhotoItem = {
  id: string;
  file: File;
  previewUrl: string;
};

type CatalogDuplicate = DuplicateMatch & { contact_code?: string | null };

type MappedCatalogContact = Record<string, unknown>;

const COLS: { key: keyof Omit<CatalogRow, "id" | "selected" | "toponym">; label: string }[] = [
  { key: "last_name", label: "ΕΠΩΝΥΜΟ" },
  { key: "first_name", label: "ΟΝΟΜΑ" },
  { key: "father_name", label: "ΠΑΤΡΩΝΥΜΟ" },
  { key: "mother_name", label: "ΜΗΤΡΩΝΥΜΟ" },
  { key: "eea", label: "ΕΕΑ" },
  { key: "phone", label: "ΤΗΛΕΦΩΝΟ" },
  { key: "phone2", label: "ΤΗΛΕΦΩΝΟ2" },
  { key: "landline", label: "ΣΤΑΘΕΡΟ" },
  { key: "gender", label: "ΦΥΛΟ" },
  { key: "note", label: "ΣΗΜΕΙΩΣΗ" },
];

function StepDots({ current }: { current: number }) {
  return (
    <div className="mb-4 flex flex-wrap justify-center gap-2">
      {STEPS.map((s) => (
        <span
          key={s.id}
          className={`rounded-full px-3 py-1 text-xs font-medium uppercase tracking-wide ${
            s.id === current
              ? "bg-[#C9A84C]/25 text-[#C9A84C] ring-1 ring-[#C9A84C]/50"
              : s.id < current
                ? "text-[#94A3B8] line-through opacity-60"
                : "text-[#6B7F96]"
          }`}
        >
          {s.id}. {s.title}
        </span>
      ))}
    </div>
  );
}

function newId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function isAllowedPhoto(file: File): boolean {
  const t = (file.type || "").toLowerCase();
  const n = file.name.toLowerCase();
  if (["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/jpg"].includes(t)) return true;
  return /\.(jpe?g|png|webp|heic|heif)$/i.test(n);
}

function noteUpper(note: string): string {
  return note.toLocaleUpperCase("el-GR");
}

function rowTone(row: CatalogRow): "red" | "orange" | "green" {
  if (!row.last_name.trim() || !row.first_name.trim()) return "red";
  const n = noteUpper(row.note);
  if (n.includes("ΑΠΕΒΙΩΣΕ") || n.includes("ΜΗ ΕΓΚΥΡΟΣ")) return "orange";
  return "green";
}

function toneClass(tone: "red" | "orange" | "green"): string {
  if (tone === "red") return "bg-red-950/45 [data-theme='light']:bg-red-50";
  if (tone === "orange") return "bg-amber-950/40 [data-theme='light']:bg-amber-50";
  return "bg-emerald-950/25 [data-theme='light']:bg-emerald-50";
}

function mapGender(raw: string): "male" | "female" | null {
  const t = raw.trim().toLocaleUpperCase("el-GR");
  if (t === "Α" || t === "A" || t === "MALE" || t === "ΑΝΔΡΑΣ" || t === "ΑΝΤΡΑΣ") return "male";
  if (t === "Θ" || t === "F" || t === "FEMALE" || t === "ΓΥΝΑΙΚΑ") return "female";
  return null;
}

async function fileToJpegIfBrowserCanDecode(file: File): Promise<File> {
  const heic = /heic|heif/i.test(file.type) || /\.heic$/i.test(file.name);
  if (!heic) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.heic$/i, ".jpg"), { type: "image/jpeg" });
  } catch {
    return file;
  }
}

function mapRowForImport(
  row: CatalogRow,
  electoralDistrict: string,
  userToponym: string,
): MappedCatalogContact {
  const note = row.note.trim();
  const n = noteUpper(note);
  const phone = cleanPhone(row.phone);
  const phone2 = cleanPhone(row.phone2);
  const landline = cleanPhone(row.landline);
  return {
    first_name: row.first_name.trim(),
    last_name: row.last_name.trim(),
    father_name: row.father_name.trim() || null,
    mother_name: row.mother_name.trim() || null,
    eea: row.eea.replace(/\s+/g, "") || null,
    phone: phone || "",
    phone2: phone2 || null,
    landline: landline || null,
    gender: mapGender(row.gender),
    electoral_district: electoralDistrict,
    toponym: row.toponym.trim() || userToponym.trim() || null,
    source: CATALOG_SOURCE,
    no_auto_contact: true,
    import_note: note || null,
    is_dead: n.includes("ΑΠΕΒΙΩΣΕ"),
    needs_confirmation: n.includes("ΜΗ ΕΓΚΥΡΟΣ"),
  };
}

export function CatalogImportWizard() {
  const router = useRouter();
  const { showToast } = useFormToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(1);
  const [districts, setDistricts] = useState<ElectoralDistrictOption[]>([]);
  const [districtId, setDistrictId] = useState("");
  const [toponym, setToponym] = useState("");
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [parseIndex, setParseIndex] = useState(0);
  const [parseTotal, setParseTotal] = useState(0);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [rows, setRows] = useState<CatalogRow[]>([]);
  const [duplicateMode, setDuplicateMode] = useState<DuplicateMode>("update");
  const [duplicates, setDuplicates] = useState<CatalogDuplicate[]>([]);
  const [checkingDupes, setCheckingDupes] = useState(false);
  const [importing, setImporting] = useState(false);
  const [chunkProgress, setChunkProgress] = useState({ done: 0, total: 0 });
  const [result, setResult] = useState<{
    inserted: number;
    updated: number;
    skipped_duplicates: number;
    errors: number;
    errorDetails: { phone: string; message: string }[];
  } | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const selectedDistrict = useMemo(
    () => districts.find((d) => d.id === districtId)?.name ?? "",
    [districts, districtId],
  );

  useEffect(() => {
    let cancelled = false;
    void getElectoralDistrictsCached().then((list) => {
      if (!cancelled) setDistricts(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      for (const p of photos) URL.revokeObjectURL(p.previewUrl);
    };
    // Revoke remaining previews only on unmount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addFiles = useCallback(
    (list: FileList | File[]) => {
      const incoming = Array.from(list);
      setPhotos((prev) => {
        const next = [...prev];
        for (const file of incoming) {
          if (next.length >= MAX_PHOTOS) {
            showToast(`Μέγιστο ${MAX_PHOTOS} φωτογραφίες`, "error");
            break;
          }
          if (!isAllowedPhoto(file)) {
            showToast(`Μη αποδεκτός τύπος: ${file.name}`, "error");
            continue;
          }
          if (file.size > MAX_BYTES) {
            showToast(`${file.name}: πάνω από 20MB`, "error");
            continue;
          }
          next.push({ id: newId(), file, previewUrl: URL.createObjectURL(file) });
        }
        return next;
      });
    },
    [showToast],
  );

  const removePhoto = useCallback((id: string) => {
    setPhotos((prev) => {
      const hit = prev.find((p) => p.id === id);
      if (hit) URL.revokeObjectURL(hit.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  }, []);

  const resetAll = useCallback(() => {
    setPhotos((prev) => {
      for (const p of prev) URL.revokeObjectURL(p.previewUrl);
      return [];
    });
    setStep(1);
    setDistrictId("");
    setToponym("");
    setParseIndex(0);
    setParseTotal(0);
    setParseWarnings([]);
    setRows([]);
    setDuplicateMode("update");
    setDuplicates([]);
    setCheckingDupes(false);
    setImporting(false);
    setChunkProgress({ done: 0, total: 0 });
    setResult(null);
    setErrMsg(null);
  }, []);

  const runParse = useCallback(async () => {
    if (!districtId) {
      const msg = "Επιλέξτε εκλογικό διαμέρισμα.";
      setErrMsg(msg);
      showToast(msg, "error");
      return;
    }
    if (photos.length === 0) {
      const msg = "Προσθέστε τουλάχιστον μία φωτογραφία.";
      setErrMsg(msg);
      showToast(msg, "error");
      return;
    }
    setErrMsg(null);
    setParseWarnings([]);
    setStep(2);
    setParseTotal(photos.length);
    const merged: CatalogRow[] = [];
    const warnings: string[] = [];
    for (let i = 0; i < photos.length; i++) {
      setParseIndex(i + 1);
      try {
        const prepared = await fileToJpegIfBrowserCanDecode(photos[i]!.file);
        const form = new FormData();
        form.append("photos", prepared);
        form.append("electoralDistrict", selectedDistrict);
        if (toponym.trim()) form.append("toponym", toponym.trim());
        const res = await fetchWithTimeout("/api/alexandra/parse-catalog-photos", {
          method: "POST",
          body: form,
          timeoutMs: PARSE_TIMEOUT_MS,
        });
        const j = (await res.json().catch(() => ({}))) as {
          contacts?: Array<Partial<CatalogRow>>;
          photoResults?: { photoIndex: number; count: number; errors: string[] }[];
          error?: string;
        };
        if (!res.ok) {
          warnings.push(`Φωτογραφία ${i + 1}: ${j.error ?? "αποτυχία ανάλυσης"}`);
          continue;
        }
        for (const pr of j.photoResults ?? []) {
          if (pr.errors?.length) warnings.push(`Φωτογραφία ${i + 1}: ${pr.errors.join(" · ")}`);
        }
        for (const c of j.contacts ?? []) {
          merged.push({
            id: newId(),
            last_name: String(c.last_name ?? ""),
            first_name: String(c.first_name ?? ""),
            father_name: String(c.father_name ?? ""),
            mother_name: String(c.mother_name ?? ""),
            eea: String(c.eea ?? ""),
            phone: String(c.phone ?? ""),
            phone2: String(c.phone2 ?? ""),
            landline: String(c.landline ?? ""),
            gender: String(c.gender ?? ""),
            note: String(c.note ?? ""),
            toponym: String(c.toponym ?? ""),
            selected: true,
          });
        }
      } catch {
        warnings.push(`Φωτογραφία ${i + 1}: αποτυχία ανάλυσης`);
      }
    }
    setParseWarnings(warnings);
    setRows(merged);
    if (merged.length === 0) {
      const msg = "Δεν εξήχθη καμία επαφή από τις φωτογραφίες.";
      setErrMsg(msg);
      showToast(msg, "error");
      setStep(1);
      return;
    }
    if (warnings.length) showToast("Ολοκληρώθηκε με προειδοποιήσεις σε ορισμένες φωτογραφίες.", "error");
    setStep(3);
  }, [districtId, photos, selectedDistrict, showToast, toponym]);

  const selectedReady = useMemo(
    () => rows.filter((r) => r.selected && r.first_name.trim() && r.last_name.trim()),
    [rows],
  );

  const mappedRows = useMemo(
    () => selectedReady.map((r) => mapRowForImport(r, selectedDistrict, toponym)),
    [selectedReady, selectedDistrict, toponym],
  );

  const updateCell = useCallback((id: string, key: keyof CatalogRow, value: string | boolean) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [key]: value } : r)));
  }, []);

  const toggleAll = useCallback((on: boolean) => {
    setRows((prev) => prev.map((r) => ({ ...r, selected: on })));
  }, []);

  const removeUnselected = useCallback(() => {
    setRows((prev) => prev.filter((r) => r.selected));
  }, []);

  const checkDuplicates = useCallback(async () => {
    if (mappedRows.length === 0) {
      const msg = "Δεν υπάρχουν έγκυρες επαφές για εισαγωγή.";
      setErrMsg(msg);
      showToast(msg, "error");
      return;
    }
    setCheckingDupes(true);
    setErrMsg(null);
    try {
      const allDups: CatalogDuplicate[] = [];
      for (let i = 0; i < mappedRows.length; i += IMPORT_CHUNK_SIZE) {
        const chunk = mappedRows.slice(i, i + IMPORT_CHUNK_SIZE);
        const res = await fetchWithTimeout("/api/contacts/import-mapped", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contacts: chunk, dry_run: true, duplicate_mode: duplicateMode }),
          timeoutMs: IMPORT_FETCH_TIMEOUT_MS,
        });
        const j = (await res.json().catch(() => ({}))) as { duplicates?: CatalogDuplicate[]; error?: string };
        if (!res.ok) {
          setErrMsg(j.error ?? "Σφάλμα ελέγχου διπλοτύπων");
          return;
        }
        for (const d of j.duplicates ?? []) {
          allDups.push({ ...d, row_index: d.row_index + i });
        }
      }
      setDuplicates(allDups);
      setStep(4);
    } catch {
      setErrMsg("Αποτυχία ελέγχου διπλοτύπων.");
    } finally {
      setCheckingDupes(false);
    }
  }, [mappedRows, duplicateMode, showToast]);

  const runImport = useCallback(async () => {
    if (mappedRows.length === 0) return;
    setErrMsg(null);
    setResult(null);
    setImporting(true);
    setStep(5);
    setChunkProgress({ done: 0, total: 0 });
    try {
      const agg = await clientChunkedImportMapped(
        mappedRows,
        {
          duplicate_mode: duplicateMode,
          skip_duplicates: duplicateMode === "skip",
          update_existing: duplicateMode === "update",
        },
        (done, total) => setChunkProgress({ done, total }),
      );
      setResult({
        inserted: agg.inserted,
        updated: agg.updated,
        skipped_duplicates: agg.skipped_duplicates,
        errors: agg.errors,
        errorDetails: agg.errorDetails,
      });
      const msg = `Ολοκληρώθηκε: ${agg.inserted} νέες, ${agg.updated} ενημερώσεις.`;
      showToast(msg, agg.inserted + agg.updated > 0 ? "success" : "error");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Σφάλμα εισαγωγής";
      setErrMsg(msg);
      showToast(msg, "error");
      setStep(4);
    } finally {
      setImporting(false);
    }
  }, [mappedRows, duplicateMode, showToast]);

  const onDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setDragOver(false);
      if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
    },
    [addFiles],
  );

  const newCount = Math.max(0, mappedRows.length - duplicates.length);
  const existingCount = duplicates.length;
  const progressPct =
    chunkProgress.total > 0 ? Math.round((chunkProgress.done / chunkProgress.total) * 100) : 0;
  const allSelected = rows.length > 0 && rows.every((r) => r.selected);

  return (
    <div className={lux.pageAnimated}>
      <StepDots current={step} />
      {errMsg ? <p className="mb-3 text-sm text-red-300/95">{errMsg}</p> : null}

      {step === 1 && (
        <div className={lux.card + " space-y-4"}>
          <div>
            <label className={lux.label} htmlFor="catalog-district">
              Εκλογικό διαμέρισμα *
            </label>
            <HqSelect
              id="catalog-district"
              className="w-full"
              wrapperClassName="w-full"
              value={districtId}
              onChange={(e) => setDistrictId(e.target.value)}
            >
              <option value="">Επιλέξτε διαμέρισμα</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </HqSelect>
          </div>
          <div>
            <label className={lux.label} htmlFor="catalog-toponym">
              Τοπωνύμιο (προαιρετικό)
            </label>
            <input
              id="catalog-toponym"
              className={lux.input}
              value={toponym}
              onChange={(e) => setToponym(e.target.value)}
              placeholder="π.χ. Αστακός"
            />
          </div>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDrop}
            className={`flex min-h-[160px] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-4 py-8 text-center ${
              dragOver ? "border-[#C9A84C] bg-[#C9A84C]/10" : "border-[var(--border)] bg-[var(--bg-elevated)]/40"
            }`}
          >
            <Camera className="h-8 w-8 text-[#C9A84C]" aria-hidden />
            <p className="text-sm text-[var(--text-subtitle)]">
              Σύρετε φωτογραφίες εδώ ή επιλέξτε αρχεία (JPEG, PNG, WEBP, HEIC). Έως 30 αρχεία, 20MB το καθένα.
            </p>
            <button
              type="button"
              className={lux.btnSecondary + " min-h-[44px]"}
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus className="h-4 w-4" />
              Ανέβασμα φωτογραφιών
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPT}
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>
          {photos.length > 0 && (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
              {photos.map((p) => (
                <li key={p.id} className="relative overflow-hidden rounded-xl border border-[var(--border)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.previewUrl} alt="" className="h-24 w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removePhoto(p.id)}
                    className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-full bg-black/70 text-white"
                    aria-label="Αφαίρεση φωτογραφίας"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-[var(--text-muted)]">{photos.length} / {MAX_PHOTOS} φωτογραφίες</p>
          <button
            type="button"
            disabled={!districtId || photos.length === 0}
            onClick={() => void runParse()}
            className={lux.btnBlue + " w-full min-h-[44px] disabled:opacity-40 sm:w-auto"}
          >
            Επεξεργασία με AI
          </button>
        </div>
      )}

      {step === 2 && (
        <div className={lux.card + " py-10 text-center"}>
          <p className="text-sm text-[var(--text-subtitle)]">
            Αναλύεται φωτογραφία {parseIndex} από {parseTotal}…
          </p>
          <div className="mx-auto mt-4 h-2.5 w-full max-w-sm overflow-hidden rounded-full bg-[#162540]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#003476] to-[#C9A84C] transition-all duration-300"
              style={{ width: `${parseTotal ? Math.round((parseIndex / parseTotal) * 100) : 0}%` }}
            />
          </div>
        </div>
      )}

      {step === 3 && (
        <div className={lux.card + " space-y-3"}>
          {parseWarnings.length > 0 && (
            <ul className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-100">
              {parseWarnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <p className="text-sm text-[var(--text-subtitle)]">
              <strong className="text-[var(--text-primary)]">{selectedReady.length}</strong> επαφές έτοιμες για εισαγωγή
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={lux.btnSecondary + " !py-2 text-sm"} onClick={() => toggleAll(true)}>
                Επιλογή όλων
              </button>
              <button type="button" className={lux.btnSecondary + " !py-2 text-sm"} onClick={() => toggleAll(false)}>
                Αποεπιλογή όλων
              </button>
              <button type="button" className={lux.btnSecondary + " !py-2 text-sm"} onClick={removeUnselected}>
                Αφαίρεση μη επιλεγμένων
              </button>
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
            <table className="w-full min-w-[980px] border-collapse text-left text-sm">
              <thead>
                <tr className={lux.tableHead}>
                  <th className="p-2 pl-3">
                    <input
                      type="checkbox"
                      className="h-5 w-5"
                      checked={allSelected}
                      onChange={(e) => toggleAll(e.target.checked)}
                      aria-label="Επιλογή όλων"
                    />
                  </th>
                  {COLS.map((c) => (
                    <th key={c.key} className="whitespace-nowrap p-2">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const tone = rowTone(row);
                  return (
                    <tr key={row.id} className={`${lux.tableRow} ${toneClass(tone)}`}>
                      <td className="p-2 pl-3">
                        <input
                          type="checkbox"
                          className="h-5 w-5"
                          checked={row.selected}
                          onChange={(e) => updateCell(row.id, "selected", e.target.checked)}
                          aria-label="Επιλογή γραμμής"
                        />
                      </td>
                      {COLS.map((c) => (
                        <td key={c.key} className="p-1">
                          <input
                            className="h-11 min-h-[44px] w-full min-w-[88px] rounded-md border border-transparent bg-transparent px-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent-gold)] focus:outline-none"
                            value={row[c.key]}
                            onChange={(e) => updateCell(row.id, c.key, e.target.value)}
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" onClick={() => setStep(1)} className={lux.btnSecondary + " !py-2 text-sm"}>
              Πίσω
            </button>
            <button
              type="button"
              disabled={checkingDupes || selectedReady.length === 0}
              onClick={() => void checkDuplicates()}
              className={lux.btnBlue + " !py-2 text-sm disabled:opacity-40"}
            >
              {checkingDupes ? "Έλεγχος…" : "Συνέχεια στον έλεγχο διπλοτύπων"}
            </button>
          </div>
        </div>
      )}

      {step === 4 && !importing && (
        <div className={lux.card + " space-y-4"}>
          <p className="text-sm text-[var(--text-body)]">
            Νέες επαφές: <strong className="text-emerald-300">{newCount}</strong> · Υπάρχουσες:{" "}
            <strong className="text-amber-200">{existingCount}</strong>
          </p>
          {duplicates.length > 0 && (
            <ul className="max-h-56 space-y-2 overflow-y-auto rounded-lg border border-[var(--border)] p-3 text-sm text-[var(--text-body)]">
              {duplicates.map((d, i) => {
                const code = d.contact_code ? ` (${d.contact_code})` : "";
                const name = d.existing_name || d.name_hint;
                return (
                  <li key={`${d.contact_id}-${i}`}>
                    Ο {name} υπάρχει ήδη{code}. Θα προστεθεί μόνο ο νέος αριθμός τηλεφώνου.
                  </li>
                );
              })}
            </ul>
          )}
          <div className="space-y-2">
            <p className="text-sm text-[var(--text-muted)]">Για τις υπάρχουσες επαφές:</p>
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm">
              <input
                type="radio"
                name="catalogDupMode"
                className="h-5 w-5"
                checked={duplicateMode === "update"}
                onChange={() => setDuplicateMode("update")}
              />
              Ενημέρωση (προσθήκη νέου τηλεφώνου σε κενή θέση)
            </label>
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm">
              <input
                type="radio"
                name="catalogDupMode"
                className="h-5 w-5"
                checked={duplicateMode === "skip"}
                onChange={() => setDuplicateMode("skip")}
              />
              Παράλειψη υπαρχουσών
            </label>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" onClick={() => setStep(3)} className={lux.btnSecondary + " !py-2 text-sm"}>
              Πίσω
            </button>
            <button type="button" onClick={() => void runImport()} className={lux.btnBlue + " !py-2 text-sm"}>
              Έναρξη εισαγωγής
            </button>
          </div>
        </div>
      )}

      {step === 5 && importing && (
        <div className={lux.card + " py-10 text-center"}>
          <p className="text-sm text-[var(--text-subtitle)]">
            Εισαγωγή τμήματος {chunkProgress.done} από {chunkProgress.total || "…"}
          </p>
          <div className="mx-auto mt-3 h-2.5 w-full max-w-sm overflow-hidden rounded-full bg-[#162540]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#003476] to-[#C9A84C] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-[var(--text-muted)]">{progressPct}%</p>
        </div>
      )}

      {step === 5 && result && !importing && (
        <div className={lux.card + " space-y-4 text-center"}>
          <p className="text-lg font-bold text-[var(--text-primary)]">
            <span className="text-emerald-300">{result.inserted}</span> νέες,{" "}
            <span className="text-sky-300">{result.updated}</span> ενημερώσεις,{" "}
            <span className="text-amber-200/95">{result.skipped_duplicates}</span> παραλείφθηκαν,{" "}
            <span className="text-red-300">{result.errors}</span> σφάλματα
          </p>
          {result.errorDetails.length > 0 && (
            <ul className="mx-auto max-h-32 max-w-lg overflow-y-auto text-left text-xs text-[var(--text-muted)]">
              {result.errorDetails.map((d, i) => (
                <li key={i} className="mb-1">
                  {d.phone}: {d.message}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-col justify-center gap-2 sm:flex-row">
            <button type="button" onClick={resetAll} className={lux.btnBlue + " min-h-[44px]"}>
              Νέα εισαγωγή
            </button>
            <button
              type="button"
              onClick={() => router.push("/contacts")}
              className={lux.btnSecondary + " min-h-[44px]"}
            >
              Πίσω στις Επαφές
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
