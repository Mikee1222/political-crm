"use client";

import { Phone } from "lucide-react";
import type { CSSProperties } from "react";
import { ContactStatusBadges } from "@/components/contacts/contact-status-badges";
import { useOptionalListDisplayPrefs } from "@/components/providers/list-display-provider";
import { getAgeFromBirthday } from "@/lib/contact-birthday";
import type { ContactGroupRow } from "@/lib/contact-groups";
import { getGroupChipStyle, GROUP_CHIP_CLASS } from "@/lib/color-utils";
import { DEFAULT_LIST_DISPLAY_PREFS } from "@/lib/list-display-prefs";
import { lux } from "@/lib/luxury-styles";
import { cn } from "@/lib/utils";

export type ContactSearchResult = {
  id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  phone2?: string | null;
  landline?: string | null;
  email?: string | null;
  is_dead?: boolean | null;
  no_auto_contact?: boolean | null;
  group_names?: string[];
  municipality: string | null;
  father_name?: string | null;
  birthday?: string | null;
  age?: number | null;
  call_status: string | null;
  priority: string | null;
  contact_groups?: Pick<ContactGroupRow, "id" | "name" | "color"> | null;
  group_count?: number;
};

function avatarGradientStyle(first: string, last: string): CSSProperties {
  const s = `${first}${last}`;
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h + s.charCodeAt(i) * (i + 1)) % 1000;
  const hues = ["var(--accent-blue-bright)", "var(--accent-gold)", "var(--success)"];
  const c1 = hues[h % hues.length]!;
  return {
    background: `linear-gradient(145deg, color-mix(in srgb, ${c1} 72%, var(--bg-card)), var(--bg-elevated))`,
    color: "var(--text-primary)",
  };
}

function resolveGroupChips(c: ContactSearchResult): { name: string; color?: string | null }[] {
  const fromNames = (c.group_names ?? []).map((name) => ({ name, color: null as string | null }));
  if (fromNames.length) return fromNames;
  if (c.contact_groups) return [{ name: c.contact_groups.name, color: c.contact_groups.color }];
  return [];
}

export function ContactSearchResultCard({
  contact: c,
  onNavigate,
  onOpenInTab,
}: {
  contact: ContactSearchResult;
  onNavigate: () => void;
  onOpenInTab: () => void;
}) {
  const display = useOptionalListDisplayPrefs()?.prefs ?? DEFAULT_LIST_DISPLAY_PREFS;
  const initials = `${(c.first_name[0] ?? "?").toUpperCase()}${(c.last_name[0] ?? "?").toUpperCase()}`;
  const age = getAgeFromBirthday(c.birthday) ?? c.age;
  const tel = c.phone?.trim() ? `tel:${c.phone.replace(/\s/g, "")}` : null;
  const allGroups = resolveGroupChips(c);
  const visibleGroups = allGroups.slice(0, 3);
  const extraGroups = allGroups.length > 3 ? allGroups.length - 3 : 0;
  const mobileVisibleGroups = allGroups.slice(0, 2);
  const mobileExtraGroups = allGroups.length > 2 ? allGroups.length - 2 : 0;

  return (
    <div
      role="button"
      tabIndex={0}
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
      className={cn(
        "crm-list-row group/contact-card cursor-pointer border-b border-[var(--border)] bg-[var(--bg-card)] px-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)] first:rounded-t-xl last:rounded-b-xl last:border-b-0 hover:bg-[color-mix(in_srgb,var(--accent)_5%,var(--bg-elevated))] active:bg-[color-mix(in_srgb,var(--accent)_8%,var(--bg-elevated))] sm:px-4",
      )}
    >
      {display.showAvatar ? (
        <div
          className="crm-list-avatar flex items-center justify-center rounded-full text-[13px] font-bold shadow-sm"
          style={avatarGradientStyle(c.first_name, c.last_name)}
        >
          {initials}
        </div>
      ) : null}

      <div className="min-w-0 flex-1">
        <ContactStatusBadges contact={c} size="xs" className="mb-1" />
        <div className="crm-list-title min-w-0 break-words max-lg:whitespace-normal lg:truncate">
          {c.first_name} {c.last_name}
        </div>
        {display.showGroups && allGroups.length > 0 ? (
          <div className="mt-1 flex min-w-0 flex-wrap gap-1 sm:hidden">
            {mobileVisibleGroups.map((g) => (
              <span
                key={g.name}
                className={cn(
                  GROUP_CHIP_CLASS,
                  "inline-flex max-w-[8.5rem] items-center truncate rounded-full px-2 py-0.5 text-[10px] font-semibold",
                )}
                style={g.color ? getGroupChipStyle(g.color) : undefined}
                title={g.name}
              >
                {g.name}
              </span>
            ))}
            {mobileExtraGroups > 0 ? (
              <span className="inline-flex items-center rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                +{mobileExtraGroups}
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="crm-list-meta mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          {display.showMunicipality ? (
            c.municipality?.trim() ? (
              <span className="truncate">{c.municipality}</span>
            ) : (
              <span className="text-[var(--text-muted)]">—</span>
            )
          ) : null}
          {display.showPhone ? (
            <span className="inline-flex items-center gap-1.5 font-mono">
              <Phone className="h-3.5 w-3.5 text-[var(--text-muted)] sm:hidden" aria-hidden />
              {c.phone?.trim() || "—"}
            </span>
          ) : null}
          {display.showAge && age != null ? (
            <span className="text-[var(--text-muted)]">{age} ετών</span>
          ) : null}
        </div>
        {display.showFather && c.father_name?.trim() ? (
          <div className="crm-list-meta mt-0.5 truncate text-[var(--text-muted)]">{c.father_name}</div>
        ) : null}
      </div>

      {display.showGroups ? (
        <div
          className="hidden shrink-0 flex-wrap justify-end gap-1.5 sm:flex sm:max-w-[40%]"
          onClick={(e) => e.stopPropagation()}
        >
          {visibleGroups.map((g) => (
            <span
              key={g.name}
              className={cn(
                GROUP_CHIP_CLASS,
                "inline-flex max-w-[9rem] items-center truncate rounded-full px-2.5 py-0.5 text-[10px] font-semibold",
              )}
              style={g.color ? getGroupChipStyle(g.color) : undefined}
              title={g.name}
            >
              {g.name}
            </span>
          ))}
          {extraGroups > 0 ? (
            <span className="inline-flex items-center rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
              +{extraGroups} ακόμα
            </span>
          ) : null}
        </div>
      ) : null}

      {tel ? (
        <a
          href={tel}
          onClick={(e) => e.stopPropagation()}
          className={cn(
            lux.btnPrimary,
            "h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 !rounded-lg !px-0 !py-0 opacity-100 transition-opacity sm:!h-9 sm:!min-h-9 sm:!w-auto sm:!min-w-0 sm:!px-2.5 sm:opacity-0 sm:group-hover/contact-card:opacity-100",
          )}
          title="Κλήση"
          aria-label="Κλήση"
        >
          <Phone className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden />
        </a>
      ) : null}
    </div>
  );
}
