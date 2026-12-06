# Hướng dẫn cập nhật & triển khai v5

1. **Chạy SQL trong Supabase (SQL Editor của cả 2 project `gitdc` và `quizgame`)**:
   - `supabase_link_sync.sql` (tạo bảng `account_links` và cột `devices.hwfp` cho liên kết tối đa 3 thiết bị / 1 học sinh + khóa OP).
   - `supabase_music.sql` (tạo bảng `music_push` để OP gắn nhạc phát cho toàn bộ người đang mở web).
   *(Code v5 có sẵn cơ chế dự phòng nên kể cả khi chưa kịp chạy SQL, trang web vẫn hoạt động bình thường không báo lỗi 500).*

2. **Biến môi trường trên Vercel (đồng bộ đăng nhập 2 web)**:
   - Đặt **cùng một giá trị** `DEVICE_SECRET` (hoặc giữ nguyên `DEVICE_SECRET` cũ từng bên và thêm biến mới `SYNC_SECRET` giống hệt nhau ở cả 2 project Vercel) để mã đồng bộ đăng nhập liên web (`#zls_sync` / nút `🔄 Đồng bộ 2 web`) xác thực chữ ký giữa `gitdc` và `quizgame`.
   - Kiểm tra thuộc tính `data-peer` trên thẻ `<script src="zls-log.js" ...>` trong `quizgame.html` / `index.html` khớp đúng tên miền thật nếu có đổi domain.

3. **Đăng ký lại lệnh Slash Commands cho 2 Bot Discord**:
   - **Bot Quizgame (`/q...`)**: chạy `node scripts/register-commands.js` (cập nhật `/qthietbi`, `/qnhac`, nút tương tác 1 chạm & gợi ý tự động).
   - **Bot Giải Đề Cương (`/...`)**: chạy `node api/register-commands.js` (cập nhật `/thietbi`, `/nhac`, nút tương tác 1 chạm & gợi ý tự động).
