"use client";

import { Calendar, FileText, FolderOpen, Users } from "lucide-react";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from "react";
import { FilterSection } from "@/components/contacts/search/filter-section";
import { FilterFieldChips } from "@/components/contacts/search/filter-field-chips";
import { ContactSearchCombobox } from "@/components/requests/contact-search-combobox";
import { SearchableMultiSelect } from "@/components/ui/searchable-multi-select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { SearchFilterActions } from "@/components/search/search-filter-actions";
import { SearchFilterInput, searchFilterInputClass } from "@/components/search/search-filter-input";
import { useRequestFilterOptions } from "@/hooks/use-request-filter-options";
import type { RequestListFilters } from "@/lib/requests-filters";
import { REQUEST_STATUSES } from "@/lib/request-statuses";
import { cn } from "@/lib/utils";

const filterLabelClass = "mb-1.5 block text-xs font-medium text-[var(--text-secondary)]";

export type RequestSearchFiltersPanelHandle = {
  runSearch: () => void;
};

function sectionDefaultOpen(sheetMode: boolean, isFirst: boolean, hasActive: boolean) {
  if (!sheetMode) return true;
  return isFirst || hasActive;
}

export const RequestSearchFiltersPanel = forwardRef<
  RequestSearchFiltersPanelHandle,
  {
    filters: RequestListFilters;
    onChange: (f: RequestListFilters) => void;
    onSearch: (f: RequestListFilters) => void;
    onClear: () => void;
    sheetMode?: boolean;
    onCloseSheet?: () => void;
    hideActions?: boolean;
  }
>(function RequestSearchFiltersPanel(
  {
    filters,
    onChange,
    onSearch,
    onClear,
    sheetMode = false,
    onCloseSheet,
    hideActions = false,
  },
  ref,
) {
  const [draft, setDraft] = useState<RequestListFilters>(filters);
  const { loading, categoryOptions, assigneeOptions } = useRequestFilterOptions();

  useEffect(() => {
    setDraft(filters);
  }, [filters]);

  const statusOptions = useMemo(
    () => REQUEST_STATUSES.map((s) => ({ value: s, label: s })),
    [],
  );

  const patch = (p: Partial<RequestListFilters>) => setDraft((prev) => ({ ...prev, ...p }));

  const applyAndSearch = () => {
    onChange(draft);
    onSearch(draft);
  };

  useImperativeHandle(ref, () => ({ runSearch: applyAndSearch }));

  const peopleActive =
    Boolean(draft.requester_contact_id) ||
    Boolean(draft.affected_contact_id) ||
    Boolean(draft.helper_contact_id);
  const categoriesActive = draft.category_ids.length > 0 || draft.exclude_category_ids.length > 0;
  const detailsActive =
    Boolean(draft.request_code.trim()) ||
    Boolean(draft.status) ||
    Boolean(draft.handler_id) ||
    Boolean(draft.search.trim()) ||
    Boolean(draft.notes.trim());
  const datesActive = Boolean(draft.created_from) || Boolean(draft.created_to);

  return (
    <div
      className={cn(
        "flex min-h-0 flex-col overflow-x-hidden",
        sheetMode ? "min-h-0 flex-1" : "h-full",
      )}
    >
      <div
        className={cn(
          "space-y-4",
          sheetMode ? "pb-4" : "min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 pb-4",
        )}
      >
        <FilterSection
          title="Πρόσωπα Αιτήματος"
          icon={Users}
          defaultOpen={sectionDefaultOpen(sheetMode, true, peopleActive)}
        >
          <ContactSearchCombobox
            label="Αιτών (επαφή)"
            valueId={draft.requester_contact_id}
            onChange={(id, displayName) =>
              patch({
                requester_contact_id: id,
                requester_name: displayName ?? "",
              })
            }
            placeholder="Όνομα ή τηλέφωνο..."
          />
          <ContactSearchCombobox
            label="Επηρεαζόμενος"
            valueId={draft.affected_contact_id}
            onChange={(id, displayName) =>
              patch({
                affected_contact_id: id,
                affected_name: displayName ?? "",
              })
            }
            placeholder="Όνομα ή τηλέφωνο..."
          />
          <ContactSearchCombobox
            label="Βοηθός"
            valueId={draft.helper_contact_id}
            onChange={(id, displayName) =>
              patch({
                helper_contact_id: id,
                helper_name: displayName ?? "",
              })
            }
            placeholder="Όνομα ή τηλέφωνο..."
          />
        </FilterSection>

        <FilterSection
          title="Κατηγορίες Αιτήματος"
          icon={FolderOpen}
          defaultOpen={sectionDefaultOpen(sheetMode, false, categoriesActive)}
        >
          <div>
            <label className={filterLabelClass}>Συμπερίληψη κατηγοριών</label>
            <SearchableMultiSelect
              options={categoryOptions}
              values={draft.category_ids}
              onToggle={(name) =>
                patch({
                  category_ids: draft.category_ids.includes(name)
                    ? draft.category_ids.filter((x) => x !== name)
                    : [...draft.category_ids, name],
                })
              }
              placeholder="Επιλέξτε κατηγορίες..."
              loading={loading}
              loadingText="Φόρτωση κατηγοριών..."
            />
            <FilterFieldChips
              items={draft.category_ids.map((name) => ({
                key: name,
                label: name,
              }))}
              onRemove={(name) => patch({ category_ids: draft.category_ids.filter((x) => x !== name) })}
            />
          </div>
          <div>
            <label className={filterLabelClass}>Εξαίρεση κατηγοριών</label>
            <SearchableMultiSelect
              options={categoryOptions}
              values={draft.exclude_category_ids}
              onToggle={(name) =>
                patch({
                  exclude_category_ids: draft.exclude_category_ids.includes(name)
                    ? draft.exclude_category_ids.filter((x) => x !== name)
                    : [...draft.exclude_category_ids, name],
                })
              }
              placeholder="Εξαίρεση..."
              loading={loading}
              loadingText="Φόρτωση κατηγοριών..."
            />
            <FilterFieldChips
              items={draft.exclude_category_ids.map((name) => ({
                key: name,
                label: name,
              }))}
              onRemove={(name) =>
                patch({ exclude_category_ids: draft.exclude_category_ids.filter((x) => x !== name) })
              }
            />
          </div>
        </FilterSection>

        <FilterSection
          title="Στοιχεία Αιτήματος"
          icon={FileText}
          defaultOpen={sectionDefaultOpen(sheetMode, false, detailsActive)}
        >
          <div>
            <label className={filterLabelClass} htmlFor="rs-code">
              Κωδικός αιτήματος
            </label>
            <SearchFilterInput
              id="rs-code"
              value={draft.request_code}
              onChange={(e) => patch({ request_code: e.target.value })}
              placeholder="π.χ. AIT-00042"
            />
          </div>
          <div>
            <label className={filterLabelClass} htmlFor="rs-status">
              Κατάσταση
            </label>
            <SearchableSelect
              id="rs-status"
              options={statusOptions}
              value={draft.status}
              onChange={(status) => patch({ status })}
              placeholder="— όλες —"
            />
          </div>
          <div>
            <label className={filterLabelClass} htmlFor="rs-handler">
              Υπεύθυνος / Χειριστής
            </label>
            <SearchableSelect
              id="rs-handler"
              options={assigneeOptions}
              value={draft.handler_id}
              onChange={(handler_id) => patch({ handler_id })}
              placeholder="— όλοι —"
              loading={loading}
              loadingText="Φόρτωση χειριστών..."
            />
          </div>
          <div>
            <label className={filterLabelClass} htmlFor="rs-search">
              Γενική αναζήτηση
            </label>
            <SearchFilterInput
              id="rs-search"
              withSearchIcon
              value={draft.search}
              onChange={(e) => patch({ search: e.target.value })}
              placeholder="Τίτλος, περιγραφή..."
            />
          </div>
          <div>
            <label className={filterLabelClass} htmlFor="rs-notes">
              Σημειώσεις
            </label>
            <SearchFilterInput
              id="rs-notes"
              value={draft.notes}
              onChange={(e) => patch({ notes: e.target.value })}
              placeholder="Κείμενο σημείωσης..."
            />
          </div>
        </FilterSection>

        <FilterSection
          title="Ημερομηνίες"
          icon={Calendar}
          defaultOpen={sectionDefaultOpen(sheetMode, false, datesActive)}
        >
          <div>
            <label className={filterLabelClass} htmlFor="rs-from">
              Δημιουργία από
            </label>
            <input
              id="rs-from"
              type="date"
              className={cn(searchFilterInputClass, "px-3 [color-scheme:dark]")}
              value={draft.created_from}
              onChange={(e) => patch({ created_from: e.target.value })}
            />
          </div>
          <div>
            <label className={filterLabelClass} htmlFor="rs-to">
              Δημιουργία έως
            </label>
            <input
              id="rs-to"
              type="date"
              className={cn(searchFilterInputClass, "px-3 [color-scheme:dark]")}
              value={draft.created_to}
              onChange={(e) => patch({ created_to: e.target.value })}
            />
          </div>
        </FilterSection>
      </div>

      {!hideActions ? (
        <SearchFilterActions
          onSearch={applyAndSearch}
          onClear={onClear}
          onClose={onCloseSheet}
          sheetMode={sheetMode}
        />
      ) : null}
    </div>
  );
});
