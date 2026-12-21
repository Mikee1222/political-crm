-- Per-user list display preferences (density, font size, visible fields).
-- Existing "profiles update own" RLS already allows updating own row.

alter table public.profiles
  add column if not exists ui_prefs jsonb not null default '{}'::jsonb;

comment on column public.profiles.ui_prefs is
  'UI preferences JSON. list: ListDisplayPrefs (density, fontSize, show* flags).';
