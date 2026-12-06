# CẬP NHẬT v4 — quizgame (DÁN LÊN ĐẦU file `CAP_NHAT_THIET_BI.md`, trên mục v3)

> quizgame và repo còn lại dùng 2 Supabase KHÁC nhau → các bước SQL / migrate phải chạy riêng ở từng repo, với đúng `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` của repo đó.

## Thứ tự làm
1. **Chép đè file** từ zip vào repo (giữ đúng cây thư mục): `api/_lib/guard.js`, `api/discord.js`, `api/log.js`, script đăng ký lệnh, `scripts/migrate-roster.js`, `scripts/revoke-invalid-pins.js`, `supabase_stats.sql`, `supabase_diagnose_names.sql`.
2. **Chạy `supabase_stats.sql`** trong Supabase → SQL Editor của project này (tạo index + hàm `zls_stats` cho lệnh `/qthongke`). Chạy lại nhiều lần vẫn an toàn. Chưa chạy thì bot vẫn đếm bằng cách phân trang (tối đa 10 trang, hiển thị "≥").
3. **Đăng ký lại lệnh bot** (có lệnh mới `/qonline`, `/qten`, và `/qthongke` có tham số `khoang`):
   ```
   DISCORD_APP_ID=.. DISCORD_BOT_TOKEN=.. DISCORD_GUILD_ID=.. node scripts/register-commands.js
   ```
4. **Deploy** lên Vercel (không thêm function mới).
5. **Đồng bộ ghim tên với danh sách lớp mới:**
   ```
   SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_KEY=xxxx node scripts/migrate-roster.js           # xem thử
   SUPABASE_URL=... SUPABASE_SERVICE_KEY=... node scripts/migrate-roster.js --apply                          # chỉ ghi ca chắc chắn
   ```
   Script KHÔNG xóa ghim nào. Ca ❓ mơ hồ (ghim "Bảo" cũ, ghim của Nguyễn Việt Anh đã bị xóa khỏi danh sách, tên không còn hợp lệ) → xử lý bằng `/qfreename` (nhả) hoặc `/qrename` (bắt nhập lại tên).
6. (Khi cần) chạy `supabase_diagnose_names.sql` từng khối để tìm ghim mồ côi / ghim chung chiếm chỗ / dấu sót (chỉ đọc, không sửa dữ liệu).

## Thay đổi chính
- **Danh sách lớp**: bỏ Nguyễn Việt Anh. 2 bạn Bảo phân biệt bằng đuôi ngày (**21/6**, **1/9**; gõ nhiều cách, dính liền cũng được). Gõ "Bảo" trơn → mã `needtag`: chỉ hướng dẫn thêm ngày, KHÔNG ban, KHÔNG ghi `name_rejects`.
  - ⚠️ Phạm Văn Bảo = 21/6 là **giả định tạm**; Bảo còn lại đang là placeholder `{full:'Bảo', tag:'1/9', todo}` → cần họ tên đầy đủ, rồi sửa `guard.js` và chạy lại `migrate-roster.js`.
- Sửa lỗi: "Nguyễn Trọng Nguyên" gõ họ tên đầy đủ không còn bị coi là lặp từ.
- **Lỗ hổng 3c đã vá**: máy mới chỉ ghi log thụ động bị "taken" mà admin dán mã máy mới vào `/qfreename` thì báo "không tìm thấy" → `log.js` nay vẫn `touchDevice` cả máy bị từ chối, `blockersOfDevice` đọc thêm `rename_flags`.
- `releaseOwner` (khi nhả tên) dọn `name_rejects` mọi cách gõ cùng một người.
- **Lệnh mới / đổi**: `/qonline` (ai đang online), `/qten [ten] [tatca]` (xem tên đang bị ai giữ, khớp cả tên có đuôi ngày), `/qthongke [khoang: 1w|1m|1y|all]` (khoảng khác 1w dùng deferred reply + PATCH `@original`), `/qhelp` cập nhật.

## Biến môi trường mới (đều tùy chọn)
| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PRESENCE_WRITE_MS` | 20000 (tối thiểu 5000) | Ghi `devices.last_at` tối đa mỗi N ms mỗi máy (trước đây 10 phút) |
| `ONLINE_WINDOW_MS` | 45000 (tối thiểu 15000) | Coi là "online" nếu `last_at` trong N ms |
| `PIN_AUTOHEAL_DAYS` | **TẮT** | Bật bằng số ngày (VD 60): tự nhả ghim "chết" (tự ghim, quá N ngày, máy im N ngày, chưa từng có log) khi hết chỗ |

## Đánh đổi cần biết
- /online chính xác hơn nhưng tốn thêm **≈ 1 upsert / 20 giây / người đang mở web** (không thêm function Vercel). Tab bị ẩn thì rớt khỏi online sau ~45 giây.
- Tự lành ghim chết để **TẮT** mặc định vì nới quá tay → người khác dễ giành tên của bạn đang vắng.

## Test
```
node tests/v4.test.js .   # và: node tests/extra.js .
```

## Chưa kiểm chứng (chỉ test trên mô phỏng)
Supabase / Discord thật, hàm RPC `zls_stats`, deferred PATCH thật, tên cột trong `supabase_diagnose_names.sql` (suy từ `guard.js`), việc hiển thị message `needtag` ở client (`index.html` / `zls-log.js`), danh tính 2 bạn Bảo.


---
# BỔ SUNG v4.1 — bảng chọn họ tên khi trùng tên

- **Bảng chọn tên (web)**: gõ tên trùng nhiều người (VD "Anh" → 3 bạn, "Linh" → 2 bạn) hoặc "Bảo" → web hiện nút chọn họ tên đầy đủ ("Phạm Văn Bảo · 21/6", "Phạm Văn Bảo · 1/9"). Bấm nút là gửi lại đúng tên đó. Server trả `code: "choose"` (hoặc `needtag`) kèm `options`; không ban, không ghi name_rejects. Ghim chung cũ ("Anh 11a1" đã ghim trước đây) vẫn vào được cho tới khi admin /qfreename hoặc /qrename.
- **2 bạn Phạm Văn Bảo** (trùng hẳn họ tên): id nội bộ `pham van bao #21/6` và `pham van bao #1/9`. Ghim cũ của "Bảo"/"Phạm Văn Bảo" có id `pham van bao` → chạy `node scripts/migrate-roster.js` để xem ca mơ hồ, hỏi từng bạn là ngày nào rồi /qfreename + nhập lại.

- File chép đè thêm: `index.html` (gitdc) / `zls-log.js` (quizgame), `api/status.js`, `api/log.js`, `api/_lib/guard.js`.
- Chọn đời iPhone trên Safari: đã có ở cả 2 web (chỉ iPhone + Safari ≥ 26, hỏi 1 lần, "Bỏ qua" 7 ngày sau hỏi lại). iPad Safari CHƯA có bảng chọn.
