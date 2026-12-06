-- Chạy file này 1 lần trong Supabase → SQL Editor (mỗi web dùng Supabase riêng thì chạy ở từng project).
-- Thêm: nhận diện thiết bị bền, ban theo thiết bị, mỗi tên chỉ 1 thiết bị, nhớ tên đã bị từ chối.

-- Mọi thiết bị đã từng vào (mã máy + dấu vân tay phần cứng + các IP đã dùng)
create table if not exists public.devices (
  vid          text primary key,
  fp           text,
  first_ip     text,
  last_ip      text,
  ips          text,
  visitor_name text,
  first_at     timestamptz not null default now(),
  last_at      timestamptz not null default now()
);
create index if not exists devices_fp_idx on public.devices (fp);

-- Ban theo thiết bị (không phụ thuộc IP). via: admin | auto | fp (kế thừa khi đổi mã để né ban)
create table if not exists public.blocked_devices (
  vid          text primary key,
  fp           text,
  reason       text,
  visitor_name text,
  expires_at   timestamptz,
  created_at   timestamptz not null default now(),
  via          text
);
create index if not exists blocked_devices_fp_idx on public.blocked_devices (fp);

-- Thiết bị nào đang giữ tên nào (cands = những người trong danh sách lớp mà tên đó có thể là)
create table if not exists public.name_owners (
  vid          text primary key,
  name_key     text not null,
  visitor_name text,
  cands        text,
  created_at   timestamptz not null default now()
);

-- Tên đã bị từ chối của từng thiết bị (không được nhập lại, trừ khi nó trở thành đúng)
create table if not exists public.name_rejects (
  vid        text not null,
  name_key   text not null,
  created_at timestamptz not null default now(),
  primary key (vid, name_key)
);

alter table public.devices         enable row level security;
alter table public.blocked_devices enable row level security;
alter table public.name_owners     enable row level security;
alter table public.name_rejects    enable row level security;

-- Whitelist do bot quản lý (/whitelist, /unwhitelist). Gộp với api/bypass.js + biến môi trường NAME_BYPASS_*
--   kind = 'ip'   → IP không bị ban + bỏ qua kiểm tra tên
--   kind = 'vid'  → mã máy (đầy đủ hoặc 8 ký tự đầu) không bị ban + bỏ qua kiểm tra tên
--   kind = 'name' → tên (đã chuẩn hóa, bỏ dấu/khoảng trắng) bỏ qua kiểm tra danh sách lớp / trùng tên
create table if not exists public.whitelist (
  kind       text not null,
  value      text not null,
  label      text,
  note       text,
  added_by   text,
  created_at timestamptz not null default now(),
  primary key (kind, value)
);
alter table public.whitelist enable row level security;

notify pgrst, 'reload schema';
