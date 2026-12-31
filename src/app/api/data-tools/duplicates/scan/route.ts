import { checkCRMAccess } from "@/lib/crm-api-access";
import { NextResponse } from "next/server";
import { forbidden } from "@/lib/auth-helpers";
import { hasMinRole } from "@/lib/roles";
import { nextJsonError } from "@/lib/api-resilience";
import {
  findDuplicatePairs,
  type ContactForDedup,
} from "@/lib/duplicate-detection";
import { fetchRowsInBatches } from "@/lib/supabase-batch";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

type Row = ContactForDedup & {
  area: string | null;
  municipality: string | null;
  contact_code?: string | null;
};

export async function POST() {
  try {
    const crm = await checkCRMAccess();
    if (!crm.allowed) return crm.response;
    const { profile, supabase } = crm;
    if (!hasMinRole(profile?.role, "manager")) {
      return forbidden();
    }

    const { rows: contacts, error: e1 } = await fetchRowsInBatches<Row>((from, to) =>
      supabase
        .from("contacts")
        .select("id, first_name, last_name, phone, phone2, landline, area, municipality, contact_code")
        .range(from, to),
    );
    if (e1) {
      return NextResponse.json({ error: e1 }, { status: 400 });
    }

    const { rows: dismissed, error: e2 } = await fetchRowsInBatches<{
      contact_id_1: string;
      contact_id_2: string;
    }>((from, to) =>
      supabase.from("dismissed_duplicates").select("contact_id_1, contact_id_2").range(from, to),
    );
    if (e2) {
      return NextResponse.json({ error: e2 }, { status: 400 });
    }

    const { rows: relations, error: e3 } = await fetchRowsInBatches<{
      contact_id_1: string;
      contact_id_2: string;
    }>((from, to) =>
      supabase.from("contact_relations").select("contact_id_1, contact_id_2").range(from, to),
    );
    if (e3) {
      return NextResponse.json({ error: e3 }, { status: 400 });
    }

    const disSet = new Set((dismissed ?? []).map((d) => `${d.contact_id_1}|${d.contact_id_2}`));
    const famSet = new Set((relations ?? []).map((d) => `${d.contact_id_1}|${d.contact_id_2}`));

    const pairs = findDuplicatePairs(contacts, {
      dismissedKeys: disSet,
      familyKeys: famSet,
      minScore: 50,
      maxPairs: 250,
    });

    return NextResponse.json({
      pairs: pairs.map((p) => ({
        contactA: {
          id: p.contactA.id,
          first_name: p.contactA.first_name,
          last_name: p.contactA.last_name,
          phone: p.contactA.phone,
          phone2: p.contactA.phone2 ?? null,
          landline: p.contactA.landline ?? null,
          area: p.contactA.area,
          municipality: p.contactA.municipality,
          contact_code: (p.contactA as Row).contact_code ?? null,
        },
        contactB: {
          id: p.contactB.id,
          first_name: p.contactB.first_name,
          last_name: p.contactB.last_name,
          phone: p.contactB.phone,
          phone2: p.contactB.phone2 ?? null,
          landline: p.contactB.landline ?? null,
          area: p.contactB.area,
          municipality: p.contactB.municipality,
          contact_code: (p.contactB as Row).contact_code ?? null,
        },
        score: p.score,
        reasons: p.reasons,
      })),
      scanned: contacts.length,
      pair_count: pairs.length,
    });
  } catch (e) {
    console.error("[api/data-tools/duplicates/scan]", e);
    return nextJsonError();
  }
}
