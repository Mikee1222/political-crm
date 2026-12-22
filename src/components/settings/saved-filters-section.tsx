"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { lux } from "@/lib/luxury-styles";
import { fetchWithTimeout } from "@/lib/client-fetch";
import { CenteredModal } from "@/components/ui/centered-modal";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import type { ContactGroupRow } from "@/lib/contact-groups";
import { dedupeContactGroupsById } from "@/lib/contact-groups";
import { buildGroupNameToIdMap } from "@/lib/contact-group-members";
import { applySavedFilterJson } from "@/lib/contacts-filters";
import { cn } from "@/lib/utils";

type SavedFilterRow = {
  id: string;
  name: string;
  description: string | null;
  filters: Record<string, unknown>;
  created_at: string;
  is_default?: boolean;
  sort_order?: number;
};

function groupIdsFromSavedJson(
  filters: Record<string, unknown>,
  groupNameLowerToId: Map<string, string>,
): { include: string[]; exclude: string[] } {
  const resolved = applySavedFilterJson(filters, groupNameLowerToId);
  return {
    include: [...resolved.group_ids, ...(resolved.group_id ? [resolved.group_id] : [])].filter(
      (id, i, arr) => arr.indexOf(id) === i,
    ),
    exclude: resolved.exclude_group_ids,
  };
}

function GroupCheckboxList({
  groups,
  selected,
  onToggle,
  search,
  onSearch,
  emptyLabel,
}: {
  groups: ContactGroupRow[];
  selected: string[];
  onToggle: (id: string) => void;
  search: string;
  onSearch: (v: string) => void;
  emptyLabel: string;
}) {
  const q = search.trim().toLowerCase();
  const visible = q
    ? groups.filter((g) => g.name.toLowerCase().includes(q))
    : groups;
  return (
    <div className="mt-2 space-y-2">
      <input
        className={lux.input}
        value={search}
        onChange={(e) => onSearch(e.target.value)}
        placeholder="Αναζήτηση ομάδας..."
      />
      <div className="max-h-40 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-2">
        {visible.length === 0 ? (
          <p className="px-1 py-2 text-xs text-[var(--text-muted)]">{emptyLabel}</p>
        ) : (
          visible.map((g) => {
            const checked = selected.includes(g.id);
            return (
              <label
                key={g.id}
                className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1.5 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-card)]"
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--accent-gold)]"
                  checked={checked}
                  onChange={() => onToggle(g.id)}
                />
                <span className="min-w-0 truncate">{g.name}</span>
              </label>
            );
          })
        )}
      </div>
    </div>
  );
}

function FilterModal({
  open,
  initial,
  groups,
  onClose,
  onSave,
}: {
  open: boolean;
  initial: SavedFilterRow | null;
  groups: ContactGroupRow[];
  onClose: () => void;
  onSave: () => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [includeIds, setIncludeIds] = useState<string[]>([]);
  const [excludeIds, setExcludeIds] = useState<string[]>([]);
  const [includeSearch, setIncludeSearch] = useState("");
  const [excludeSearch, setExcludeSearch] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const groupNameLowerToId = useMemo(() => buildGroupNameToIdMap(groups), [groups]);

  useEffect(() => {
    if (!open) return;
    setErr(null);
    setIncludeSearch("");
    setExcludeSearch("");
    if (initial) {
      setName(initial.name);
      setDescription(initial.description ?? "");
      const ids = groupIdsFromSavedJson(initial.filters ?? {}, groupNameLowerToId);
      setIncludeIds(ids.include);
      setExcludeIds(ids.exclude);
    } else {
      setName("");
      setDescription("");
      setIncludeIds([]);
      setExcludeIds([]);
    }
  }, [open, initial, groupNameLowerToId]);

  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const save = async () => {
    setErr(null);
    const n = name.trim();
    if (!n) {
      setErr("Όνομα απαιτείται");
      return;
    }
    const prev = initial?.filters && typeof initial.filters === "object" ? { ...initial.filters } : {};
    delete prev.group_id;
    delete prev.group_ids;
    delete prev.groups_include;
    delete prev.groups_exclude;
    delete prev.exclude_group_ids;
    const filters: Record<string, unknown> = {
      ...prev,
      groups_exclude: excludeIds,
      groups_include: includeIds,
    };
    setSaving(true);
    try {
      if (initial) {
        const res = await fetchWithTimeout(`/api/saved-filters/${initial.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: n, description: description.trim() || null, filters }),
        });
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          setErr(j.error ?? "Σφάλμα");
          return;
        }
      } else {
        const res = await fetchWithTimeout("/api/saved-filters", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: n, description: description.trim() || null, filters }),
        });
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          setErr(j.error ?? "Σφάλμα");
          return;
        }
      }
      onSave();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <CenteredModal
      open={open}
      onClose={onClose}
      title={initial ? "Επεξεργασία φίλτρου" : "Νέο αποθηκευμένο φίλτρο"}
      className="max-w-lg"
      footer={
        <>
          <button type="button" className={lux.btnSecondary} onClick={onClose} disabled={saving}>
            Άκυρο
          </button>
          <FormSubmitButton type="button" variant="gold" loading={saving} onClick={() => void save()}>
            Αποθήκευση
          </FormSubmitButton>
        </>
      }
    >
      {err && <p className="mb-3 text-sm text-amber-200">{err}</p>}
      <label className="block">
        <span className={lux.label}>Όνομα (μοναδικό)</span>
        <input className={lux.input} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="mt-3 block">
        <span className={lux.label}>Περιγραφή</span>
        <input
          className={lux.input}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Π.χ. Αρνητικός, δεν απαντά, …"
        />
      </label>
      <div className="mt-3">
        <span className={lux.label}>Ομάδες προς εξαίρεση</span>
        <GroupCheckboxList
          groups={groups}
          selected={excludeIds}
          onToggle={(id) => setExcludeIds((prev) => toggle(prev, id))}
          search={excludeSearch}
          onSearch={setExcludeSearch}
          emptyLabel="Καμία ομάδα"
        />
      </div>
      <div className="mt-3">
        <span className={lux.label}>Ομάδες προς συμπερίληψη</span>
        <GroupCheckboxList
          groups={groups}
          selected={includeIds}
          onToggle={(id) => setIncludeIds((prev) => toggle(prev, id))}
          search={includeSearch}
          onSearch={setIncludeSearch}
          emptyLabel="Καμία ομάδα"
        />
      </div>
    </CenteredModal>
  );
}

export function SavedFiltersSection({ isAdmin }: { isAdmin: boolean }) {
  const [rows, setRows] = useState<SavedFilterRow[]>([]);
  const [groups, setGroups] = useState<ContactGroupRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState<SavedFilterRow | null | "new">(null);
  const [del, setDel] = useState<SavedFilterRow | null>(null);

  const nameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const g of groups) m.set(g.id, g.name);
    return m;
  }, [groups]);
  const groupNameLowerToId = useMemo(() => buildGroupNameToIdMap(groups), [groups]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [gr, fr] = await Promise.all([
        fetchWithTimeout("/api/groups").then((r) => r.json() as Promise<{ groups?: ContactGroupRow[] }>),
        fetchWithTimeout("/api/saved-filters").then((r) => r.json() as Promise<{ saved_filters?: SavedFilterRow[] }>),
      ]);
      setGroups(dedupeContactGroupsById(gr.groups ?? []));
      setRows(fr.saved_filters ?? []);
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className={lux.card}>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className={lux.pageTitle + " mb-1"}>Αποθηκευμένα φίλτρα</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Συντομεύσεις για γρήγορα φίλτρα στις επαφές (όλοι οι χρήστες) · διαχείριση: διαχειριστής
          </p>
        </div>
        {isAdmin && (
          <button type="button" className={lux.btnPrimary + " w-full !py-2.5 sm:w-auto"} onClick={() => setEdit("new")}>
            Νέο σετ φίλτρων
          </button>
        )}
      </div>
      {loading && <p className="text-sm text-[var(--text-muted)]">Φόρτωση…</p>}
      {!loading && rows.length === 0 && (
        <p className="text-sm text-[var(--text-secondary)]">
          Καμία εγγραφή. {isAdmin ? "Προσθέστε από πάνω." : "Ο διαχειριστής μπορεί να δημιουργήσει προεπιλογές."}
        </p>
      )}
      {!loading && rows.length > 0 && (
        <div className="w-full min-w-0 overflow-x-auto rounded-lg border border-[var(--border)]">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className={lux.tableHead + " border-b border-[var(--border)]"}>
                <th className="p-3 pl-4 text-left">Όνομα</th>
                <th className="p-3">Περιγραφή</th>
                <th className="p-3 min-w-[220px]">Περίληψη</th>
                {isAdmin && <th className="p-3 pr-4 text-right">Ενέργειες</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const ids = groupIdsFromSavedJson(r.filters, groupNameLowerToId);
                return (
                  <tr key={r.id} className="border-b border-[var(--border)] last:border-0 hover:bg-[var(--bg-elevated)]">
                    <td className="p-3 pl-4 font-medium text-[var(--text-primary)]">
                      {r.is_default ? <span className="mr-1 text-[var(--accent-gold)]">★</span> : null}
                      {r.name}
                    </td>
                    <td className="p-3 text-[var(--text-secondary)]">{r.description ?? "—"}</td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-1">
                        {ids.exclude.map((id) => (
                          <span
                            key={`ex-${id}`}
                            className={cn(
                              "inline-flex max-w-full truncate rounded-full border px-2 py-0.5 text-[11px] font-medium",
                              "border-red-500/35 bg-red-500/15 text-red-200",
                            )}
                          >
                            − {nameById.get(id) ?? id}
                          </span>
                        ))}
                        {ids.include.map((id) => (
                          <span
                            key={`in-${id}`}
                            className={cn(
                              "inline-flex max-w-full truncate rounded-full border px-2 py-0.5 text-[11px] font-medium",
                              "border-emerald-500/35 bg-emerald-500/15 text-emerald-200",
                            )}
                          >
                            + {nameById.get(id) ?? id}
                          </span>
                        ))}
                        {ids.exclude.length === 0 && ids.include.length === 0 ? (
                          <span className="text-xs text-[var(--text-muted)]">—</span>
                        ) : null}
                      </div>
                    </td>
                    {isAdmin && (
                      <td className="p-3 pr-4 text-right">
                        <div className="flex flex-wrap justify-end gap-1">
                          <button
                            type="button"
                            className={lux.btnSecondary + " !px-2 !py-1.5 text-xs"}
                            onClick={() => setEdit(r)}
                          >
                            Επεξεργασία
                          </button>
                          <button type="button" className={lux.btnDanger + " !px-2 !py-1.5 text-xs"} onClick={() => setDel(r)}>
                            Διαγραφή
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {isAdmin && (
        <FilterModal
          open={edit !== null}
          initial={edit && edit !== "new" ? edit : null}
          groups={groups}
          onClose={() => setEdit(null)}
          onSave={load}
        />
      )}

      {isAdmin && del && (
        <CenteredModal
          open={!!del}
          onClose={() => setDel(null)}
          title="Διαγραφή φίλτρου"
          className="max-w-sm"
          footer={
            <>
              <button type="button" className={lux.btnSecondary} onClick={() => setDel(null)}>
                Άκυρο
              </button>
              <button
                type="button"
                className={lux.btnDanger}
                onClick={() => {
                  void (async () => {
                    const res = await fetchWithTimeout(`/api/saved-filters/${del.id}`, { method: "DELETE" });
                    if (res.ok) {
                      setDel(null);
                      await load();
                    }
                  })();
                }}
              >
                Διαγραφή
              </button>
            </>
          }
        >
          <p className="text-sm text-[var(--text-primary)]">Να διαγραφεί το &quot;{del.name}&quot;;</p>
        </CenteredModal>
      )}
    </section>
  );
}
