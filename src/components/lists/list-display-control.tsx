"use client";

import { useEffect, useId, useRef, useState } from "react";
import { LayoutList, SlidersHorizontal } from "lucide-react";
import { ListDisplayPanel } from "@/components/lists/list-display-panel";
import { MobileFilterSheet } from "@/components/mobile/mobile-filter-sheet";
import { useListDisplayPrefs } from "@/components/providers/list-display-provider";
import { lux } from "@/lib/luxury-styles";
import { cn } from "@/lib/utils";

type ListDisplayControlProps = {
  className?: string;
  /** Icon-only on narrow screens (aria-label still set). */
  compactOnMobile?: boolean;
  /** Embed panel inline (settings page) instead of trigger button. */
  inline?: boolean;
};

export function ListDisplayControl({
  className,
  compactOnMobile = true,
  inline = false,
}: ListDisplayControlProps) {
  const { resetPrefs } = useListDisplayPrefs();
  const [open, setOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (rootRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (inline) {
    return (
      <div className={cn("space-y-4", className)}>
        <ListDisplayPanel />
        <button
          type="button"
          className={cn(lux.btnSecondary, "w-full !h-11 !rounded-lg !py-0 text-sm")}
          onClick={resetPrefs}
        >
          Επαναφορά προεπιλογών
        </button>
      </div>
    );
  }

  const openMobile = () => {
    setOpen(false);
    setSheetOpen(true);
  };

  const openDesktop = () => {
    setSheetOpen(false);
    setOpen((v) => !v);
  };

  return (
    <div ref={rootRef} className={cn("relative shrink-0", className)}>
      <button
        type="button"
        className={cn(
          lux.btnSecondary,
          "inline-flex items-center gap-1.5 !rounded-lg !py-0 text-xs font-semibold",
          compactOnMobile
            ? "h-11 min-h-[44px] w-11 min-w-[44px] justify-center !px-0 sm:!h-9 sm:!min-h-9 sm:!w-auto sm:!min-w-0 sm:!px-3"
            : "h-11 min-h-[44px] !px-3.5 sm:!h-9 sm:!min-h-9",
        )}
        aria-label="Εμφάνιση λιστών"
        title="Εμφάνιση"
        aria-expanded={open || sheetOpen}
        aria-controls={panelId}
        onClick={() => {
          if (typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches) {
            openDesktop();
          } else {
            openMobile();
          }
        }}
      >
        <SlidersHorizontal className="h-4 w-4 shrink-0 lg:hidden" aria-hidden />
        <LayoutList className="hidden h-3.5 w-3.5 shrink-0 lg:inline" aria-hidden />
        <span className={cn(compactOnMobile && "hidden sm:inline")}>Εμφάνιση</span>
      </button>

      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label="Προτιμήσεις εμφάνισης λιστών"
          className="absolute right-0 z-[80] mt-2 hidden w-[320px] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-[var(--card-shadow-hover)] lg:block"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Εμφάνιση λιστών</h3>
          </div>
          <ListDisplayPanel />
          <div className="mt-4 flex gap-2 border-t border-[var(--border)] pt-3">
            <button
              type="button"
              className={cn(lux.btnSecondary, "flex-1 !h-10 !rounded-lg !py-0 text-xs")}
              onClick={() => {
                resetPrefs();
              }}
            >
              Επαναφορά
            </button>
            <button
              type="button"
              className={cn(lux.btnPrimary, "flex-[1.4] !h-10 !rounded-lg !py-0 text-xs")}
              onClick={() => setOpen(false)}
            >
              Έτοιμο
            </button>
          </div>
        </div>
      ) : null}

      <MobileFilterSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Εμφάνιση λιστών"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              className={cn(lux.btnSecondary, "h-12 min-h-[48px] flex-1 !rounded-lg !py-0 text-sm")}
              onClick={resetPrefs}
            >
              Επαναφορά
            </button>
            <button
              type="button"
              className={cn(lux.btnPrimary, "h-12 min-h-[48px] flex-[2] !rounded-lg !py-0 text-sm")}
              onClick={() => setSheetOpen(false)}
            >
              Έτοιμο
            </button>
          </div>
        }
      >
        <ListDisplayPanel />
      </MobileFilterSheet>
    </div>
  );
}
