-- Chạy trong SQL Editor của project Supabase MỚI (riêng cho quizgame, KHÔNG phải project của index)
create table if not exists public.access_logs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  subject text,
  visitor_name text,
  visitor_id text,
  device text,
  device_label text,
  device_model text,
  os text,
  browser text,
  gpu text,
  cores int default 0,
  memory numeric default 0,
  tz text,
  lang text,
  screen text,
  viewport text,
  referrer text,
  ua text,
  ip text
);
create index if not exists access_logs_created_idx on public.access_logs (created_at desc);
create index if not exists access_logs_vid_idx on public.access_logs (visitor_id);
alter table public.access_logs enable row level security;

create table if not exists public.blocked_ips (
  ip text primary key,
  note text,
  created_at timestamptz not null default now()
);
create table if not exists public.rename_flags (
  visitor_id text primary key,
  created_at timestamptz not null default now()
);
create table if not exists public.name_violations (
  visitor_id text primary key,
  count int not null default 0,
  last_at timestamptz not null default now()
);
alter table public.blocked_ips add column if not exists reason text;
alter table public.blocked_ips add column if not exists visitor_name text;
alter table public.blocked_ips add column if not exists expires_at timestamptz;
alter table public.rename_flags add column if not exists visitor_name text;
alter table public.blocked_ips enable row level security;
alter table public.rename_flags enable row level security;
alter table public.name_violations enable row level security;

notify pgrst, 'reload schema';