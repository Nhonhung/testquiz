-- Chạy 1 lần trong SQL Editor của project Supabase RIÊNG của quizgame.
-- Bảng lưu các file bộ đề (JSON) do người dùng tạo ra — xem ở 📋 Nhật ký → 📁 File đã tạo.
create table if not exists public.created_files (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  visitor_name text,
  visitor_id text not null,
  ip text,
  file_name text not null,
  set_name text,
  source text,                       -- save | edit | export
  question_count int not null default 0,
  size_bytes int not null default 0,
  stripped boolean not null default false,   -- true = ảnh đã bị lược bỏ vì file quá nặng
  content_hash text not null,
  content text not null
);
create index if not exists created_files_created_idx on public.created_files (created_at desc);
create index if not exists created_files_vid_idx on public.created_files (visitor_id);
-- cùng thiết bị + cùng nội dung chỉ ghi 1 lần
create unique index if not exists created_files_dedup on public.created_files (visitor_id, content_hash);
alter table public.created_files enable row level security;

notify pgrst, 'reload schema';
