# Nâng cấp bảng xếp hạng (trực tiếp + kết quả sau trận)

## File đã sửa / thêm
| File | Nội dung |
|---|---|
| `qm-duel.js` | HUD trực tiếp 3 chế độ; podium tối đa 4 bậc + danh sách từ hạng 5; kéo chuột ngang/dọc; không giữ dữ liệu phòng cũ khi đổi phòng |
| `qm-duel.css` | Style 3 chế độ, bảng nhiều cột (sticky Hạng+Tên), làm mờ theo trạng thái, bậc 4, danh sách kết quả; sửa HUD tràn 6px trên điện thoại hẹp (`box-sizing`) |
| `api/duel.js` | Snapshot kết quả thêm `streak`; sức chứa phòng tùy chỉnh mặc định và trần cứng **10000** (có thể HẠ bằng biến môi trường `DUEL_MAX_CAP`); server báo `maxcap` cho client; phòng > 200 người: poll chỉ gửi Top 50 + người xem, kết quả lưu Top 200 |
| `tests/e2e_board.py` (mới) | 189 kiểm tra giao diện: 2/5/10/42/60/100 người, 3 chế độ, cuộn, sticky, kéo chuột, đổi phòng, rời phòng, podium, tìm kiếm… |
| `tests/board_cap.test.js` (mới) | Kiểm tra kẹp sức chứa + `maxcap` |
| `tests/duel.test.js`, `tests/e2e_duel.py` | Thêm D5c (snapshot bất biến); sửa R2 cho khớp podium mới |

## Phòng tới 10000 người
Không cần cấu hình: mặc định `maxcap = 10000` (trần cứng). Muốn **hạ** trần, đặt `DUEL_MAX_CAP` (vd. `50`) trên Vercel → Settings → Environment Variables; giá trị lớn hơn 10000 vẫn bị kẹp 10000. Client tự đọc giới hạn từ server.

Tối ưu cho phòng đông (> 200 người; phòng ≤ 200 giữ nguyên hành vi cũ):
- Đọc danh sách người chơi **phân trang** bằng header `Range` (Supabase cắt ngầm 1000 dòng) — `sgetAll()` trong `api/_lib/duelcore.js`.
- Poll trả `players` = Top 50 + chủ phòng + chính người xem (qua `?pid=`), kèm `players_n` (tổng) và `me_rank` (hạng thật). Danh sách người chơi của phòng đông được cache 2,5 giây/phòng.
- `result` lưu ở DB chỉ Top 200 (mỗi dòng có `n` = tổng số người); người xem ngoài Top 200 được nối thêm đúng 1 dòng của mình (hạng đầy đủ tính 1 lần/phòng, cache).
- Giao diện: không dựng quá 200 dòng DOM trong bảng kết quả; HUD chỉ có ≤ ~52 dòng.

## Giây / câu: 5–10000
Server (`cleanSettings`) và client kẹp 5–10000. Hạn chốt trận tối đa = số câu × (giây + 4) + 90 giây nên trận 100 câu × 10000s không bị đóng nhầm; người chơi được coi là mất kết nối chỉ khi >60s không có tín hiệu (client gửi nhịp tim mỗi 18s nên câu dài không bị tính bỏ cuộc).

## Quyết định thiết kế (cần bạn xác nhận)
1. **Không có 2 ảnh tham khảo trong file upload** → mình giữ nguyên phong cách HUD/podium hiện có, chỉ mở rộng.
2. **Mặc định luôn là Top 5** (phòng ≤5 người trông y như cũ). Lựa chọn của người dùng giữ suốt trận; đổi phòng thì về mặc định.
3. **Người bỏ cuộc/rời phòng không lên podium** (xuống danh sách với nhãn "Bỏ cuộc"). Hệ quả: duel 2 người mà 1 người bỏ cuộc → podium chỉ còn 1 bậc, người kia nằm ở danh sách. Muốn giữ cả 2 trên podium thì sửa hàm `podiumOf()` trong `qm-duel.js`.
4. **Đồng hạng**: luật hiện tại (điểm → thời gian → tên) luôn cho hạng duy nhất, nên không có người bị cắt do đồng hạng. Không đổi luật.
5. Trong game này "Điểm" = số câu đúng, nên cột "Đúng" hiển thị thêm tỷ lệ %.
6. Trạng thái: Đang thi / Đã xong / Chưa làm / Offline / Bỏ cuộc (opacity 1 / .8 / .72 / .65 / .65).
7. Người xem không phải người chơi (vd. OP) → chế độ "Chỉ mình bạn" tự khóa, rơi về Top 5; tab admin vẫn thấy toàn bộ người chơi.

## Chưa làm (code hiện tại không có sẵn tính năng này)
- Kéo thả **Display Order** cho OP + ghi log, và vai trò **Spectator**: codebase chưa có. Official Rank vốn đã do server tính và lưu snapshot, giao diện không có đường nào sửa được.
- Chọn "xem riêng một người" cho OP ngay trong HUD (hiện OP dùng tab admin để xem toàn bộ).

## Kiểm thử
- `node tests/duel.test.js .` → 57 PASS · `node tests/board_cap.test.js .` → 6 PASS (mặc định 10000 · `DUEL_MAX_CAP=50` → 50 · `DUEL_MAX_CAP=99999` → 10000)
- `python3 tests/e2e_board.py` → 189 PASS (cần playwright)
- `node tests/dev-server.js . 8791` rồi `python3 tests/e2e_duel.py` / `e2e_duel2.py` → ALL OK
- Lỗi có sẵn từ bản gốc, không liên quan: `tests/extra.js` E12a/E12b/E18; `storage.test.js`, `pick.test.js` không chạy được.

## Giảm tải phòng rất đông (sức chứa lớn)
- **Giãn nhịp theo sức chứa** (`scaleOf` trong `api/_lib/duelcore.js`): sức chứa ≤200 → ×1 (y như cũ), ≤1000 → ×2, ≤3000 → ×3, lớn hơn → ×5. Server gửi `room.scale`; client nhân hệ số này vào chu kỳ poll (phòng chờ / trong trận / chờ kết quả), nhịp tim trong trận (18s) và nhịp tim phòng chờ của người không phải chủ phòng (20s). Chủ phòng vẫn 20s để phòng không bị coi là "phòng ma".
- Các ngưỡng mất kết nối (`STALE_MS` 60s, `ONLINE_MS` 25s) nhân theo cùng hệ số (`staleMs(room)`, `onlineMs(room)`) nên tỉ lệ nhịp tim : ngưỡng không đổi. Đếm ngược bắt đầu trận dài thêm `1s × scale` ở phòng đông để máy poll chậm vẫn kịp thấy.
- **Tìm người trong phòng đông**: `GET /api/duel?room=ID&find=tên` (≥2 ký tự, không phân biệt hoa thường/dấu) tìm trên TOÀN BỘ người chơi, trả tối đa 20 dòng kèm hạng thật (`found`). Ô tìm trong bảng kết quả tự gọi khi không có trong Top hiển thị.
- `sgetAll()`: nếu server bỏ qua header `Range` và trả lại trang đầu thì dừng (không nhân đôi dữ liệu).
- Chưa làm (cần Supabase thật / migration): xếp hạng ngay trong DB (RPC), đồng bộ bảng hạng giữa các instance, Supabase Realtime.

