"use client";

import { cn } from "@/lib/utils";

export type SavedFilterPreset = {
  id: string;
  name: string;
  description: string | null;
  filters: Record<string, unknown>;
  is_default: boolean;
};

export function SavedFilterPresetButtons({
  presets,
  activePresetId,
  onSelect,
}: {
  presets: SavedFilterPreset[];
  activePresetId: string | null;
  onSelect: (preset: SavedFilterPreset) => void;
}) {
  if (presets.length === 0) return null;
  return (
    <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
      <span className="shrink-0 text-[11px] font-medium uppercase tracking-wide text-[var(--text-label)]">
        Προεπιλογές:
      </span>
      {presets.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => onSelect(p)}
          className={cn(
            "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-all duration-200",
            activePresetId === p.id
              ? "border-[var(--accent-gold)] bg-[color-mix(in_srgb,var(--accent-gold)_18%,var(--bg-elevated))] text-[var(--accent-gold)] shadow-[0_0_8px_color-mix(in_srgb,var(--accent-gold)_25%,transparent)]"
              : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--accent-gold)]/40 hover:text-[var(--text-primary)]",
          )}
          title={p.description ?? undefined}
        >
          {p.is_default && <span className="mr-1">★</span>}
          {p.name}
        </button>
      ))}
    </div>
  );
}
