import { redirect } from "next/navigation";

/** Catalog import lives in Data Tools (Εργαλεία) behind the PIN-protected import tab. */
export default function ContactsImportCatalogRedirectPage() {
  redirect("/data-tools");
}
