"use client";

import {
  ArrowUpDown,
  Bell,
  Cake,
  ChevronRight,
  Download,
  LayoutPanelTop,
  Maximize2,
  Phone,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  User,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  startTransition,
  type CSSProperties,
} from "react";
import { MUNICIPALITIES } from "@/lib/aitoloakarnania-data";
import { CONTACT_CALL_STATUS_OPTIONS } from "@/lib/call-status-options";
import {
  applySavedFilterJson,
  getDefaultContactFilters,
  searchParamsToFilters,
  buildContactsPageUrl,
  contactFiltersToSearchParams,
  type ContactListFilters,
} from "@/lib/contacts-filters";
import { buildGroupNameToIdMap } from "@/lib/contact-group-members";
import {
  SavedFilterPresetButtons,
  type SavedFilterPreset,
} from "@/components/contacts/saved-filter-preset-buttons";
import { useProfile } from "@/contexts/profile-context";
import { useContactTabs } from "@/contexts/contact-tabs-context";
import { AitoloakarnaniaLocationFields } from "@/components/aitoloakarnania-location-fields";
import { can } from "@/lib/can";
import { CONTACT_LIST_FETCH_TIMEOUT_MS, fetchWithTimeout } from "@/lib/client-fetch";
import { callStatusLabel, lux } from "@/lib/luxury-styles";
import { dedupeContactGroupsById, type ContactGroupRow } from "@/lib/contact-groups";
import { PageHeader } from "@/components/ui/page-header";
import { CrmErrorBoundary } from "@/components/crm-error-boundary";
import { CenteredModal } from "@/components/ui/centered-modal";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import {
  FormFileAttachments,
  reportPendingUploadResults,
  uploadPendingDocuments,
} from "@/components/ui/form-file-attachments";
import { HqSelect } from "@/components/ui/hq-select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useFormToast } from "@/contexts/form-toast-context";
import { useOptionalAlexandraPageContact } from "@/contexts/alexandra-page-context";
import { useRegisterMobileRefresh } from "@/contexts/mobile-refresh-context";
import { useAlexandraChat } from "@/components/alexandra/alexandra-chat-provider";
import { EmptyState } from "@/components/ui/empty-state";
import { getAgeFromBirthday, getDaysUntilBirthday } from "@/lib/contact-birthday";
import { cn } from "@/lib/utils";
import { getGroupChipStyle, GROUP_CHIP_CLASS } from "@/lib/color-utils";
import { ContactStatusBadges } from "@/components/contacts/contact-status-badges";
import {
  getClientTtlCache,
  setClientTtlCache,
  invalidateClientTtlCache,
} from "@/lib/ttl-cache";
import { getMunicipalitiesCached } from "@/lib/geo-lists-cache";
import { SearchResultsOverlay } from "@/components/search/search-results-overlay";
import { CONTACTS_SEARCH_FRESH_KEY, markSearchFreshIntent } from "@/lib/search-session-state";
import { ListDisplayControl } from "@/components/lists/list-display-control";
import { useOptionalListDisplayPrefs } from "@/components/providers/list-display-provider";
import { DEFAULT_LIST_DISPLAY_PREFS } from "@/lib/list-display-prefs";
import { useDebounce } from "@/hooks/use-debounce";

const CONTACTS_LIST_CLIENT_TTL_MS = 30_000;
const CONTACTS_META_CLIENT_TTL_MS = 60_000;
const SEARCH_DEBOUNCE_MS = 300;
const SLOW_SEARCH_MS = 500;

type Contact = {
  id: string;
  first_name: string;
  last_name: string;
  phone: string;
  phone2?: string | null;
  landline?: string | null;
  email?: string | null;
  is_dead?: boolean | null;
  no_auto_contact?: boolean | null;
  group_names?: string[];
  area: string | null;
  municipality: string | null;
  call_status: string | null;
  priority: string | null;
  tags: string[] | null;
  contact_code?: string | null;
  group_id?: string | null;
  predicted_score?: number | null;
  father_name?: string | null;
  name_day?: string | null;
  birthday?: string | null;
  age?: number | null;
  contact_groups?: Pick<ContactGroupRow, "id" | "name" | "color" | "description" | "year"> | null;
  group_count?: number;
};

function ContactGroupBadge({ c }: { c: Contact }) {
  const total = c.group_count ?? (c.contact_groups ? 1 : 0);
  if (!c.contact_groups && total === 0) return null;
  const extra = total > 1 ? total - 1 : 0;
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1 break-words">
      {c.contact_groups ? (
        <span
          className={`${GROUP_CHIP_CLASS} inline-flex max-w-full items-center rounded-full px-2 py-0.5 text-[10px] font-semibold`}
          style={getGroupChipStyle(c.contact_groups.color)}
        >
          {c.contact_groups.name}
        </span>
      ) : null}
      {extra > 0 ? (
        <span
          className="rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-1.5 py-px text-[10px] font-semibold text-[var(--text-muted)]"
          title={`${total} ομάδες συνολικά`}
        >
          +{extra}
        </span>
      ) : null}
    </span>
  );
}

function ContactAgeInline({ c }: { c: Pick<Contact, "birthday" | "age"> }) {
  const age = getAgeFromBirthday(c.birthday) ?? c.age;
  const daysUntil = getDaysUntilBirthday(c.birthday);
  const isToday = daysUntil === 0;
  const isSoon = daysUntil !== null && daysUntil <= 7 && daysUntil > 0;
  if (age == null && !c.birthday) return null;
  return (
    <span
      className={
        "crm-list-meta inline-flex items-center gap-1 " +
        (isToday ? "font-semibold text-[var(--accent-gold)]" : isSoon ? "text-[var(--warning)]" : "text-[var(--text-muted)]")
      }
    >
      {age != null ? `${age} ετών` : "—"}
      {isToday ? <Cake className="ml-0.5 inline h-3 w-3 shrink-0 text-[var(--accent-gold)]" aria-hidden /> : null}
      {isSoon && !isToday ? (
        <Bell className="ml-0.5 inline h-3 w-3 shrink-0 text-[var(--warning)]" aria-hidden />
      ) : null}
    </span>
  );
}

/** e.g. "23 Απρ" for recurring name_day (YYYY-MM-DD) */
function formatNameDayGreek(iso: string | null | undefined): string | null {
  if (!iso || !String(iso).trim()) return null;
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("el-GR", { day: "numeric", month: "short" });
}

function weekStartMondayTime(d: Date): number {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = x.getDay();
  const toMon = dow === 0 ? -6 : 1 - dow;
  x.setDate(x.getDate() + toMon);
  return x.getTime();
}

/** Gold in table when the nameday (month/day) is today or falls in the current week (Mon–Sun). */
function isNameDayTodayOrThisWeek(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const p = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!p) return false;
  const mo = Number(p[2]) - 1;
  const day = Number(p[3]);
  const now = new Date();
  const y = now.getFullYear();
  const occ = new Date(y, mo, day);
  if (occ.getMonth() !== mo) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (occ.getTime() === today.getTime()) return true;
  return weekStartMondayTime(occ) === weekStartMondayTime(today);
}

function priorityDotStyle(pr: string | null | undefined): CSSProperties {
  const p = pr ?? "Medium";
  if (p === "High") return { background: "var(--danger)" };
  if (p === "Low") return { background: "color-mix(in srgb, var(--text-muted) 65%, var(--border))" };
  return { background: "var(--warning)" };
}

/** Status dot / 3px bar — tokens only (Θετικός / Αναμονή / Αρνητικός / default). */
function callStatusAccentStyle(st: string | null | undefined): CSSProperties {
  const s = st ?? "";
  if (s === "Positive" || s === "Θετικό") return { background: "var(--success)" };
  if (s === "Pending") return { background: "var(--warning)" };
  if (s === "Negative" || s === "Αρνητικό") return { background: "var(--danger)" };
  if (s === "No Answer" || s === "Δεν Απάντησε") {
    return { background: "color-mix(in srgb, var(--warning) 70%, var(--border))" };
  }
  return { background: "color-mix(in srgb, var(--text-muted) 55%, var(--border))" };
}

const AVATAR_GRADIENT_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ["var(--accent-blue-bright)", "var(--bg-elevated)"],
  ["var(--accent-gold)", "var(--accent-blue)"],
  ["color-mix(in srgb, var(--success) 42%, var(--bg-card))", "var(--bg-elevated)"],
  ["color-mix(in srgb, var(--accent-gold) 52%, var(--bg-card))", "var(--accent-blue-bright)"],
  ["var(--accent-blue)", "color-mix(in srgb, var(--accent-gold) 32%, var(--bg-card))"],
  ["color-mix(in srgb, var(--accent-blue-bright) 48%, var(--bg-elevated))", "var(--bg-card)"],
];

function avatarGradientStyle(first: string, last: string): CSSProperties {
  const s = `${first}${last}`;
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h + s.charCodeAt(i) * (i + 1)) % 1000;
  const pair = AVATAR_GRADIENT_PAIRS[h % AVATAR_GRADIENT_PAIRS.length]!;
  const [c1, c2] = pair;
  return {
    background: `linear-gradient(145deg, color-mix(in srgb, ${c1} 72%, var(--bg-card)), ${c2})`,
  };
}

function countActiveContactFilters(filters: ContactListFilters): number {
  let n = 0;
  if (filters.search.trim()) n += 1;
  if (filters.call_statuses.length) n += 1;
  if (filters.call_status) n += 1;
  if (filters.municipalities.length) n += 1;
  if (filters.priority) n += 1;
  if (filters.tag) n += 1;
  if (filters.political_stance) n += 1;
  if (filters.phone) n += 1;
  if (filters.group_id) n += 1;
  if (filters.group_ids.length) n += 1;
  if (filters.exclude_group_ids.length) n += 1;
  if (filters.not_contacted_days) n += 1;
  if (filters.score_tier) n += 1;
  if (filters.is_volunteer) n += 1;
  if (filters.nameday_today) n += 1;
  if (filters.age_min || filters.age_max) n += 1;
  if (filters.gender) n += 1;
  if (filters.birth_year_from || filters.birth_year_to) n += 1;
  if (filters.volunteer_area) n += 1;
  if (filters.limit) n += 1;
  return n;
}

function contactTelHref(c: Contact): string | null {
  const raw = (c.phone ?? "").trim();
  if (!raw) return null;
  return `tel:${raw.replace(/\s/g, "")}`;
}

function ContactDesktopRowCard({
  c,
  selected,
  onToggleSelected,
  onNavigate,
  onOpenInTab,
  tourHighlight,
}: {
  c: Contact;
  selected: boolean;
  onToggleSelected: () => void;
  onNavigate: () => void;
  onOpenInTab: () => void;
  tourHighlight?: boolean;
}) {
  const display = useOptionalListDisplayPrefs()?.prefs ?? DEFAULT_LIST_DISPLAY_PREFS;
  const showGroupBadge = display.showGroups && Boolean(c.contact_groups || (c.group_count ?? 0) > 0);
  const fatherName = display.showFather ? c.father_name?.trim() : "";
  const tel = contactTelHref(c);
  const nameDay = formatNameDayGreek(c.name_day);
  const nameDayGold = isNameDayTodayOrThisWeek(c.name_day);
  const initials = `${(c.first_name[0] ?? "?").toUpperCase()}${(c.last_name[0] ?? "?").toUpperCase()}`;
  const avatarBg = avatarGradientStyle(c.first_name, c.last_name);
  const muniPillClass =
    "crm-list-meta inline-flex max-w-full truncate rounded-full border px-2.5 py-0.5 border-[color-mix(in_srgb,var(--accent-blue-bright)_38%,var(--border))] bg-[color-mix(in_srgb,var(--accent-blue-bright)_14%,var(--bg-elevated))] text-[var(--accent-blue)]";
  const rosePillClass =
    "crm-list-meta inline-flex items-center gap-0.5 rounded-full border px-2.5 py-0.5 border-[color-mix(in_srgb,var(--danger)_28%,var(--border))] bg-[color-mix(in_srgb,var(--danger)_11%,var(--bg-elevated))] text-[color-mix(in_srgb,var(--danger)_82%,var(--text-primary))]";

  return (
    <div
      role="button"
      tabIndex={0}
      data-tour={tourHighlight ? "contact-card" : undefined}
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          onOpenInTab();
          return;
        }
        onNavigate();
      }}
      onMouseDown={(e) => {
        if (e.button === 1) {
          e.preventDefault();
          onOpenInTab();
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onNavigate();
        }
      }}
      className="group/contact-card relative flex w-full min-w-0 cursor-pointer items-stretch overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-card)] shadow-[var(--card-shadow)] backdrop-blur-md transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-px hover:border-[color-mix(in_srgb,var(--accent-gold)_48%,var(--border))] hover:shadow-[var(--card-shadow-hover)]"
    >
      <div className="flex shrink-0 items-start pt-[calc(var(--list-row-py)+4px)] pl-3" onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelected}
          className="mt-0.5 h-4 w-4 cursor-pointer rounded border-[var(--border)] bg-[var(--input-bg)] accent-[var(--accent-gold)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--accent-gold)_35%,transparent)]"
          aria-label={`Επιλογή ${c.first_name} ${c.last_name}`}
        />
      </div>
      <div
        className="my-[var(--list-row-py)] w-[3px] shrink-0 self-stretch rounded-full transition-[box-shadow] duration-200 group-hover/contact-card:[box-shadow:0_0_18px_2px_color-mix(in_srgb,var(--accent-gold)_50%,transparent)]"
        style={callStatusAccentStyle(c.call_status)}
        title={callStatusLabel(c.call_status)}
        aria-hidden
      />
      <div className="crm-list-row flex-1 items-start pl-2 pr-2">
        {display.showAvatar ? (
        <div className="crm-list-avatar relative">
          <div
            className="flex h-full w-full items-center justify-center rounded-full text-[13px] font-bold shadow-[inset_0_1px_0_color-mix(in_srgb,var(--text-primary)_12%,transparent)] ring-0 ring-offset-2 ring-offset-[var(--bg-card)] transition-[box-shadow] duration-200 group-hover/contact-card:ring-2 group-hover/contact-card:ring-[color-mix(in_srgb,var(--accent-gold)_45%,transparent)]"
            style={{ ...avatarBg, color: "var(--text-primary)" }}
          >
            {initials}
          </div>
          <span
            className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--bg-card)]"
            style={callStatusAccentStyle(c.call_status)}
            title={callStatusLabel(c.call_status)}
            aria-hidden
          />
        </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <ContactStatusBadges contact={c} size="xs" className="mb-1.5" />
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={priorityDotStyle(c.priority)}
              title={c.priority === "High" ? "Υψηλή" : c.priority === "Low" ? "Χαμηλή" : "Μεσαία"}
            />
            <span className="crm-list-title min-w-0 break-words tracking-tight lg:truncate">
              {c.first_name} {c.last_name}
            </span>
          </div>
          {c.contact_code ? (
            <div className="mt-1">
              <span className="inline-flex rounded-full border border-[color-mix(in_srgb,var(--accent-gold)_42%,var(--border))] bg-[color-mix(in_srgb,var(--accent-gold)_12%,var(--bg-elevated))] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-gold)]">
                {c.contact_code}
              </span>
            </div>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {display.showMunicipality && c.municipality?.trim() ? (
              <span className={muniPillClass}>{c.municipality}</span>
            ) : null}
            {nameDay ? (
              <span
                className={
                  rosePillClass +
                  (nameDayGold ? " ring-1 ring-[color-mix(in_srgb,var(--accent-gold)_48%,transparent)]" : "")
                }
              >
                <Cake className="mr-0.5 inline h-3.5 w-3.5 shrink-0" aria-hidden />
                {nameDay}
              </span>
            ) : null}
            {display.showAge ? <ContactAgeInline c={c} /> : null}
          </div>
          {(showGroupBadge || fatherName) && (
            <div className="crm-list-meta mt-1.5 line-clamp-1 text-[var(--text-muted)]">
              {showGroupBadge ? <ContactGroupBadge c={c} /> : null}
              {showGroupBadge && fatherName ? <span> · </span> : null}
              {fatherName ? <span>{fatherName}</span> : null}
            </div>
          )}
        </div>
      </div>
      <div
        className="flex w-[9.5rem] shrink-0 flex-col items-end justify-center gap-2 border-l border-[var(--border)] py-[var(--list-row-py)] pr-3 pl-2"
        onClick={(e) => e.stopPropagation()}
      >
        {display.showPhone ? (
          <div className="crm-list-meta w-full text-right font-mono">
            <div className="truncate" title={c.phone ?? undefined}>
              {c.phone || "—"}
            </div>
            {c.phone2?.trim() ? (
              <div className="truncate text-[var(--text-muted)]">{c.phone2}</div>
            ) : null}
          </div>
        ) : null}
        <div className="flex items-center gap-1.5 opacity-0 transition-opacity duration-200 group-hover/contact-card:opacity-100">
          {tel ? (
            <a
              href={tel}
              onClick={(e) => e.stopPropagation()}
              className="rounded-lg p-2 text-[var(--text-primary)] shadow-[0_6px_18px_color-mix(in_srgb,var(--success)_35%,transparent)] transition-[filter,opacity] duration-200 hover:brightness-110"
              style={{ background: "var(--success)" }}
              title="Κλήση"
              aria-label="Κλήση τηλεφώνου"
            >
              <Phone className="h-4 w-4" />
            </a>
          ) : (
            <button
              type="button"
              className="rounded-lg p-2 text-[var(--text-primary)] shadow-[0_6px_18px_color-mix(in_srgb,var(--success)_35%,transparent)] transition-[filter,opacity] duration-200 disabled:pointer-events-none disabled:opacity-40"
              style={{ background: "var(--success)" }}
              title="Χωρίς τηλέφωνο"
              disabled
            >
              <Phone className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            className="rounded-lg border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-elevated)_88%,var(--border))] p-2 text-[var(--text-primary)] transition-colors duration-200 hover:bg-[color-mix(in_srgb,var(--accent-gold)_14%,var(--bg-elevated))]"
            title="Άνοιγμα σε tab"
            onClick={(e) => {
              e.stopPropagation();
              onOpenInTab();
            }}
          >
            <LayoutPanelTop className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="rounded-lg border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-elevated)_88%,var(--border))] p-2 text-[var(--text-primary)] transition-colors duration-200 hover:bg-[color-mix(in_srgb,var(--accent-gold)_14%,var(--bg-elevated))]"
            title="Προφίλ"
            onClick={(e) => {
              e.stopPropagation();
              onNavigate();
            }}
          >
            <User className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

type Camp = { id: string; name: string };

const SW_CALL = 58;
const SW_DEL = 58;
const SW_ALEX = 80;

function ContactsMobileSkeleton() {
  return (
    <ul className="space-y-3 md:hidden" aria-hidden>
      {Array.from({ length: 7 }, (_, i) => (
        <li
          key={i}
          className="hq-skeleton-shimmer h-[8.25rem] w-full rounded-[20px] border border-[var(--border)]/35 shadow-[var(--card-shadow)]"
        />
      ))}
    </ul>
  );
}

function ContactSwipeCard({
  c,
  onNavigateDetail,
  canDelete,
  onDeleted,
  selectMode = false,
  selected = false,
  onToggleSelected,
  onEnterSelectMode,
}: {
  c: Contact;
  onNavigateDetail: () => void;
  canDelete: boolean;
  onDeleted: () => void;
  selectMode?: boolean;
  selected?: boolean;
  onToggleSelected?: () => void;
  onEnterSelectMode?: () => void;
}) {
  const display = useOptionalListDisplayPrefs()?.prefs ?? DEFAULT_LIST_DISPLAY_PREFS;
  const tel = contactTelHref(c);
  const pr = c.priority ?? "Medium";
  const pageCtx = useOptionalAlexandraPageContact();
  const { openMiniFromBubble, setMiniWindowMinimized } = useAlexandraChat();
  const [tx, setTx] = useState(0);
  const [touching, setTouching] = useState(false);
  const drag = useRef<{ x0: number; tx0: number } | null>(null);
  const skipTapNav = useRef(false);
  const longPressTimer = useRef<number | null>(null);

  const clearLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const delW = canDelete ? SW_DEL : 0;
  const minTx = -(SW_CALL + delW);
  const maxTx = SW_ALEX;
  const clamp = (n: number) => Math.max(minTx, Math.min(maxTx, n));
  const snapFrom = (t: number) => {
    if (t > maxTx * 0.4) return maxTx;
    if (t < minTx * 0.4) return minTx;
    return 0;
  };

  const nd = formatNameDayGreek(c.name_day);
  const ndGold = isNameDayTodayOrThisWeek(c.name_day);
  const initialsM = `${(c.first_name[0] ?? "?").toUpperCase()}${(c.last_name[0] ?? "?").toUpperCase()}`;
  const avatarMStyle = avatarGradientStyle(c.first_name, c.last_name);

  return (
    <div className="relative w-full max-w-full touch-pan-y overflow-hidden rounded-[20px] border border-[var(--border)] shadow-[var(--card-shadow)] md:max-w-none">
      <div className="absolute inset-0 z-10 flex">
        <button
          type="button"
          className="hq-press-mobile flex w-[80px] shrink-0 flex-col items-center justify-center gap-1 border-r border-[var(--border)]/30 text-[var(--text-primary)]"
          style={{
            width: SW_ALEX,
            background:
              "linear-gradient(to bottom right, color-mix(in srgb, var(--accent-gold) 32%, transparent), color-mix(in srgb, var(--accent-gold) 10%, var(--bg-secondary)))",
          }}
          onClick={(e) => {
            e.stopPropagation();
            pageCtx?.setContactPage({
              contactId: c.id,
              contactName: `${c.first_name} ${c.last_name}`.trim(),
            });
            openMiniFromBubble();
            setMiniWindowMinimized(false);
            setTx(0);
          }}
        >
          <Sparkles className="h-5 w-5 text-[var(--accent-gold)]" />
          <span className="text-[9px] font-bold uppercase leading-tight text-[var(--accent-gold)]">Αλεξάνδρα</span>
        </button>
        <div className="min-w-0 flex-1 bg-[var(--bg-secondary)]/40" />
        {tel ? (
          <a
            href={tel}
            onClick={(e) => {
              e.stopPropagation();
              setTx(0);
            }}
            className="hq-press-mobile flex shrink-0 flex-col items-center justify-center gap-0.5 text-[var(--text-primary)]"
            style={{
              width: SW_CALL,
              background:
                "linear-gradient(to bottom left, color-mix(in srgb, var(--accent-blue-bright) 88%, var(--bg-card)), var(--accent-blue))",
            }}
            title="Κλήση"
            aria-label="Κλήση τηλεφώνου"
          >
            <Phone className="h-5 w-5" />
            <span className="text-[9px] font-bold uppercase">Κλήση</span>
          </a>
        ) : (
          <button
            type="button"
            className="hq-press-mobile flex shrink-0 flex-col items-center justify-center gap-0.5 text-[var(--text-primary)] disabled:opacity-40"
            style={{
              width: SW_CALL,
              background:
                "linear-gradient(to bottom left, color-mix(in srgb, var(--accent-blue-bright) 88%, var(--bg-card)), var(--accent-blue))",
            }}
            disabled
            title="Χωρίς τηλέφωνο"
          >
            <Phone className="h-5 w-5" />
            <span className="text-[9px] font-bold uppercase">Κλήση</span>
          </button>
        )}
        {canDelete ? (
          <button
            type="button"
            className="hq-press-mobile flex w-[58px] shrink-0 flex-col items-center justify-center gap-0.5 text-[var(--text-primary)]"
            style={{
              background: "linear-gradient(to bottom left, var(--danger), color-mix(in srgb, var(--danger) 58%, var(--bg-primary)))",
            }}
            onClick={async (e) => {
              e.stopPropagation();
              const ok = window.confirm(
                `Διαγραφή της επαφής «${c.first_name} ${c.last_name}»; Η ενέργεια δεν αναιρείται.`,
              );
              if (!ok) return;
              const res = await fetchWithTimeout(`/api/contacts/${c.id}`, { method: "DELETE" });
              if (!res.ok) {
                window.alert("Η διαγραφή απέτυχε.");
                return;
              }
              setTx(0);
              onDeleted();
            }}
          >
            <Trash2 className="h-5 w-5" />
            <span className="text-[9px] font-bold uppercase">Διαγρ.</span>
          </button>
        ) : null}
      </div>

      <div
        role="button"
        tabIndex={0}
        className="hq-card-tap-feedback relative z-20 flex w-full min-w-0 cursor-pointer items-stretch border border-[var(--border)] bg-[var(--bg-card)]/95 backdrop-blur-md transition-[transform,box-shadow] duration-200 ease-out max-md:active:shadow-md"
        style={{
          transform: `translate3d(${tx}px,0,0)`,
          transition: touching ? "none" : "transform 0.24s cubic-bezier(0.34, 1.56, 0.64, 1)",
        }}
        onTouchStart={(e) => {
          if (selectMode) {
            clearLongPress();
            return;
          }
          setTouching(true);
          drag.current = { x0: e.touches[0].clientX, tx0: tx };
          clearLongPress();
          longPressTimer.current = window.setTimeout(() => {
            longPressTimer.current = null;
            skipTapNav.current = true;
            onEnterSelectMode?.();
            onToggleSelected?.();
            setTx(0);
            if (typeof navigator !== "undefined" && "vibrate" in navigator) {
              navigator.vibrate(12);
            }
          }, 480);
        }}
        onTouchMove={(e) => {
          if (selectMode) return;
          if (!drag.current) return;
          const dx = e.touches[0].clientX - drag.current.x0;
          if (Math.abs(dx) > 10) clearLongPress();
          if (Math.abs(dx) > 10) skipTapNav.current = true;
          setTx(clamp(drag.current.tx0 + dx));
        }}
        onTouchEnd={() => {
          clearLongPress();
          if (selectMode) return;
          drag.current = null;
          setTouching(false);
          setTx((t) => snapFrom(t));
        }}
        onTouchCancel={() => {
          clearLongPress();
          if (selectMode) return;
          drag.current = null;
          setTouching(false);
          setTx((t) => snapFrom(t));
        }}
        onClick={() => {
          if (selectMode) {
            onToggleSelected?.();
            return;
          }
          if (skipTapNav.current) {
            skipTapNav.current = false;
            return;
          }
          if (tx !== 0) {
            setTx(0);
            return;
          }
          onNavigateDetail();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onNavigateDetail();
          }
        }}
      >
        <div className="hq-card-tap-inner flex min-w-0 flex-1 items-stretch">
          {selectMode ? (
            <div className="flex w-11 shrink-0 items-center justify-center pl-2">
              <input
                type="checkbox"
                className="h-5 w-5 cursor-pointer rounded border-[var(--border)] bg-[var(--input-bg)] accent-[var(--accent-gold)]"
                checked={selected}
                onChange={(e) => {
                  e.stopPropagation();
                  onToggleSelected?.();
                }}
                onClick={(e) => e.stopPropagation()}
                aria-label={`Επιλογή ${c.first_name} ${c.last_name}`}
              />
            </div>
          ) : null}
          <div
            className="my-[var(--list-row-py)] ml-1 w-[3px] shrink-0 self-stretch rounded-full"
            style={callStatusAccentStyle(c.call_status)}
            title={callStatusLabel(c.call_status)}
            aria-hidden
          />
          <div className="crm-list-row flex-1 pl-2 pr-2">
            {display.showAvatar ? (
            <div className="crm-list-avatar relative">
              <div
                className="flex h-full w-full items-center justify-center rounded-full text-base font-bold shadow-[inset_0_1px_0_color-mix(in_srgb,var(--text-primary)_10%,transparent)]"
                style={{ ...avatarMStyle, color: "var(--text-primary)" }}
              >
                {initialsM}
              </div>
              <span
                className="absolute bottom-0.5 right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--bg-card)]"
                style={callStatusAccentStyle(c.call_status)}
                title={callStatusLabel(c.call_status)}
                aria-hidden
              />
            </div>
            ) : null}
            <div className="min-w-0 flex-1 pr-1">
              <p className="flex min-w-0 items-center gap-1.5">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={priorityDotStyle(c.priority)}
                  title={pr === "High" ? "Υψηλή" : pr === "Low" ? "Χαμηλή" : "Μεσαία"}
                />
                <span className="crm-list-title min-w-0 break-words tracking-tight">
                  {c.first_name} {c.last_name}
                </span>
                {c.contact_code ? (
                  <span className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[10px] text-[var(--accent-gold)]">
                    {c.contact_code}
                  </span>
                ) : null}
              </p>
              <div className="crm-list-meta mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 empty:hidden">
                {display.showPhone ? <span className="font-mono">{c.phone || "—"}</span> : null}
                {display.showMunicipality && c.municipality?.trim() ? (
                  <span className="max-w-full truncate text-[var(--text-muted)]">{c.municipality}</span>
                ) : null}
                {display.showAge ? <ContactAgeInline c={c} /> : null}
                {display.showFather && c.father_name?.trim() ? (
                  <span className="max-w-full break-words text-[var(--text-muted)]">{c.father_name}</span>
                ) : null}
                {display.showGroups ? <ContactGroupBadge c={c} /> : null}
                {nd ? (
                  <span
                    className={
                      "crm-list-meta inline-flex items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--bg-elevated)] px-2 py-0.5 " +
                      (ndGold ? "ring-1 ring-[color-mix(in_srgb,var(--accent-gold)_48%,transparent)]" : "")
                    }
                  >
                    <Cake className="h-3 w-3 shrink-0" aria-hidden />
                    {nd}
                  </span>
                ) : null}
              </div>
            </div>
            {tel ? (
              <a
                href={tel}
                onClick={(e) => e.stopPropagation()}
                className="hq-press-mobile ml-auto flex h-12 w-12 shrink-0 items-center justify-center self-center rounded-full text-[var(--text-primary)] shadow-[0_8px_22px_color-mix(in_srgb,var(--success)_38%,transparent)]"
                style={{ background: "var(--success)" }}
                title="Κλήση"
                aria-label="Κλήση τηλεφώνου"
              >
                <Phone className="h-5 w-5" />
              </a>
            ) : (
              <button
                type="button"
                className="hq-press-mobile ml-auto flex h-12 w-12 shrink-0 items-center justify-center self-center rounded-full text-[var(--text-primary)] shadow-[0_8px_22px_color-mix(in_srgb,var(--success)_38%,transparent)] disabled:pointer-events-none disabled:opacity-35"
                style={{ background: "var(--success)" }}
                title="Χωρίς τηλέφωνο"
                disabled
              >
                <Phone className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const AGE_GROUPS: Record<string, { min: number; max: number }> = {
  "17-20": { min: 17, max: 20 },
  "20-40": { min: 20, max: 40 },
  "40-70": { min: 40, max: 70 },
  "70+": { min: 70, max: 120 },
};

function contactDisplayName(c: Contact): string {
  return `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim() || "Επαφή";
}

function ContactsPage() {
  const { profile } = useProfile();
  const showPhoneColumn = (useOptionalListDisplayPrefs()?.prefs ?? DEFAULT_LIST_DISPLAY_PREFS).showPhone;
  const pageCtx = useOptionalAlexandraPageContact();
  const canCreate = can(profile, "contacts_create");
  const canImportContacts = can(profile, "contacts_import");
  const canBulk = can(profile, "contacts_bulk");
  const canExport = can(profile, "contacts_export");
  const canDelete = can(profile, "contacts_delete");
  const { openTab } = useContactTabs();
  const [warStats, setWarStats] = useState<{
    total: number;
    positive: number;
    pending: number;
    this_month: number;
  } | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [f, setF] = useState<ContactListFilters>(getDefaultContactFilters);
  const [searchInput, setSearchInput] = useState(() => getDefaultContactFilters().search);
  const debouncedSearch = useDebounce(searchInput, SEARCH_DEBOUNCE_MS);
  const [ageGroup, setAgeGroup] = useState<string>("");
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [slowSearch, setSlowSearch] = useState(false);
  const [listTotal, setListTotal] = useState(0);
  const pageSize = 50;
  const [groups, setGroups] = useState<ContactGroupRow[]>([]);
  const [savedPresets, setSavedPresets] = useState<SavedFilterPreset[]>([]);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const groupNameLowerToId = useMemo(() => buildGroupNameToIdMap(groups), [groups]);
  const [filterMunicipalities, setFilterMunicipalities] = useState<string[]>(() =>
    MUNICIPALITIES.map((m) => m.name),
  );
  const [openCreate, setOpenCreate] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState("Pending");
  const [bulkCampaign, setBulkCampaign] = useState("");
  const [campaigns, setCampaigns] = useState<Camp[]>([]);
  const [bulkErr, setBulkErr] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bulkWaMessage, setBulkWaMessage] = useState("");
  const [focusMode, setFocusMode] = useState(false);
  const [mobileSelectMode, setMobileSelectMode] = useState(false);
  const filtersUrlKeyRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  const { showToast: showListToast } = useFormToast();

  const setPageContext = pageCtx?.setPageContext;
  useEffect(() => {
    if (!setPageContext) return;
    setPageContext({ type: "contacts_list", totalCount: listTotal });
    return () => setPageContext(null);
  }, [setPageContext, listTotal]);

  const applyFocusModeDom = useCallback((val: boolean) => {
    if (val) document.body.classList.add("focus-mode");
    else document.body.classList.remove("focus-mode");
  }, []);

  const handleSetFocusMode = useCallback(
    (val: boolean) => {
      setFocusMode(val);
      applyFocusModeDom(val);
      const params = new URLSearchParams(window.location.search);
      if (val) params.set("focus", "1");
      else params.delete("focus");
      const q = params.toString();
      const path = window.location.pathname;
      window.history.replaceState(null, "", q ? `${path}?${q}` : path);
    },
    [applyFocusModeDom],
  );

  const contactDetailHref = useCallback(
    (id: string) => (focusMode ? `/contacts/${id}?focus=1` : `/contacts/${id}`),
    [focusMode],
  );

  const groupSelectOptions = useMemo(
    () =>
      dedupeContactGroupsById(groups).map((g) => ({
        value: g.id,
        label: g.year != null ? `${g.name} (${g.year})` : g.name,
        color: g.color,
        group: g.category ?? "Άλλο",
      })),
    [groups],
  );

  const patch = useCallback(
    (p: Partial<ContactListFilters>, opts?: { keepPreset?: boolean }) => {
      const onlyPage = Object.keys(p).length > 0 && Object.keys(p).every((k) => k === "page");
      if (!opts?.keepPreset && !onlyPage) setActivePresetId(null);
      setF((prev) => {
        const next: ContactListFilters = { ...prev, ...p };
        const anyNonPage = Object.keys(p).length > 0 && Object.keys(p).some((k) => k !== "page");
        if (anyNonPage) {
          next.page = "1";
        }
        startTransition(() => {
          let url = buildContactsPageUrl(next);
          if (focusMode) {
            const u = new URL(url, window.location.origin);
            u.searchParams.set("focus", "1");
            url = `${u.pathname}${u.search}`;
          }
          router.replace(url, { scroll: false });
        });
        return next;
      });
    },
    [router, focusMode],
  );

  const searchKey = useMemo(() => searchParams.toString(), [searchParams]);
  useLayoutEffect(() => {
    if (filtersUrlKeyRef.current === searchKey) return;
    filtersUrlKeyRef.current = searchKey;
    const next = searchParamsToFilters(new URLSearchParams(searchKey), getDefaultContactFilters());
    setF(next);
    setSearchInput(next.search);
  }, [searchKey]);

  useEffect(() => {
    const nextAgeGroup =
      Object.entries(AGE_GROUPS).find(
        ([, range]) => f.age_min === String(range.min) && f.age_max === String(range.max),
      )?.[0] ?? "";
    setAgeGroup(nextAgeGroup);
  }, [f.age_min, f.age_max]);

  // Debounced name/free-text search — avoid refetch on every keystroke.
  useEffect(() => {
    if (debouncedSearch === f.search) return;
    patch({ search: debouncedSearch });
  }, [debouncedSearch, f.search, patch]);

  useEffect(() => {
    if (!listLoading) {
      setSlowSearch(false);
      return;
    }
    const t = window.setTimeout(() => setSlowSearch(true), SLOW_SEARCH_MS);
    return () => window.clearTimeout(t);
  }, [listLoading]);

  useEffect(() => {
    if (searchParams.get("new") !== "1") return;
    if (canCreate) setOpenCreate(true);
    const p = new URLSearchParams(searchParams.toString());
    p.delete("new");
    const q = p.toString();
    startTransition(() => router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false }));
  }, [searchParams, router, pathname, canCreate]);

  useEffect(() => {
    const enabled = searchParams.get("focus") === "1";
    setFocusMode(enabled);
    applyFocusModeDom(enabled);
  }, [searchParams, applyFocusModeDom]);

  const load = useCallback(async () => {
    const q = f;
    const seq = ++loadSeqRef.current;
    const params = contactFiltersToSearchParams(q);
    if (ageGroup) {
      params.set("age_min", String(AGE_GROUPS[ageGroup].min));
      params.set("age_max", String(AGE_GROUPS[ageGroup].max));
    }
    params.set("page", q.page || "1");
    params.set("page_size", String(pageSize));
    const cacheKey = `contacts:list:${params.toString()}`;
    const cached = getClientTtlCache<{ contacts: Contact[]; total: number }>(cacheKey);
    if (cached) {
      if (seq !== loadSeqRef.current) return;
      setContacts(cached.contacts);
      setListTotal(cached.total);
      setListLoading(false);
      console.log(`[contacts] client cache HIT key=${cacheKey.slice(0, 80)}`);
      return;
    }
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    // Optimistic: keep previous rows visible; only blank on hard error.
    setListLoading(true);
    try {
      const res = await fetchWithTimeout(`/api/contacts?${params.toString()}`, {
        timeoutMs: CONTACT_LIST_FETCH_TIMEOUT_MS,
      });
      const data = (await res.json().catch(() => ({}))) as { contacts?: Contact[]; total?: number };
      if (seq !== loadSeqRef.current) return;
      if (!res.ok) {
        setContacts([]);
        setListTotal(0);
        return;
      }
      const list = (data.contacts ?? []).map((c) => {
        const g = c.contact_groups;
        const contact_groups = Array.isArray(g) ? g[0] ?? null : g ?? null;
        return { ...c, contact_groups } as Contact;
      });
      setContacts(list);
      const total = typeof data.total === "number" ? data.total : list.length;
      setListTotal(total);
      setClientTtlCache(cacheKey, { contacts: list, total }, CONTACTS_LIST_CLIENT_TTL_MS);
      console.log(
        `[contacts] list fetch ${Math.round(
          (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0,
        )}ms rows=${list.length}`,
      );
    } catch {
      if (seq !== loadSeqRef.current) return;
      setContacts([]);
      setListTotal(0);
    } finally {
      if (seq === loadSeqRef.current) setListLoading(false);
    }
  }, [f, ageGroup, pageSize]);

  useEffect(() => {
    let cancelled = false;
    void fetchWithTimeout("/api/saved-filters")
      .then((r) => r.json())
      .then((d: { saved_filters?: SavedFilterPreset[] }) => {
        if (cancelled) return;
        setSavedPresets(
          (d.saved_filters ?? []).map((p) => ({
            id: p.id,
            name: p.name,
            description: p.description ?? null,
            filters: (p.filters ?? {}) as Record<string, unknown>,
            is_default: Boolean(p.is_default),
          })),
        );
      })
      .catch(() => {
        if (!cancelled) setSavedPresets([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Defer non-critical metadata off the contacts first-paint path.
  useEffect(() => {
    let cancelled = false;
    const idle =
      typeof window !== "undefined" && "requestIdleCallback" in window
        ? window.requestIdleCallback.bind(window)
        : (cb: () => void) => window.setTimeout(cb, 150);
    const cancelIdle =
      typeof window !== "undefined" && "cancelIdleCallback" in window
        ? window.cancelIdleCallback.bind(window)
        : (id: number) => window.clearTimeout(id);

    const id = idle(() => {
      if (cancelled) return;
      const groupsCached = getClientTtlCache<{ groups: ContactGroupRow[] }>("contacts:groups");
      if (groupsCached) {
        setGroups(groupsCached.groups);
      } else {
        void fetchWithTimeout("/api/groups")
          .then((r) => r.json())
          .then((d: { groups?: ContactGroupRow[] }) => {
            if (cancelled) return;
            const groups = d.groups ?? [];
            setGroups(groups);
            setClientTtlCache("contacts:groups", { groups }, CONTACTS_META_CLIENT_TTL_MS);
          })
          .catch(() => {
            if (!cancelled) setGroups([]);
          });
      }

      void (async () => {
        try {
          const names = await getMunicipalitiesCached();
          if (cancelled) return;
          if (names.length) {
            setFilterMunicipalities(names);
            // Keep legacy contacts-page key in sync for any other readers.
            setClientTtlCache("contacts:municipalities", names, CONTACTS_META_CLIENT_TTL_MS);
          }
        } catch {
          /* keep static fallback */
        }
      })();

      void fetchWithTimeout("/api/contacts/summary-stats")
        .then(async (r) => {
          const d = (await r.json().catch(() => ({}))) as {
            total?: number;
            positive?: number;
            pending?: number;
            this_month?: number;
          };
          if (!r.ok || cancelled) return;
          setWarStats({
            total: typeof d.total === "number" ? d.total : 0,
            positive: typeof d.positive === "number" ? d.positive : 0,
            pending: typeof d.pending === "number" ? d.pending : 0,
            this_month: typeof d.this_month === "number" ? d.this_month : 0,
          });
        })
        .catch(() => {
          if (!cancelled) setWarStats(null);
        });
    });

    return () => {
      cancelled = true;
      cancelIdle(id as number);
    };
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useRegisterMobileRefresh(() => {
    invalidateClientTtlCache("contacts:list:");
    return load();
  });

  useEffect(() => {
    if (selected.size === 0) setMobileSelectMode(false);
  }, [selected.size]);

  useEffect(() => {
    if (contacts.length === 0) return;
    try {
      sessionStorage.setItem(
        "contacts_nav",
        JSON.stringify({
          ids: contacts.map((c) => c.id),
          filters: f,
        }),
      );
    } catch {
      /* ignore quota / private mode */
    }
  }, [contacts, f]);

  useEffect(() => {
    if (!canBulk) return;
    let cancelled = false;
    const idle =
      typeof window !== "undefined" && "requestIdleCallback" in window
        ? window.requestIdleCallback.bind(window)
        : (cb: () => void) => window.setTimeout(cb, 200);
    const cancelIdle =
      typeof window !== "undefined" && "cancelIdleCallback" in window
        ? window.cancelIdleCallback.bind(window)
        : (id: number) => window.clearTimeout(id);
    const id = idle(() => {
      if (cancelled) return;
      void fetchWithTimeout("/api/campaigns")
        .then((r) => r.json())
        .then((d) => {
          if (!cancelled) setCampaigns((d.campaigns as Camp[] | undefined) ?? []);
        })
        .catch(() => {
          if (!cancelled) setCampaigns([]);
        });
    });
    return () => {
      cancelled = true;
      cancelIdle(id as number);
    };
  }, [canBulk]);

  useEffect(() => {
    return () => document.body.classList.remove("focus-mode");
  }, []);

  useEffect(() => {
    if (!focusMode) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleSetFocusMode(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [focusMode, handleSetFocusMode]);

  const currentPage = Math.max(1, parseInt(f.page || "1", 10) || 1);
  const totalPages = Math.max(1, Math.ceil(listTotal / pageSize));
  const rangeFrom = listTotal === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const rangeTo = Math.min(currentPage * pageSize, listTotal);
  const pageList = (() => {
    const last = totalPages;
    if (last <= 7) {
      return Array.from({ length: last }, (_, i) => i + 1);
    }
    const r: number[] = [];
    let end = Math.min(last, currentPage + 2);
    const start = Math.max(1, end - 4);
    if (end - start < 4) {
      end = Math.min(last, start + 4);
    }
    for (let i = start; i <= end; i += 1) {
      r.push(i);
    }
    return r;
  })();

  const selectedIds = [...selected];
  const allChecked = contacts.length > 0 && contacts.every((c) => selected.has(c.id));

  const activeFilterPillCount = useMemo(() => countActiveContactFilters(f), [f]);

  const postBulk = async (
    action: "update_status" | "add_to_campaign" | "delete" | "send_whatsapp",
    value?: string,
  ) => {
    if (!selectedIds.length) return;
    setBulkErr(null);
    setSaving(true);
    invalidateClientTtlCache("contacts:list:");
    try {
      const res = await fetchWithTimeout("/api/contacts/bulk-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contact_ids: selectedIds, action, value: value ?? "" }),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        const msg = j.error ?? "Σφάλμα";
        setBulkErr(msg);
        showListToast(msg, "error");
        return;
      }
      const okMsg =
        action === "delete"
          ? "Οι επαφές διαγράφηκαν."
          : action === "update_status"
            ? "Η κατάσταση κλήσης ενημερώθηκε."
            : action === "add_to_campaign"
              ? "Οι επαφές προστέθηκαν στην καμπάνια."
              : "Η αποστολή WhatsApp ολοκληρώθηκε.";
      showListToast(okMsg, "success");
      setSelected(new Set());
      if (action === "delete") setDeleteOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={cn(
        "transition-all duration-300",
        focusMode && "fixed inset-0 z-[200] flex flex-col overflow-hidden bg-background",
      )}
    >
      {focusMode && (
        <div className="flex shrink-0 items-center justify-between border-b border-border bg-card px-6 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <Users className="h-5 w-5 shrink-0 text-primary" aria-hidden />
            <span className="font-semibold text-foreground">Επαφές</span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              {listTotal.toLocaleString("el-GR")} επαφές
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden text-xs text-muted-foreground sm:inline">ESC για έξοδο</span>
            <button
              type="button"
              onClick={() => handleSetFocusMode(false)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border transition-colors hover:bg-muted"
              aria-label="Έξοδος από λειτουργία εστίασης"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
      <div className={cn(focusMode && "flex min-h-0 flex-1 flex-col overflow-auto px-6 py-4")}>
        <div
          className={cn(
            "w-full max-w-full space-y-6 overflow-x-hidden",
            focusMode ? "pb-6" : "px-4 pb-4 md:px-0 md:pb-6",
          )}
        >
      {f.nameday_today && (
        <div
          className="flex w-full min-w-0 max-w-full flex-col gap-2 rounded-2xl border-2 border-[var(--accent-gold)]/45 bg-gradient-to-r from-[rgba(201,168,76,0.12)] to-[var(--bg-card)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          role="status"
        >
          <p className="text-sm text-[var(--text-primary)]">
            <span className="font-semibold text-[var(--accent-gold)]">Φίλτρο:</span> επαφές που{" "}
            <span className="text-[var(--text-secondary)]">εορτάζουν σήμερα</span> (ονομαστική σύνδεση εορτολογίου).
          </p>
          <button
            type="button"
            onClick={() => patch({ nameday_today: false })}
            className={lux.btnSecondary + " !shrink-0 !py-2 text-xs sm:!text-sm"}
          >
            Εμφάνιση όλων
          </button>
        </div>
      )}
      <PageHeader
        title="Επαφές"
        subtitle="Διαχείριση εκλογικής βάσης — αναζήτηση, φίλτρα και μαζικές ενέργειες."
        actions={
          <div className="flex flex-col gap-2 w-full sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
            {!focusMode && (
              <button
                type="button"
                onClick={() => handleSetFocusMode(true)}
                title="Λειτουργία εστίασης"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-border px-3 py-2 text-sm transition-colors hover:bg-muted sm:w-auto"
              >
                <Maximize2 className="h-4 w-4" />
                <span className="hidden sm:inline">Εστίαση</span>
              </button>
            )}
            {canImportContacts && (
              <Link
                href="/contacts/import"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-border px-3 py-2 text-sm transition-colors hover:bg-muted sm:w-auto"
              >
                <Upload className="h-4 w-4" />
                <span className="hidden sm:inline">Εισαγωγή</span>
              </Link>
            )}
            {canCreate && (
              <button
                type="button"
                onClick={() => setOpenCreate(true)}
                data-tour="new-contact-button"
                className={lux.btnPrimary + " hq-shimmer-gold !rounded-full !py-2.5 w-full text-sm !font-bold text-[var(--text-badge-on-gold)] sm:w-auto"}
              >
                <Plus className="h-4 w-4" />
                Νέα Επαφή
              </button>
            )}
          </div>
        }
        metrics={
          <div className="grid grid-cols-2 gap-3 w-full">
            <div className="w-full flex flex-col gap-1 border-b border-[var(--border)] pb-3 text-center sm:border-b-0 sm:border-r sm:pb-0 sm:pr-4 sm:text-left">
              <span className="font-mono text-2xl font-bold tabular-nums tracking-tight text-[var(--text-metric-value)]">
                {warStats ? warStats.total : "—"}
              </span>
              <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-label)]">Σύνολο</span>
            </div>
            <div className="w-full flex flex-col gap-1 border-b border-[var(--border)] pb-3 text-center sm:border-b-0 sm:border-r sm:pb-0 sm:pr-4 sm:text-left">
              <span
                className="font-mono text-2xl font-bold tabular-nums tracking-tight"
                style={{ color: "var(--status-positive-text, var(--success))" }}
              >
                {warStats ? warStats.positive : "—"}
              </span>
              <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-label)]">Θετικοί</span>
            </div>
            <div className="w-full flex flex-col gap-1 border-b border-[var(--border)] pb-3 text-center sm:border-b-0 sm:border-r sm:pb-0 sm:pr-4 sm:text-left">
              <span className="font-mono text-2xl font-bold tabular-nums tracking-tight text-[var(--warning)]">
                {warStats ? warStats.pending : "—"}
              </span>
              <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-label)]">ΣΕ ΕΞΕΛΙΞΗ</span>
            </div>
            <div className="w-full flex flex-col gap-1 pt-0.5 text-center sm:pt-0 sm:text-left">
              <span className="font-mono text-2xl font-bold tabular-nums tracking-tight text-[var(--text-metric-value)]">
                {warStats ? warStats.this_month : "—"}
              </span>
              <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-label)]">Αυτό το μήνα</span>
            </div>
          </div>
        }
      />

      <div className={lux.card + " !py-4 w-full min-w-0 max-w-full overflow-visible"} data-tour="contacts-filters">
        <div className="flex w-full min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <div className="min-w-0 flex-1 sm:min-w-[12rem]">
            <label className={lux.label} htmlFor="f-search">
              Αναζήτηση
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden
              />
              <input
                id="f-search"
                className={
                  "h-12 w-full rounded-[12px] border-[1.5px] border-[var(--border)] bg-[var(--input-bg)] pl-10 pr-4 text-sm text-[var(--text-input)] shadow-[var(--card-shadow)] outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-[var(--text-placeholder)] focus:border-[var(--accent-gold)] focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--accent-gold)_22%,transparent),0_8px_28px_color-mix(in_srgb,var(--accent-gold)_18%,transparent)] " +
                  (activeFilterPillCount > 0 ? "pr-28 sm:pr-32" : "pr-4")
                }
                placeholder="Αναζήτηση επαφής, αριθμού, δήμου..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                autoComplete="off"
              />
              {activeFilterPillCount > 0 ? (
                <span className="pointer-events-none absolute right-2.5 top-1/2 inline-flex max-w-[5.5rem] -translate-y-1/2 truncate rounded-full border border-[color-mix(in_srgb,var(--accent-gold)_42%,var(--border))] bg-[color-mix(in_srgb,var(--accent-gold)_12%,var(--bg-elevated))] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-gold)] sm:max-w-none sm:px-2.5 sm:text-[11px]">
                  {activeFilterPillCount} φίλτρα
                </span>
              ) : null}
            </div>
          </div>
          <div className="min-w-0 w-full sm:w-auto sm:min-w-[10rem]">
            <label className={lux.label} htmlFor="f-muni">
              Δήμος που ψηφίζει
            </label>
            <HqSelect
              id="f-muni"
              value={f.municipalities[0] ?? ""}
              onChange={(e) => patch({ municipalities: e.target.value ? [e.target.value] : [] })}
            >
              <option value="">Όλοι</option>
              {filterMunicipalities.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </HqSelect>
          </div>
          <div className="min-w-0 w-full sm:w-auto sm:min-w-[11rem]">
            <label className={lux.label} htmlFor="f-groups">
              Ομάδα
            </label>
            <SearchableSelect
              id="f-groups"
              className="mt-1 hq-input-elevated"
              options={groupSelectOptions}
              value={f.group_id || f.group_ids[0] || ""}
              onChange={(v) =>
                patch({
                  group_id: v,
                  group_ids: [],
                })
              }
              placeholder="Όλες οι ομάδες"
              searchPlaceholder="Αναζήτηση ομάδας..."
            />
          </div>
          <div className="min-w-0 w-full sm:w-auto sm:min-w-[8rem]">
            <label className={lux.label} htmlFor="f-gender">
              Φύλο
            </label>
            <HqSelect id="f-gender" value={f.gender} onChange={(e) => patch({ gender: e.target.value })}>
              <option value="">Όλα</option>
              <option value="Άνδρας">Άνδρας</option>
              <option value="Γυναίκα">Γυναίκα</option>
            </HqSelect>
          </div>
        </div>
        <div className="mt-3 flex w-full min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className={lux.label + " !mb-0 shrink-0"} id="f-age-label">
              Ηλικία
            </span>
            {Object.keys(AGE_GROUPS).map((label) => (
              <button
                key={label}
                type="button"
                aria-pressed={ageGroup === label}
                aria-labelledby="f-age-label"
                onClick={() => {
                  const nextGroup = ageGroup === label ? "" : label;
                  setAgeGroup(nextGroup);
                  patch(
                    nextGroup
                      ? {
                          age_min: String(AGE_GROUPS[nextGroup].min),
                          age_max: String(AGE_GROUPS[nextGroup].max),
                        }
                      : { age_min: "", age_max: "" },
                  );
                }}
                className={cn(
                  "min-h-[44px] rounded-full border px-4 py-2 text-xs font-medium transition-colors",
                  ageGroup === label
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-muted-foreground hover:border-primary/40",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <Link
            href="/contacts/search"
            data-tour="advanced-search-link"
            onClick={() => markSearchFreshIntent(CONTACTS_SEARCH_FRESH_KEY)}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--accent-gold)] transition-colors hover:text-[var(--text-primary)] hover:underline"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden />
            Προχωρημένη αναζήτηση
            <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </div>

      <SavedFilterPresetButtons
        presets={savedPresets}
        activePresetId={activePresetId}
        onSelect={(p) => {
          if (activePresetId === p.id) {
            setActivePresetId(null);
            setSearchInput(getDefaultContactFilters().search);
            patch(getDefaultContactFilters(), { keepPreset: true });
            return;
          }
          setActivePresetId(p.id);
          const resolved = applySavedFilterJson(p.filters, groupNameLowerToId);
          patch({ ...resolved, search: searchInput }, { keepPreset: true });
        }}
      />

      {/* Outside PageHeader / filter card: both clip overflow, which would cut off the popover. */}
      <div className="relative z-30 flex justify-end">
        <ListDisplayControl compactOnMobile />
      </div>

      {listLoading && contacts.length === 0 ? (
        <ContactsMobileSkeleton />
      ) : contacts.length > 0 ? (
        <SearchResultsOverlay active={listLoading} slow={slowSearch} className="md:hidden">
          <div>
          {mobileSelectMode ? (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2">
              <p className="text-xs font-medium text-[var(--text-secondary)]">Επιλογή επαφών</p>
              <button
                type="button"
                className="text-xs font-semibold text-[var(--accent-gold)]"
                onClick={() => {
                  setMobileSelectMode(false);
                  setSelected(new Set());
                }}
              >
                Ακύρωση
              </button>
            </div>
          ) : null}
          <ul className="space-y-3">
            {contacts.map((c) => (
              <li key={c.id}>
                <ContactSwipeCard
                  c={c}
                  canDelete={canDelete}
                  selectMode={mobileSelectMode}
                  selected={selected.has(c.id)}
                  onToggleSelected={() =>
                    setSelected((prev) => {
                      const n = new Set(prev);
                      if (n.has(c.id)) n.delete(c.id);
                      else n.add(c.id);
                      return n;
                    })
                  }
                  onEnterSelectMode={() => setMobileSelectMode(true)}
                  onNavigateDetail={() => router.push(contactDetailHref(c.id))}
                  onDeleted={() => {
                    invalidateClientTtlCache("contacts:list:");
                    void load();
                  }}
                />
              </li>
            ))}
          </ul>
          </div>
        </SearchResultsOverlay>
      ) : (
        <div className="md:hidden">
          <EmptyState
            className="border-[var(--border)] bg-[var(--bg-card)]/80 py-12"
            icon={<User className="h-12 w-12 text-[var(--text-muted)]" aria-hidden />}
            title="Δεν βρέθηκαν επαφές"
            subtitle="Προσαρμόστε τα φίλτρα ή προσθέστε νέα επαφή για να ξεκινήσετε την καμπάνια σας."
            action={
              canCreate ? (
                <button type="button" onClick={() => setOpenCreate(true)} className={lux.btnGold}>
                  Νέα επαφή
                </button>
              ) : null
            }
          />
        </div>
      )}

      <SearchResultsOverlay
        active={listLoading && contacts.length > 0}
        slow={slowSearch}
        className={cn(
          "hidden min-h-0 w-full min-w-0 max-w-full md:block",
        )}
      >
      <div
        className={cn(
          "relative min-h-0 w-full min-w-0 max-w-full overflow-y-auto rounded-2xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-secondary)_55%,var(--bg-card))] p-3",
          focusMode ? "max-h-none flex-1" : "max-h-[min(70vh,900px)]",
        )}
      >
        <div className="sticky top-0 z-10 -mx-1 mb-3 flex items-center gap-2 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-card)_82%,transparent)] px-3 py-2.5 backdrop-blur-md">
          <div className="flex w-10 shrink-0 items-center justify-center">
            <input
              type="checkbox"
              className="h-4 w-4 cursor-pointer rounded border-[var(--border)] bg-[var(--input-bg)] accent-[var(--accent-gold)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--accent-gold)_35%,transparent)]"
              checked={allChecked}
              onChange={(e) => {
                e.stopPropagation();
                if (allChecked) setSelected(new Set());
                else setSelected(new Set(contacts.map((x) => x.id)));
              }}
              title="Επιλογή όλων"
              aria-label="Επιλογή όλων"
            />
          </div>
          <div className="w-[3px] shrink-0 self-stretch rounded-full bg-transparent" aria-hidden />
          <div className="group flex min-w-0 flex-1 cursor-default items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-table-header)] transition-colors duration-200 hover:text-[var(--accent-gold)]">
            Επαφή
            <ArrowUpDown className="h-3 w-3 opacity-0 transition-opacity duration-200 group-hover:opacity-50" aria-hidden />
          </div>
          <div
            className={cn(
              "group hidden w-[9.5rem] shrink-0 cursor-default items-center justify-end gap-1.5 border-l border-[var(--border)] pl-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-table-header)] transition-colors duration-200 hover:text-[var(--accent-gold)] sm:flex",
              !showPhoneColumn && "invisible",
            )}
          >
            Τηλέφωνο
            <ArrowUpDown className="h-3 w-3 opacity-0 transition-opacity duration-200 group-hover:opacity-50" aria-hidden />
          </div>
        </div>
        <div className="flex flex-col gap-3 pb-1">
          {contacts.map((c, idx) => (
            <ContactDesktopRowCard
              key={c.id}
              c={c}
              tourHighlight={idx === 0}
              selected={selected.has(c.id)}
              onToggleSelected={() =>
                setSelected((prev) => {
                  const n = new Set(prev);
                  if (n.has(c.id)) n.delete(c.id);
                  else n.add(c.id);
                  return n;
                })
              }
              onNavigate={() => router.push(contactDetailHref(c.id))}
              onOpenInTab={() => openTab(c.id, contactDisplayName(c))}
            />
          ))}
        </div>
        {contacts.length === 0 && listLoading ? (
          <p className="p-8 text-center text-sm text-[var(--text-muted)]">Φόρτωση...</p>
        ) : null}
        {contacts.length === 0 && !listLoading ? (
          <p className="p-8 text-center text-sm text-[var(--text-muted)]">Δεν βρέθηκαν επαφές</p>
        ) : null}
      </div>
      </SearchResultsOverlay>

      {listTotal > 0 && (
        <div className="flex w-full min-w-0 max-w-full flex-col items-stretch justify-between gap-3 border-t border-[var(--border)]/60 pt-4 sm:flex-row sm:items-center">
          <p className="w-full min-w-0 text-center text-sm text-[var(--text-secondary)] sm:max-w-[50%] sm:text-left" aria-live="polite">
            Εμφάνιση {rangeFrom}–{rangeTo} από {listTotal} επαφές
          </p>
          <div className="flex min-w-0 flex-wrap items-center justify-center gap-1 sm:justify-end">
            <button
              type="button"
              className={lux.btnSecondary + " !px-3 !py-2 text-xs sm:text-sm"}
              disabled={currentPage <= 1}
              onClick={() => patch({ page: String(currentPage - 1) })}
            >
              Προηγούμενο
            </button>
            {pageList.map((pn) => (
              <button
                key={pn}
                type="button"
                className={
                  lux.btnSecondary +
                  (pn === currentPage ? " !ring-1 !ring-[var(--accent-gold)]" : "") +
                  " !min-w-[2.5rem] !px-2 !py-2 text-xs sm:text-sm"
                }
                onClick={() => patch({ page: String(pn) })}
                aria-current={pn === currentPage ? "page" : undefined}
              >
                {pn}
              </button>
            ))}
            <button
              type="button"
              className={lux.btnSecondary + " !px-3 !py-2 text-xs sm:text-sm"}
              disabled={currentPage >= totalPages}
              onClick={() => patch({ page: String(currentPage + 1) })}
            >
              Επόμενο
            </button>
          </div>
        </div>
      )}

      {selectedIds.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-50 max-w-[100vw] px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] max-md:bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] md:bottom-6 md:left-1/2 md:right-auto md:w-[min(96%,56rem)] md:max-w-[calc(100vw-1rem)] md:-translate-x-1/2 md:px-0">
          <div className="hq-bulk-bar-inner rounded-2xl border border-[var(--border)] bg-[var(--surface-bulk)] px-4 py-3 shadow-[var(--card-shadow-hover)] backdrop-blur-xl">
            {bulkErr && (
              <p className="mb-2 break-words text-center text-xs text-[var(--danger)]" role="alert">
                {bulkErr}
              </p>
            )}
            <div className="flex w-full min-w-0 flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-mono text-sm font-bold text-[var(--text-badge-on-gold)] shadow-[0_4px_16px_color-mix(in_srgb,var(--accent-gold)_35%,transparent)]"
                  style={{
                    background: "linear-gradient(145deg, var(--accent-gold-light), var(--accent-gold), color-mix(in srgb, var(--accent-gold) 70%, var(--bg-primary)))",
                  }}
                >
                  {selectedIds.length}
                </div>
                <p className="text-sm font-medium text-[var(--text-primary)]">επαφές επιλέχθηκαν</p>
              </div>
              <div className="hidden h-6 w-px shrink-0 bg-[var(--border)] md:block" aria-hidden />
              <div className="flex min-w-0 flex-1 flex-col flex-wrap items-stretch gap-2 md:flex-row md:items-center md:justify-end">
                {canBulk && (
                  <>
                    <div className="flex w-full min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center">
                      <label className="sr-only" htmlFor="bulk-status">
                        Αλλαγή status
                      </label>
                      <HqSelect
                        id="bulk-status"
                        className="!h-9 w-full sm:min-w-[10rem]"
                        value={bulkStatus}
                        onChange={(e) => setBulkStatus(e.target.value)}
                      >
                        {CONTACT_CALL_STATUS_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </HqSelect>
                      <button
                        type="button"
                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-elevated)_92%,var(--border))] px-3.5 text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-200 hover:bg-[color-mix(in_srgb,var(--accent-gold)_12%,var(--bg-elevated))] disabled:opacity-50 sm:w-auto"
                        onClick={() => void postBulk("update_status", bulkStatus)}
                        disabled={saving}
                      >
                        Αλλαγή status
                      </button>
                    </div>
                    <div className="flex w-full min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center">
                      <label className="sr-only" htmlFor="bulk-camp">
                        Καμπάνια
                      </label>
                      <HqSelect
                        id="bulk-camp"
                        className="!h-9 w-full sm:min-w-[11rem]"
                        value={bulkCampaign}
                        onChange={(e) => setBulkCampaign(e.target.value)}
                      >
                        <option value="">Ανάθεση σε καμπάνια</option>
                        {campaigns.map((cc) => (
                          <option key={cc.id} value={cc.id}>
                            {cc.name}
                          </option>
                        ))}
                      </HqSelect>
                      <button
                        type="button"
                        className="h-9 w-full rounded-lg border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-elevated)_92%,var(--border))] px-3.5 text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-200 hover:bg-[color-mix(in_srgb,var(--accent-blue-bright)_14%,var(--bg-elevated))] disabled:opacity-50 sm:w-auto"
                        onClick={() => (bulkCampaign ? void postBulk("add_to_campaign", bulkCampaign) : null)}
                        disabled={saving || !bulkCampaign}
                      >
                        Καμπάνια
                      </button>
                      <button
                        type="button"
                        className="h-9 w-full rounded-lg border border-[#C9A84C]/40 bg-[color-mix(in_srgb,var(--accent-gold)_12%,var(--bg-elevated))] px-3.5 text-[13px] font-medium text-[var(--accent-gold)] transition-colors duration-200 hover:bg-[color-mix(in_srgb,var(--accent-gold)_20%,var(--bg-elevated))] disabled:opacity-50 sm:w-auto"
                        disabled={saving || !selectedIds.length}
                        onClick={() => {
                          try {
                            sessionStorage.setItem(
                              "campaign_create_contact_ids",
                              JSON.stringify(selectedIds),
                            );
                          } catch {
                            /* ignore */
                          }
                          window.location.href = "/campaigns?create=1";
                        }}
                      >
                        Νέα καμπάνια
                      </button>
                    </div>
                    <div className="flex w-full min-w-0 flex-col gap-1.5 sm:flex-row sm:items-end">
                      <div className="min-w-0 flex-1">
                        <label className="mb-0.5 block text-[10px] font-medium uppercase text-[var(--text-label)]" htmlFor="bulk-wa">
                          WhatsApp
                        </label>
                        <input
                          id="bulk-wa"
                          className={lux.select + " !h-9 w-full !text-sm border-[var(--border)] bg-[var(--input-bg)]"}
                          value={bulkWaMessage}
                          onChange={(e) => setBulkWaMessage(e.target.value)}
                          placeholder="Κείμενο (1 δευτερόλεπτο ανά επαφή)…"
                        />
                      </div>
                      <button
                        type="button"
                        className="h-9 w-full shrink-0 rounded-lg px-3.5 text-[13px] font-medium text-[var(--text-primary)] shadow-[0_4px_14px_color-mix(in_srgb,var(--success)_32%,transparent)] transition-[filter,opacity] duration-200 hover:brightness-110 disabled:opacity-50 sm:w-auto"
                        style={{ background: "var(--success)" }}
                        disabled={saving || !bulkWaMessage.trim()}
                        onClick={() => void postBulk("send_whatsapp", bulkWaMessage)}
                      >
                        WhatsApp
                      </button>
                    </div>
                  </>
                )}
                {canExport ? (
                  <a
                    className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[color-mix(in_srgb,var(--bg-elevated)_92%,var(--border))] px-3.5 text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-200 hover:bg-[color-mix(in_srgb,var(--text-primary)_6%,var(--bg-elevated))] sm:w-auto"
                    href={selectedIds.length ? `/api/contacts/export?${new URLSearchParams({ ids: selectedIds.join(",") }).toString()}` : "#"}
                    onClick={(e) => {
                      if (!selectedIds.length) e.preventDefault();
                    }}
                  >
                    <Download className="h-4 w-4" />
                    Εξαγωγή
                  </a>
                ) : null}
                {canDelete && (
                  <button
                    type="button"
                    className={lux.btnDanger + " h-9 w-full !py-0 text-[13px] sm:w-auto sm:!px-3"}
                    disabled={saving}
                    onClick={() => setDeleteOpen(true)}
                  >
                    Διαγραφή
                  </button>
                )}
              </div>
              <div className="hidden h-6 w-px shrink-0 bg-[var(--border)] md:block" aria-hidden />
              <button
                type="button"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-transparent text-[var(--text-muted)] transition-colors duration-200 hover:border-[color-mix(in_srgb,var(--danger)_35%,var(--border))] hover:text-[var(--danger)] md:ml-0"
                title="Αποεπιλογή όλων"
                aria-label="Αποεπιλογή όλων"
                onClick={() => setSelected(new Set())}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteOpen && canDelete && (
        <CenteredModal
          open
          onClose={() => setDeleteOpen(false)}
          title="Μαζική διαγραφή"
          ariaLabel="Μαζική διαγραφή"
          sheetOnMobile
          className="!max-w-md"
          footer={
            <>
              <button type="button" className={lux.btnSecondary} onClick={() => setDeleteOpen(false)} disabled={saving}>
                Άκυρο
              </button>
              <button type="button" className={lux.btnDanger} disabled={saving} onClick={() => void postBulk("delete", "")}>
                Διαγραφή
              </button>
            </>
          }
        >
          <p className="text-sm text-[var(--text-secondary)]">
            Να διαγραφούν οριστικά {selectedIds.length} επαφές; Αυτό δεν ανακαλείται.
          </p>
        </CenteredModal>
      )}

      {openCreate && (
        <CreateContactModal
          groups={groups}
          onClose={() => setOpenCreate(false)}
          onSaved={async () => {
            invalidateClientTtlCache("contacts:list:");
            await load();
          }}
        />
      )}
        </div>
      </div>
    </div>
  );
}

function CreateContactModal({
  groups,
  onClose,
  onSaved,
}: {
  groups: ContactGroupRow[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    father_name: "",
    mother_name: "",
    phone: "",
    phone2: "",
    landline: "",
    email: "",
    age: "",
    gender: "",
    occupation: "",
    source: "",
    political_stance: "",
    municipality: "",
    electoral_district: "",
    electoral_district_id: "",
    toponym: "",
    spouse_name: "",
    nickname: "",
    name_day: "",
    birthday: "",
    priority: "Medium",
    influence: false,
    notes: "",
    tags: "",
    group_id: "",
  });
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [filesErr, setFilesErr] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [conflict, setConflict] = useState<{
    phoneMatch: { id: string; name: string } | null;
    nameMatch: { id: string; name: string } | null;
  } | null>(null);
  const { showToast } = useFormToast();

  const buildPayload = () => ({
    ...form,
    phone: form.phone.trim() || null,
    phone2: form.phone2.trim() || null,
    landline: form.landline.trim() || null,
    age: form.age ? Number(form.age) : null,
    tags: form.tags
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    municipality: form.municipality || null,
    electoral_district: form.electoral_district || null,
    electoral_district_id: form.electoral_district_id || null,
    toponym: form.toponym || null,
    father_name: form.father_name.trim() || null,
    mother_name: form.mother_name.trim() || null,
    spouse_name: form.spouse_name || null,
    nickname: form.nickname || null,
    name_day: form.name_day || null,
    birthday: form.birthday || null,
    call_status: "Pending",
    group_id: selectedGroupIds[0] ?? null,
    group_ids: selectedGroupIds,
  });

  const postCreate = async () => {
    const res = await fetchWithTimeout("/api/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildPayload()),
    });
    const j = (await res.json().catch(() => ({}))) as {
      error?: string;
      contact?: { id?: string };
    };
    if (!res.ok) {
      throw new Error(j.error ?? "Σφάλμα αποθήκευσης");
    }
    setConflict(null);
    const newId = j.contact?.id;
    showToast("Η επαφή αποθηκεύτηκε επιτυχώς.", "success");
    if (newId && pendingFiles.length > 0) {
      const uploadResults = await uploadPendingDocuments(
        `/api/contacts/${encodeURIComponent(newId)}/documents`,
        pendingFiles,
      );
      reportPendingUploadResults(uploadResults, showToast);
    }
    await onSaved();
    onClose();
    if (newId) {
      router.push(`/contacts/${encodeURIComponent(newId)}`);
    }
  };

  const save = async () => {
    setFieldErrors({});
    const err: Record<string, string> = {};
    if (!form.first_name.trim()) err.first_name = "Υποχρεωτικό";
    if (!form.last_name.trim()) err.last_name = "Υποχρεωτικό";
    if (!form.phone.trim()) err.phone = "Υποχρεωτικό";
    if (Object.keys(err).length) {
      setFieldErrors(err);
      showToast("Συμπληρώστε τα υποχρεωτικά πεδία.", "error");
      return;
    }
    const qs = new URLSearchParams({
      phone: form.phone.trim(),
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
    });
    setSubmitting(true);
    try {
      const res = await fetchWithTimeout(`/api/contacts/precheck?${qs.toString()}`);
      const j = (await res.json()) as {
        phoneMatch: { id: string; name: string } | null;
        nameMatch: { id: string; name: string } | null;
      };
      if (j.phoneMatch || j.nameMatch) {
        setConflict({ phoneMatch: j.phoneMatch, nameMatch: j.nameMatch });
        return;
      }
      await postCreate();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Σφάλμα αποθήκευσης", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const onContinueAfterConflict = async () => {
    setSubmitting(true);
    setConflict(null);
    try {
      await postCreate();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Σφάλμα αποθήκευσης", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const openExistingId = conflict
    ? conflict.phoneMatch?.id ?? conflict.nameMatch?.id
    : null;

  const onBlurRequired = (field: "first_name" | "last_name" | "phone") => () => {
    const v = String(form[field]).trim();
    setFieldErrors((p) => {
      const next = { ...p };
      if (!v) next[field] = "Υποχρεωτικό";
      else delete next[field];
      return next;
    });
  };

  return (
    <>
    <CenteredModal
      open
      onClose={onClose}
      title="Νέα Επαφή"
      ariaLabel="Νέα επαφή"
      sheetOnMobile
      className="!max-w-[680px]"
      footer={
        <>
          <button type="button" onClick={onClose} className={lux.btnSecondary} disabled={submitting}>
            Άκυρο
          </button>
          <FormSubmitButton type="button" loading={submitting} variant="gold" onClick={() => void save()}>
            Αποθήκευση
          </FormSubmitButton>
        </>
      }
    >
        <div className="mx-auto mb-2 h-1 w-11 shrink-0 rounded-full bg-[var(--border)] md:hidden" role="presentation" />
          <div className="grid gap-4 md:grid-cols-2">
            <FormField
              label="Μικρό Όνομα"
              required
              error={fieldErrors.first_name}
              value={form.first_name}
              placeholder="Εισάγετε μικρό όνομα"
              onChange={(v) => setForm({ ...form, first_name: v })}
              onBlur={onBlurRequired("first_name")}
            />
            <FormField
              label="Επίθετο"
              required
              error={fieldErrors.last_name}
              value={form.last_name}
              placeholder="Εισάγετε επίθετο"
              onChange={(v) => setForm({ ...form, last_name: v })}
              onBlur={onBlurRequired("last_name")}
            />
            <FormField
              label="Πατρώνυμο"
              value={form.father_name}
              placeholder="Όνομα πατέρα"
              onChange={(v) => setForm({ ...form, father_name: v })}
            />
            <FormField
              label="Μητρώνυμο"
              value={form.mother_name}
              placeholder="Όνομα μητέρας"
              onChange={(v) => setForm({ ...form, mother_name: v })}
            />
            <FormField
              label="Κινητό 1"
              required
              error={fieldErrors.phone}
              value={form.phone}
              placeholder="π.χ. 6912345678"
              onChange={(v) => setForm({ ...form, phone: v })}
              onBlur={onBlurRequired("phone")}
            />
            <FormField
              label="Κινητό 2"
              value={form.phone2}
              placeholder="Προαιρετικό"
              onChange={(v) => setForm({ ...form, phone2: v })}
            />
            <FormField
              label="Σταθερό"
              value={form.landline}
              placeholder="π.χ. 2101234567"
              onChange={(v) => setForm({ ...form, landline: v })}
            />
            <div className="md:col-span-2">
              <AitoloakarnaniaLocationFields
                values={{
                  municipality: form.municipality,
                  electoral_district: form.electoral_district,
                  electoral_district_id: form.electoral_district_id,
                  toponym: form.toponym,
                }}
                onChange={(v) =>
                  setForm((f) => ({
                    ...f,
                    municipality: v.municipality ?? "",
                    electoral_district: v.electoral_district ?? "",
                    electoral_district_id: v.electoral_district_id ?? "",
                    toponym: v.toponym ?? "",
                  }))
                }
              />
            </div>
            <div className="md:col-span-2">
              <span className={lux.label}>Ομάδες</span>
              <div className="mt-1 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)]/40 p-2">
                {groups.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">Φόρτωση ομάδων…</p>
                ) : (
                  groups.map((g) => {
                    const checked = selectedGroupIds.includes(g.id);
                    return (
                      <label
                        key={g.id}
                        className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-[var(--bg-card)]"
                      >
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-[var(--border)]"
                          checked={checked}
                          onChange={(e) => {
                            setSelectedGroupIds((prev) =>
                              e.target.checked ? [...prev, g.id] : prev.filter((id) => id !== g.id),
                            );
                          }}
                        />
                        <span>
                          {g.name}
                          {g.year != null ? ` (${g.year})` : ""}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
            <FormField label="Email" value={form.email} placeholder="email@example.com" onChange={(v) => setForm({ ...form, email: v })} />
            <FormField
              label="Υποκοριστικό"
              value={form.nickname}
              placeholder="Προαιρετικό"
              onChange={(v) => setForm({ ...form, nickname: v })}
            />
            <FormField label="Όνομα συζύγου" value={form.spouse_name} onChange={(v) => setForm({ ...form, spouse_name: v })} />
            <FormField label="Γιορτή" type="date" value={form.name_day} onChange={(v) => setForm({ ...form, name_day: v })} />
            <FormField label="Γενέθλια" type="date" value={form.birthday} onChange={(v) => setForm({ ...form, birthday: v })} />
            <FormField label="Ηλικία" value={form.age} placeholder="Έτη" onChange={(v) => setForm({ ...form, age: v })} />
            <SelectFormField
              label="Φύλο"
              value={form.gender}
              onChange={(v) => setForm({ ...form, gender: v })}
              options={["Άνδρας", "Γυναίκα", "Άλλο"]}
              allowEmpty
              emptyLabel="Επιλέξτε…"
            />
            <FormField label="Επάγγελμα" value={form.occupation} onChange={(v) => setForm({ ...form, occupation: v })} />
            <SelectFormField
              label="Πηγή επαφής"
              value={form.source}
              onChange={(v) => setForm({ ...form, source: v })}
              options={["Εκδήλωση", "Παλιός ψηφοφόρος", "Φίλος", "Άλλο"]}
              allowEmpty
              emptyLabel="Επιλέξτε…"
            />
            <SelectFormField
              label="Πολιτική τοποθέτηση"
              value={form.political_stance}
              onChange={(v) => setForm({ ...form, political_stance: v })}
              options={["Κεντροδεξιός", "Αριστερός", "Ακροδεξιός", "Αναποφάσιστος", "Άλλο"]}
              allowEmpty
              emptyLabel="Επιλέξτε…"
            />
            <SelectFormField
              label="Προτεραιότητα"
              value={form.priority}
              onChange={(v) => setForm({ ...form, priority: v })}
              options={["High", "Medium", "Low"]}
              valueLabels={{ High: "Υψηλή", Medium: "Μεσαία", Low: "Χαμηλή" }}
            />
            <div>
              <label className={lux.label}>Επιρροή</label>
              <HqSelect value={form.influence ? "Ναι" : "Όχι"} onChange={(e) => setForm({ ...form, influence: e.target.value === "Ναι" })}>
                <option>Όχι</option>
                <option>Ναι</option>
              </HqSelect>
            </div>
            <div className="md:col-span-2">
              <label className={lux.label}>Ετικέτες (διαχωρισμός με κόμμα)</label>
              <input
                className={lux.input}
                placeholder="π.χ. τοπική, πεδίο"
                value={form.tags}
                onChange={(e) => setForm({ ...form, tags: e.target.value })}
              />
            </div>
            <div className="md:col-span-2">
              <label className={lux.label}>Σημειώσεις</label>
              <textarea
                className={lux.textarea}
                placeholder="Καταγράψτε σημαντικές πληροφορίες..."
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
            <div className="md:col-span-2 border-t border-[var(--border)] pt-4">
              <FormFileAttachments
                id="nc-docs"
                files={pendingFiles}
                onChange={setPendingFiles}
                error={filesErr}
                onError={setFilesErr}
                disabled={submitting}
              />
            </div>
          </div>
    </CenteredModal>

    {conflict && (
      <CenteredModal
        open
        onClose={() => setConflict(null)}
        title="Πιθανή σύγκρουση"
        ariaLabel="Πιθανή σύγκρουση"
        className="!max-w-md"
        footer={
          <>
            <button type="button" onClick={() => setConflict(null)} className={lux.btnSecondary + " w-full sm:w-auto"}>
              Άκυρο
            </button>
            {openExistingId && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  router.push(`/contacts/${openExistingId}`);
                }}
                className={lux.btnGold + " w-full sm:w-auto"}
              >
                Άνοιγμα υπάρχουσας επαφής
              </button>
            )}
            <FormSubmitButton
              type="button"
              loading={submitting}
              variant="gold"
              className="w-full sm:w-auto"
              onClick={() => void onContinueAfterConflict()}
            >
              Διαφορετικό άτομο — συνέχεια
            </FormSubmitButton>
          </>
        }
      >
          <div className="space-y-3">
          {conflict.phoneMatch && (
            <p className="text-sm text-[var(--text-primary)]">
              Αυτός ο αριθμός φαίνεται να ανήκει ήδη στον{" "}
              <span className="font-semibold">{conflict.phoneMatch.name}</span>. Διαφορετικό άτομο ή διπλότυπο;
            </p>
          )}
          {conflict.nameMatch && (
            <p className="text-sm text-[var(--text-primary)]">
              Υπάρχει ήδη επαφή με ίδιο όνομα/επίθετο:{" "}
              <span className="font-semibold">{conflict.nameMatch.name}</span>
            </p>
          )}
          </div>
      </CenteredModal>
    )}
    </>
  );
}

export default function ContactsPageWithSuspense() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center p-6 text-sm text-[var(--text-muted)]">Φόρτωση…</div>
      }
    >
      <CrmErrorBoundary title="Δεν φορτώθηκε η λίστα επαφών.">
        <ContactsPage />
      </CrmErrorBoundary>
    </Suspense>
  );
}

function FormField({
  label,
  value,
  onChange,
  required,
  type,
  error,
  placeholder,
  onBlur,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: string;
  error?: string;
  placeholder?: string;
  onBlur?: () => void;
}) {
  return (
    <div className="space-y-0">
      <label className={lux.label}>
        {label}
        {required && <span className="ml-0.5 text-red-500" aria-hidden>*</span>}
      </label>
      <input
        className={[lux.input, error ? lux.inputError : ""].join(" ")}
        value={value}
        type={type ?? "text"}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${label}-err` : undefined}
      />
      {error && (
        <p id={`${label}-err`} className="mt-1 text-xs text-red-400" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function SelectFormField({
  label,
  value,
  onChange,
  options,
  valueLabels,
  allowEmpty,
  emptyLabel = "—",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  valueLabels?: Record<string, string>;
  allowEmpty?: boolean;
  emptyLabel?: string;
}) {
  return (
    <div>
      <label className={lux.label}>{label}</label>
      <HqSelect value={value} onChange={(e) => onChange(e.target.value)}>
        {allowEmpty && <option value="">{emptyLabel}</option>}
        {options.map((o) => (
          <option key={o} value={o}>
            {valueLabels?.[o] ?? o}
          </option>
        ))}
      </HqSelect>
    </div>
  );
}

