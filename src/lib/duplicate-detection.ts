/**
 * Suggested duplicate detection — user always decides.
 * Scoring: same first+last +80, same phone +30, all three =100,
 * same first + (same area OR municipality) +20, similar names +25
 */

export type ContactForDedup = {
  id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  phone2?: string | null;
  landline?: string | null;
  area: string | null;
  municipality: string | null;
};

export function normalizeGreekName(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function normalizePhoneForMatch(phone: string | null | undefined): string {
  if (!phone) return "";
  let d = phone.replace(/\s/g, "");
  if (d.startsWith("+30")) d = d.slice(3);
  else if (d.startsWith("30") && d.length > 10) d = d.slice(2);
  d = d.replace(/[^\d]/g, "");
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d;
}

/** All non-empty normalized phones for a contact (phone / phone2 / landline). */
export function contactPhoneKeys(c: ContactForDedup): string[] {
  const out: string[] = [];
  for (const raw of [c.phone, c.phone2, c.landline]) {
    const n = normalizePhoneForMatch(raw);
    if (n.length >= 10 && !out.includes(n)) out.push(n);
  }
  return out;
}

function sameFirstLast(a: ContactForDedup, b: ContactForDedup): boolean {
  return (
    normalizeGreekName(a.first_name) === normalizeGreekName(b.first_name) &&
    normalizeGreekName(a.last_name) === normalizeGreekName(b.last_name)
  );
}

function samePhone(a: ContactForDedup, b: ContactForDedup): boolean {
  const pa = contactPhoneKeys(a);
  const pb = contactPhoneKeys(b);
  if (!pa.length || !pb.length) return false;
  return pa.some((p) => pb.includes(p));
}

/** Same first name + (same area OR same municipality) */
function sameFirstAndAreaContext(a: ContactForDedup, b: ContactForDedup): boolean {
  if (normalizeGreekName(a.first_name) !== normalizeGreekName(b.first_name)) return false;
  const aA = (a.area ?? "").trim();
  const bA = (b.area ?? "").trim();
  const aM = (a.municipality ?? "").trim();
  const bM = (b.municipality ?? "").trim();
  if (aA && aA === bA) return true;
  if (aM && aM === bM) return true;
  return false;
}

const NAME_ALIAS_CLUSTERS: string[][] = [
  ["γιωργος", "γιωργης", "γεωργιος", "γεωργοσ"],
  ["νικος", "νικολαοσ", "νικοσ"],
  ["δημητρης", "δημητριοσ", "μητσοσ", "μητσακης"],
  ["κωστας", "κωνσταντινοσ", "κωστακης"],
  ["αθηνα", "αθηναια"],
  ["ελενη", "ελενα"],
  ["παυλος", "παυλοσ"],
  ["μαιρη", "μαρια", "μαιρι"],
  ["ιωαννα", "ιωαννετα", "ναννα"],
  ["ευαγγελια", "βαω", "ευαγγελιας"],
  ["αναστασια", "αναστασα", "τασια", "νασια"],
  ["αναστασιοσ", "αναστατης", "αναστατησ", "τασοσ"],
];

function clusterId(token: string): string | null {
  const t = normalizeGreekName(token);
  if (t.length < 2) return null;
  for (let i = 0; i < NAME_ALIAS_CLUSTERS.length; i++) {
    for (const alias of NAME_ALIAS_CLUSTERS[i]!) {
      if (t === alias) return `c${i}`;
    }
  }
  return null;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const row = Array(n + 1)
    .fill(0)
    .map((_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = row[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + cost);
      prev = tmp;
    }
  }
  return row[n]!;
}

function similarNames(a: ContactForDedup, b: ContactForDedup): boolean {
  const f1 = normalizeGreekName(a.first_name);
  const f2 = normalizeGreekName(b.first_name);
  const l1 = normalizeGreekName(a.last_name);
  const l2 = normalizeGreekName(b.last_name);

  if (f1 === f2 && l1 === l2) return false;

  const c1f = clusterId(f1);
  const c2f = clusterId(f2);
  if (c1f && c1f === c2f && l1 === l2) return true;

  if (l1 === l2) {
    const d = levenshtein(f1, f2);
    if (f1.length >= 3 && f2.length >= 3 && d <= 2) return true;
  }
  if (f1 === f2) {
    if (l1.length >= 3 && l2.length >= 3) {
      const d = levenshtein(l1, l2);
      if (d <= 2) return true;
    }
  }
  if (f1.length >= 3 && f2.length >= 3) {
    if (l1.length >= 3 && l2.length >= 3) {
      if (levenshtein(f1, f2) + levenshtein(l1, l2) <= 3) return true;
    }
  }
  return false;
}

export function pairScoreAndReasons(a: ContactForDedup, b: ContactForDedup): { score: number; reasons: string[] } {
  const sn = sameFirstLast(a, b);
  const sp = samePhone(a, b);
  const reasons: string[] = [];
  let score = 0;

  if (sn && sp) {
    return { score: 100, reasons: ["Ίδιο πλήρες όνομα", "Ίδιο τηλέφωνο"] };
  }
  if (sn) {
    score += 80;
    reasons.push("Ίδιο όνομα/επίθετο");
  }
  if (sp) {
    score += 30;
    reasons.push("Ίδιο τηλέφωνο");
  }
  if (sameFirstAndAreaContext(a, b)) {
    score += 20;
    if (sn) {
      const aA = (a.area ?? "").trim();
      const bA = (b.area ?? "").trim();
      if (aA && aA === bA) reasons.push("Ίδια περιοχή");
      const aM = (a.municipality ?? "").trim();
      const bM = (b.municipality ?? "").trim();
      if (aM && aM === bM) reasons.push("Ίδιος δήμος");
    } else {
      reasons.push("Ίδιο μικρό όνομα + περιοχή/δήμος");
    }
  }
  if (!sn && similarNames(a, b)) {
    score += 25;
    reasons.push("Παρόμοιο όνομα");
  }

  // Same last name + similar first (explicit fuzzy path when score still low)
  if (
    !sn &&
    normalizeGreekName(a.last_name) &&
    normalizeGreekName(a.last_name) === normalizeGreekName(b.last_name) &&
    similarNames(a, b)
  ) {
    if (!reasons.includes("Παρόμοιο όνομα")) {
      score += 25;
      reasons.push("Ίδιο επίθετο + παρόμοιο όνομα");
    }
  }

  if (sp && similarNames(a, b) && !sn) {
    if (!reasons.some((r) => r.includes("όνομα"))) {
      reasons.push("Ίδιο τηλέφωνο + παρόμοιο όνομα");
    }
    score = Math.max(score, 70);
  }

  return { score: Math.min(100, score), reasons: [...new Set(reasons)] };
}

export function stablePairId(id1: string, id2: string): { small: string; big: string } {
  return id1 < id2 ? { small: id1, big: id2 } : { small: id2, big: id1 };
}

/**
 * Efficient candidate pairing for ~70k contacts: bucket by last_name and by phone,
 * score only within buckets (avoids O(n²) full scan).
 */
export function findDuplicatePairs(
  contacts: ContactForDedup[],
  opts?: {
    dismissedKeys?: Set<string>;
    familyKeys?: Set<string>;
    minScore?: number;
    maxPairs?: number;
  },
): Array<{ contactA: ContactForDedup; contactB: ContactForDedup; score: number; reasons: string[] }> {
  const minScore = opts?.minScore ?? 50;
  const maxPairs = opts?.maxPairs ?? 300;
  const skip = new Set<string>();
  for (const k of opts?.dismissedKeys ?? []) skip.add(k);
  for (const k of opts?.familyKeys ?? []) skip.add(k);

  const byLast = new Map<string, ContactForDedup[]>();
  const byPhone = new Map<string, ContactForDedup[]>();

  for (const c of contacts) {
    const ln = normalizeGreekName(c.last_name);
    if (ln.length >= 2) {
      const list = byLast.get(ln) ?? [];
      list.push(c);
      byLast.set(ln, list);
    }
    for (const p of contactPhoneKeys(c)) {
      const list = byPhone.get(p) ?? [];
      list.push(c);
      byPhone.set(p, list);
    }
  }

  const seen = new Set<string>();
  const pairs: Array<{
    contactA: ContactForDedup;
    contactB: ContactForDedup;
    score: number;
    reasons: string[];
  }> = [];

  const consider = (a: ContactForDedup, b: ContactForDedup) => {
    if (a.id === b.id) return;
    const { small, big } = stablePairId(a.id, b.id);
    const key = `${small}|${big}`;
    if (skip.has(key) || seen.has(key)) return;
    seen.add(key);
    const { score, reasons } = pairScoreAndReasons(a, b);
    if (score < minScore) return;
    pairs.push({
      contactA: a,
      contactB: b,
      score: Math.min(100, score),
      reasons,
    });
  };

  const MAX_BUCKET = 400;
  for (const bucket of byLast.values()) {
    if (bucket.length < 2) continue;
    const list = bucket.length > MAX_BUCKET ? bucket.slice(0, MAX_BUCKET) : bucket;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        consider(list[i]!, list[j]!);
      }
    }
  }

  for (const bucket of byPhone.values()) {
    if (bucket.length < 2) continue;
    const list = bucket.length > MAX_BUCKET ? bucket.slice(0, MAX_BUCKET) : bucket;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        consider(list[i]!, list[j]!);
      }
    }
  }

  pairs.sort((x, y) => y.score - x.score);
  return pairs.slice(0, maxPairs);
}
