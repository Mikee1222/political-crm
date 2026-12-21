"use client";

import { Filter, Printer, SlidersHorizontal } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CrmErrorBoundary } from "@/components/crm-error-boundary";
import { PrintOptionsDialog } from "@/components/print/print-options-dialog";
import { useFormToast } from "@/contexts/form-toast-context";
import { useResolveAuthorName } from "@/contexts/staff-aliases-context";
import type { PrintOptions, PrintRow } from "@/lib/print/types";
import { applyPrintRange } from "@/lib/print/transform";
import { PRINT_FETCH_TIMEOUT_MS } from "@/lib/print/execute-print";
import {
  buildRequestSearchFilterChips,
  RequestSearchFilterChips,
} from "@/components/requests/search/request-search-filter-chips";
import { RequestSearchFiltersPanel } from "@/components/requests/search/request-search-filters-panel";
import {
  RequestSearchResultCard,
  type RequestSearchResult,
} from "@/components/requests/search/request-search-result-card";
import { ActiveFilterSummaryChip } from "@/components/search/active-filter-summary-chip";
import { FilterSidebarToggle } from "@/components/search/filter-sidebar-toggle";
import { RestoredSearchBanner } from "@/components/search/restored-search-banner";
import { SearchPagination } from "@/components/search/search-pagination";
import { SearchResultsHeader } from "@/components/search/search-results-header";
import { SearchResultsOverlay } from "@/components/search/search-results-overlay";
import { MobileFilterSheet } from "@/components/mobile/mobile-filter-sheet";
import { SearchFilterActions } from "@/components/search/search-filter-actions";
import type { RequestSearchFiltersPanelHandle } from "@/components/requests/search/request-search-filters-panel";
import { ListDisplayControl } from "@/components/lists/list-display-control";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { useContactTabs } from "@/contexts/contact-tabs-context";
import { fetchWithTimeout } from "@/lib/client-fetch";
import {
  getDefaultRequestFilters,
  requestFiltersToSearchParams,
  searchParamsToRequestFilters,
  type RequestListFilters,
} from "@/lib/requests-filters";
import { useRequestFilterOptions } from "@/hooks/use-request-filter-options";
import { useRequestStatusColors } from "@/hooks/use-request-status-colors";
import { lux } from "@/lib/luxury-styles";
import { buildActiveFilterSummaryLabel } from "@/lib/search-filter-summary";
import {
  clearRequestsSearchNav,
  clearSearchSessionState,
  consumeSearchFreshIntent,
  loadRequestsSearchNav,
  loadSearchSessionState,
  REQUESTS_SEARCH_FRESH_KEY,
  REQUESTS_SEARCH_STATE_KEY,
  saveRequestsSearchNav,
  saveSearchSessionState,
  SEARCH_FRESH_EVENT,
} from "@/lib/search-session-state";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;
const FILTERS_WIDTH = 320;
const STORAGE_FILTERS_OPEN = "crm-request-search-filters-open";
const SLOW_SEARCH_MS = 500;

function readSearchScrollY(nested: HTMLElement | null): number {
  if (nested && nested.scrollHeight > nested.clientHeight + 2) return nested.scrollTop;
  const main = document.querySelector(".main-scroll");
  return main instanceof HTMLElement ? main.scrollTop : window.scrollY;
}

function restoreSearchScrollY(nested: HTMLElement | null, scrollY: number) {
  if (nested && window.matchMedia("(min-width: 1024px)").matches) {
    nested.scrollTo({ top: scrollY });
    return;
  }
  const main = document.querySelector(".main-scroll");
  if (main instanceof HTMLElement) main.scrollTo({ top: scrollY });
  else window.scrollTo({ top: scrollY });
}

function RequestSearchPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { openRequestTab } = useContactTabs();
  const { colors: statusColors } = useRequestStatusColors();
  const { categoryNames, handlerNames } = useRequestFilterOptions();
  const { showToast } = useFormToast();
  const resolveName = useResolveAuthorName();

  const [draftFilters, setDraftFilters] = useState<RequestListFilters>(getDefaultRequestFilters);
  const [appliedFilters, setAppliedFilters] = useState<RequestListFilters | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [requests, setRequests] = useState<RequestSearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [slowSearch, setSlowSearch] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(true);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [restoredFromCache, setRestoredFromCache] = useState(false);
  const loadSeqRef = useRef(0);
  const sessionInitRef = useRef(false);
  const skipUrlSyncOnceRef = useRef(false);
  const restoredFingerprintRef = useRef<string | null>(null);
  const resultsScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileFiltersPanelRef = useRef<RequestSearchFiltersPanelHandle | null>(null);
  const stateSnapshotRef = useRef({
    hasSearched: false,
    appliedFilters: null as RequestListFilters | null,
    page: 1,
    requests: [] as RequestSearchResult[],
    total: 0,
  });

  const requestSearchFingerprint = useCallback((f: RequestListFilters, pageNum: number) => {
    return requestFiltersToSearchParams({ ...f, page: String(pageNum) }).toString();
  }, []);

  const persistRequestsNavFromResults = useCallback(
    (list: RequestSearchResult[], totalCount: number) => {
      const pageIds = list.map((r) => r.id);
      const labels: Record<string, string> = {};
      for (const row of list) {
        labels[row.id] =
          (row.request_code != null ? `#${row.request_code} ` : "") + row.title;
      }
      const existing = loadRequestsSearchNav();
      if (
        existing?.ids.length &&
        (existing.total ?? 0) === totalCount &&
        existing.ids.length >= totalCount
      ) {
        saveRequestsSearchNav(existing.ids, {
          labels: { ...(existing.labels ?? {}), ...labels },
          total: totalCount,
        });
        return;
      }

      // Current page only — no background pagination of /api/requests.
      saveRequestsSearchNav(pageIds, {
        labels: { ...(existing?.labels ?? {}), ...labels },
        total: totalCount,
      });
    },
    [],
  );

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_FILTERS_OPEN);
      if (stored === "0") setFiltersOpen(false);
    } catch {
      /* ignore */
    }
  }, []);

  stateSnapshotRef.current = {
    hasSearched,
    appliedFilters,
    page,
    requests,
    total,
  };

  const persistSearchState = useCallback(() => {
    const snap = stateSnapshotRef.current;
    if (!snap.hasSearched || !snap.appliedFilters) return;
    const urlQuery =
      typeof window !== "undefined" ? window.location.search.replace(/^\?/, "") : undefined;
    saveSearchSessionState(REQUESTS_SEARCH_STATE_KEY, {
      filters: { ...snap.appliedFilters },
      page: snap.page,
      results: snap.requests,
      total: snap.total,
      scrollY: readSearchScrollY(resultsScrollRef.current),
      urlQuery,
    });
  }, []);

  const applyCachedResults = useCallback(
    (cached: {
      results: RequestSearchResult[];
      total: number;
      scrollY: number;
      filters: RequestListFilters;
      page: number;
    }) => {
      restoredFingerprintRef.current = requestSearchFingerprint(cached.filters, cached.page);
      setRequests(cached.results);
      setTotal(cached.total);
      setRestoredFromCache(true);
      const scrollTarget = cached.scrollY;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          restoreSearchScrollY(resultsScrollRef.current, scrollTarget);
        });
      });
    },
    [requestSearchFingerprint],
  );

  useEffect(() => {
    if (sessionInitRef.current) return;
    sessionInitRef.current = true;

    if (consumeSearchFreshIntent(REQUESTS_SEARCH_FRESH_KEY)) {
      clearSearchSessionState(REQUESTS_SEARCH_STATE_KEY);
      clearRequestsSearchNav();
      return;
    }

    const cached = loadSearchSessionState<RequestListFilters, RequestSearchResult>(
      REQUESTS_SEARCH_STATE_KEY,
    );
    if (!cached?.filters) return;

    const urlRan = searchParams.get("ran") === "1";
    const f = { ...cached.filters };
    const pageNum = Math.max(1, cached.page || 1);

    skipUrlSyncOnceRef.current = !urlRan;
    setDraftFilters(f);
    setAppliedFilters(f);
    setHasSearched(true);
    setPage(pageNum);
    applyCachedResults({
      results: cached.results,
      total: cached.total,
      scrollY: cached.scrollY,
      filters: f,
      page: pageNum,
    });
    persistRequestsNavFromResults(cached.results, cached.total);

    if (!urlRan) {
      const params =
        cached.urlQuery != null && cached.urlQuery.length > 0
          ? new URLSearchParams(cached.urlQuery)
          : requestFiltersToSearchParams({ ...f, page: String(pageNum) });
      if (!params.get("ran")) params.set("ran", "1");
      router.replace(`/requests/search?${params.toString()}`, { scroll: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only restore
  }, []);

  useEffect(() => {
    const onFresh = (ev: Event) => {
      const detail = (ev as CustomEvent<{ freshKey?: string }>).detail;
      if (detail?.freshKey !== REQUESTS_SEARCH_FRESH_KEY) return;
      consumeSearchFreshIntent(REQUESTS_SEARCH_FRESH_KEY);
      clearSearchSessionState(REQUESTS_SEARCH_STATE_KEY);
      clearRequestsSearchNav();
      restoredFingerprintRef.current = null;
      setRestoredFromCache(false);
      const d = getDefaultRequestFilters();
      setDraftFilters(d);
      setAppliedFilters(null);
      setHasSearched(false);
      setRequests([]);
      setTotal(0);
      setPage(1);
      router.replace("/requests/search", { scroll: false });
    };
    window.addEventListener(SEARCH_FRESH_EVENT, onFresh);
    return () => window.removeEventListener(SEARCH_FRESH_EVENT, onFresh);
  }, [router]);

  const syncFromUrl = useCallback(() => {
    const sp = new URLSearchParams(searchParams.toString());
    const ran = sp.get("ran") === "1";
    const f = searchParamsToRequestFilters(sp, getDefaultRequestFilters());
    const nextPage = Math.max(1, parseInt(f.page || "1", 10) || 1);
    setDraftFilters(f);
    if (!ran) return;
    setHasSearched(true);
    setPage(nextPage);
    setAppliedFilters((prev) => {
      if (prev && requestSearchFingerprint(prev, nextPage) === requestSearchFingerprint(f, nextPage)) {
        return prev;
      }
      return f;
    });
  }, [searchParams, requestSearchFingerprint]);

  useEffect(() => {
    if (skipUrlSyncOnceRef.current) {
      skipUrlSyncOnceRef.current = false;
      return;
    }
    syncFromUrl();
  }, [syncFromUrl]);

  const loadResults = useCallback(async (f: RequestListFilters, pageNum: number) => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      const params = requestFiltersToSearchParams({ ...f, page: String(pageNum) });
      params.set("page_size", String(PAGE_SIZE));
      // Skip redundant status-count fan-out on advanced search; list already has count.
      params.set("skip_counts", "1");
      const res = await fetchWithTimeout(`/api/requests?${params.toString()}`);
      const data = (await res.json().catch(() => ({}))) as {
        data?: RequestSearchResult[];
        requests?: RequestSearchResult[];
        count?: number;
      };
      if (seq !== loadSeqRef.current) return;
      if (!res.ok) {
        setRequests([]);
        setTotal(0);
        return;
      }
      const list = data.data ?? data.requests ?? [];
      const totalCount = typeof data.count === "number" ? data.count : list.length;
      setRequests(list);
      setTotal(totalCount);
      setRestoredFromCache(false);
      persistRequestsNavFromResults(list, totalCount);
    } catch {
      if (seq !== loadSeqRef.current) return;
      setRequests([]);
      setTotal(0);
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [persistRequestsNavFromResults]);

  useEffect(() => {
    if (!loading) {
      setSlowSearch(false);
      return;
    }
    const t = window.setTimeout(() => setSlowSearch(true), SLOW_SEARCH_MS);
    return () => window.clearTimeout(t);
  }, [loading]);

  useEffect(() => {
    if (!hasSearched || !appliedFilters) return;
    if (
      restoredFingerprintRef.current != null &&
      restoredFingerprintRef.current === requestSearchFingerprint(appliedFilters, page)
    ) {
      return;
    }
    restoredFingerprintRef.current = null;
    void loadResults(appliedFilters, page);
  }, [hasSearched, appliedFilters, page, loadResults, requestSearchFingerprint]);

  const runSearch = useCallback(
    (f: RequestListFilters) => {
      clearSearchSessionState(REQUESTS_SEARCH_STATE_KEY);
      clearRequestsSearchNav();
      restoredFingerprintRef.current = null;
      setRestoredFromCache(false);
      setMobileFiltersOpen(false);
      const next = { ...f, page: "1" };
      setDraftFilters(next);
      setAppliedFilters(next);
      setHasSearched(true);
      setPage(1);
      const params = requestFiltersToSearchParams(next);
      params.set("ran", "1");
      router.replace(`/requests/search?${params.toString()}`, { scroll: false });
    },
    [router],
  );

  const toggleFiltersOpen = () => {
    setFiltersOpen((v) => {
      const next = !v;
      try {
        localStorage.setItem(STORAGE_FILTERS_OPEN, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const clearFilters = () => {
    clearSearchSessionState(REQUESTS_SEARCH_STATE_KEY);
    restoredFingerprintRef.current = null;
    setRestoredFromCache(false);
    const d = getDefaultRequestFilters();
    setDraftFilters(d);
    setAppliedFilters(null);
    setHasSearched(false);
    setRequests([]);
    setTotal(0);
    setPage(1);
    router.replace("/requests/search", { scroll: false });
  };

  const chips = useMemo(
    () =>
      appliedFilters ? buildRequestSearchFilterChips(appliedFilters, categoryNames, handlerNames) : [],
    [appliedFilters, categoryNames, handlerNames],
  );

  const filterSummaryLabel = useMemo(
    () =>
      buildActiveFilterSummaryLabel(chips, {
        requestFilters: appliedFilters ?? undefined,
      }),
    [chips, appliedFilters],
  );

  const dismissChip = (key: string) => {
    if (!appliedFilters) return;
    const f = { ...appliedFilters };
    if (key === "search") f.search = "";
    else if (key === "status") f.status = "";
    else if (key === "requester_contact_id") {
      f.requester_contact_id = "";
      f.requester_name = "";
    } else if (key === "affected_contact_id") {
      f.affected_contact_id = "";
      f.affected_name = "";
    } else if (key === "helper_contact_id") {
      f.helper_contact_id = "";
      f.helper_name = "";
    }
    else if (key === "request_code") f.request_code = "";
    else if (key === "handler_id") f.handler_id = "";
    else if (key === "notes") f.notes = "";
    else if (key === "created_from") f.created_from = "";
    else if (key === "created_to") f.created_to = "";
    else if (key.startsWith("cat:")) {
      const id = key.slice(4);
      f.category_ids = f.category_ids.filter((x) => x !== id);
    } else if (key.startsWith("excat:")) {
      const id = key.slice(6);
      f.exclude_category_ids = f.exclude_category_ids.filter((x) => x !== id);
    }
    setDraftFilters(f);
    runSearch(f);
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const toPrintRow = useCallback(
    (r: RequestSearchResult): PrintRow => {
      const contact = r.contacts
        ? `${r.contacts.first_name} ${r.contacts.last_name}`.trim()
        : "";
      return {
        id: r.id,
        request_code: r.request_code,
        contact_name: contact,
        category: r.category,
        status: r.status,
        assignee: r.assigned_to ? resolveName(r.assigned_to) : "",
        created_at: r.created_at,
        title: r.title,
      };
    },
    [resolveName],
  );

  const printSampleRows = useMemo(() => requests.map(toPrintRow), [requests, toPrintRow]);

  const fetchPrintRows = useCallback(
    async (opts: PrintOptions): Promise<PrintRow[]> => {
      if (opts.rangeMode === "current_page" || !appliedFilters) {
        return applyPrintRange(printSampleRows, "current_page", {
          firstN: opts.firstN,
          fromRow: opts.fromRow,
          toRow: opts.toRow,
        });
      }

      const all: PrintRow[] = [];
      const pageSize = 100;
      const maxPages = Math.max(1, Math.ceil(Math.min(total, 10_000) / pageSize));
      for (let p = 1; p <= maxPages; p++) {
        const params = requestFiltersToSearchParams({ ...appliedFilters, page: String(p) });
        params.set("page_size", String(pageSize));
        params.set("skip_counts", "1");
        const res = await fetchWithTimeout(`/api/requests?${params.toString()}`, {
          timeoutMs: PRINT_FETCH_TIMEOUT_MS,
        });
        if (!res.ok) throw new Error("Αποτυχία φόρτωσης αιτημάτων για εκτύπωση.");
        const data = (await res.json().catch(() => ({}))) as {
          data?: RequestSearchResult[];
          requests?: RequestSearchResult[];
        };
        const list = data.data ?? data.requests ?? [];
        if (!list.length) break;
        for (const row of list) all.push(toPrintRow(row));
        if (list.length < pageSize) break;
      }
      return all;
    },
    [appliedFilters, printSampleRows, toPrintRow, total],
  );

  const filtersPanel = (
    <RequestSearchFiltersPanel
      filters={draftFilters}
      onChange={setDraftFilters}
      onSearch={runSearch}
      onClear={clearFilters}
    />
  );

  const mobileFiltersPanel = (
    <RequestSearchFiltersPanel
      ref={mobileFiltersPanelRef}
      filters={draftFilters}
      onChange={setDraftFilters}
      onSearch={runSearch}
      onClear={clearFilters}
      sheetMode
      hideActions
      onCloseSheet={() => setMobileFiltersOpen(false)}
    />
  );

  return (
    <div className={cn(lux.pageBg, lux.pageAnimated, "flex min-h-0 flex-1 flex-col overflow-x-hidden")}>
      <PageHeader title="Αναζήτηση Αιτημάτων" subtitle="Προχωρημένα φίλτρα και στοχευμένη λίστα" />

      <div className="relative flex min-h-0 flex-1 gap-0">
        <aside
          className={cn(
            "relative hidden shrink-0 flex-col border-r border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-elevated)_92%,var(--bg-primary))] transition-[width] duration-300 ease-in-out lg:flex",
            filtersOpen ? "w-[320px]" : "w-0 overflow-hidden border-r-0",
          )}
          style={{ width: filtersOpen ? FILTERS_WIDTH : 0 }}
        >
          <div className="flex h-full w-[320px] flex-col p-4">{filtersPanel}</div>
          <FilterSidebarToggle open={filtersOpen} onClick={toggleFiltersOpen} className="hidden lg:flex" />
        </aside>

        {!filtersOpen ? (
          <FilterSidebarToggle open={false} onClick={toggleFiltersOpen} className="left-0 hidden lg:flex" />
        ) : null}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden p-3 pb-20 sm:p-4 lg:p-5">
          <div className="max-lg:sticky max-lg:top-0 max-lg:z-20 max-lg:bg-[var(--bg-primary)] max-lg:pb-1 max-lg:pt-1 lg:contents">
          <SearchResultsHeader
            count={total}
            countLabel="αποτελέσματα"
            hasSearched={hasSearched}
            idleTitle="Αναζήτηση Αιτημάτων"
            leadingActions={
              <>
                <button
                  type="button"
                  className={cn(
                    lux.btnSecondary,
                    "inline-flex min-h-[44px] items-center gap-1.5 lg:hidden !h-11 !rounded-lg !px-3.5 !py-0 text-xs font-semibold",
                  )}
                  onClick={() => setMobileFiltersOpen(true)}
                >
                  <Filter className="h-4 w-4" />
                  Φίλτρα
                  {chips.length > 0 ? (
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent-gold)] px-1.5 text-[10px] font-bold text-[#0a0f1a]">
                      {chips.length}
                    </span>
                  ) : null}
                </button>
                <ListDisplayControl compactOnMobile />
              </>
            }
            trailingActions={
              hasSearched ? (
                <button
                  type="button"
                  className={cn(lux.btnSecondary, "inline-flex !h-9 !min-h-9 !rounded-lg !px-3 !py-0 text-xs")}
                  onClick={() => setPrintOpen(true)}
                  disabled={!total}
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden />
                  Εκτύπωση
                </button>
              ) : undefined
            }
          />
          </div>

          {filterSummaryLabel ? (
            <ActiveFilterSummaryChip label={filterSummaryLabel} onClear={clearFilters} />
          ) : null}

          {chips.length > 0 ? (
            <RequestSearchFilterChips chips={chips} onDismiss={dismissChip} onClearAll={clearFilters} />
          ) : null}

          {restoredFromCache && hasSearched ? (
            <RestoredSearchBanner onDismiss={clearFilters} />
          ) : null}

          <div ref={resultsScrollRef} className="min-h-0 flex-1 lg:overflow-y-auto">
            {!hasSearched ? (
              <EmptyState
                icon={<SlidersHorizontal className="h-12 w-12 text-[var(--text-muted)]" aria-hidden />}
                title="Εφαρμόστε φίλτρα για αναζήτηση"
                subtitle="Ανοίξτε τα φίλτρα, ρυθμίστε τα κριτήρια και πατήστε «Εφαρμογή»."
                className="border border-dashed border-[var(--border)] bg-transparent"
              />
            ) : loading && requests.length === 0 ? (
              <p className="py-12 text-center text-sm text-[var(--text-muted)]">Φόρτωση...</p>
            ) : requests.length === 0 ? (
              <EmptyState title="Δεν βρέθηκαν αιτήματα" subtitle="Δοκιμάστε πιο ευρύ φίλτρο." />
            ) : (
              <SearchResultsOverlay active={loading} slow={slowSearch}>
                <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-card)] shadow-[var(--card-shadow)]">
                  <ul>
                    {requests.map((r) => (
                      <li key={r.id}>
                        <RequestSearchResultCard
                          request={r}
                          statusColors={statusColors}
                          onNavigate={() => {
                            persistSearchState();
                            const existing = loadRequestsSearchNav();
                            const labels: Record<string, string> = {
                              ...(existing?.labels ?? {}),
                            };
                            for (const row of requests) {
                              labels[row.id] =
                                (row.request_code != null ? `#${row.request_code} ` : "") +
                                row.title;
                            }
                            if (
                              existing?.ids.length &&
                              (existing.total ?? existing.ids.length) >= total
                            ) {
                              saveRequestsSearchNav(existing.ids, {
                                labels,
                                total: existing.total ?? total,
                              });
                            } else if (appliedFilters) {
                              persistRequestsNavFromResults(requests, total);
                            } else {
                              saveRequestsSearchNav(
                                requests.map((row) => row.id),
                                { labels, total },
                              );
                            }
                            const tabLabel =
                              (r.request_code != null ? `#${r.request_code} ` : "") + r.title;
                            openRequestTab(r.id, tabLabel);
                            router.push(`/requests/${r.id}?from=search`);
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              </SearchResultsOverlay>
            )}
          </div>

          {hasSearched ? (
            <SearchPagination
              page={page}
              totalPages={totalPages}
              disabled={loading}
              className="mt-4 pb-24 lg:pb-0"
              onPageChange={(next) => {
                restoredFingerprintRef.current = null;
                setRestoredFromCache(false);
                setPage(next);
                if (appliedFilters) {
                  const params = requestFiltersToSearchParams({ ...appliedFilters, page: String(next) });
                  params.set("ran", "1");
                  router.replace(`/requests/search?${params.toString()}`, { scroll: false });
                }
              }}
            />
          ) : null}
        </div>
      </div>

      <MobileFilterSheet
        open={mobileFiltersOpen}
        onClose={() => setMobileFiltersOpen(false)}
        title="Φίλτρα αναζήτησης"
        footer={
          <SearchFilterActions
            sheetMode
            onSearch={() => mobileFiltersPanelRef.current?.runSearch()}
            onClear={clearFilters}
            clearLabel="Καθαρισμός"
          />
        }
      >
        {mobileFiltersPanel}
      </MobileFilterSheet>

      <PrintOptionsDialog
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        entityType="requests"
        sampleRows={printSampleRows}
        totalCount={total}
        currentPageCount={requests.length}
        filterSummary={filterSummaryLabel ?? undefined}
        fetchRows={fetchPrintRows}
        onToast={(msg, type) => showToast(msg, type === "error" ? "error" : "success")}
      />
    </div>
  );
}

export default function RequestSearchPage() {
  return (
    <CrmErrorBoundary>
      <Suspense fallback={<p className="p-6 text-sm text-[var(--text-muted)]">Φόρτωση...</p>}>
        <RequestSearchPageInner />
      </Suspense>
    </CrmErrorBoundary>
  );
}
