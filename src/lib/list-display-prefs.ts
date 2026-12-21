/** Per-user list display preferences — profiles.ui_prefs.list + localStorage. */

export const LIST_DISPLAY_PREFS_STORAGE_KEY = "crm-list-prefs-v1";

export type ListDensity = "compact" | "normal" | "comfortable";
export type ListFontSize = "sm" | "md" | "lg" | "xl";

export type ListDisplayPrefs = {
  density: ListDensity;
  fontSize: ListFontSize;
  showAvatar: boolean;
  showGroups: boolean;
  showFather: boolean;
  showAge: boolean;
  showMunicipality: boolean;
  showPhone: boolean;
};

export type UiPrefs = {
  list?: ListDisplayPrefs;
  /** Print presets + last options — see `@/lib/print/presets`. */
  print?: unknown;
};

const DENSITIES: readonly ListDensity[] = ["compact", "normal", "comfortable"];
const FONT_SIZES: readonly ListFontSize[] = ["sm", "md", "lg", "xl"];

export const DEFAULT_LIST_DISPLAY_PREFS: ListDisplayPrefs = {
  density: "normal",
  fontSize: "md",
  showAvatar: true,
  showGroups: true,
  showFather: true,
  showAge: true,
  showMunicipality: true,
  showPhone: true,
};

export const LIST_FONT_PX: Record<ListFontSize, number> = {
  sm: 13,
  md: 15,
  lg: 17,
  xl: 19,
};

export const LIST_DENSITY_TOKENS: Record<
  ListDensity,
  { rowPy: string; avatarSize: string; minRowH: string; rowGap: string }
> = {
  compact: {
    rowPy: "6px",
    avatarSize: "32px",
    minRowH: "44px",
    rowGap: "0.5rem",
  },
  normal: {
    rowPy: "12px",
    avatarSize: "40px",
    minRowH: "52px",
    rowGap: "0.75rem",
  },
  comfortable: {
    rowPy: "18px",
    avatarSize: "48px",
    minRowH: "64px",
    rowGap: "1rem",
  },
};

function isDensity(v: unknown): v is ListDensity {
  return typeof v === "string" && (DENSITIES as readonly string[]).includes(v);
}

function isFontSize(v: unknown): v is ListFontSize {
  return typeof v === "string" && (FONT_SIZES as readonly string[]).includes(v);
}

function asBool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

/** Validate / coerce unknown JSON into a complete ListDisplayPrefs. */
export function parseListDisplayPrefs(raw: unknown): ListDisplayPrefs {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    density: isDensity(o.density) ? o.density : DEFAULT_LIST_DISPLAY_PREFS.density,
    fontSize: isFontSize(o.fontSize) ? o.fontSize : DEFAULT_LIST_DISPLAY_PREFS.fontSize,
    showAvatar: asBool(o.showAvatar, DEFAULT_LIST_DISPLAY_PREFS.showAvatar),
    showGroups: asBool(o.showGroups, DEFAULT_LIST_DISPLAY_PREFS.showGroups),
    showFather: asBool(o.showFather, DEFAULT_LIST_DISPLAY_PREFS.showFather),
    showAge: asBool(o.showAge, DEFAULT_LIST_DISPLAY_PREFS.showAge),
    showMunicipality: asBool(o.showMunicipality, DEFAULT_LIST_DISPLAY_PREFS.showMunicipality),
    showPhone: asBool(o.showPhone, DEFAULT_LIST_DISPLAY_PREFS.showPhone),
  };
}

export function parseUiPrefs(raw: unknown): UiPrefs {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    list: o.list != null ? parseListDisplayPrefs(o.list) : undefined,
    print: o.print != null ? o.print : undefined,
  };
}

export function readListDisplayPrefsFromStorage(): ListDisplayPrefs | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(LIST_DISPLAY_PREFS_STORAGE_KEY);
    if (!raw) return null;
    return parseListDisplayPrefs(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function writeListDisplayPrefsToStorage(prefs: ListDisplayPrefs): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LIST_DISPLAY_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore quota / private mode */
  }
}

export function applyListDisplayAttrs(prefs: ListDisplayPrefs, el: HTMLElement = document.documentElement): void {
  const tokens = LIST_DENSITY_TOKENS[prefs.density];
  const base = LIST_FONT_PX[prefs.fontSize];
  el.setAttribute("data-list-density", prefs.density);
  el.setAttribute("data-list-font", prefs.fontSize);
  el.style.setProperty("--list-row-py", tokens.rowPy);
  el.style.setProperty("--list-row-gap", tokens.rowGap);
  el.style.setProperty("--list-font-base", `${base}px`);
  el.style.setProperty("--list-font-secondary", `${Math.max(11, base - 2)}px`);
  el.style.setProperty("--list-avatar-size", tokens.avatarSize);
  el.style.setProperty("--list-min-row-h", tokens.minRowH);
}

/** Inline script source for beforeInteractive (no flicker). */
export const LIST_DISPLAY_PREFS_INIT_SCRIPT = `(function(){try{var k=${JSON.stringify(LIST_DISPLAY_PREFS_STORAGE_KEY)};var raw=localStorage.getItem(k);var p=raw?JSON.parse(raw):null;var d=(p&&(p.density==='compact'||p.density==='normal'||p.density==='comfortable'))?p.density:'normal';var f=(p&&(p.fontSize==='sm'||p.fontSize==='md'||p.fontSize==='lg'||p.fontSize==='xl'))?p.fontSize:'md';var dens={compact:{py:'6px',av:'32px',mh:'44px',g:'0.5rem'},normal:{py:'12px',av:'40px',mh:'52px',g:'0.75rem'},comfortable:{py:'18px',av:'48px',mh:'64px',g:'1rem'}};var fonts={sm:13,md:15,lg:17,xl:19};var t=dens[d]||dens.normal;var base=fonts[f]||15;var el=document.documentElement;el.setAttribute('data-list-density',d);el.setAttribute('data-list-font',f);el.style.setProperty('--list-row-py',t.py);el.style.setProperty('--list-row-gap',t.g);el.style.setProperty('--list-font-base',base+'px');el.style.setProperty('--list-font-secondary',Math.max(11,base-2)+'px');el.style.setProperty('--list-avatar-size',t.av);el.style.setProperty('--list-min-row-h',t.mh);}catch(e){}})();`;
