"use client";

import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";

export const DATA_TOOLS_PAGE_SIZE = 25;

type PaginationProps = {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  totalItems: number;
  pageSize?: number;
};

function pageWindow(current: number, total: number, maxVisible: number): Array<number | "ellipsis"> {
  if (total <= maxVisible) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const inner = Math.max(1, maxVisible - 2);
  let start = Math.max(2, current - Math.floor((inner - 1) / 2));
  let end = start + inner - 1;
  if (end >= total) {
    end = total - 1;
    start = Math.max(2, end - inner + 1);
  }
  const out: Array<number | "ellipsis"> = [1];
  if (start > 2) out.push("ellipsis");
  for (let p = start; p <= end; p++) out.push(p);
  if (end < total - 1) out.push("ellipsis");
  if (total > 1) out.push(total);
  return out;
}

export function Pagination({
  currentPage,
  totalPages,
  onPageChange,
  totalItems,
  pageSize = DATA_TOOLS_PAGE_SIZE,
}: PaginationProps) {
  const isSm = useMediaQuery("(min-width: 640px)", true);
  const maxVisible = isSm ? 5 : 3;
  const from = totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const to = Math.min(totalItems, currentPage * pageSize);
  const pages = pageWindow(currentPage, Math.max(1, totalPages), maxVisible);

  return (
    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-xs text-[var(--text-secondary)]">
        Εμφάνιση {from}–{to} από {totalItems}
      </p>
      {totalPages > 1 ? (
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            className="inline-flex h-9 min-w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2 text-sm text-[var(--text-secondary)] disabled:opacity-50"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(1)}
            aria-label="Πρώτη σελίδα"
          >
            «
          </button>
          <button
            type="button"
            className="inline-flex h-9 min-w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2 text-sm text-[var(--text-secondary)] disabled:opacity-50"
            disabled={currentPage <= 1}
            onClick={() => onPageChange(currentPage - 1)}
            aria-label="Προηγούμενη σελίδα"
          >
            ‹
          </button>
          {pages.map((p, i) =>
            p === "ellipsis" ? (
              <span key={`e-${i}`} className="px-1 text-sm text-[var(--text-secondary)]">
                ...
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                className={cn(
                  "inline-flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 text-sm",
                  p === currentPage
                    ? "border-[#C9A84C] bg-[#C9A84C] font-semibold text-[#0A1628]"
                    : "border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]",
                )}
                aria-current={p === currentPage ? "page" : undefined}
              >
                {p}
              </button>
            ),
          )}
          <button
            type="button"
            className="inline-flex h-9 min-w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2 text-sm text-[var(--text-secondary)] disabled:opacity-50"
            disabled={currentPage >= totalPages}
            onClick={() => onPageChange(currentPage + 1)}
            aria-label="Επόμενη σελίδα"
          >
            ›
          </button>
          <button
            type="button"
            className="inline-flex h-9 min-w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] px-2 text-sm text-[var(--text-secondary)] disabled:opacity-50"
            disabled={currentPage >= totalPages}
            onClick={() => onPageChange(totalPages)}
            aria-label="Τελευταία σελίδα"
          >
            »
          </button>
        </div>
      ) : null}
    </div>
  );
}
