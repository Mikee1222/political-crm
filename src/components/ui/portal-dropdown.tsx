"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEventHandler,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

export type PortalDropdownPosition = {
  top: number;
  left: number;
  width: number;
  maxHeight?: number;
};

/** Above CenteredModal overlay (9998). */
const PANEL_Z_INDEX = 10000;

/** Outer shell only — consumers own max-height + scroll so overflow-hidden does not clip lists. */
export const PORTAL_DROPDOWN_PANEL_CLASS =
  "overflow-x-hidden rounded-xl border border-border bg-background py-1 shadow-lg";

type UsePortalDropdownOptions = {
  minWidth?: number;
  align?: "left" | "right";
  /** Controlled open state (optional). */
  open?: boolean;
  setOpen?: (open: boolean) => void;
};

export type PortalDropdownApi = {
  triggerRef: MutableRefObject<HTMLElement | null>;
  panelRef: MutableRefObject<HTMLDivElement | null>;
  open: boolean;
  setOpen: (open: boolean) => void;
  pos: PortalDropdownPosition | null;
  toggle: () => void;
  updatePosition: () => void;
};

export function usePortalDropdown(opts?: UsePortalDropdownOptions): PortalDropdownApi {
  const triggerRef = useRef<HTMLElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = opts?.open ?? uncontrolledOpen;
  const setOpen = opts?.setOpen ?? setUncontrolledOpen;
  const [pos, setPos] = useState<PortalDropdownPosition | null>(null);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const margin = 8;
    const gap = 4;
    const maxWidth = Math.max(0, window.innerWidth - margin * 2);
    const width = Math.min(Math.max(rect.width, opts?.minWidth ?? 0), maxWidth);
    let left = opts?.align === "right" ? rect.right - width : rect.left;
    left = Math.min(Math.max(margin, left), window.innerWidth - width - margin);

    const spaceBelow = window.innerHeight - rect.bottom - gap - margin;
    const spaceAbove = rect.top - gap - margin;
    const preferred = 280;
    let top = rect.bottom + gap;
    let maxHeight = Math.min(preferred, Math.max(120, spaceBelow));
    // Flip above when the preferred panel does not fit below (common on mobile sheets).
    if (spaceBelow < preferred && spaceAbove > spaceBelow) {
      maxHeight = Math.min(preferred, Math.max(120, spaceAbove));
      top = Math.max(margin, rect.top - gap - maxHeight);
    }
    setPos({ top, left, width, maxHeight });
  }, [opts?.align, opts?.minWidth]);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onScrollOrResize = () => updatePosition();
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (triggerRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, setOpen]);

  const toggle = useCallback(() => setOpen(!open), [open, setOpen]);

  return {
    triggerRef: triggerRef as MutableRefObject<HTMLElement | null>,
    panelRef: panelRef as MutableRefObject<HTMLDivElement | null>,
    open,
    setOpen,
    pos,
    toggle,
    updatePosition,
  };
}

type PortalDropdownPanelProps = {
  open: boolean;
  pos: PortalDropdownPosition | null;
  panelRef: MutableRefObject<HTMLDivElement | null>;
  children: ReactNode;
  className?: string;
  role?: string;
  id?: string;
  onMouseDown?: MouseEventHandler<HTMLDivElement>;
};

export function PortalDropdownPanel({
  open,
  pos,
  panelRef,
  children,
  className,
  role,
  id,
  onMouseDown,
}: PortalDropdownPanelProps) {
  if (typeof document === "undefined" || !open || !pos) return null;
  return createPortal(
    <div
      ref={panelRef}
      id={id}
      role={role}
      onMouseDown={onMouseDown}
      style={{
        position: "fixed",
        top: pos.top,
        left: pos.left,
        width: pos.width,
        zIndex: PANEL_Z_INDEX,
        maxHeight: pos.maxHeight,
      }}
      className={cn(PORTAL_DROPDOWN_PANEL_CLASS, pos.maxHeight != null && "overflow-y-auto", className)}
    >
      {children}
    </div>,
    document.body,
  );
}
