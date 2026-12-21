"use client";

import { Search } from "lucide-react";
import type { ReactNode } from "react";
import { lux } from "@/lib/luxury-styles";
import { cn } from "@/lib/utils";

export function SearchFilterActions({
  onSearch,
  onClear,
  searchLabel = "Αναζήτηση",
  clearLabel = "Καθαρισμός",
  /** Mobile bottom-sheet: gold Εφαρμογή + Κλείσιμο, larger touch targets. */
  sheetMode = false,
  extraActions,
  className,
}: {
  onSearch: () => void;
  onClear: () => void;
  onClose?: () => void;
  searchLabel?: string;
  clearLabel?: string;
  closeLabel?: string;
  sheetMode?: boolean;
  extraActions?: ReactNode;
  className?: string;
}) {
  const primaryLabel = sheetMode ? "Εφαρμογή" : searchLabel;

  if (sheetMode) {
    return (
      <div className={cn("flex flex-col gap-2", className)}>
        <div className="flex items-stretch gap-2">
          <button
            type="button"
            className={cn(
              lux.btnSecondary,
              "h-12 min-h-[48px] flex-1 !rounded-lg !py-0 text-sm",
            )}
            onClick={onClear}
          >
            {clearLabel}
          </button>
          <button
            type="button"
            className={cn(
              lux.btnPrimary,
              "h-12 min-h-[48px] flex-[2] !rounded-lg !py-0 text-sm",
            )}
            onClick={onSearch}
          >
            <Search className="h-4 w-4" aria-hidden />
            {primaryLabel}
          </button>
        </div>
        {extraActions ? (
          <div className="flex justify-center">{extraActions}</div>
        ) : null}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "shrink-0 space-y-2 border-t border-[var(--border)] bg-[var(--bg-elevated)]/60 px-1 pt-3",
        className,
      )}
    >
      <button
        type="button"
        className={cn(lux.btnPrimary, "w-full !h-11 !rounded-lg !py-0 text-sm")}
        onClick={onSearch}
      >
        <Search className="h-4 w-4" aria-hidden />
        {primaryLabel}
      </button>
      <button
        type="button"
        className={cn(lux.btnSecondary, "w-full !h-10 !rounded-lg !py-0 text-sm")}
        onClick={onClear}
      >
        {clearLabel}
      </button>
      {extraActions}
    </div>
  );
}
