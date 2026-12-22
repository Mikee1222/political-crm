-- Quick-apply presets: default flag + display order.
alter table public.saved_filters
  add column if not exists is_default boolean not null default false;

alter table public.saved_filters
  add column if not exists sort_order int not null default 0;

create index if not exists idx_saved_filters_sort
  on public.saved_filters (sort_order, created_at);
