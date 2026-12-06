-- supabase_link_sync.sql — LIÊN KẾT TỐI ĐA 3 THIẾT BỊ / 1 TÊN + MÃ XÁC NHẬN + QUẢN TRỊ OP + ĐỒNG BỘ 2 WEB
-- Chạy 1 lần trong Supabase → SQL Editor của TỪNG project (gitdc và quizgame). Chạy lại nhiều lần vẫn an toàn (idempotent).
-- Lưu ý: Nếu chưa kịp chạy file này, code vẫn tự động hoạt động nhờ cơ chế dự phòng HMAC + bảng có sẵn.

create table if not exists public.account_links (
  person_id    text primary key,
  code_salt    integer not null default 1,
  max_devices  integer not null default 3,
  locked       boolean not null default false,
  updated_by   text,
  updated_at   timestamptz not null default now()
);

alter table public.account_links enable row level security;

-- Cho phép lưu dấu vân tay phần cứng xuyên trình duyệt (hwfp) để nhận biết cùng 1 máy vật lý (chỉ phục vụ hiển thị & chẩn đoán OP)
alter table if exists public.devices add column if not exists hwfp text;
alter table if exists public.name_owners add column if not exists via text;
create index if not exists name_owners_cands_idx on public.name_owners (cands);
create index if not exists devices_hwfp_idx on public.devices (hwfp);

notify pgrst, 'reload schema';
