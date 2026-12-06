-- supabase_stats.sql — hàm thống kê cho lệnh /thongke (đếm chính xác với khoảng 1 tháng / 1 năm / tất cả).
-- Chạy trong Supabase → SQL Editor CỦA PROJECT NÀY (gitdc và quizgame là 2 Supabase khác nhau → chạy riêng ở từng project). Chạy lại vẫn an toàn.
-- Chưa chạy file này thì bot vẫn đếm được bằng cách phân trang (tối đa 10.000 dòng gần nhất, ghi "≥" khi bị cắt).
create index if not exists access_logs_created_at_idx on public.access_logs (created_at);

create or replace function public.zls_stats(p_since timestamptz default null, p_top int default 200)
returns jsonb
language sql
stable
as $$
  with r as (
    select visitor_id, coalesce(nullif(subject, ''), '—') as subject
      from public.access_logs
     where p_since is null or created_at >= p_since
  ),
  t as (
    select subject, count(*)::int as n from r group by subject order by n desc, subject limit greatest(p_top, 1)
  )
  select jsonb_build_object(
    'total',  (select count(*) from r),
    'people', (select count(distinct visitor_id) from r where visitor_id is not null and visitor_id <> ''),
    'top',    coalesce((select jsonb_agg(jsonb_build_object('subject', subject, 'n', n) order by n desc, subject) from t), '[]'::jsonb)
  );
$$;

revoke all on function public.zls_stats(timestamptz, int) from public;
grant execute on function public.zls_stats(timestamptz, int) to service_role;
notify pgrst, 'reload schema';

-- thử: select public.zls_stats(now() - interval '30 days');
