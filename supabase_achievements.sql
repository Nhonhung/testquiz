-- QUIZGAME — XÓA THÀNH TÍCH (chạy 1 lần trong Supabase → SQL Editor, SAU supabase_duels.sql). An toàn chạy lại.
-- Xóa MỀM: chỉ ẩn thành tích khỏi mục "🏅 Thành tích" của người chơi; dữ liệu trận / bảng xếp hạng / Event Log vẫn giữ.
alter table public.duel_players add column if not exists hidden_at timestamptz;
alter table public.duel_players add column if not exists hidden_by text;   -- 'self' = tự xóa · tên OP = OP xóa
create index if not exists duel_players_hidden_idx on public.duel_players (vid) where hidden_at is not null;
notify pgrst, 'reload schema';
