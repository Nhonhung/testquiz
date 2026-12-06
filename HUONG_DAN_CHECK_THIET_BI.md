# Quizgame: đồng bộ phần check thiết bị với bản Git (bản vá 3)

## Chép đè (giữ đúng thư mục) rồi commit + push
- `api/_lib/devname.js`: thay bằng bản của Git (nhận diện máy chặt hơn, không đoán đời iPhone/Mac khi dữ liệu không đủ, sửa bảng Samsung, bỏ regex đoán hãng dễ sai)
- `api/log.js`: gộp 2 thay đổi của Git (nhận `device_pick`; máy Apple không nhận `device_model` client tự điền). Giữ nguyên phần riêng của Quizgame (màu, footer, subject mặc định "Quizgame")
- `zls-log.js`: thêm `device_pick` vào log + hộp "Bạn dùng iPhone nào?" (chỉ iPhone Safari >= 26 thuần, hỏi 1 lần, "Bỏ qua" thì 7 ngày sau hỏi lại). Tắt: `var PICK_ENABLED = false;`
- `tests/devname.test.js`, `tests/pick.test.js`: file test, không ảnh hưởng chạy web
- Không đổi: `guard.js`, `status.js`, `discord.js`, `quizgame.html`, SQL. Không cần chạy SQL, không cần biến môi trường mới.

## Đã kiểm (Node + jsdom, UA dựng lại, KHÔNG phải máy thật)
- `node accept.js <thư mục quizgame>`: 13/13
- `node extra.js <thư mục quizgame>`: 40/40 (bản extra.js đã sửa của Git)
- `node tests/devname.test.js <thư mục quizgame>`: 62/62 (trước khi thay: 35/62)
- `cd tests && npm i jsdom && node pick.test.js ../zls-log.js`: 14/14 (hiện/không hiện hộp chọn theo trình duyệt, lưu lựa chọn, Bỏ qua 7 ngày)

## Lưu ý
- Đời iPhone người dùng chọn là dữ liệu TỰ KHAI; log luôn ghi nhãn "(tự chọn)", không ghi đè mã máy thật (FBDV/iPhoneXX,Y).
- Phần thu thập (`getFp`, `collectHints`, `detectDevice`...) trong `zls-log.js` vốn đã giống Git, nên không đổi.
- Chưa thử trên iPhone/Safari 26 thật. Các nhận định về Safari 26 (AFP) chưa xác nhận bằng nguồn gốc webkit.org.
- Vân tay `fp`: giữ `FP_BLOCK` tắt như Git (mặc định).
