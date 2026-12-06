# Sửa lỗi mất câu hỏi / mất ảnh / tụt số câu (quizgame.html)

## Nguyên nhân (đã tái hiện bằng test trên code cũ)
1. Cả danh sách bộ đề bị ghi đè MỘT LẦN trong IndexedDB. Bản trong bộ nhớ có thể đã bị cắt ảnh / rỗng câu
   (localStorage chỉ ~5MB) → chỉ cần lưu bất cứ thứ gì, kể cả lúc vừa mở trang, là bản đầy đủ bị ghi đè bằng bản mất ảnh.
2. Kết nối IndexedDB được giữ mãi. Điện thoại để nền vài giờ thì trình duyệt tự đóng kết nối → các lần ghi sau lỗi
   âm thầm, trong khi localStorage (bản cắt ảnh) vẫn "mới hơn" → lần mở sau bản mất ảnh thắng.
3. Ghi localStorage kiểu xóa hết rồi ghi lại: hết dung lượng giữa chừng là mất sạch.
4. Bộ đề trùng tên bị ghi đè; hai tab ghi đè lẫn nhau; trình duyệt chưa được xin "lưu trữ bền vững".

## Đã sửa
- Mỗi bộ đề = 1 bản ghi riêng (khóa = id) trong IndexedDB v2; chỉ ghi bộ nào thay đổi.
- Tự mở lại kết nối + thử lại khi lỗi (tăng dần giãn cách), ghi lại khi ẩn tab / quay lại / có mạng; báo người dùng nếu không lưu được.
- localStorage chỉ là bản gương để mở nhanh; không bao giờ được dùng để ghi đè IndexedDB. Nếu bản gương mới hơn nhưng mất ảnh thì ghép chữ mới + ảnh cũ.
- Xin trình duyệt `navigator.storage.persist()`.
- Bộ trùng tên không còn ghi đè (thành "Tên (2)"); nạp lại file giống hệt thì không thêm trùng.
- Đồng bộ nhiều tab bằng BroadcastChannel; thao tác theo id thay vì số thứ tự.
- Nâng cấp tự động từ dữ liệu cũ: chọn bản còn nhiều ảnh hơn, chỉ xóa bản cũ sau khi bản mới đã ghi xong.
- Thêm bản nháp tự lưu khi đang soạn câu hỏi; mở lại sẽ hỏi khôi phục.

## Kiểm tra
tests/storage.test.js (17 kịch bản) + chạy thật bằng Chromium (tạo 3 bộ x 6 ảnh, tải lại, xóa, nháp). Chạy: node tests/storage.test.js quizgame.html
