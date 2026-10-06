import { checkCRMAccess } from "@/lib/crm-api-access";
import { NextRequest, NextResponse } from "next/server";
import { forbidden } from "@/lib/auth-helpers";
import { hasMinRole } from "@/lib/roles";
import { nextJsonError } from "@/lib/api-resilience";
import { mergeContacts } from "@/lib/contact-merge";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const crm = await checkCRMAccess();
    if (!crm.allowed) return crm.response;
    const { profile, supabase } = crm;
    if (!hasMinRole(profile?.role, "manager")) {
      return forbidden();
    }

    const body = (await request.json()) as { keepId?: string; mergeId?: string };
    const keepId = String(body.keepId ?? "").trim();
    const mergeId = String(body.mergeId ?? "").trim();
    const result = await mergeContacts(supabase, keepId, mergeId);
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json(result);
  } catch (e) {
    console.error("[api/data-tools/duplicates/merge]", e);
    return nextJsonError();
  }
}
