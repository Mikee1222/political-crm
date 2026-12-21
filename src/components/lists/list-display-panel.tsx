"use client";

import {
  AlignJustify,
  Check,
  Columns2,
  Rows3,
  Type,
  UserRound,
} from "lucide-react";
import { useListDisplayPrefs } from "@/components/providers/list-display-provider";
import {
  LIST_DENSITY_TOKENS,
  LIST_FONT_PX,
  type ListDensity,
  type ListDisplayPrefs,
  type ListFontSize,
} from "@/lib/list-display-prefs";
import { cn } from "@/lib/utils";

const DENSITY_OPTIONS: {
  value: ListDensity;
  label: string;
  Icon: typeof Rows3;
}[] = [
  { value: "compact", label: "Συμπαγής", Icon: AlignJustify },
  { value: "normal", label: "Κανονική", Icon: Rows3 },
  { value: "comfortable", label: "Άνετη", Icon: Columns2 },
];

const FONT_OPTIONS: { value: ListFontSize; label: string }[] = [
  { value: "sm", label: "Μικρό" },
  { value: "md", label: "Μεσαίο" },
  { value: "lg", label: "Μεγάλο" },
  { value: "xl", label: "Πολύ μεγάλο" },
];

const TOGGLE_FIELDS: {
  key: keyof Pick<
    ListDisplayPrefs,
    "showAvatar" | "showGroups" | "showFather" | "showAge" | "showMunicipality" | "showPhone"
  >;
  label: string;
}[] = [
  { key: "showAvatar", label: "Avatar" },
  { key: "showGroups", label: "Ομάδες" },
  { key: "showFather", label: "Πατρώνυμο" },
  { key: "showAge", label: "Ηλικία" },
  { key: "showMunicipality", label: "Δήμος" },
  { key: "showPhone", label: "Τηλέφωνο" },
];

function PreviewCard({ prefs }: { prefs: ListDisplayPrefs }) {
  const tokens = LIST_DENSITY_TOKENS[prefs.density];
  const base = LIST_FONT_PX[prefs.fontSize];
  const secondary = Math.max(11, base - 2);

  return (
    <div
      className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]/60"
      aria-hidden
    >
      <div
        className="flex items-center border-b border-[var(--border)]/70 bg-[var(--bg-card)] px-3"
        style={{
          gap: tokens.rowGap,
          paddingTop: tokens.rowPy,
          paddingBottom: tokens.rowPy,
          minHeight: tokens.minRowH,
        }}
      >
        {prefs.showAvatar ? (
          <div
            className="flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--accent-gold)]/70 to-[var(--accent-blue)]/50 font-bold text-[var(--text-primary)]"
            style={{ width: tokens.avatarSize, height: tokens.avatarSize, fontSize: Math.max(10, base - 4) }}
          >
            ΓΠ
          </div>
        ) : (
          <UserRound className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
        )}
        <div className="min-w-0 flex-1">
          <div className="font-bold text-[var(--text-primary)]" style={{ fontSize: base, lineHeight: 1.3 }}>
            Γεώργιος Παπαδόπουλος
          </div>
          {prefs.showGroups ? (
            <div className="mt-1 flex flex-wrap gap-1">
              <span className="rounded-full bg-[color-mix(in_srgb,var(--accent-gold)_18%,transparent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-gold)]">
                Εθελοντές
              </span>
            </div>
          ) : null}
          <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[var(--text-secondary)]" style={{ fontSize: secondary }}>
            {prefs.showMunicipality ? <span>Αγρίνιο</span> : null}
            {prefs.showPhone ? <span className="font-mono">69XXXXXXX</span> : null}
            {prefs.showAge ? <span>42 ετών</span> : null}
          </div>
          {prefs.showFather ? (
            <div className="mt-0.5 text-[var(--text-muted)]" style={{ fontSize: secondary }}>
              του Νικολάου
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg px-1 text-left transition-colors hover:bg-[var(--bg-elevated)]/50"
    >
      <span className="text-sm text-[var(--text-primary)]">{label}</span>
      <span
        className={cn(
          "relative h-6 w-11 shrink-0 rounded-full transition-colors",
          checked ? "bg-[var(--accent-gold)]" : "bg-[var(--bg-elevated)] ring-1 ring-[var(--border)]",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 left-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-white shadow transition-transform",
            checked && "translate-x-5",
          )}
        >
          {checked ? <Check className="h-3 w-3 text-[var(--accent-gold)]" aria-hidden /> : null}
        </span>
      </span>
    </button>
  );
}

/** Shared panel body used by popover, sheet, and settings page. */
export function ListDisplayPanel({ className }: { className?: string }) {
  const { prefs, patchPrefs } = useListDisplayPrefs();
  const previewPx = LIST_FONT_PX[prefs.fontSize];

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Προεπισκόπηση
        </p>
        <PreviewCard prefs={prefs} />
      </div>

      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Πυκνότητα
        </p>
        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]/40 p-1">
          {DENSITY_OPTIONS.map(({ value, label, Icon }) => {
            const active = prefs.density === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => patchPrefs({ density: value })}
                className={cn(
                  "flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-[11px] font-medium transition-colors",
                  active
                    ? "bg-[var(--accent-gold)] text-[var(--text-badge-on-gold)] shadow-sm"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)]",
                )}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          <Type className="h-3.5 w-3.5" aria-hidden />
          Μέγεθος γραμμάτων
        </p>
        <div className="grid grid-cols-4 gap-1 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]/40 p-1">
          {FONT_OPTIONS.map(({ value, label }) => {
            const active = prefs.fontSize === value;
            const px = LIST_FONT_PX[value];
            return (
              <button
                key={value}
                type="button"
                onClick={() => patchPrefs({ fontSize: value })}
                title={label}
                className={cn(
                  "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1.5 transition-colors",
                  active
                    ? "bg-[var(--accent-gold)] text-[var(--text-badge-on-gold)] shadow-sm"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)]",
                )}
              >
                <span className="font-bold leading-none" style={{ fontSize: Math.min(18, px) }}>
                  Αα
                </span>
                <span className="text-[9px] font-medium opacity-90">{label}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-center text-[11px] text-[var(--text-muted)]">
          Live: <span style={{ fontSize: previewPx }}>Αα</span> ({previewPx}px)
        </p>
      </div>

      <div>
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Εμφάνιση πεδίων
        </p>
        <div className="divide-y divide-[var(--border)]/60">
          {TOGGLE_FIELDS.map(({ key, label }) => (
            <ToggleRow
              key={key}
              label={label}
              checked={prefs[key]}
              onChange={(v) => patchPrefs({ [key]: v })}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
