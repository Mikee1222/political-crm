"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
  const panelRef = useRef<HTMLDivElement | null>(null);
  const panelId = useId();
  const [panelPos, setPanelPos] = useState<{ top: number; left: number; maxHeight: number } | null>(
    null,
  );

  const updatePanelPos = useCallback(() => {
    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const margin = 8;
    const gap = 8;
    const width = 320;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Prefer opening to the right of the trigger; flip left when that would overflow.
    let left = rect.left;
    if (left + width > vw - margin) left = rect.right - width;
    left = Math.min(Math.max(margin, left), Math.max(margin, vw - width - margin));
    const top = rect.bottom + gap;
    const maxHeight = Math.max(160, vh - top - margin);
    setPanelPos({ top, left, maxHeight });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      setPanelPos(null);
      return;
    }
    updatePanelPos();
  }, [open, updatePanelPos]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (rootRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onReposition = () => updatePanelPos();
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open, updatePanelPos]);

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

      {open && panelPos && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={panelRef}
              id={panelId}
              role="dialog"
              aria-label="Προτιμήσεις εμφάνισης λιστών"
              className="fixed z-[80] hidden w-[320px] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--bg-card)] p-4 shadow-[var(--card-shadow-hover)] lg:block"
              style={{
                top: panelPos.top,
                left: panelPos.left,
                maxHeight: panelPos.maxHeight,
              }}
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
            </div>,
            document.body,
          )
        : null}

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
