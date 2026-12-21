import { colgroupHtml, computeColumnWidths, pageContentWidthPx } from "@/lib/print/column-widths";
import {
  DENSITY_ROW_PAD,
  FONT_CSS,
  MARGIN_CSS,
} from "@/lib/print/options";
import {
  activeColumns,
  cellValue,
  preparePrintRows,
  type PrintGroupBucket,
} from "@/lib/print/transform";
import type { BuildPrintHtmlInput, PrintColumnDef, PrintOptions, PrintRow } from "@/lib/print/types";

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Shared table cell CSS for print document and preview. */
export function buildTableCellCss(options: PrintOptions): string {
  const densityPad = DENSITY_ROW_PAD[options.density];
  const vPad = densityPad.split(" ")[0] ?? "2px";
  const fs = options.fontSizePx;
  const border =
    options.gridLines === "full"
      ? "1px solid #c4c4c4"
      : options.gridLines === "horizontal"
        ? "1px solid #d4d4d4"
        : "none";
  const borderBottom =
    options.gridLines === "none" ? "none" : "1px solid #d4d4d4";
  const headerWeight = options.boldHeader ? 700 : 600;
  const zebra = options.zebra
    ? "tbody tr.data-row:nth-child(even) td { background: #f5f5f5; }"
    : "";

  const cellBase = options.singleLine
    ? `white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`
    : `white-space: normal; overflow-wrap: anywhere; word-break: break-word; overflow: hidden;`;

  return `
    table.print-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    thead { display: table-header-group; }
    tfoot { display: table-footer-group; }
    th, td {
      border: ${border};
      border-bottom: ${borderBottom};
      ${options.gridLines === "horizontal" ? "border-left: none; border-right: none;" : ""}
      padding: ${vPad} 5px;
      box-sizing: border-box;
      text-align: left;
      vertical-align: top;
      font-size: ${fs}px;
      ${cellBase}
    }
    thead th {
      background: #f3f4f6;
      font-weight: ${headerWeight};
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    tr { break-inside: avoid; page-break-inside: avoid; }
    tr.group-head td {
      background: #e8eef6;
      font-weight: 700;
      font-size: ${fs + 1}px;
      padding-top: 8px;
      padding-bottom: 6px;
      border-top: 2px solid #1e3a5f;
      white-space: normal;
      overflow: visible;
      text-overflow: clip;
    }
    tr.group-foot td {
      background: #f9fafb;
      font-weight: 600;
      font-style: italic;
      white-space: normal;
    }
    tr.group-break { page-break-before: always; break-before: page; }
    td.col-last_name { font-weight: ${options.boldLastName ? 700 : 400}; }
    td.col-checkbox_blank, th.col-checkbox_blank {
      text-align: center;
      white-space: nowrap;
      overflow: visible;
      text-overflow: clip;
    }
    td.col-row_number, th.col-row_number {
      text-align: center;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: visible;
      text-overflow: clip;
    }
    td.col-phone, th.col-phone,
    td.col-phone2, th.col-phone2 {
      white-space: nowrap;
      overflow: visible;
      text-overflow: clip;
      font-variant-numeric: tabular-nums;
    }
    td.col-note_blank { min-height: 1.2em; }
    ${zebra}
  `;
}

function buildCss(options: PrintOptions): string {
  const font = FONT_CSS[options.fontFamily];
  const margin = MARGIN_CSS[options.margins];
  const fs = options.fontSizePx;

  return `
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      color: #111827;
      background: #fff;
      font-family: ${font};
      font-size: ${fs}px;
    }
    .print-toolbar {
      position: sticky; top: 0; z-index: 20;
      display: flex; flex-wrap: wrap; gap: 8px; align-items: center;
      padding: 12px 16px;
      background: #f8fafc;
      border-bottom: 1px solid #e5e7eb;
    }
    .print-toolbar button {
      font-family: ${font}; font-size: 14px; padding: 8px 14px;
      border: 1px solid #d1d5db; border-radius: 6px; background: #fff; cursor: pointer;
    }
    .print-toolbar button.primary { background: #1e3a5f; color: #fff; border-color: #1e3a5f; }
    .print-progress {
      flex: 1; min-width: 120px; height: 8px; background: #e5e7eb; border-radius: 999px; overflow: hidden;
    }
    .print-progress > span {
      display: block; height: 100%; width: 0%; background: #C9A84C; transition: width 0.15s ease;
    }
    .print-root { padding: 16px 20px 28px; }
    .print-header h1 { margin: 0 0 4px; font-size: ${Math.max(fs + 5, 14)}px; font-weight: 700; }
    .print-sub { margin: 0 0 4px; font-size: ${fs}px; color: #374151; }
    .print-meta { margin: 0 0 10px; font-size: ${Math.max(fs - 1, 8)}px; color: #4b5563; }
    .print-office { margin: 0 0 6px; font-size: ${fs}px; font-weight: 600; color: #1e3a5f; }
    .cols-wrap {
      display: grid;
      grid-template-columns: repeat(${options.pageColumns}, minmax(0, 1fr));
      gap: 10px;
    }
    ${buildTableCellCss(options)}
    .screen-footer-hint { margin-top: 12px; font-size: 11px; color: #6b7280; }
    @page {
      size: ${options.pageSize} ${options.orientation};
      margin: ${margin};
      ${
        options.showPageNumbers
          ? `@bottom-right { content: "Σελίδα " counter(page) " από " counter(pages); font-size: 9px; color: #4b5563; }`
          : ""
      }
      ${
        options.showFooterDateTime
          ? `@bottom-left { content: "${escapeHtml(
              new Intl.DateTimeFormat("el-GR", {
                dateStyle: "short",
                timeStyle: "short",
              }).format(new Date()),
            )}"; font-size: 9px; color: #4b5563; }`
          : ""
      }
    }
    @media print {
      .print-toolbar, .screen-footer-hint, .build-status { display: none !important; }
      .print-root { padding: 0; }
      body { background: #fff; }
    }
  `;
}

function theadHtml(cols: PrintColumnDef[]): string {
  return `<thead><tr>${cols
    .map((c) => `<th class="col-${c.id}">${escapeHtml(c.label)}</th>`)
    .join("")}</tr></thead>`;
}

export function buildDataRowHtml(
  row: PrintRow,
  cols: PrintColumnDef[],
  options: PrintOptions,
  rowIndex1Based: number,
): string {
  const cells = cols
    .map((c) => {
      const v = cellValue(row, c.id, options, rowIndex1Based);
      return `<td class="col-${c.id}">${escapeHtml(v)}</td>`;
    })
    .join("");
  return `<tr class="data-row">${cells}</tr>`;
}

function groupHeaderRow(key: string, colSpan: number, pageBreak: boolean, isFirst: boolean): string {
  const cls = pageBreak && !isFirst ? "group-head group-break" : "group-head";
  return `<tr class="${cls}"><td colspan="${colSpan}">${escapeHtml(key)}</td></tr>`;
}

function groupFooterRow(key: string, count: number, colSpan: number): string {
  return `<tr class="group-foot"><td colspan="${colSpan}">${escapeHtml(key)} — ${count.toLocaleString("el-GR")}</td></tr>`;
}

/** Flat list of HTML row strings (group headers + data + optional subtotals). */
export function buildAllRowHtmlChunks(
  buckets: PrintGroupBucket[],
  cols: PrintColumnDef[],
  options: PrintOptions,
  chunkSize = 500,
): string[] {
  const pieces: string[] = [];
  let idx = 0;
  let firstGroup = true;
  for (const bucket of buckets) {
    if (bucket.key) {
      pieces.push(
        groupHeaderRow(bucket.key, cols.length, options.groupPageBreak, firstGroup),
      );
      firstGroup = false;
    }
    for (const row of bucket.rows) {
      idx += 1;
      pieces.push(buildDataRowHtml(row, cols, options, idx));
    }
    if (bucket.key && options.groupSubtotals) {
      pieces.push(groupFooterRow(bucket.key, bucket.rows.length, cols.length));
    }
  }

  const chunks: string[] = [];
  for (let i = 0; i < pieces.length; i += chunkSize) {
    chunks.push(pieces.slice(i, i + chunkSize).join(""));
  }
  if (!chunks.length) {
    chunks.push(`<tr><td colspan="${Math.max(1, cols.length)}">Δεν βρέθηκαν εγγραφές.</td></tr>`);
  }
  return chunks;
}

function tableShell(cols: PrintColumnDef[], percents: number[], tableId: string, tbodyId: string): string {
  return `<table class="print-table" id="${tableId}">${colgroupHtml(percents)}${theadHtml(cols)}<tbody id="${tbodyId}"></tbody></table>`;
}

export function buildPrintDocumentShell(input: {
  options: PrintOptions;
  cols: PrintColumnDef[];
  filterSummary?: string;
  officeName?: string;
  totalCount: number;
  rowChunksJson: string;
  widthPercents: number[];
}): string {
  const { options, cols, filterSummary, officeName, totalCount, rowChunksJson, widthPercents } =
    input;
  const dateLabel = new Intl.DateTimeFormat("el-GR", { dateStyle: "short" }).format(new Date());
  const title = options.title.trim() || "Εκτύπωση";
  const metaParts: string[] = [];
  if (options.showDate) metaParts.push(dateLabel);
  if (options.showTotal) metaParts.push(`Σύνολο: ${totalCount.toLocaleString("el-GR")}`);
  if (options.showFilterSummary && filterSummary) metaParts.push(filterSummary);

  const tables =
    options.pageColumns <= 1
      ? tableShell(cols, widthPercents, "print-table-0", "print-tbody-0")
      : `<div class="cols-wrap">${Array.from({ length: options.pageColumns }, (_, i) =>
          tableShell(cols, widthPercents, `print-table-${i}`, `print-tbody-${i}`),
        ).join("")}</div>`;

  return `<!doctype html>
<html lang="el">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>${buildCss(options)}</style>
</head>
<body>
  <div class="print-toolbar">
    <button type="button" class="primary" id="btn-print">Εκτύπωση</button>
    <button type="button" id="btn-pdf">Αποθήκευση PDF</button>
    <button type="button" id="btn-close">Κλείσιμο</button>
    <div class="print-progress" aria-hidden="true"><span id="progress-bar"></span></div>
    <span class="build-status" id="build-status">Προετοιμασία…</span>
  </div>
  <div class="print-root">
    <div class="print-header">
      ${options.showOfficeName && officeName ? `<p class="print-office">${escapeHtml(officeName)}</p>` : ""}
      <h1>${escapeHtml(title)}</h1>
      ${options.subtitle.trim() ? `<p class="print-sub">${escapeHtml(options.subtitle.trim())}</p>` : ""}
      ${metaParts.length ? `<p class="print-meta">${escapeHtml(metaParts.join(" · "))}</p>` : ""}
    </div>
    ${tables}
    <p class="screen-footer-hint">Αν δεν ανοίξει αυτόματα το παράθυρο εκτύπωσης, πατήστε «Εκτύπωση».</p>
  </div>
  <script>
    (function () {
      var chunks = ${rowChunksJson};
      var pageCols = ${options.pageColumns};
      var statusEl = document.getElementById("build-status");
      var bar = document.getElementById("progress-bar");
      var btnPrint = document.getElementById("btn-print");
      var btnPdf = document.getElementById("btn-pdf");
      var btnClose = document.getElementById("btn-close");
      function doPrint() { window.print(); }
      if (btnPrint) btnPrint.addEventListener("click", doPrint);
      if (btnPdf) btnPdf.addEventListener("click", doPrint);
      if (btnClose) btnClose.addEventListener("click", function () { window.close(); });

      function bodies() {
        var list = [];
        for (var i = 0; i < pageCols; i++) {
          var el = document.getElementById("print-tbody-" + i);
          if (el) list.push(el);
        }
        return list;
      }

      var tbs = bodies();
      if (!chunks.length) {
        if (statusEl) statusEl.style.display = "none";
        setTimeout(doPrint, 300);
        return;
      }

      var i = 0;
      function next() {
        if (i >= chunks.length) {
          if (statusEl) statusEl.style.display = "none";
          if (bar) bar.style.width = "100%";
          setTimeout(doPrint, 300);
          return;
        }
        var html = chunks[i];
        if (pageCols <= 1) {
          var tb = tbs[0];
          if (tb) {
            var tmp = document.createElement("tbody");
            tmp.innerHTML = html;
            while (tmp.firstChild) tb.appendChild(tmp.firstChild);
          }
        } else {
          var tmp2 = document.createElement("tbody");
          tmp2.innerHTML = html;
          var nodes = [];
          while (tmp2.firstChild) {
            nodes.push(tmp2.firstChild);
            tmp2.removeChild(tmp2.firstChild);
          }
          for (var n = 0; n < nodes.length; n++) {
            var target = tbs[n % pageCols];
            if (target) target.appendChild(nodes[n]);
          }
        }
        i += 1;
        var pct = Math.round((i / chunks.length) * 100);
        if (bar) bar.style.width = pct + "%";
        if (statusEl) statusEl.textContent = "Προετοιμασία πίνακα… " + pct + "%";
        if (typeof requestAnimationFrame === "function") {
          requestAnimationFrame(function () { setTimeout(next, 0); });
        } else {
          setTimeout(next, 0);
        }
      }
      next();
    })();
  </script>
</body>
</html>`;
}

export function buildPrintHtml(input: BuildPrintHtmlInput & { selectedIds?: Set<string> }): {
  html: string;
  rowCount: number;
} {
  const cols = activeColumns(input.options, input.columnDefs);
  const buckets = preparePrintRows(input.rows, input.options, {
    selectedIds: input.selectedIds,
  });
  const flatRows: PrintRow[] = [];
  for (const b of buckets) flatRows.push(...b.rows);
  const rowCount = flatRows.length;
  const widths = computeColumnWidths(cols, flatRows, input.options.fontSizePx, input.options);
  const chunks = buildAllRowHtmlChunks(buckets, cols, input.options, 500);
  const html = buildPrintDocumentShell({
    options: input.options,
    cols,
    filterSummary: input.filterSummary,
    officeName: input.officeName,
    totalCount: rowCount,
    rowChunksJson: JSON.stringify(chunks),
    widthPercents: widths.percents,
  });
  return { html, rowCount };
}

export type PreviewBuildResult = {
  html: string;
  overflows: boolean;
  sheetWidthMm: number;
  sheetHeightMm: number;
  contentWidthPx: number;
};

/** Live preview: same CSS + colgroup as print, scaled page frame. */
export function buildPreviewTableHtml(
  rows: PrintRow[],
  options: PrintOptions,
  columnDefs: PrintColumnDef[],
  maxRows = 10,
): PreviewBuildResult {
  const cols = activeColumns(options, columnDefs);
  const page = pageContentWidthPx(
    options.pageSize,
    options.orientation,
    options.margins,
    options.pageColumns,
  );

  if (!cols.length) {
    return {
      html: `<p style="color:#6b7280;font-size:12px;padding:8px;">Επιλέξτε τουλάχιστον μία στήλη.</p>`,
      overflows: false,
      sheetWidthMm: page.sheetWidthMm,
      sheetHeightMm: page.sheetHeightMm,
      contentWidthPx: page.contentWidthPx,
    };
  }

  const buckets = preparePrintRows(rows.slice(0, maxRows * 3), options, { skipRange: true });
  const flat: PrintRow[] = [];
  for (const b of buckets) {
    for (const r of b.rows) {
      flat.push(r);
      if (flat.length >= maxRows) break;
    }
    if (flat.length >= maxRows) break;
  }

  const widths = computeColumnWidths(cols, flat.length ? flat : rows, options.fontSizePx, options);
  const font = FONT_CSS[options.fontFamily];
  const fs = options.fontSizePx;
  const head = cols.map((c) => `<th class="col-${c.id}">${escapeHtml(c.label)}</th>`).join("");
  const body = flat
    .map((row, i) => {
      const tds = cols
        .map((c) => `<td class="col-${c.id}">${escapeHtml(cellValue(row, c.id, options, i + 1))}</td>`)
        .join("");
      return `<tr class="data-row">${tds}</tr>`;
    })
    .join("");

  // Page aspect: content area + small header band.
  const sheetW = page.sheetWidthMm;
  const sheetH = Math.min(page.sheetHeightMm, sheetW * 0.72);
  const contentWpx = page.contentWidthPx;

  const html = `
<div class="print-preview-sheet" style="width:${sheetW}mm;max-width:100%;aspect-ratio:${sheetW}/${sheetH};background:#fff;color:#111;border:1px solid #cbd5e1;box-shadow:0 1px 4px rgba(0,0,0,.08);overflow:hidden;position:relative;">
  <div class="print-preview-inner" style="width:${contentWpx}px;transform-origin:top left;font-family:${font};font-size:${fs}px;padding:8px 10px;box-sizing:border-box;">
    <div style="font-weight:700;margin-bottom:4px;font-size:${fs + 2}px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(options.title || "Προεπισκόπηση")}</div>
    ${options.subtitle ? `<div style="margin-bottom:4px;color:#4b5563;font-size:${fs}px;">${escapeHtml(options.subtitle)}</div>` : ""}
    <style>${buildTableCellCss(options)}</style>
    <table class="print-table">
      ${colgroupHtml(widths.percents)}
      <thead><tr>${head}</tr></thead>
      <tbody>${body || `<tr><td colspan="${cols.length}">—</td></tr>`}</tbody>
    </table>
  </div>
</div>`;

  return {
    html,
    overflows: widths.overflows,
    sheetWidthMm: sheetW,
    sheetHeightMm: sheetH,
    contentWidthPx: contentWpx,
  };
}