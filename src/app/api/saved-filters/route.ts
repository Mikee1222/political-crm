import { checkCRMAccess } from "@/lib/crm-api-access";
import { NextRequest, NextResponse } from "next/server";
import { forbidden } from "@/lib/auth-helpers";
import { hasMinRole } from "@/lib/roles";
import { nextJsonError } from "@/lib/api-resilience";
export const dynamic = "force-dynamic";

const SAVED_FILTER_SELECT =
  "id, name, description, filters, is_default, sort_order, created_at, created_by";

export async function GET() {
  try {
    const crm = await checkCRMAccess();
    if (!crm.allowed) return crm.response;
    const { supabase } = crm;
    const { data, error } = await supabase
      .from("saved_filters")
      .select(SAVED_FILTER_SELECT)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ saved_filters: data ?? [] });
  } catch (e) {
    console.error("[api/saved-filters GET]", e);
    return nextJsonError();
  }
}

export async function POST(request: NextRequest) {
  try {
    const crm = await checkCRMAccess();
    if (!crm.allowed) return crm.response;
    const { user, profile, supabase } = crm;
    if (!hasMinRole(profile?.role, "admin")) {
      return forbidden();
    }
    const body = (await request.json()) as {
      name?: string;
      description?: string;
      filters?: unknown;
      is_default?: boolean;
      sort_order?: number;
    };
    const name = String(body.name ?? "").trim();
    if (!name) {
      return NextResponse.json({ error: "Όνομα απαιτείται" }, { status: 400 });
    }
    if (body.filters == null || typeof body.filters !== "object" || Array.isArray(body.filters)) {
      return NextResponse.json({ error: "Μη έγκυρα φίλτρα (object)" }, { status: 400 });
    }
    const insert: Record<string, unknown> = {
      name,
      description: String(body.description ?? "").trim() || null,
      filters: body.filters as object,
      created_by: user.id,
    };
    if (typeof body.is_default === "boolean") insert.is_default = body.is_default;
    if (typeof body.sort_order === "number" && Number.isFinite(body.sort_order)) {
      insert.sort_order = Math.trunc(body.sort_order);
    }
    const { data, error } = await supabase
      .from("saved_filters")
      .insert(insert)
      .select(SAVED_FILTER_SELECT)
      .single();
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ saved_filter: data });
  } catch (e) {
    console.error("[api/saved-filters POST]", e);
    return nextJsonError();
  }
}
