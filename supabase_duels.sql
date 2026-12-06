-- Chạy trong SQL Editor của project Supabase quizgame (1 lần). Tính năng "Thi đấu" (duel / đấu 4 người / đấu tùy chỉnh).
create table if not exists public.duel_rooms (
  id text primary key,                         -- mã phòng 6 ký tự
  mode text not null default 'duel',           -- duel | four | custom
  same_file boolean not null default true,
  public boolean not null default true,        -- true = hiện trong ghép nhanh / danh sách phòng
  capacity int not null default 2,
  status text not null default 'waiting',      -- waiting | playing | done | cancelled
  host_vid text,
  host_name text,
  host_key text,
  invite_key text,                             -- tên (đã chuẩn hóa) người được thách đấu, null = không mời riêng
  invite_name text,
  settings jsonb not null default '{}'::jsonb, -- {count,timePerQ,shuffleOpt,shuffleQ,fileName}
  questions jsonb,                             -- bộ câu hỏi dùng chung (khi same_file)
  result jsonb,                                -- bảng xếp hạng cuối trận
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz
);
create index if not exists duel_rooms_status_idx on public.duel_rooms (status, created_at desc);
create index if not exists duel_rooms_created_idx on public.duel_rooms (created_at desc);
create index if not exists duel_rooms_invite_idx on public.duel_rooms (invite_key) where invite_key is not null;

create table if not exists public.duel_players (
  id text primary key,                         -- room || ':' || vid
  room text not null,
  vid text not null,
  name text,
  total int not null default 0,                -- tổng số câu người này phải làm
  idx int not null default 0,                  -- số câu đã xong
  score int not null default 0,                -- số câu đúng
  streak int not null default 0,
  ready boolean not null default false,        -- (chế độ file khác nhau) đã chọn file + sẵn sàng
  file_name text,
  finished boolean not null default false,
  finished_at timestamptz,
  elapsed int,                                 -- giây (client báo, đã kẹp)
  left_room boolean not null default false,
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists duel_players_room_idx on public.duel_players (room);
create index if not exists duel_players_vid_idx on public.duel_players (vid, left_room);

-- Chỉ server (service key) được đọc / ghi; bật RLS và KHÔNG tạo policy nào cho anon.
alter table public.duel_rooms enable row level security;
alter table public.duel_players enable row level security;
