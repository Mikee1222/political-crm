import { redirect } from "next/navigation";

/** Contact import lives in Data Tools (Εργαλεία) as the PIN-protected import tab. */
export default function ContactsImportRedirectPage() {
  redirect("/data-tools");
}
