-- Chạy 1 lần trong Supabase → SQL Editor (mỗi web dùng Supabase riêng thì chạy ở từng project). Chạy lại vẫn an toàn.
-- Bảng NHẠC ADMIN GẮN (lệnh Discord /nhac · /qnhac, hoặc mục "👑 Admin gắn nhạc" trong ngăn kéo nhạc).
-- Người dùng chỉ đọc qua /api/status (service key), không truy cập trực tiếp.
create table if not exists public.music_push (
  id            bigint generated always as identity primary key,
  url           text not null,
  title         text not null default '',
  lyrics_query  text not null default '',
  by_admin      text not null default 'admin',
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);
create index if not exists music_push_active_idx on public.music_push (active, id desc);
alter table public.music_push enable row level security;   -- không tạo policy: chỉ service key (server) truy cập được
