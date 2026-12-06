-- supabase_migration_pin_device.sql — GHIM TÊN VÀO MÃ THIẾT BỊ (bỏ IP khỏi mọi quyết định tự động)
-- Chạy 1 lần trong Supabase → SQL Editor (mỗi web có Supabase riêng thì chạy ở từng project). Chạy lại vẫn an toàn (idempotent).
-- Thứ tự: chạy supabase_device.sql (nếu chưa) → chạy file này → đặt env mới → chép đè code (xem CAP_NHAT_THIET_BI.md).

-- 1) blocked_ips.via: chỉ hàng via='admin' (do admin chủ động /ban, web "Ban IP") còn hiệu lực. Hàng cũ (via null) code bỏ qua.
alter table if exists public.blocked_ips add column if not exists via text;

-- Đánh dấu hàng cũ: tự ban do nhập tên sai (bản trước ban cả IP) → 'legacy-auto' (KHÔNG còn hiệu lực); còn lại coi là admin ban → 'admin' (giữ hiệu lực)
update public.blocked_ips
   set via = case when coalesce(reason, '') like 'Tên không có trong danh sách lớp%' then 'legacy-auto' else 'admin' end
 where via is null;

-- 2) Ghim tên: nguồn ghim (bypass = tên lọt nhờ whitelist nhưng vẫn ghim vào mã máy)
alter table if exists public.name_owners add column if not exists via text;
create index if not exists name_owners_name_key_idx on public.name_owners (name_key);
create index if not exists devices_fp_idx on public.devices (fp);

-- 3) Danh sách "đã nhả": /freename (hoặc xóa log theo máy/tên) ghi (mã máy cũ, tên) vào đây → máy cũ KHÔNG ghim lại được đúng tên đó
create table if not exists public.name_released (
  vid        text not null,
  name_key   text not null,
  created_at timestamptz not null default now(),
  primary key (vid, name_key)
);
alter table public.name_released enable row level security;

notify pgrst, 'reload schema';

-- 4) XEM TRƯỚC các dòng ban IP cũ (không còn hiệu lực). Kiểm tra xong muốn dọn thì chạy câu delete bên dưới (đang để dạng chú thích).
select ip, reason, visitor_name, created_at, expires_at
  from public.blocked_ips
 where via = 'legacy-auto'
 order by created_at desc;
-- delete from public.blocked_ips where via = 'legacy-auto';
