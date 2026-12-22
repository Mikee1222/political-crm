"use client";

import { useEffect, useMemo, useState } from "react";
import { fetchWithTimeout } from "@/lib/client-fetch";
import {
  getMunicipalitiesCached,
  getToponymsCached,
  peekMunicipalities,
  peekToponyms,
} from "@/lib/geo-lists-cache";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { ElectoralDistrictRow } from "@/app/api/geo/electoral-districts/route";
import type { ToponymListRow } from "@/app/api/toponyms/route";

export type ElectoralLocationValues = {
  municipality: string | null;
  electoral_district: string | null;
  electoral_district_id: string | null;
  toponym: string | null;
};

function withLegacyOption(options: string[], current: string): string[] {
  if (!current || options.includes(current)) return options;
  return [current, ...options];
}

type Props = {
  values: ElectoralLocationValues;
  onChange: (v: ElectoralLocationValues) => void;
  inputClassName: string;
  labelClassName?: string;
};

/** Municipality / electoral district / toponym editor with searchable CRM dropdowns. */
export function ContactElectoralLocationEdit({
  values,
  onChange,
  inputClassName,
  labelClassName = "text-[11px] font-medium uppercase tracking-[0.05em] text-[var(--text-muted)]",
}: Props) {
  const muni = values.municipality?.trim() ?? "";
  const dist = values.electoral_district?.trim() ?? "";
  const distId = values.electoral_district_id?.trim() ?? "";
  const top = values.toponym ?? "";

  const cachedMunis = peekMunicipalities();
  const cachedTops = peekToponyms();

  const [municipalities, setMunicipalities] = useState<string[]>(cachedMunis ?? []);
  const [municipalitiesLoading, setMunicipalitiesLoading] = useState(!cachedMunis);
  const [districts, setDistricts] = useState<ElectoralDistrictRow[]>([]);
  const [districtsLoading, setDistrictsLoading] = useState(true);
  const [toponyms, setToponyms] = useState<ToponymListRow[]>(cachedTops ?? []);
  const [toponymsLoading, setToponymsLoading] = useState(!cachedTops);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await getMunicipalitiesCached();
        if (!cancelled) {
          setMunicipalities(data);
          setMunicipalitiesLoading(false);
        }
      } catch {
        if (!cancelled) {
          setMunicipalities([]);
          setMunicipalitiesLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const r = await fetchWithTimeout("/api/geo/electoral-districts");
        if (cancelled) return;
        if (r.ok) {
          const d = (await r.json()) as { districts?: ElectoralDistrictRow[] };
          setDistricts(d.districts ?? []);
        } else {
          setDistricts([]);
        }
      } catch {
        if (!cancelled) setDistricts([]);
      } finally {
        if (!cancelled) setDistrictsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const clean = await getToponymsCached();
        if (!cancelled) {
          setToponyms(clean);
          setToponymsLoading(false);
        }
      } catch {
        if (!cancelled) {
          setToponyms([]);
          setToponymsLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const municipalityOptions = useMemo(() => {
    return withLegacyOption(municipalities, muni);
  }, [municipalities, muni]);

  const selectedDistrictId = useMemo(() => {
    if (distId && districts.some((d) => d.id === distId)) return distId;
    const byName = districts.find((d) => d.name === dist);
    return byName?.id ?? distId;
  }, [distId, dist, districts]);

  const districtOptions = useMemo(() => {
    const opts = districts.map((ed) => ({ value: ed.id, label: ed.name }));
    if (selectedDistrictId && !opts.some((o) => o.value === selectedDistrictId) && dist) {
      return [{ value: selectedDistrictId, label: dist }, ...opts];
    }
    return opts;
  }, [districts, selectedDistrictId, dist]);

  const toponymNames = useMemo(() => toponyms.map((t) => t.name), [toponyms]);

  const toponymOptions = useMemo(() => withLegacyOption(toponymNames, top.trim()), [toponymNames, top]);

  const patch = (partial: Partial<ElectoralLocationValues>) =>
    onChange({ ...values, ...partial });

  return (
    <div className="flex w-full min-w-0 flex-col gap-3">
      <div className="flex flex-col gap-2">
        <span className={labelClassName}>Δήμος που ψηφίζει</span>
        <SearchableSelect
          className={inputClassName + " !pr-9"}
          value={muni}
          onChange={(v) =>
            patch({
              municipality: v || null,
            })
          }
          options={municipalityOptions.map((name) => ({ value: name, label: name }))}
          placeholder="Επιλέξτε δήμο"
          searchPlaceholder="Αναζήτηση δήμου..."
          loading={municipalitiesLoading}
          loadingText="Φόρτωση δήμων..."
          emptyText="Δεν βρέθηκαν δήμοι"
        />
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <span className={labelClassName}>Εκλογικό Διαμέρισμα</span>
          <SearchableSelect
            className={inputClassName + " !pr-9"}
            value={selectedDistrictId}
            onChange={(id) => {
              const name = id ? (districts.find((d) => d.id === id)?.name ?? dist) || null : null;
              patch({
                electoral_district_id: id || null,
                electoral_district: name,
              });
            }}
            options={districtOptions}
            placeholder="Επιλέξτε διαμέρισμα"
            searchPlaceholder="Αναζήτηση εκλογικού διαμερίσματος..."
            loading={districtsLoading}
            loadingText="Φόρτωση διαμερισμάτων..."
            emptyText="Δεν βρέθηκαν διαμερίσματα"
          />
        </div>

        <div className="flex flex-col gap-2">
          <span className={labelClassName}>Τοπωνύμιο / χωριό</span>
          <SearchableSelect
            className={inputClassName + " !pr-9"}
            value={top}
            onChange={(v) => patch({ toponym: v || null })}
            options={toponymOptions.map((name) => ({ value: name, label: name }))}
            placeholder="Επιλέξτε τοπωνύμιο"
            searchPlaceholder="Αναζήτηση τοπωνυμίου..."
            loading={toponymsLoading}
            loadingText="Φόρτωση τοπωνυμίων..."
            emptyText="Δεν βρέθηκαν τοπωνύμια"
          />
          {toponymNames.length > 0 && top && !toponymNames.includes(top.trim()) ? (
            <p className="text-[11px] text-[var(--text-muted)]">
              Τρέχουσα τιμή εκτός λίστας — μπορείτε να επιλέξετε άλλο τοπωνύμιο από τη λίστα.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
