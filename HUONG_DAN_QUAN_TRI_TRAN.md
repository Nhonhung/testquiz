# Quản trị trận đấu (Web + Discord) — hướng dẫn triển khai

## 1. Cài đặt (theo thứ tự)
1. Supabase → SQL Editor: chạy `supabase_duels.sql` (nếu chưa), rồi **`supabase_duel_admin.sql`** (cột mới, bảng `duel_events`, `duel_spectators`, RLS, trigger chặn sửa log). Chạy lại nhiều lần được. Rollback nằm cuối file (đang comment).
2. Vercel → Environment Variables (bổ sung, giữ biến cũ):
   | Biến | Ý nghĩa |
   |---|---|
   | `DISCORD_DUEL_WEBHOOK` | Webhook kênh hiện trạng thái trận (1 message / trận, sau đó chỉ Edit) |
   | `DISCORD_ADMIN_IDS` | (có sẵn) Discord User ID được dùng lệnh OP |
   | `DISCORD_DUEL_DELETE_IDS` | ID được phép `/qtrandau xoa` (trống = dùng `DISCORD_ADMIN_IDS`) |
   | `DISCORD_BROADCAST_WEBHOOKS` | Webhook cho `/qtrandau broadcast`, nhiều URL cách nhau dấu phẩy (tối đa 5) |
   | `LOG_PASS_SUPER` | Mật khẩu quyền cao cho **xóa vĩnh viễn** (để trống = tắt tính năng) |
   | `CRON_SECRET` | Vercel Cron gửi kèm `Authorization: Bearer …` để chạy dọn nền / outbox |
   | `DUEL_DISCORD_MIN_MS` (tùy chọn, mặc định 5000) | Khoảng tối thiểu giữa 2 lần sửa embed khi trận đang diễn ra |
   | `DUEL_STUCK_MS` (tùy chọn, mặc định 180000) | Sau bao lâu không ai có tiến độ thì gắn cờ “nghi treo” |
   | `DISCORD_ADMIN_WEBHOOK` (có sẵn) | Kênh OP nhận **cảnh báo hệ thống** (xem mục 6) |
   | `DUEL_ALERT_THRESHOLD` (tùy chọn, mặc định 5) | Số lỗi trong 5 phút thì cảnh báo |
   | `DUEL_ALERT_COOLDOWN_MS` (tùy chọn, mặc định 1800000) | Sau 1 cảnh báo, im lặng bao lâu (chống cảnh báo lặp) |
   | `DUEL_ALERT_OPBULK` (tùy chọn, mặc định 8) | Số thao tác hủy/xóa liên tiếp của 1 OP thì coi là bất thường |
3. Deploy lại Vercel. `vercel.json` có 1 cron/ngày (hợp gói Hobby). Muốn đồng bộ outbox Discord dày hơn: dùng cron-job.org gọi `GET /api/duel?action=cron` mỗi 1–5 phút với header `Authorization: Bearer <CRON_SECRET>`, hoặc nâng cron Vercel (gói Pro).
4. Đăng ký lệnh: `DISCORD_APP_ID=… DISCORD_BOT_TOKEN=… DISCORD_GUILD_ID=… node scripts/register-commands.js` (đăng ký thêm `/qtrandau`).

## 2. Lệnh Discord — gộp 1 lệnh `/qtrandau <module>`
- Ai cũng dùng (trả lời ẩn): `status` · `tran [trangthai] [chedo]` · `chitiet match_id` · `rank match_id` (phân trang nút ◀ ▶) · `ketqua match_id`
- Chỉ OP (`DISCORD_ADMIN_IDS`): `log [match_id]` · `timkiem keyword` · `thongke` · `huy match_id reason` · `ketthuc match_id` · `opjoin match_id` · `sync match_id` · `broadcast message` (1 lần / 30 giây)
- OP có quyền xóa (`DISCORD_DUEL_DELETE_IDS`): `xoa match_id confirm reason` (phải gõ lại đúng mã trận; xóa mềm)
- Quyền kiểm tra ở server bằng Discord User ID do Discord ký (không tin dữ liệu người dùng nhập). Lệnh bị từ chối được ghi `discord_denied`.

## 2b. Lệnh `/qthongbao` — thông báo hiện trên web (thay cho tab 📣 Thông báo)
Chỉ OP (`DISCORD_ADMIN_IDS`). Dùng chung bảng `announcements` và logic làm sạch với tab Web; người dùng web nhận qua `/api/status` như cũ. Cần đã chạy `supabase_announcements.sql`.
- `tao [tieude] [noidung] [kieu] [icon] [giay] [hethan_phut] [lap] [vitri] [hieuung] [mau] [amthanh]` — tạo và phát ngay (cần ít nhất tiêu đề hoặc nội dung).
- `ds [chi_dang_phat]` · `dung id` (dừng, giữ lịch sử) · `xoa id` (xóa hẳn). `id` có gợi ý khi gõ.
- Mọi thao tác ghi Event Log (`announce_create/stop/delete`, nguồn discord, actor = Discord ID). Đăng ký lại lệnh bằng `node scripts/register-commands.js`.

## 3. Web (trang Log → tab ⚔️ Thi đấu, cần mật khẩu log)
- 🔴 Trực tiếp: phòng đang chờ/đấu, nút **Chi tiết · Lịch sử · 👁 Vào xem (OP) · Kết thúc trận · Hủy trận · Đồng bộ Discord**.
- 📋 Quản lý: tìm theo mã trận/chủ phòng/người chơi (debounce), lọc trạng thái/chế độ/đã xóa, phân trang 25, nút **Xóa trận**; trận đã xóa có **Xóa vĩnh viễn** (cần `LOG_PASS_SUPER`).
- 📜 Sự kiện: lọc theo trận, người thực hiện, loại, vai trò, nguồn, kết quả; phân trang; xuất **CSV/JSON**.
- 📈 Thống kê: số trận, tỷ lệ hoàn thành, thời gian TB, trận đông nhất, người chơi nhiều nhất, theo ngày.
- Hủy: hộp thoại (mã trận, số người, lý do) + xác nhận 2 bước. Xóa: phải gõ lại đúng mã trận.

## 4. Cách hoạt động / bảo đảm
- DB là nguồn dữ liệu duy nhất; Web và Discord gọi **cùng** `api/_lib/duelcore.js` → cùng kết quả, cùng Event Log, cùng embed.
- Hủy/Kết thúc/Xóa dùng PATCH có điều kiện trạng thái (nguyên tử); 2 OP bấm cùng lúc chỉ 1 lần có hiệu lực; retry không ghi log trùng (idempotency key).
- Trạng thái cũ `waiting|playing|done|cancelled` giữ nguyên; `expired/failed/deleted` suy ra từ `end_reason`, `deleted_at`.
- OP Spectator nằm bảng riêng `duel_spectators`: không chiếm slot, không đổi điểm/hạng/điều kiện kết thúc; vào được phòng đầy / đang chơi.
- Discord: mỗi trận 1 message (lưu `discord_channel_id`, `discord_message_id`), Edit khi đổi; debounce; 429 retry có giới hạn; message bị xóa → tạo lại; lỗi Discord không làm hỏng thao tác (đánh dấu `discord_dirty` để cron gửi lại).
- Trận treo: chỉ gắn cờ + cảnh báo 1 lần, **không** tự hủy.

## 6. Cảnh báo hệ thống cho OP (gửi `DISCORD_ADMIN_WEBHOOK` + ghi Event Log `alert`)
API/Database lỗi liên tục · lỗi ghi kết quả trận · Discord không đồng bộ được liên tục · ≥8 lần sai mật khẩu quản trị · 1 OP hủy/xóa hàng loạt. Mỗi loại: đủ ngưỡng trong 5 phút thì báo **1 lần**, rồi im lặng trong cooldown. Cảnh báo gần nhất hiện ở `/qtrandau status` và tab 📈 Thống kê. Bộ đếm nằm trong RAM từng instance (chỉ để giảm nhiễu); không chứa mật khẩu/token.

## 5. Test
`node tests/admin.test.js .` (51) · `node tests/discord.test.js .` (27) · `node tests/duel.test.js .` (40) · `node tests/accept.js .` (13) · `node tests/alerts.test.js .` (9) · `node tests/announce_cmd.test.js .` (18) · `node tests/extra.js .` (3 lỗi E12a/E12b/E18 có sẵn ở bản gốc) · UI: `npm i jsdom && node tests/admin_ui.test.js .` (16).
Test dùng Supabase/Discord giả (mock). **Chưa** chạy được trên Supabase / Discord thật.

Test cũ cần phụ thuộc: `npm i jsdom fake-indexeddb` rồi `node tests/storage.test.js quizgame.html` (17) và `node tests/pick.test.js zls-log.js` (14). E2E Chromium (đã chạy đạt): `node tests/dev-server.js . 8791 &` rồi `python3 tests/e2e_duel.py`, `e2e_duel2.py`, `e2e_board.py`.
