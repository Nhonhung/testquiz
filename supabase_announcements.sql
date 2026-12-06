-- Chạy 1 lần trong Supabase → SQL Editor (mỗi web dùng Supabase riêng thì chạy ở từng project). Chạy lại vẫn an toàn.
-- Bảng THÔNG BÁO của admin (tab "📣 Thông báo" trong Nhật ký). Người dùng chỉ đọc qua /api/status (service key), không truy cập trực tiếp.
create table if not exists public.announcements (
  id          bigint generated always as identity primary key,
  title       text not null default '',
  body        text not null default '',
  icon        text not null default '📣',
  style       text not null default 'info',     -- info | success | warn | danger | party | dark
  color       text not null default '',         -- '' hoặc #rrggbb (màu riêng)
  anim        text not null default 'pop',      -- pop | slide | drop | zoom | fade
  pos         text not null default 'top',      -- top | center | bottom
  duration_ms integer not null default 5000,    -- thời gian hiển thị; 0 = không tự tắt
  sound       boolean not null default true,
  repeat_mode text not null default 'once',     -- once = 1 lần / thiết bị · session = mỗi lần mở trang
  active      boolean not null default true,
  expires_at  timestamptz,                      -- null = không hết hạn
  created_at  timestamptz not null default now()
);
create index if not exists announcements_active_idx on public.announcements (active, id desc);
alter table public.announcements enable row level security;   -- không tạo policy: chỉ service key (server) truy cập được
