-- Data tools: dismissed pair uniqueness + contact/request indexes for scans
CREATE UNIQUE INDEX IF NOT EXISTS dismissed_duplicates_pair_uidx
  ON public.dismissed_duplicates (contact_id_1, contact_id_2);

CREATE INDEX IF NOT EXISTS contacts_last_name_lower_idx
  ON public.contacts (lower(btrim(last_name)));

CREATE INDEX IF NOT EXISTS contacts_phone_idx
  ON public.contacts (phone)
  WHERE phone IS NOT NULL AND btrim(phone) <> '';

CREATE INDEX IF NOT EXISTS contacts_phone2_idx
  ON public.contacts (phone2)
  WHERE phone2 IS NOT NULL AND btrim(phone2) <> '';

CREATE INDEX IF NOT EXISTS contacts_landline_idx
  ON public.contacts (landline)
  WHERE landline IS NOT NULL AND btrim(landline) <> '';

CREATE INDEX IF NOT EXISTS requests_open_contact_idx
  ON public.requests (contact_id)
  WHERE status = 'Ανοικτό';
