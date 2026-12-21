/** PostgREST / Supabase caps each `.range()` response at this many rows. */
export const SUPABASE_MAX_PAGE_ROWS = 1000;

type RangeQueryResult = {
  data: unknown[] | null;
  error: { message: string } | null;
  count?: number | null;
};

/**
 * Page through a PostgREST query until all rows are loaded (avoids silent 1000-row truncate).
 * `buildRangeQuery` must apply `.range(from, to)` on the returned builder and execute it.
 */
export async function fetchRowsInBatches<T>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  buildRangeQuery: (from: number, to: number) => any,
  pageSize = SUPABASE_MAX_PAGE_ROWS,
): Promise<{ rows: T[]; error: string | null }> {
  const size = Math.min(Math.max(1, pageSize), SUPABASE_MAX_PAGE_ROWS);
  const rows: T[] = [];
  let from = 0;
  while (true) {
    const result = (await buildRangeQuery(from, from + size - 1)) as RangeQueryResult;
    if (result.error) {
      return { rows: [], error: result.error.message };
    }
    const chunk = (result.data ?? []) as T[];
    if (chunk.length === 0) break;
    rows.push(...chunk);
    if (chunk.length < size) break;
    from += size;
  }
  return { rows, error: null };
}

/**
 * Parallel range pages when total (or an upper bound) is known — used by print/export.
 * Falls back to sequential fetchRowsInBatches when total is unknown.
 */
export async function fetchRowsInBatchesParallel<T>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  buildRangeQuery: (from: number, to: number) => any,
  opts: { pageSize?: number; concurrency?: number; knownTotal?: number; maxRows?: number } = {},
): Promise<{ rows: T[]; error: string | null }> {
  const size = Math.min(Math.max(1, opts.pageSize ?? SUPABASE_MAX_PAGE_ROWS), SUPABASE_MAX_PAGE_ROWS);
  const concurrency = Math.max(1, Math.min(8, opts.concurrency ?? 5));
  const maxRows = Math.max(1, opts.maxRows ?? 50_000);
  const knownTotal = opts.knownTotal != null && opts.knownTotal > 0 ? opts.knownTotal : null;

  if (knownTotal == null) {
    return fetchRowsInBatches<T>(buildRangeQuery, size);
  }

  const target = Math.min(knownTotal, maxRows);
  const pageCount = Math.max(1, Math.ceil(target / size));
  const pages: { index: number; from: number; to: number }[] = [];
  for (let i = 0; i < pageCount; i++) {
    const from = i * size;
    const to = Math.min(from + size - 1, target - 1);
    pages.push({ index: i, from, to });
  }

  const results: T[][] = new Array(pageCount);
  let error: string | null = null;

  for (let start = 0; start < pages.length; start += concurrency) {
    const batch = pages.slice(start, start + concurrency);
    const settled = await Promise.all(
      batch.map(async (p) => {
        const result = (await buildRangeQuery(p.from, p.to)) as RangeQueryResult;
        return { p, result };
      }),
    );
    for (const { p, result } of settled) {
      if (result.error) {
        error = result.error.message;
        break;
      }
      results[p.index] = (result.data ?? []) as T[];
    }
    if (error) return { rows: [], error };
  }

  const rows: T[] = [];
  for (const chunk of results) {
    if (!chunk?.length) continue;
    rows.push(...chunk);
    if (rows.length >= maxRows) break;
  }
  return { rows: rows.slice(0, maxRows), error: null };
}
