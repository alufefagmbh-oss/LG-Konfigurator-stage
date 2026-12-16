create table if not exists public.price_settings (
  id integer primary key default 1,
  settings jsonb not null,
  updated_at timestamptz not null default now(),
  constraint price_settings_single_row check (id = 1)
);
