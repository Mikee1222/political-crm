"use client";

import dynamic from "next/dynamic";
import { PageHeader } from "@/components/ui/page-header";
import { useProfile } from "@/contexts/profile-context";
import { can } from "@/lib/can";

const CatalogImportWizard = dynamic(
  () => import("@/components/catalog-import-wizard").then((mod) => mod.CatalogImportWizard),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm text-[var(--text-muted)]">
        Φόρτωση οδηγού εισαγωγής καταλόγου...
      </div>
    ),
  },
);

export default function ContactsImportCatalogPage() {
  const { profile } = useProfile();
  // "employee" is not a Role in this CRM; staff map to caller-tier contacts_create.
  const allowed = can(profile, "contacts_create") || can(profile, "contacts_import");

  if (!allowed) {
    return (
      <div className="p-6">
        <PageHeader title="Εισαγωγή Καταλόγου" />
        <p className="mt-4 text-sm text-[var(--text-subtitle)]">Δεν έχετε δικαίωμα</p>
      </div>
    );
  }

  return (
    <div className="p-4 pb-28 sm:p-6 sm:pb-6">
      <PageHeader
        title="Εισαγωγή Καταλόγου"
        subtitle="Φωτογραφίες εκλογικού καταλόγου: ανάλυση AI, έλεγχος και εισαγωγή επαφών"
      />
      <div className="mt-6">
        <CatalogImportWizard />
      </div>
    </div>
  );
}
