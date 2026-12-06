-- supabase_diagnose_names.sql — CHỈ ĐỌC (select), không sửa dữ liệu. Chẩn đoán lỗi "tên bị chiếm / hết chỗ" (lỗi 3c).
-- Chạy trong Supabase → SQL Editor CỦA PROJECT NÀY (gitdc và quizgame là 2 Supabase khác nhau → chạy riêng từng nơi).
-- Chạy từng khối (bôi đen 1 khối rồi Run), gửi kết quả cho admin/Claude để quyết định /freename hay /rename.
-- Quy ước: name_owners.cands = các id người trong danh sách lớp, cách nhau bằng ";" (VD 'nguyen van huy' hoặc 'nguyen viet anh;nguyen duc anh;...').

-- ① Ghim MỒ CÔI: có trong name_owners nhưng không có dòng devices VÀ không có dòng access_logs nào → ghim "chết" vẫn chặn người khác.
--    (bỏ qua ghim admin/whitelist: via = 'bypass' / 'admin' hoặc name_key bắt đầu bằng 'b:')
select o.vid, o.visitor_name, o.name_key, o.cands, o.via, o.created_at
  from public.name_owners o
 where coalesce(o.via, '') not in ('bypass', 'admin')
   and o.name_key !~ '^b:'
   and coalesce(o.cands, '') <> ''
   and not exists (select 1 from public.devices d where d.vid = o.vid)
   and not exists (select 1 from public.access_logs l where l.visitor_id = o.vid)
 order by o.created_at;

-- ② Ghim có máy nhưng KHÔNG HOẠT ĐỘNG lâu (đổi số 30 nếu muốn) và chưa từng có log → ứng viên "ghim chết".
select o.vid, o.visitor_name, o.cands, o.created_at, d.last_at
  from public.name_owners o
  left join public.devices d on d.vid = o.vid
 where coalesce(o.via, '') not in ('bypass', 'admin')
   and coalesce(o.cands, '') <> ''
   and o.created_at < now() - interval '30 days'
   and (d.last_at is null or d.last_at < now() - interval '30 days')
   and not exists (select 1 from public.access_logs l where l.visitor_id = o.vid)
 order by o.created_at;

-- ③ cands chứa id KHÔNG CÒN trong danh sách lớp (người đã bị xóa: 'nguyen viet anh'). Thêm id khác vào mảng nếu có người khác bị xóa.
select o.vid, o.visitor_name, o.cands, o.created_at, o.via
  from public.name_owners o
 where string_to_array(coalesce(o.cands, ''), ';') && array['nguyen viet anh']
 order by o.created_at;

-- ④ Ghim "Bảo" cũ chưa có đuôi ngày (không biết Bảo nào → admin quyết bằng /freename hoặc /rename).
select o.vid, o.visitor_name, o.name_key, o.cands, o.created_at
  from public.name_owners o
 where o.cands ~ '(^|;)bao(;|$)' or lower(o.visitor_name) ~ '^\s*bao\s*$' or lower(o.visitor_name) ~ '^\s*bảo\s*$'
 order by o.created_at;

-- ⑤ Ghim CHUNG nhiều người (cands có ≥ 2 id) — loại hay chiếm hết chỗ (VD "Anh 11a1" ×3 → người gõ họ tên đầy đủ bị "hết chỗ").
select o.vid, o.visitor_name, o.cands,
       cardinality(string_to_array(o.cands, ';')) as so_ung_vien, o.created_at
  from public.name_owners o
 where cardinality(string_to_array(coalesce(o.cands, ''), ';')) >= 2
 order by so_ung_vien, o.created_at;

-- ⑥ Mỗi id người được bao nhiêu ghim nhắm tới (≥ 2 ghim cùng nhắm 1 người = dễ tranh chỗ).
select id, count(*) as so_ghim
  from public.name_owners o, unnest(string_to_array(coalesce(o.cands, ''), ';')) as id
 where id <> ''
 group by id
having count(*) >= 2
 order by so_ghim desc, id;

-- ⑦ Dấu sót: name_released (đã nhả), name_rejects (đã bị từ chối), rename_flags (bắt nhập lại tên).
select 'name_released' as bang, vid as ma, name_key as khoa, created_at from public.name_released
union all
select 'name_rejects', vid, name_key, created_at from public.name_rejects
union all
select 'rename_flags', visitor_id, visitor_name, created_at from public.rename_flags
order by bang, created_at desc
limit 300;

-- ⑧ Dấu sót mà máy đó KHÔNG còn tồn tại ở devices (thường vô hại, chỉ để dọn): name_rejects/name_released mồ côi.
select 'name_rejects' as bang, r.vid, r.name_key
  from public.name_rejects r where not exists (select 1 from public.devices d where d.vid = r.vid)
union all
select 'name_released', r.vid, r.name_key
  from public.name_released r where not exists (select 1 from public.devices d where d.vid = r.vid);

-- ⑨ Tổng quan: số ghim theo nguồn.
select coalesce(via, '(người dùng tự ghim)') as nguon, count(*) as so_ghim from public.name_owners group by 1 order by 2 desc;
