import { checkCRMAccess } from "@/lib/crm-api-access";
import { NextRequest, NextResponse } from "next/server";
import { forbidden } from "@/lib/auth-helpers";
import { hasMinRole } from "@/lib/roles";
import { logActivity } from "@/lib/activity-log";
import { firstNameFromFull } from "@/lib/activity-descriptions";
import { nextJsonError } from "@/lib/api-resilience";
import { buildMergePreview, mergeContacts } from "@/lib/contact-merge";
import type { SupabaseClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

const EP_CODE = /^EP-\d+$/i;

async function resolveContactId(
  supabase: SupabaseClient,
  idOrCode: string,
): Promise<{ id: string; label: string } | null> {
  const raw = idOrCode.trim();
  if (!raw) return null;
  if (EP_CODE.test(raw)) {
    const { data } = await supabase
      .from("contacts")
      .select("id, first_name, last_name, contact_code")
      .eq("contact_code", raw.toUpperCase())
      .maybeSingle();
    if (!data) return null;
    const row = data as { id: string; first_name: string; last_name: string; contact_code: string | null };
    return {
      id: row.id,
      label: `${row.first_name} ${row.last_name}`.trim() || row.contact_code || row.id,
    };
  }
  const { data } = await supabase
    .from("contacts")
    .select("id, first_name, last_name, contact_code")
    .eq("id", raw)
    .maybeSingle();
  if (!data) return null;
  const row = data as { id: string; first_name: string; last_name: string; contact_code: string | null };
  return {
    id: row.id,
    label: `${row.first_name} ${row.last_name}`.trim() || row.contact_code || row.id,
  };
}

export async function GET(request: NextRequest) {
  try {
    const crm = await checkCRMAccess();
    if (!crm.allowed) return crm.response;
    const { profile, supabase } = crm;
    if (!hasMinRole(profile?.role, "manager")) return forbidden();

    const sp = request.nextUrl.searchParams;
    const primaryRaw = String(sp.get("primary_id") ?? "").trim();
    const secondaryRaw = String(sp.get("secondary_id") ?? "").trim();
    if (!primaryRaw || !secondaryRaw) {
      return NextResponse.json({ error: "Απαιτούνται primary_id και secondary_id" }, { status: 400 });
    }
    const primary = await resolveContactId(supabase, primaryRaw);
    const secondary = await resolveContactId(supabase, secondaryRaw);
    if (!primary || !secondary) {
      return NextResponse.json({ error: "Η επαφή δεν βρέθηκε" }, { status: 400 });
    }
    if (primary.id === secondary.id) {
      return NextResponse.json({ error: "Οι δύο επαφές είναι ίδιες" }, { status: 400 });
    }
    const built = await buildMergePreview(supabase, primary.id, secondary.id);
    if ("error" in built) {
      return NextResponse.json({ error: built.error }, { status: 400 });
    }
    return NextResponse.json({ ok: true, ...built.preview });
  } catch (e) {
    console.error("[api/contacts/merge GET]", e);
    return nextJsonError();
  }
}

export async function POST(request: NextRequest) {
  try {
    const crm = await checkCRMAccess();
    if (!crm.allowed) return crm.response;
    const { user, profile, supabase } = crm;
    if (!hasMinRole(profile?.role, "manager")) {
      return forbidden();
    }

    const body = (await request.json()) as {
      primary_id?: string;
      secondary_id?: string;
      preview?: boolean;
    };
    const primaryRaw = String(body.primary_id ?? "").trim();
    const secondaryRaw = String(body.secondary_id ?? "").trim();
    if (!primaryRaw || !secondaryRaw) {
      return NextResponse.json({ error: "Απαιτούνται primary_id και secondary_id" }, { status: 400 });
    }

    const primary = await resolveContactId(supabase, primaryRaw);
    const secondary = await resolveContactId(supabase, secondaryRaw);
    if (!primary || !secondary) {
      return NextResponse.json({ error: "Η επαφή δεν βρέθηκε" }, { status: 400 });
    }
    if (primary.id === secondary.id) {
      return NextResponse.json({ error: "Οι δύο επαφές είναι ίδιες" }, { status: 400 });
    }

    if (body.preview) {
      const built = await buildMergePreview(supabase, primary.id, secondary.id);
      if ("error" in built) {
        return NextResponse.json({ error: built.error }, { status: 400 });
      }
      return NextResponse.json({ ok: true, ...built.preview });
    }

    const result = await mergeContacts(supabase, primary.id, secondary.id);
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    const actor = firstNameFromFull(profile?.full_name);
    await logActivity({
      userId: user.id,
      action: "contact_updated",
      entityType: "contact",
      entityId: primary.id,
      entityName: primary.label,
      details: {
        actor_name: actor,
        merged_contact_id: secondary.id,
        merged_contact_label: secondary.label,
        action: "contact_merge",
      },
    });

    return NextResponse.json({ ok: true, contact: { id: primary.id } });
  } catch (e) {
    console.error("[api/contacts/merge POST]", e);
    return nextJsonError();
  }
}
