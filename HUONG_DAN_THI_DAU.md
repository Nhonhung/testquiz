# Thi đấu (Duel · Đấu 4 người · Đấu tùy chỉnh) + Xáo trộn các ý / xáo câu

## Cài đặt (1 lần)
1. Supabase → SQL Editor → chạy `supabase_duels.sql` (bảng duel_rooms, duel_players, bật RLS).
2. Deploy cả thư mục như cũ (Vercel). Không cần biến môi trường mới.

## Người chơi
- Chọn file như cũ → modal có 2 công tắc: "Xáo thứ tự câu" (mặc định BẬT như hiện tại), "Xáo trộn các ý của câu hỏi" (mặc định TẮT). Câu có "tất cả / cả A và B…" giữ nguyên thứ tự ý.
- Nút ⚔️ Thi đấu ở menu (bấm mới hoạt động; học bình thường không gọi mạng): Duel 1v1 · Đấu 4 người · Đấu tùy chỉnh (2–10000 người; admin có thể hạ trần bằng biến môi trường `DUEL_MAX_CAP`). Giây / câu: 5–10000 (số lớn hiển thị dạng 1p30s, 1g00p).
- Tìm đối thủ: ghép online · tạo phòng (mã 6 ký tự, công khai/riêng) · mời theo tên.
- Đề: cùng một file hoặc mỗi người một file. Trong trận thấy tiến trình mọi người; kết thúc có bục vinh danh + lịch sử cá nhân.
- Thi đấu: không đóng băng, gợi ý 1 lần/câu, "Kết thúc" = bỏ cuộc. Mất kết nối >60s = bỏ cuộc.

## OP
- Bảng log → tab ⚔️ Thi đấu: 🔴 Trực tiếp (realtime 2,5s) · 📜 Lịch sử (xóa từng trận / tất cả).
- Vào Thi đấu / phòng chờ / đang đấu / kết quả đều ghi vào log truy cập.

## Test
- node tests/duel.test.js . (36) · node tests/accept.js . · node tests/extra.js . (3 lỗi E12a/E12b/E18 có sẵn ở zip gốc)
- E2E: node tests/dev-server.js . 8791 & ; python3 tests/e2e_duel.py ; python3 tests/e2e_duel2.py

## 🗑 Xóa thành tích
- **Người chơi**: ở Thi đấu → mục "🏅 Thành tích": nút 🗑 từng dòng, hoặc "🗑 Xóa hết". Chỉ xóa được thành tích của CHÍNH MÌNH (server lấy mã máy, không nhận tên/mã người khác từ client).
- **OP** (mật khẩu log): Bảng log → ⚔️ Thi đấu → *Chi tiết* một trận → cột "Thành tích": **🗑 trận** (chỉ trận này) / **🗑 tất cả** (mọi trận của người đó). Có ghi Event Log `op_ach_delete`. API: `POST /api/duel {action:'op_ach_delete', room?, name?}` (header `x-log-pass`).
- Xóa MỀM: kết quả trận / bảng xếp hạng / Event Log vẫn giữ; thành tích chỉ bị ẩn và đồng bộ sang mọi máy của người đó.
- **Bắt buộc chạy 1 lần** `supabase_achievements.sql` trong Supabase SQL Editor (thêm cột `hidden_at`, `hidden_by`).
