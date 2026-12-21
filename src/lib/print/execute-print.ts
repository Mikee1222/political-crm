import { buildPrintHtml, escapeHtml } from "@/lib/print/build-print-html";
import type { PrintColumnDef, PrintOptions, PrintRow } from "@/lib/print/types";

export const PRINT_FETCH_TIMEOUT_MS = 120_000;

export type ExecutePrintArgs = {
  options: PrintOptions;
  columnDefs: PrintColumnDef[];
  /** Fetch all rows for the chosen range (parent implements API calls). */
  fetchRows: (options: PrintOptions) => Promise<PrintRow[]>;
  filterSummary?: string;
  officeName?: string;
  selectedIds?: Set<string>;
  expectedCount?: number;
};

function writeDoc(win: Window, html: string) {
  win.document.open();
  win.document.write(html);
  win.document.close();
}

function loadingHtml(expectedLabel: string): string {
  return `<!doctype html>
<html lang="el">
<head>
  <meta charset="utf-8" />
  <title>Εκτύπωση</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 0; padding: 40px 24px; color: #111827; background: #fff; text-align: center; }
    p { font-size: 16px; margin: 8px 0; }
    .spinner {
      width: 36px; height: 36px; margin: 0 auto 16px;
      border: 3px solid #e5e7eb; border-top-color: #1e3a5f; border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    .seconds { font-size: 13px; color: #6b7280; }
  </style>
</head>
<body>
  <div class="spinner" aria-hidden="true"></div>
  <p id="status">Προετοιμασία εκτύπωσης για ${escapeHtml(expectedLabel)} εγγραφές…</p>
  <p class="seconds" id="elapsed">0 δευτ.</p>
  <script>
    (function () {
      var start = Date.now();
      var el = document.getElementById("elapsed");
      setInterval(function () {
        if (!el) return;
        el.textContent = Math.floor((Date.now() - start) / 1000) + " δευτ.";
      }, 250);
    })();
  </script>
</body>
</html>`;
}

function errorHtml(message: string): string {
  return `<!doctype html>
<html lang="el">
<head><meta charset="utf-8" /><title>Σφάλμα εκτύπωσης</title></head>
<body style="font-family:Arial,sans-serif;padding:40px 24px;">
  <p>${escapeHtml(message)}</p>
</body>
</html>`;
}

/**
 * Opens a print window on the user gesture, fetches rows, then writes chunked HTML.
 * Returns false if the popup was blocked.
 */
export async function executePrint(args: ExecutePrintArgs): Promise<{ ok: boolean; error?: string }> {
  const expected =
    args.expectedCount && args.expectedCount > 0
      ? args.expectedCount.toLocaleString("el-GR")
      : "…";

  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    return { ok: false, error: "Το παράθυρο εκτύπωσης μπλοκαρίστηκε από τον browser." };
  }

  try {
    writeDoc(printWindow, loadingHtml(expected));
  } catch {
    return { ok: false, error: "Αποτυχία ανοίγματος παραθύρου εκτύπωσης." };
  }

  try {
    const rows = await args.fetchRows(args.options);
    const { html } = buildPrintHtml({
      rows,
      options: args.options,
      columnDefs: args.columnDefs,
      filterSummary: args.filterSummary,
      officeName: args.officeName,
      selectedIds: args.selectedIds,
    });
    writeDoc(printWindow, html);
    return { ok: true };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Αποτυχία εκτύπωσης.";
    try {
      writeDoc(printWindow, errorHtml(message));
    } catch {
      /* ignore */
    }
    return { ok: false, error: message };
  }
}