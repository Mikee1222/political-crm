import { checkCRMAccess } from "@/lib/crm-api-access";
import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { forbidden } from "@/lib/auth-helpers";
import { hasPermissionFlexible } from "@/lib/permission-check";
import { hasMinRole } from "@/lib/roles";
import { nextJsonError } from "@/lib/api-resilience";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

const MODEL = "claude-sonnet-4-6";
const MAX_PHOTOS = 30;
const MAX_BYTES = 20 * 1024 * 1024;
const BATCH_SIZE = 4;
const CLAUDE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

export type CatalogExtractedContact = {
  last_name: string;
  first_name: string;
  father_name: string;
  mother_name: string;
  eea: string;
  phone: string;
  phone2: string;
  landline: string;
  gender: string;
  note: string;
  toponym: string;
};

type PhotoResult = {
  photoIndex: number;
  count: number;
  errors: string[];
};

function visionPrompt(electoralDistrict: string, toponym: string): string {
  const districtLine = electoralDistrict
    ? `Εκλογικό διαμέρισμα που δήλωσε ο χρήστης: ${electoralDistrict}.`
    : "Εκλογικό διαμέρισμα: μη δηλωμένο.";
  const toponymLine = toponym
    ? `Τοπωνύμιο που δήλωσε ο χρήστης: ${toponym}.`
    : "Τοπωνύμιο χρήστη: μη δηλωμένο.";
  return `Εξάγεις γραμμές από φωτογραφία ελληνικού εκλογικού καταλόγου (έντυπο).
${districtLine}
${toponymLine}

Κανόνες εξαγωγής:
- Διάβασε κάθε ορατή γραμμή ψηφοφόρου στον κατάλογο.
- Μην εφευρίσκεις ονόματα, ΕΕΑ ή τηλέφωνα. Αν ένα πεδίο δεν διαβάζεται, βάλε κενό string "".
- ΕΕΑ: κράτα τον αριθμό όπως φαίνεται, μόνο ψηφία/χαρακτήρες χωρίς κενά.
- Τηλέφωνα: επέστρεψέ τα ως strings. Αν υπάρχουν δύο κινητά, πρώτο στο phone και δεύτερο στο phone2. Σταθερό στο landline.
- Φύλο: "Α" για άνδρα, "Θ" για γυναίκα, αλλιώς "".
- Αν στη γραμμή ή δίπλα της υπάρχει ΑΠΕΒΙΩΣΕ, ΜΗ ΕΓΚΥΡΟΣ ή ΧΩΡΙΣ ΑΡΙΘΜΟ, βάλε το κείμενο στο note.
- Αν φαίνεται τοπωνύμιο/οικισμός στη σελίδα ή στη γραμμή, βάλε το στο toponym. Αλλιώς χρησιμοποίησε το τοπωνύμιο του χρήστη αν δόθηκε, αλλιώς "".
- Αγνόησε κεφαλίδες, αριθμούς σελίδας και υποσέλιδα που δεν είναι ψηφοφόροι.

Επίστρεψε ΜΟΝΟ JSON array, χωρίς markdown, χωρίς σχόλια, χωρίς επεξήγηση.
Κάθε στοιχείο:
{"last_name":"","first_name":"","father_name":"","mother_name":"","eea":"","phone":"","phone2":"","landline":"","gender":"","note":"","toponym":""}

Αν η εικόνα δεν είναι εκλογικός κατάλογος ή δεν διαβάζεται καμία γραμμή, επίστρεψε [].`;
}

function asString(v: unknown): string {
  if (v == null) return "";
  return String(v).trim();
}

function pick(obj: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    if (k in obj && obj[k] != null && String(obj[k]).trim() !== "") {
      return String(obj[k]).trim();
    }
  }
  return "";
}

function normalizeExtracted(raw: unknown): CatalogExtractedContact | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const last_name = pick(o, ["last_name", "ΕΠΩΝΥΜΟ", "επωνυμο", "surname"]);
  const first_name = pick(o, ["first_name", "ΟΝΟΜΑ", "ονομα", "name"]);
  const father_name = pick(o, ["father_name", "ΠΑΤΡΩΝΥΜΟ", "πατρωνυμο"]);
  const mother_name = pick(o, ["mother_name", "ΜΗΤΡΩΝΥΜΟ", "μητρωνυμο"]);
  const eea = pick(o, ["eea", "ΕΕΑ", "Εεα"]).replace(/\s+/g, "");
  const phone = pick(o, ["phone", "ΤΗΛΕΦΩΝΟ", "τηλεφωνο"]);
  const phone2 = pick(o, ["phone2", "ΤΗΛΕΦΩΝΟ2", "τηλεφωνο2"]);
  const landline = pick(o, ["landline", "ΣΤΑΘΕΡΟ", "σταθερο"]);
  const gender = pick(o, ["gender", "ΦΥΛΟ", "φυλο"]);
  const note = pick(o, ["note", "ΣΗΜΕΙΩΣΗ", "σημειωση", "notes"]);
  const toponym = pick(o, ["toponym", "ΤΟΠΩΝΥΜΙΟ", "τοπωνυμιο"]);
  if (!last_name && !first_name && !eea && !phone) return null;
  return {
    last_name,
    first_name,
    father_name,
    mother_name,
    eea,
    phone,
    phone2,
    landline,
    gender,
    note,
    toponym,
  };
}

function stripMarkdownFences(text: string): string {
  let t = text.trim();
  if (t.startsWith("```")) {
    t = t.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  }
  return t.trim();
}

function parseContactsJson(text: string): CatalogExtractedContact[] {
  const stripped = stripMarkdownFences(text);
  const start = stripped.indexOf("[");
  const end = stripped.lastIndexOf("]");
  const jsonText = start >= 0 && end > start ? stripped.slice(start, end + 1) : stripped;
  const parsed: unknown = JSON.parse(jsonText);
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { contacts?: unknown }).contacts)
      ? ((parsed as { contacts: unknown[] }).contacts)
      : null;
  if (!arr) throw new Error("Η απάντηση δεν είναι JSON array");
  const out: CatalogExtractedContact[] = [];
  for (const item of arr) {
    const row = normalizeExtracted(item);
    if (row) out.push(row);
  }
  return out;
}

function guessMediaType(file: File): string {
  const t = (file.type || "").toLowerCase();
  if (t) return t;
  const n = file.name.toLowerCase();
  if (n.endsWith(".png")) return "image/png";
  if (n.endsWith(".webp")) return "image/webp";
  if (n.endsWith(".gif")) return "image/gif";
  if (n.endsWith(".heic") || n.endsWith(".heif")) return "image/heic";
  return "image/jpeg";
}

function isHeic(mediaType: string, fileName: string): boolean {
  const t = mediaType.toLowerCase();
  const n = fileName.toLowerCase();
  return t === "image/heic" || t === "image/heif" || n.endsWith(".heic") || n.endsWith(".heif");
}

async function canUseCatalogParse(userId: string, role: string | null | undefined, accessTier?: string | null) {
  const legacy = hasMinRole(role, "caller", accessTier);
  const createOk = await hasPermissionFlexible(userId, "contacts_create", legacy);
  if (createOk) return true;
  return hasPermissionFlexible(userId, "contacts_import", hasMinRole(role, "manager", accessTier));
}

async function parseOnePhoto(
  client: Anthropic,
  file: File,
  photoIndex: number,
  electoralDistrict: string,
  toponym: string,
): Promise<{ contacts: CatalogExtractedContact[]; result: PhotoResult }> {
  const errors: string[] = [];
  if (file.size > MAX_BYTES) {
    return {
      contacts: [],
      result: { photoIndex, count: 0, errors: ["Η φωτογραφία υπερβαίνει τα 20MB"] },
    };
  }
  const mediaType = guessMediaType(file);
  if (isHeic(mediaType, file.name)) {
    return {
      contacts: [],
      result: {
        photoIndex,
        count: 0,
        errors: [
          "Το HEIC δεν υποστηρίζεται από το μοντέλο όρασης και δεν υπάρχει μετατροπέας στον διακομιστή. Μετατρέψτε σε JPEG/PNG.",
        ],
      },
    };
  }
  if (!CLAUDE_IMAGE_TYPES.has(mediaType) && mediaType !== "image/jpg") {
    return {
      contacts: [],
      result: { photoIndex, count: 0, errors: [`Μη υποστηριζόμενος τύπος: ${mediaType || "άγνωστος"}`] },
    };
  }

  try {
    const buf = Buffer.from(await file.arrayBuffer());
    const data = buf.toString("base64");
    const claudeType = mediaType === "image/jpg" ? "image/jpeg" : mediaType;
    const msg = await client.messages.create({
      model: MODEL,
      max_tokens: 8192,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: claudeType as "image/jpeg" | "image/png" | "image/gif" | "image/webp",
                data,
              },
            },
            { type: "text", text: visionPrompt(electoralDistrict, toponym) },
          ],
        },
      ],
    });
    const block = msg.content.find((b) => b.type === "text");
    const text = block && block.type === "text" ? block.text : "";
    if (!text.trim()) {
      errors.push("Κενή απάντηση μοντέλου");
      return { contacts: [], result: { photoIndex, count: 0, errors } };
    }
    const contacts = parseContactsJson(text);
    return { contacts, result: { photoIndex, count: contacts.length, errors } };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Αποτυχία ανάλυσης φωτογραφίας";
    console.error("[api/alexandra/parse-catalog-photos] photo", photoIndex, e);
    errors.push(message);
    return { contacts: [], result: { photoIndex, count: 0, errors } };
  }
}

export async function POST(request: Request) {
  try {
    const crm = await checkCRMAccess();
    if (!crm.allowed) return crm.response;
    const { user, profile } = crm;
    if (!(await canUseCatalogParse(user.id, profile?.role, profile?.access_tier))) {
      return forbidden();
    }

    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) {
      return NextResponse.json({ error: "Λείπει ANTHROPIC_API_KEY στον διακομιστή" }, { status: 500 });
    }

    const form = await request.formData();
    const electoralDistrict = asString(form.get("electoralDistrict"));
    const toponym = asString(form.get("toponym"));
    const collected: File[] = [];
    for (const value of form.getAll("photos")) {
      if (value instanceof File) collected.push(value);
    }
    for (const value of form.getAll("photos[]")) {
      if (value instanceof File) collected.push(value);
    }
    const single = form.get("photo");
    if (single instanceof File) collected.push(single);

    if (collected.length === 0) {
      return NextResponse.json({ error: "Δεν στάλθηκαν φωτογραφίες" }, { status: 400 });
    }
    if (collected.length > MAX_PHOTOS) {
      return NextResponse.json({ error: `Μέγιστο ${MAX_PHOTOS} φωτογραφίες` }, { status: 400 });
    }

    const client = new Anthropic({ apiKey: key });
    const contacts: CatalogExtractedContact[] = [];
    const photoResults: PhotoResult[] = [];

    for (let i = 0; i < collected.length; i += BATCH_SIZE) {
      const batch = collected.slice(i, i + BATCH_SIZE);
      for (let j = 0; j < batch.length; j++) {
        const photoIndex = i + j;
        const parsed = await parseOnePhoto(client, batch[j]!, photoIndex, electoralDistrict, toponym);
        contacts.push(...parsed.contacts);
        photoResults.push(parsed.result);
      }
    }

    return NextResponse.json({
      contacts,
      photoResults,
      totalExtracted: contacts.length,
    });
  } catch (e) {
    console.error("[api/alexandra/parse-catalog-photos]", e);
    return nextJsonError();
  }
}
