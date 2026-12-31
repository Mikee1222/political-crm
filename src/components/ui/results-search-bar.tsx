"use client";

import { Search } from "lucide-react";
import { useEffect, useState } from "react";

type ResultsSearchBarProps = {
  value: string;
  onChange: (value: string) => void;
  resultCount: number;
  totalCount: number;
  placeholder?: string;
};

export function ResultsSearchBar({
  value,
  onChange,
  resultCount,
  totalCount,
  placeholder = "Αναζήτηση στα αποτελέσματα...",
}: ResultsSearchBarProps) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (draft !== value) onChange(draft);
    }, 300);
    return () => window.clearTimeout(t);
  }, [draft, onChange, value]);

  const filtered = draft.trim().length > 0 || value.trim().length > 0;
  const label = filtered ? `${resultCount} από ${totalCount} αποτελέσματα` : `${totalCount} αποτελέσματα`;

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]"
          aria-hidden
        />
        <input
          type="search"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--input-bg)] py-2.5 pl-9 pr-3 text-sm text-[var(--text-input)]"
        />
      </div>
      <p className="text-xs text-[var(--text-secondary)]">{label}</p>
    </div>
  );
}

export function normalizeResultSearch(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function resultSearchHaystack(parts: Array<string | null | undefined>): string {
  return normalizeResultSearch(parts.filter(Boolean).join(" "));
}
