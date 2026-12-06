-- QUIZGAME — NÂNG CẤP QUẢN TRỊ TRẬN (Event Log · Audit · Soft Delete · OP Spectator · Discord Live Status)
-- Chạy 1 lần trong Supabase → SQL Editor, SAU supabase_duels.sql. An toàn chạy lại nhiều lần (IF NOT EXISTS). KHÔNG xóa / đổi tên cột cũ.

-- 1) Cột mới cho duel_rooms (trạng thái cũ waiting|playing|done|cancelled GIỮ NGUYÊN để tương thích)
alter table public.duel_rooms add column if not exists end_reason text;            -- op_cancel | op_finish | expired | host_gone | stuck | error
alter table public.duel_rooms add column if not exists cancel_reason text;
alter table public.duel_rooms add column if not exists cancelled_by text;          -- actor hiển thị (OP)
alter table public.duel_rooms add column if not exists cancelled_at timestamptz;
alter table public.duel_rooms add column if not exists finished_by text;
alter table public.duel_rooms add column if not exists deleted_at timestamptz;     -- SOFT DELETE
alter table public.duel_rooms add column if not exists deleted_by text;
alter table public.duel_rooms add column if not exists delete_reason text;
alter table public.duel_rooms add column if not exists discord_channel_id text;
alter table public.duel_rooms add column if not exists discord_message_id text;
alter table public.duel_rooms add column if not exists discord_synced_at timestamptz;
alter table public.duel_rooms add column if not exists discord_hash text;          -- băm nội dung embed lần gửi cuối (không gửi lại khi không đổi)
alter table public.duel_rooms add column if not exists discord_dirty boolean not null default false;   -- outbox: cần cập nhật Discord
alter table public.duel_rooms add column if not exists discord_lock timestamptz;   -- khóa ngắn chống 2 instance cùng tạo / sửa message
alter table public.duel_rooms add column if not exists stuck_flagged_at timestamptz;
create index if not exists duel_rooms_deleted_idx on public.duel_rooms (deleted_at);
create index if not exists duel_rooms_dirty_idx on public.duel_rooms (discord_dirty) where discord_dirty;
create index if not exists duel_rooms_host_idx on public.duel_rooms (host_name);

-- 2) EVENT LOG trận đấu (tách riêng với access_logs / log lỗi). Chỉ server ghi; KHÔNG có FK để xóa trận không mất lịch sử.
create table if not exists public.duel_events (
  id uuid primary key default gen_random_uuid(),      -- Event ID
  room_id text not null,                               -- Match ID
  actor_id text,                                       -- vid người chơi / Discord user id / web:<băm ip>
  actor_name text,
  actor_role text not null default 'system',           -- player | op | system | bot
  action text not null,                                -- room_create, player_join, op_cancel, ...
  description text,
  source text not null default 'api',                  -- web | discord | api | system
  result text not null default 'ok',                   -- ok | denied | error | noop
  meta jsonb not null default '{}'::jsonb,
  idem_key text,                                       -- idempotency: retry không ghi trùng
  created_at timestamptz not null default now()
);
create unique index if not exists duel_events_idem_uq on public.duel_events (idem_key);   -- unique thường (NULL không trùng nhau) để PostgREST on_conflict=idem_key hoạt động
create index if not exists duel_events_room_idx on public.duel_events (room_id, created_at desc);
create index if not exists duel_events_action_idx on public.duel_events (action, created_at desc);
create index if not exists duel_events_actor_idx on public.duel_events (actor_id, created_at desc);
create index if not exists duel_events_time_idx on public.duel_events (created_at desc);

-- 3) OP SPECTATOR: KHÔNG nằm trong duel_players → không chiếm slot, không ảnh hưởng điểm / hạng / điều kiện kết thúc
create table if not exists public.duel_spectators (
  id text primary key,                                 -- room || ':' || actor_id
  room text not null,
  actor_id text not null,
  actor_name text,
  source text not null default 'web',
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create index if not exists duel_spectators_room_idx on public.duel_spectators (room);

-- 4) RLS: chỉ server (service key) được đọc / ghi; KHÔNG tạo policy nào cho anon / authenticated.
alter table public.duel_events enable row level security;
alter table public.duel_spectators enable row level security;
-- (duel_rooms / duel_players đã bật RLS ở supabase_duels.sql)

-- 5) Event log chỉ-thêm: chặn UPDATE / DELETE từ mọi role không phải superuser (service key vẫn INSERT được)
create or replace function public.duel_events_immutable() returns trigger language plpgsql as $$
begin raise exception 'duel_events là nhật ký chỉ-thêm (append-only)'; end $$;
drop trigger if exists duel_events_no_update on public.duel_events;
create trigger duel_events_no_update before update on public.duel_events for each row execute function public.duel_events_immutable();
-- Trigger chỉ chặn UPDATE (không ai sửa được nội dung log). Dọn log theo retention: chạy DELETE tay trong SQL Editor (quyền DB owner).

/* ===== ROLLBACK (chạy tay nếu cần, không mất dữ liệu trận cũ) =====
drop trigger if exists duel_events_no_update on public.duel_events;
drop function if exists public.duel_events_immutable();
drop table if exists public.duel_spectators;
drop table if exists public.duel_events;
alter table public.duel_rooms
  drop column if exists end_reason, drop column if exists cancel_reason, drop column if exists cancelled_by, drop column if exists cancelled_at,
  drop column if exists finished_by, drop column if exists deleted_at, drop column if exists deleted_by, drop column if exists delete_reason,
  drop column if exists discord_channel_id, drop column if exists discord_message_id, drop column if exists discord_synced_at,
  drop column if exists discord_hash, drop column if exists discord_dirty, drop column if exists discord_lock, drop column if exists stuck_flagged_at;
*/
