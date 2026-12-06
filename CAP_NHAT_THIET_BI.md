# Cập nhật v3.2 — tên máy chính xác, Thông báo của admin, mượt/mát hơn, giọng mèo thật, xác nhận khi thoát lúc tạo/sửa câu hỏi

## Làm theo thứ tự
1. **Supabase → SQL Editor**: chạy `supabase_announcements.sql` (tạo bảng `announcements`; chạy lại vẫn an toàn). Chưa chạy thì tab Thông báo báo "Chưa tạo bảng", phần còn lại vẫn chạy bình thường.
2. **Chép đè** các file trong gói này vào repo (giữ đúng thư mục): `api/` (file mới `announce.js`, `_lib/announce.js`, `_lib/devname.js`, `_lib/devnames.json`, `_lib/devnames.extra.json`; file sửa `log.js`, `logs.js`, `status.js`, `discord.js`), `quizgame.html`, `zls-log.js`, `zls-notice.js`, `zls-perf.js`, `scripts/build-devnames.js`. Push → Vercel tự deploy. Không có biến môi trường mới, không cần đăng ký lại lệnh bot. Số hàm Vercel tăng thêm 1 (`api/announce.js`).
3. **(Khuyên làm) Dựng bảng tên máy Android đầy đủ** — chạy 1 lần trên máy có mạng: `node scripts/build-devnames.js` (tải danh sách thiết bị chính thức của Google Play, ghi đè `api/_lib/devnames.json`, giữ bảng iPhone/iPad), rồi commit + push. Chưa chạy thì Samsung / Pixel / iPhone / iPad vẫn đúng; máy hãng khác hiện "hãng + mã gốc (chưa có tên thương mại trong bảng)". Thêm tay 1 máy: sửa `api/_lib/devnames.extra.json`.

## Tên thiết bị
- **Server** quyết định tên máy (`api/_lib/devname.js`), trang chỉ gửi dữ liệu thô: mã model Android (Client Hints), bản Android/Windows/macOS thật, kiến trúc, số điểm chạm, kích thước màn hình.
- Android: tra mã model → tên thương mại, kèm mã gốc trong ngoặc, ví dụ `Samsung Galaxy S23 Ultra (SM-S918B) · Android 14`. Samsung tra theo họ máy (A54, S24 Ultra, Tab S9…) kể cả khi mã vùng khác nhau.
- iOS: bản iOS **thật** (Safari 26 trở lên bị Apple đóng băng chuỗi UA ở 18_6 nên đọc từ `Version/`). Đời iPhone thu hẹp theo kích thước màn hình + bản iOS; app Facebook/Instagram có đưa mã nội bộ thì ra tên chính xác tuyệt đối. **Safari không cho web biết đời máy** nên có máy chỉ thu hẹp được còn 2–3 đời (ghi rõ "chưa chốt được đời"), không đoán bừa.
- iPad (kể cả bật "xem bản máy tính"), Windows 10/11 (Client Hints), Mac + chip Apple M, Chromebook, Linux.
- Log **cũ** cũng hiển thị tên mới (chỉ đổi cách hiển thị, không sửa dữ liệu đã lưu). Bot Discord (`/log`, xuất file…) dùng cùng cách tra.

## Thông báo (tab 📣 trong Nhật ký, đăng nhập OP)
- Soạn tiêu đề, nội dung, biểu tượng, 6 kiểu màu (hoặc màu riêng), 5 hiệu ứng vào/ra (nảy, trượt, rơi, phóng to, mờ), vị trí trên/giữa/dưới, thời gian hiển thị (mặc định **5 giây**, tùy chỉnh hoặc "không tự tắt"), hết hạn sau bao lâu, âm báo, cho xem 1 lần/thiết bị hoặc mỗi lần mở trang. Có **Xem thử**, lịch sử, dừng ngay, nạp lại để gửi lại, xóa.
- Thẻ nổi **trên cả khung nhập tên và màn bị ban**, không chặn thao tác bên dưới. Hiệu ứng chỉ dùng transform/opacity; máy yếu tự đổi sang hiệu ứng nhẹ. Rê chuột vào thì tạm dừng đếm giờ.
- Thông báo đi kèm trong `/api/status` có sẵn nên **không thêm request**. Máy đang mở trang nhận trong ≤ ~14 giây.
- Nội dung luôn được escape (đã thử chèn `<img onerror>` / `<script>` → không chạy).

## Mượt và mát máy
- `zls-perf.js` (nhúng đầu `<head>`): nhận biết máy yếu (ít nhân CPU/RAM, tiết kiệm dữ liệu, iPhone đời nhỏ, "giảm chuyển động") và tự đo FPS — giật thì tự chuyển **chế độ nhẹ**; tab ẩn thì tạm dừng mọi hoạt ảnh. Ép tay: `localStorage.zls_perf = 'lite' | 'full'`.
- Hỏi trạng thái server mỗi **12 giây ± 15%** (trước 4 giây). Bị ban vẫn kiểm tra 5 giây.
- WebGL (lấy tên GPU) chỉ tạo 1 lần rồi trả lại (trước đây mỗi lần ghi log tạo 1 cái).
- Quizgame: canvas nền giới hạn 30/45/60 khung/giây theo máy, bù theo thời gian nên tốc độ không đổi; máy yếu ít hạt hơn, bỏ nối dây + quầng sáng; độ phân giải nền tối đa 1,5×; bỏ làm mờ nền (`backdrop-filter`) trên thẻ kính vì nền đổi mỗi khung hình.

## Giọng mèo thật (Quizgame)
- Meo / mew / chạm vào mèo / buồn / chirp / gừ gừ đều **tổng hợp ngay trong trang** (WebAudio), không còn lấy mp3 từ myinstants → không phụ thuộc mạng, không bị chặn.
- Mô phỏng: dây thanh + 3 formant trượt "m → ee → ow", cao độ lên nhanh rồi hạ từ từ, rung giọng ~5,5 Hz, thêm hơi thở; mỗi lần lệch cao độ ±8% nên không giống hệt nhau. Gừ gừ có nhịp ~26 lần/giây như mèo thật.
- Muốn đổi giọng: sửa bảng `CAT_VOICES` trong `quizgame.html` (cao độ `f`, formant `F1/F2`, độ to `a`, độ dài `dur`, `vol`). Các âm khác (gầm gừ, chết, hồi sinh, sigma…) giữ nguyên.

## Xác nhận khi thoát lúc tạo / sửa câu hỏi (chỉ Quiz)
- Đang ở màn **Tạo câu hỏi / Chỉnh sửa bộ đề** mà có thay đổi chưa lưu, bấm ←, chuyển màn hình, đóng / tải lại tab (dấu X của trình duyệt) → hiện **thanh "Bạn có chắc muốn thoát không?"** với 2 nút: *Ở lại soạn tiếp* (mặc định, Esc hoặc bấm nền cũng là ở lại) và *Thoát, bỏ thay đổi*.
- Chưa sửa gì (form còn nguyên như lúc mở) thì thoát bình thường, không hỏi. Lưu bộ đề xong coi như sạch.
- Thanh nằm trên mọi lớp khác (kể cả hướng dẫn lần đầu). Đóng tab / tải lại dùng hộp cảnh báo gốc của trình duyệt (trình duyệt không cho tùy biến giao diện hộp này).

---

# Cập nhật v3.1 — sửa whitelist, `/qfreename`, xóa log không còn bắt nhập lại tên

## Làm theo thứ tự
1. **Chép đè code** (giữ đúng thư mục): `api/_lib/guard.js`, `api/logs.js`, `api/discord.js`, `zls-log.js`, `scripts/register-commands.js`, tài liệu này. Push → Vercel tự deploy. **Không cần chạy SQL mới, không có biến môi trường mới.**
2. **Đăng ký lại lệnh bot** (bắt buộc làm 1 lần): `DISCORD_APP_ID=... DISCORD_BOT_TOKEN=... DISCORD_GUILD_ID=... node scripts/register-commands.js`. Bản cũ của file này đặt nhầm tên option `qquery` / `qip` / `qvid` / `qconfirm` nên `/qtimkiem`, `/qunban`, `/qunbandevice`, `/qxoa` không đọc được tham số (báo thiếu từ khóa / IP không hợp lệ…). Nay đã đúng tên; `api/discord.js` cũng nhận cả tên cũ nên lệnh chạy được ngay cả khi chưa đăng ký lại.
3. *(Chỉ khi có người đang bị kẹt vì lỗi xóa log của bản cũ)* — xem mục “Người đang bị kẹt” bên dưới.

## Lỗi đã sửa
**1. IP / mã máy trong whitelist phải nhập tên gì cũng được.**
- Server: kiểm tra whitelist đứng **trước** mọi luật khác. Trước đây luật “tên đã nhả” chạy trước whitelist nên máy whitelist vẫn có thể bị từ chối. Nay whitelist (ip / mã máy / tên) bỏ qua danh sách lớp, trùng tên, “đã nhả”, “đã từ chối”; tên vẫn được ghim vào mã máy (`via='bypass'`).
- Trang: người thuộc whitelist IP / mã máy không còn bị báo “Thiếu 11A1 / Thiếu tên” và ô nhập không còn viền đỏ (chỉ cần ≥ 2 ký tự). Người thường vẫn như cũ.
- Lưu ý: whitelist theo **tên** (`ten`) chỉ có tác dụng ở server; ô nhập trên trang vẫn đòi 11A1 (trang không biết tên nào được miễn trước khi gửi).

**2. `/qfreename` báo “không thấy” dù web báo tên đã bị gắn vào thiết bị.**
Nguyên nhân: hộp báo lỗi trên web và thông báo admin hiện **mã máy MỚI** (máy vừa bị từ chối), còn lệnh chỉ tìm trong bảng **máy đang giữ tên**, mà máy mới chưa giữ tên nào → “không thấy”. Nay:
- Dán **mã máy mới** (đúng như web hướng dẫn) → bot tự tra máy nào đang giữ tên mà máy đó vừa xin → **nhả và chuyển thẳng tên sang máy mới**, xóa dấu “đã bị từ chối”. Nhiều máy cùng chặn thì liệt kê, bạn chạy lại với mã máy cũ + `to:` mã máy mới.
- Gõ **tên** (có dấu hay không, có hay không “11a1”) hoặc **mã máy cũ** vẫn như trước.
- Mã máy cũ do trình duyệt cũ tự sinh (có chữ ngoài a–f) nay cũng tìm được.
- Thông báo admin “🪪 Tên đã có người dùng” nay kèm **mã máy đang giữ tên** và **lệnh `/qfreename` viết sẵn** để bấm copy.
- Thông báo “không thấy” nay nói rõ nên nhập gì (tên / mã máy cũ / `to:`).

**3. Xóa log của 1 người không còn tự bắt họ nhập lại tên.**
Nguyên nhân: `DELETE /api/logs?name=…|vid=…` (nút “🧹 Xóa TẤT CẢ log của người này” trên web) gọi luôn “nhả tên”: xóa ghim, ghi dấu “đã nhả” cho đúng tên đó và bật cờ nhập lại tên → người đó bị hỏi lại tên và **không nhập lại được tên cũ**. Nay xóa log **chỉ xóa nhật ký**; tên, ghim, cờ, ban giữ nguyên. Muốn nhả tên thì dùng `/qfreename` (hành vi lệnh này không đổi).
- Thêm: dấu “đã nhả” chỉ còn chặn khi tên **đã được máy khác giữ** (đã chuyển đi). Nếu không ai giữ tên thì dấu bị gỡ và máy cũ ghim lại được.

## Người đang bị kẹt vì lỗi xóa log của bản cũ
Người đã bị xóa log trước khi cập nhật có thể đang bị hỏi lại tên (cờ nhập lại tên) và có dấu “đã nhả” cho tên cũ.
- Dấu “đã nhả” **tự hết tác dụng** (xem mục 3) — không cần làm gì.
- Cờ nhập lại tên: gỡ bằng `/qunrename` (mã máy hoặc tên), hoặc nút ↩ trong menu log trên web. Sau đó họ vào lại bằng tên cũ, không bị hỏi.
- Muốn xem hàng loạt trước khi gỡ (SQL Editor): `select f.visitor_id, f.visitor_name, f.created_at from public.rename_flags f join public.name_released r on r.vid = f.visitor_id order by f.created_at desc;` — danh sách này gồm cả người bị `/qfreename` nhả có chủ đích, nên **đừng xóa hàng loạt** nếu chưa kiểm tra.

---

# Cập nhật v3 — GHIM TÊN VÀO MÃ THIẾT BỊ, bỏ IP khỏi mọi quyết định tự động (QUIZGAME)

**Lỗi đã sửa:** tên đã nhập trên 1 mạng, đổi sang mạng khác là bị ban. Nguyên nhân: server kiểm tra lại tên cũ ở **mỗi lần ghi log** (và được phép ban), dùng IP để nhận “cùng máy”, còn ban IP / ban theo dấu vân tay còn sót từ bản cũ. Nay: **chỉ mã máy (vid) + tên đã ghim quyết định**; IP chỉ để hiển thị và ban IP do admin chủ động.

## Làm theo thứ tự
1. **Supabase → SQL Editor**: chạy `supabase_migration_pin_device.sql` (chạy lại vẫn an toàn). File thêm cột `blocked_ips.via`, `name_owners.via`, bảng `name_released`, index; đánh dấu ban IP cũ do bản trước tự tạo là `legacy-auto` (không còn hiệu lực). **Câu `select` cuối file in ra các dòng đó để bạn xem trước**; muốn dọn thì bỏ chú thích câu `delete` ngay dưới (hoặc bấm **Dọn** trong menu log trên web).
2. **Vercel → Settings → Environment Variables** (rồi Redeploy):
   - `DEVICE_SECRET` — **nên đặt**, chuỗi ngẫu nhiên dài: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Cookie mã máy được ký bằng khóa này nên không giả được mã máy để vượt whitelist / ban. Chưa đặt thì web vẫn chạy kiểu cũ và Vercel → Logs in cảnh báo `[device]`. **Đặt rồi đừng đổi** (đổi là mọi cookie đã ký mất hiệu lực).
   - `NAME_BYPASS_IPS`, `NAME_BYPASS_VIDS` — danh sách whitelist cứng (IP admin, tiền tố mã máy) **đã bị xóa khỏi `api/bypass.js`** vì file nằm trong repo ai cũng đọc được và biết tiền tố là giả được mã. Đặt lại ở đây (ngăn cách bằng dấu phẩy) hoặc dùng `/qwhitelist`.
   - Tùy chọn: `VIOLATION_DECAY_DAYS` (mặc định `30`: quá số ngày này không vi phạm thì đếm lại từ bậc 1; `0` = tắt), `FP_BLOCK=1` (bật lại cách cũ: máy MỚI trùng dấu vân tay với máy đang bị ban bị chặn cứng — mặc định **tắt** vì vạ lây bạn cùng đời điện thoại), `ALLOW_LEGACY_VID=0` (khi mọi máy đã có mã ký, chỉ nhận mã có chữ ký).
3. **Chép đè code** (giữ đúng thư mục): `api/` (`_lib/guard.js`, `bypass.js`, `log.js`, `status.js`, `bans.js`, `logs.js`, `files.js`, `discord.js`) + `zls-log.js`, `quizgame.html`, `scripts/register-commands.js), `scripts/backfill-names.js`, `supabase_migration_pin_device.sql`, tài liệu này. Push → Vercel tự deploy.
4. **Đăng ký lại lệnh bot** (vẫn **18 lệnh**; `/qfreename` có thêm option `to` và gợi ý tự động): `DISCORD_APP_ID=... DISCORD_BOT_TOKEN=... DISCORD_GUILD_ID=... node scripts/register-commands.js`
5. *(Khuyên làm)* `SUPABASE_URL=... SUPABASE_SERVICE_KEY=... node scripts/backfill-names.js` (xem thử) rồi thêm `--apply`. Script nay **in riêng danh sách máy sẽ bị hỏi lại tên** (tên cũ không có trong danh sách lớp / trùng tên máy khác vào trước) — những máy này chỉ bị bắt nhập lại, **không bị ban**.
6. **Dọn ban IP cũ**: xem mục 1. `/qbans`, `/qstatus` và menu log trên web ghi rõ dòng IP cũ là “không còn hiệu lực”.

## Hành vi mới
- **Ghim tên vào mã máy.** 1 tên ↔ 1 mã máy (trừ khi danh sách lớp có đủ người trùng tên). Đổi mạng / đổi IP không ảnh hưởng. Tên lọt nhờ whitelist (ip / mã máy / tên) **vẫn được ghim** (`via='bypass'`) nên hết whitelist cũng không bị hỏi lại.
- **Ghi log thụ động không bao giờ ban.** Chỉ lúc người dùng **chủ động nhập tên** (kiểm tra tên / nhập lại tên) mới có thể auto-ban theo mã máy. Tên cũ trước khi có luật, tên bị người khác giữ, tên đã nhả → server không ghi log theo tên đó, bật cờ “nhập lại tên” và trả 409; trang tự hỏi lại tên.
- **Ban IP chỉ khi admin chủ động** (`/qban`, web “Ban IP” → `via='admin'`). Embed `/qban` cảnh báo IP wifi / 4G dùng chung nhiều người, nên ưu tiên `/qbandevice`.
- **Dấu vân tay (`fp`) không còn tự chặn.** Máy mới trùng đời với máy đang bị ban → chỉ gửi **cảnh báo** vào kênh admin (1 lần / mã, kèm mã đầy đủ + lệnh ban sẵn). Bảng `devices` được ghi ngay lần vào đầu tiên.
- **Mã máy có chữ ký** (`DEVICE_SECRET`): mã thô do client gửi chỉ được nhận nếu đã có sẵn trong DB (máy cũ), mã lạ → server tự cấp mã mới.
- **Tên đã có người dùng**: hộp nhập tên hiện **mã máy của bạn trong ô bấm-để-copy** + câu “gửi mã này cho admin để chuyển tên”. Admin chạy `/qfreename` (có thể kèm `to:` = mã máy mới).
- **Bậc thang ban có hồi phục** (xem `VIOLATION_DECAY_DAYS`). 7 bậc giữ nguyên.
- **Race ghim tên** (2 máy cùng nhập 1 tên): ghi xong đọc lại, máy thua bị hoàn tác và báo “đã có người dùng”.
- `status` lỗi DB vẫn “fail-open” (không chặn nhầm) nhưng nay ghi rõ lý do vào Vercel → Logs (`[status]`, `[ban]`).
- **Nhật ký file bộ đề** (`files.js`): tên người tạo lấy từ bảng ghim tên theo mã máy đã xác thực (không tin tên client gửi); máy chưa ghim tên thì không ghi.

## `/qfreename` — viết lại
- Tìm **không phân biệt dấu / hoa thường**: `quoc` ra “Quốc 11a1”, `Nguyễn Văn Huy` ra “huy 11a1”; đoán theo mã máy trước, không ra mới thử tên (tên toàn chữ a–f như “Dede” không bị nhầm thành mã).
- **Chỉ chạy khi đúng 1 kết quả.** Nhiều kết quả → liệt kê (mã đầy đủ trong ô code, kèm người trong danh sách lớp) và bạn chạy lại bằng mã máy.
- Khi nhả: ghi **dấu “đã nhả”** (máy cũ không ghim lại được đúng tên đó, không bị ban), bật cờ nhập lại tên cho máy cũ, **xóa `name_rejects`** của tên để người đổi máy nhập lại không dính “đã bị từ chối”, không đụng tới ban.
- `to:<mã máy mới>` chuyển **thẳng** tên sang máy mới (không có khoảng hở cho người khác chiếm).
- Gõ vào ô `target` / `to` sẽ có gợi ý “Tên · 8 ký tự đầu mã”.
- Bot **trả lời trước**, webhook admin chạy nền (không còn “Ứng dụng không phản hồi”); lệnh chậm thì trả “đang xử lý” rồi cập nhật tin gốc.
- `/qxoa` xóa toàn bộ log nhưng **không** nhả tên (xóa log ≠ đổi máy). Xóa log theo máy / theo tên trên web (`DELETE /api/logs?vid|name`) thì có nhả tên và ghi dấu “đã nhả”.
- `/qrename`, `/qunrename`, `/qbandevice`, `/qunbandevice`: tìm tên không dấu; khớp nhiều máy thì liệt kê, không làm bừa.

## Chưa làm
- **Mã khôi phục** (`XXXX-XXXX` tự chuyển tên sang máy mới, mục D của yêu cầu): chưa làm. Thay thế hiện tại: gửi mã máy cho admin → `/qfreename` `to:`.

---

# Các cập nhật trước (đã chỉnh cho khớp code mới)

## Cập nhật v1–v2: kiểm tra tên + mã thiết bị bền + ban thiết bị + whitelist + webhook + JSON riêng (QUIZGAME)

## Làm theo thứ tự
1. **Supabase → SQL Editor**: chạy lại `supabase_device.sql` (an toàn khi chạy lại; thêm bảng mới `whitelist` bên cạnh `devices`, `blocked_devices`, `name_owners`, `name_rejects`).
2. Chép đè các file trong gói này vào repo (giữ đúng thư mục). Có thêm `qm-format.js` (thư viện định dạng JSON) — **phải nằm cùng chỗ với trang HTML**. Push → Vercel tự deploy.
3. Đăng ký lại lệnh bot (có lệnh mới `/qwhitelist`, `/qunwhitelist`): `DISCORD_APP_ID=... DISCORD_BOT_TOKEN=... DISCORD_GUILD_ID=... node scripts/register-commands.js`
4. **Kiểm tra biến môi trường Vercel**: `DISCORD_ADMIN_WEBHOOK` (thông báo ban / rename / whitelist) và `DISCORD_LOG_WEBHOOK` (log truy cập). Thiếu biến nào thì kênh đó không bao giờ có tin — Vercel → Logs sẽ in dòng `[webhook] thiếu biến môi trường …`.
5. Thay các file JSON đang public bằng bản đã niêm phong (mục “JSON riêng”).

## Ban thiết bị CHỈ theo mã máy (không ban IP)
- `/qbandevice`, `/qunbandevice`, nút “Ban máy” trên web và **ban tự động khi chủ động nhập tên sai** đều chỉ khóa **mã máy**; đổi mạng không né được. Dấu vân tay phần cứng chỉ để **cảnh báo** “nghi né ban” (không tự chặn). Người khác dùng chung IP / wifi **không bị vạ lây**.
- `/qunbandevice` chỉ gỡ thiết bị. Ban IP là việc riêng của admin: `/qban`, `/qunban`. Dòng ban IP cũ do bản trước tự tạo **không còn hiệu lực** (dọn bằng migration / nút “Dọn”).
- Hộp “Ban IP” trên web vẫn có ô **Ban luôn thiết bị** — là lựa chọn của admin, không tự động.

## Whitelist (không bị ban khi bật lại mạng / đổi máy)
`/qwhitelist [ip] [ten] [vid] [note]` — nhập **1, 2 hoặc cả 3**. Không nhập gì = xem danh sách.
| Nhập | Tác dụng |
|---|---|
| `ip` | IP không bao giờ bị ban + bỏ qua kiểm tra tên. Tự gỡ ban IP đang có |
| `vid` (≥ 8 ký tự đầu mã máy) | Mã máy không bao giờ bị ban + bỏ qua kiểm tra tên. Tự gỡ ban thiết bị + cờ đổi tên. Bot đổi thành mã đầy đủ nếu tìm thấy trong log (trùng nhiều máy thì từ chối, liệt kê để chọn) |
| `ten` | Tên đó được bỏ qua kiểm tra danh sách lớp / trùng tên (không phân biệt hoa thường, dấu cách) |
`/qunwhitelist [ip] [ten] [vid]` gỡ lại. Whitelist lưu trong bảng `whitelist` (bot sửa được) và **gộp** với biến môi trường `NAME_BYPASS_IPS/VIDS` (v3: danh sách cứng trong `api/bypass.js` đã xóa khỏi repo; biến môi trường Vercel bot không sửa được nên mục nào nằm trong đó phải sửa bằng tay). IP / máy đang whitelist thì `/qban`, `/qbandevice` từ chối.

## Mã máy bấm-để-copy
Mọi nơi bot hiện mã máy đều hiện **mã đầy đủ trong ô code** (giống ô IP): `/qlog`, `/qtimkiem` có field “🔑 Mã máy”, cùng `/qbans`, `/qstatus`, `/qrename`, `/qwhitelist`… và các thông báo webhook. Bấm vào để copy rồi dán vào lệnh.

## Webhook không còn rơi tin
Nguyên nhân cũ: gửi webhook xong là trả lời ngay, Vercel đóng function trước khi tin kịp đi; ngoài ra Discord từ chối cả tin nếu có ô rỗng, và báo 429 khi gửi dồn. Nay: tin được **đợi gửi xong** rồi mới trả lời (bot đợi tối đa 2 giây vì Discord đòi phản hồi < 3 giây), tự **gửi lại khi 429 / lỗi mạng**, tự làm sạch ô rỗng / quá dài, và dùng `waitUntil` của Vercel nếu có. Thêm thông báo “✅ Đã nhập lại tên”. Lỗi gửi (nếu còn) ghi vào Vercel → Logs với tiền tố `[webhook]`.

## JSON riêng cho Quizgame mới
- File bộ đề được **niêm phong** (AES-256-GCM, `qm-format.js`): bên ngoài chỉ là `{ "format":"quizgame-nextgen", "iv":…, "data":… }`, web cũ (nuydthw.github.io/quizgame-zls) đọc ra 0 câu hỏi. Quizgame mới tự mở khi nhập; **file xuất ra từ Quizgame mới (Tải JSON, admin tải file đã tạo) cũng tự được niêm phong**. File mẫu “bo-de-mau.json” để tự soạn tay vẫn là JSON thường.
- Hai cờ ở đầu `<script>` trong `quizgame.html`: `QM_SEAL_EXPORT` (xuất ra niêm phong, mặc định `true`) và `QM_ACCEPT_PLAIN_JSON` (mặc định `true` = vẫn nhận JSON thường; đặt `false` = **chỉ nhận file niêm phong**).
- Chuyển file: `node scripts/convert-json.js <file.json | thư mục> [thư mục xuất]` (kiểm tra mở ngược ra phải giống hệt gốc). Gói này đã kèm 4 file chuyển sẵn trong thư mục `JSON-niem-phong/`.
- ⚠️ Khóa nằm trong mã nguồn web nên đây là **rào cản chống dùng nhầm / sao chép thông thường**, không phải bảo mật tuyệt đối: người biết đọc code vẫn mở được. Và **file JSON thường đã đăng trước đây vẫn dùng được trên web cũ** cho tới khi bạn thay bằng bản niêm phong và xóa bản cũ (kể cả trong lịch sử Git nếu cần).

## Hiệu ứng chuột mới "🌿 Bình thường" (mặc định) — chỉ quizgame
- Con trỏ **gốc của hệ thống** + một quầng sáng mờ đi theo chuột, bấm có gợn nhỏ. Rất nhẹ: chỉ 1 phần tử, chuột đứng yên là dừng hẳn (0% CPU), mờ đi sau 1,6 giây, **tự ẩn khi rê lên ô nhập chữ** (nên soạn câu hỏi không lag), tắt trên máy cảm ứng và khi bật “giảm chuyển động”.
- **Mặc định cho người chưa từng chọn** (trước đây mặc định là ✨ Cũ, nặng). Ai đã chọn kiểu khác từ trước vẫn giữ nguyên lựa chọn của họ.
- 4 kiểu: 🌿 Bình thường · ✨ Cũ · ⚡ Nhẹ (mới) · 🖱️ Hệ thống (không hiệu ứng). Chọn ở: bước **Hướng dẫn** “Chọn con trỏ & hiệu ứng chuột” và mục **Hướng dẫn đầy đủ → Nền & con trỏ**; **⚙️ cạnh tên mèo → Con trỏ chuột**; và hàng chọn nhanh mới ngay đầu màn **Tạo câu hỏi**.

## Luật nhập tên (luật không đổi; v3 chỉ đổi cách ghim — theo mã máy, không theo IP)
Phải có đúng 1 `11a1` + mọi từ còn lại cùng thuộc MỘT người trong danh sách lớp; sai (lúc chủ động nhập tên) → ban tự động (chỉ thiết bị) theo bậc 1 phút → 1 giờ → 1 ngày → 1 tuần → 1 tháng → 1 năm → vĩnh viễn; tên đã bị từ chối không nhập lại được (trừ khi nay đã đúng); mỗi tên chỉ 1 thiết bị trừ khi lớp thật sự có nhiều người trùng tên.

## Bảng lệnh bot
| Lệnh | Việc |
|---|---|
| `/qbandevice vid [reason] [time]` | Ban THIẾT BỊ (chỉ mã máy) — `vid` = 8 ký tự đầu hoặc tên |
| `/qunbandevice vid` | Gỡ ban thiết bị |
| `/qwhitelist [ip] [ten] [vid] [note]` | Thêm whitelist (bỏ trống = xem danh sách) |
| `/qunwhitelist [ip] [ten] [vid]` | Gỡ whitelist |
| `/qfreename target [to]` | Nhả tên đang bị 1 thiết bị giữ; thêm `to` = chuyển thẳng sang máy mới |
