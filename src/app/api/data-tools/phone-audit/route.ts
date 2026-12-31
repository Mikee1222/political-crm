import { checkCRMAccess } from "@/lib/crm-api-access";
import { NextResponse } from "next/server";
import { forbidden } from "@/lib/auth-helpers";
import { hasMinRole } from "@/lib/roles";
import { normalizePhoneForMatch } from "@/lib/duplicate-detection";
import { analyzeGreekPhone, problemLabelGreek } from "@/lib/phone-validation";
import { nextJsonError } from "@/lib/api-resilience";
import { fetchRowsInBatches } from "@/lib/supabase-batch";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

type C = {
  id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  phone2: string | null;
  landline: string | null;
  area: string | null;
  municipality: string | null;
  contact_code: string | null;
};

function isValidLandline(raw: string): boolean {
  const d = normalizePhoneForMatch(raw);
  return d.length === 10 && d.startsWith("2");
}

function anyPhone(c: C): string | null {
  return c.phone?.trim() || c.phone2?.trim() || c.landline?.trim() || null;
}

function hasAnyPhone(c: C): boolean {
  return Boolean(anyPhone(c));
}

export async function GET() {
  try {
    const crm = await checkCRMAccess();
    if (!crm.allowed) return crm.response;
    const { profile, supabase } = crm;
    if (!hasMinRole(profile?.role, "manager")) {
      return forbidden();
    }

    const { rows: all, error } = await fetchRowsInBatches<C>((from, to) =>
      supabase
        .from("contacts")
        .select("id, first_name, last_name, phone, phone2, landline, area, municipality, contact_code")
        .range(from, to),
    );
    if (error) {
      return NextResponse.json({ error }, { status: 400 });
    }

    const empty: C[] = [];
    const invalid: Array<C & { problem: string; field: string }> = [];
    const byNorm = new Map<string, C[]>();

    for (const c of all) {
      if (!hasAnyPhone(c)) {
        empty.push(c);
      }

      for (const [field, raw] of [
        ["phone", c.phone],
        ["phone2", c.phone2],
        ["landline", c.landline],
      ] as const) {
        if (raw == null || !String(raw).trim()) continue;
        const a = analyzeGreekPhone(raw);
        const landlineInvalid = field === "landline" && !isValidLandline(String(raw));
        if ((!a.valid && a.problem) || landlineInvalid) {
          invalid.push({
            ...c,
            phone: raw,
            problem: problemLabelGreek(a.problem ?? "invalid"),
            field,
          });
        }
        const n = normalizePhoneForMatch(raw);
        if (n.length >= 10) {
          const list = byNorm.get(n) ?? [];
          if (!list.some((x) => x.id === c.id)) list.push(c);
          byNorm.set(n, list);
        }
      }
    }

    const phoneDuplicates: Array<{ normalized: string; contacts: C[] }> = [];
    for (const [k, v] of byNorm) {
      if (v.length >= 2) {
        phoneDuplicates.push({ normalized: k, contacts: v });
      }
    }
    phoneDuplicates.sort((a, b) => b.contacts.length - a.contacts.length);

    return NextResponse.json({
      empty,
      invalid,
      phoneDuplicates,
      scanned: all.length,
      counts: {
        missing: empty.length,
        invalid: invalid.length,
        duplicate_groups: phoneDuplicates.length,
        duplicate_contacts: phoneDuplicates.reduce((n, g) => n + g.contacts.length, 0),
      },
    });
  } catch (e) {
    console.error("[api/data-tools/phone-audit]", e);
    return nextJsonError();
  }
}
