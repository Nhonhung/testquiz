// QUIZGAME BOT — chạy trên máy bạn (KHÔNG để trong thư mục api/)
// Chạy: node scripts/register-commands.js
// Cần 3 biến env: DISCORD_APP_ID, DISCORD_BOT_TOKEN, DISCORD_GUILD_ID
const APP_ID = process.env.DISCORD_APP_ID;
const BOT_TOKEN = process.env.DISCORD_BOT_TOKEN;
const GUILD_ID = process.env.DISCORD_GUILD_ID || '';

const commands = [
  { name: 'qhelp',    description: 'Xem hướng dẫn sử dụng bot' },
  { name: 'qwhoami',  description: 'Xem Discord ID của bạn' },
  { name: 'qlog',     description: 'Xem các lượt truy cập gần đây (phân trang 4/trang)' },
  { name: 'qtimkiem', description: 'Tìm kiếm trong log',
    options: [{ name: 'query', description: 'Từ khóa (gõ để xem gợi ý)', type: 3, required: true, autocomplete: true, max_length: 100 }] },
  { name: 'qstatus',  description: 'Trạng thái: ai đang bị ban / chờ nhập lại tên' },
  { name: 'qbans',    description: 'Xem danh sách IP + thiết bị đang bị ban' },
  { name: 'qban',     description: 'Ban một địa chỉ IP',
    options: [
      { name: 'ip',     description: 'Địa chỉ IP', type: 3, required: true },
      { name: 'reason', description: 'Lý do ban',  type: 3, required: false, max_length: 200 },
      { name: 'time',   description: 'VD: 30m, 1h, 3d, 1w, forever (mặc định 1 ngày)', type: 3, required: false }
    ] },
  { name: 'qunban',   description: 'Gỡ ban một địa chỉ IP',
    options: [{ name: 'ip', description: 'Địa chỉ IP', type: 3, required: true }] },
  { name: 'qexport',  description: 'Xuất file log (.txt) — tải trực tiếp trên Discord' },
  { name: 'qrename',  description: 'Bắt người dùng nhập lại tên ở lần vào sau',
    options: [
      { name: 'vid', description: 'Mã thiết bị (8 ký tự đầu cũng được) hoặc tên người dùng', type: 3, required: true, autocomplete: true },
      { name: 'oldname', description: 'Tên cũ hiển thị để dễ nhận biết', type: 3, required: false }
    ] },
  { name: 'qbandevice', description: 'Ban THIẾT BỊ theo mã máy — KHÔNG ban IP (đổi mạng / xóa dữ liệu vẫn bị chặn)',
    options: [
      { name: 'vid', description: 'Mã thiết bị (8 ký tự đầu cũng được) hoặc tên người dùng', type: 3, required: true, autocomplete: true },
      { name: 'reason', description: 'Lý do ban', type: 3, required: false, max_length: 200 },
      { name: 'time', description: 'VD: 30m, 1h, 3d, 1w, forever (mặc định 1 ngày)', type: 3, required: false }
    ] },
  { name: 'qunbandevice', description: 'Gỡ ban một thiết bị',
    options: [{ name: 'vid', description: 'Mã thiết bị (8 ký tự đầu cũng được) hoặc tên', type: 3, required: true, autocomplete: true }] },
  { name: 'qwhitelist', description: 'Thêm vào whitelist (không bị ban, bỏ qua kiểm tra tên). Bỏ trống = xem danh sách',
    options: [
      { name: 'ip', description: 'Địa chỉ IP', type: 3, required: false },
      { name: 'ten', description: 'Tên (bỏ qua kiểm tra danh sách lớp)', type: 3, required: false, max_length: 60 },
      { name: 'vid', description: 'Mã máy (8 ký tự đầu trở lên, bấm copy từ log)', type: 3, required: false },
      { name: 'note', description: 'Ghi chú', type: 3, required: false, max_length: 120 }
    ] },
  { name: 'qunwhitelist', description: 'Gỡ khỏi whitelist (nhập 1, 2 hoặc cả 3)',
    options: [
      { name: 'ip', description: 'Địa chỉ IP', type: 3, required: false },
      { name: 'ten', description: 'Tên', type: 3, required: false, max_length: 60 },
      { name: 'vid', description: 'Mã máy', type: 3, required: false }
    ] },
  { name: 'qfreename', description: 'Nhả tên đang bị 1 thiết bị giữ; thêm "to" để chuyển thẳng sang máy mới',
    options: [
      { name: 'target', description: 'Mã máy (8 ký tự đầu) hoặc tên đang bị giữ — gõ để xem gợi ý', type: 3, required: true, autocomplete: true, max_length: 100 },
      { name: 'to', description: 'Mã máy MỚI nhận tên ngay (8 ký tự đầu trở lên) — bỏ trống = chỉ nhả tên', type: 3, required: false, autocomplete: true, max_length: 100 }
    ] },
  { name: 'qunrename', description: 'Hủy cờ bắt nhập lại tên (nếu lỡ gắn nhầm)',
    options: [
      { name: 'vid', description: 'Mã thiết bị (8 ký tự đầu cũng được)', type: 3, required: true, autocomplete: true }
    ] },
  { name: 'qthongke', description: 'Thống kê lượt truy cập Quizgame (mặc định 7 ngày; chọn 1 tuần / 1 tháng / 1 năm / tất cả)',
    options: [{ name: 'khoang', description: 'Khoảng thời gian (bỏ trống = 1 tuần)', type: 3, required: false,
      choices: [{ name: '1 tuần (7 ngày)', value: '1w' }, { name: '1 tháng (30 ngày)', value: '1m' }, { name: '1 năm (365 ngày)', value: '1y' }, { name: 'Tất cả', value: 'all' }] }] },
  { name: 'qonline', description: 'Xem ai đang mở web NGAY LÚC NÀY (số người + tên + màn đang mở)' },
  { name: 'qten', description: 'Xem mọi ghim tên theo từng người trong danh sách lớp (kể cả ghim mồ côi)',
    options: [
      { name: 'ten', description: 'Chỉ xem một người (VD: Bảo 21/6, Quốc)', type: 3, required: false, max_length: 60, autocomplete: true },
      { name: 'tatca', description: 'true = liệt kê từng người trong lớp', type: 5, required: false }
    ] },
  { name: 'qxoa',     description: 'Xóa toàn bộ nhật ký truy cập',
    options: [{ name: 'confirm', description: 'Chọn Yes để xác nhận xóa', type: 3, required: true,
      choices: [{ name: 'Yes', value: 'yes' }, { name: 'No', value: 'no' }] }] }
];


// /qtrandau <module> — GỘP toàn bộ chức năng thi đấu vào 1 lệnh (tránh spam danh sách lệnh)
const mid = (req) => ({ name: 'match_id', description: 'Mã trận (6 ký tự) — gõ để xem gợi ý', type: 3, required: req !== false, autocomplete: true, max_length: 8 });
commands.push({ name: 'qtrandau', description: 'Quản lý & theo dõi trận thi đấu', options: [
  { type: 1, name: 'status', description: 'Tổng quan hệ thống (bot, API, DB, số trận)' },
  { type: 1, name: 'tran', description: 'Danh sách trận', options: [
    { name: 'trangthai', description: 'Lọc trạng thái', type: 3, required: false, choices: [
      { name: 'Đang chờ', value: 'waiting' }, { name: 'Đang chơi', value: 'playing' }, { name: 'Đã hoàn thành', value: 'done' }, { name: 'Đã hủy', value: 'cancelled' }, { name: 'Hết hạn', value: 'expired' }] },
    { name: 'chedo', description: 'Lọc chế độ', type: 3, required: false, choices: [{ name: 'Duel 1v1', value: 'duel' }, { name: 'Đấu 4 người', value: 'four' }, { name: 'Tùy chỉnh', value: 'custom' }] }] },
  { type: 1, name: 'chitiet', description: 'Chi tiết một trận', options: [mid()] },
  { type: 1, name: 'rank', description: 'Bảng xếp hạng hiện tại (có phân trang)', options: [mid()] },
  { type: 1, name: 'ketqua', description: 'Kết quả trận đã kết thúc', options: [mid()] },
  { type: 1, name: 'log', description: '[OP] Lịch sử sự kiện của trận (bỏ trống = mới nhất toàn hệ thống)', options: [mid(false)] },
  { type: 1, name: 'timkiem', description: '[OP] Tìm trận theo mã trận / chủ phòng / người chơi', options: [{ name: 'keyword', description: 'Từ khóa', type: 3, required: true, max_length: 60 }] },
  { type: 1, name: 'thongke', description: '[OP] Thống kê thi đấu 30 ngày' },
  { type: 1, name: 'huy', description: '[OP] Hủy trận (đang chờ / đang chơi)', options: [mid(), { name: 'reason', description: 'Lý do hủy', type: 3, required: true, max_length: 200 }] },
  { type: 1, name: 'ketthuc', description: '[OP] Kết thúc trận đang chơi (chốt kết quả ở server)', options: [mid()] },
  { type: 1, name: 'xoa', description: '[OP quyền xóa] Xóa MỀM trận đã xong / đã hủy (giữ lịch sử + log)', options: [mid(), { name: 'confirm', description: 'Nhập lại ĐÚNG mã trận để xác nhận', type: 3, required: true, max_length: 8 }, { name: 'reason', description: 'Lý do xóa', type: 3, required: true, max_length: 200 }] },
  { type: 1, name: 'opjoin', description: '[OP] Tham gia trận dạng Spectator (kể cả phòng đầy / đang chơi, không chiếm slot)', options: [mid()] },
  { type: 1, name: 'sync', description: '[OP] Đồng bộ lại Embed trạng thái trận trên Discord', options: [mid()] },
  { type: 1, name: 'broadcast', description: '[OP] Gửi thông báo tới các kênh đã cấu hình (giới hạn 1 lần / 30 giây)', options: [{ name: 'message', description: 'Nội dung', type: 3, required: true, max_length: 500 }] }
] });


// /qthongbao <module> — tạo / xem / dừng / xóa THÔNG BÁO hiện trên web (OP), thay cho việc vào tab Thông báo trên trang Log
const aid = { name: 'id', description: 'Thông báo — gõ để xem gợi ý', type: 4, required: true, autocomplete: true };
commands.push({ name: 'qthongbao', description: '[OP] Thông báo hiện trên web cho người dùng', options: [
  { type: 1, name: 'tao', description: 'Tạo + phát thông báo ngay cho mọi người đang dùng web', options: [
    { name: 'tieude', description: 'Tiêu đề (tối đa 80 ký tự)', type: 3, required: false, max_length: 80 },
    { name: 'noidung', description: 'Nội dung (tối đa 400 ký tự)', type: 3, required: false, max_length: 400 },
    { name: 'kieu', description: 'Kiểu màu', type: 3, required: false, choices: [{ name: 'Thông tin', value: 'info' }, { name: 'Thành công', value: 'success' }, { name: 'Cảnh báo', value: 'warn' }, { name: 'Nguy hiểm', value: 'danger' }, { name: 'Ăn mừng', value: 'party' }, { name: 'Tối', value: 'dark' }] },
    { name: 'icon', description: 'Biểu tượng (emoji)', type: 3, required: false, max_length: 8 },
    { name: 'giay', description: 'Thời gian hiện (giây, 1–120; 0 = không tự tắt)', type: 4, required: false, min_value: 0, max_value: 120 },
    { name: 'hethan_phut', description: 'Tự hết hạn sau bao nhiêu phút (bỏ trống = không hết hạn)', type: 4, required: false, min_value: 1, max_value: 525600 },
    { name: 'lap', description: 'Hiện lại thế nào', type: 3, required: false, choices: [{ name: '1 lần / thiết bị', value: 'once' }, { name: 'Mỗi lần mở trang', value: 'session' }] },
    { name: 'vitri', description: 'Vị trí', type: 3, required: false, choices: [{ name: 'Trên', value: 'top' }, { name: 'Giữa', value: 'center' }, { name: 'Dưới', value: 'bottom' }] },
    { name: 'hieuung', description: 'Hiệu ứng', type: 3, required: false, choices: [{ name: 'Pop', value: 'pop' }, { name: 'Trượt', value: 'slide' }, { name: 'Rơi', value: 'drop' }, { name: 'Zoom', value: 'zoom' }, { name: 'Mờ dần', value: 'fade' }] },
    { name: 'mau', description: 'Màu riêng #rrggbb (tùy chọn)', type: 3, required: false, max_length: 7 },
    { name: 'amthanh', description: 'Phát âm báo (mặc định bật)', type: 5, required: false }] },
  { type: 1, name: 'ds', description: 'Xem thông báo gần đây', options: [{ name: 'chi_dang_phat', description: 'Chỉ hiện thông báo đang phát', type: 5, required: false }] },
  { type: 1, name: 'dung', description: 'Dừng một thông báo ngay (giữ lại trong lịch sử)', options: [aid] },
  { type: 1, name: 'xoa', description: 'Xóa hẳn một thông báo', options: [aid] }
] });

// /qnhac <module> + các lệnh nhanh /qthemnhac · /qchangenhac · /qtatnhac · /quserinfo · /qdondep (OP)
const midMus = { name: 'id', description: 'Chọn bài nhạc trong lịch sử (gõ để xem gợi ý)', type: 4, required: true, autocomplete: true };
commands.push({ name: 'qnhac', description: '[OP] Gắn / đổi / xem lịch sử nhạc phát trên toàn web Quizgame', options: [
  { type: 1, name: 'phat', description: 'Gắn & phát một bài nhạc cho toàn bộ người đang mở web', options: [
    { name: 'url', description: 'Link YouTube, Spotify, SoundCloud hoặc file .mp3/.m4a/.ogg', type: 3, required: true, max_length: 500 },
    { name: 'ten', description: 'Tên bài hát hiển thị (bỏ trống = tự lấy theo link)', type: 3, required: false, max_length: 110 },
    { name: 'loi', description: 'Từ khóa tìm lời nhạc LRCLIB (VD: Tên bài - Ca sĩ)', type: 3, required: false, max_length: 110 }
  ] },
  { type: 1, name: 'doi', description: 'Đổi sang link mới, bài cũ theo id, hoặc sửa tên/lời bài đang phát', options: [
    { name: 'url', description: 'Link bài nhạc mới (tuỳ chọn)', type: 3, required: false, max_length: 500 },
    { name: 'id', description: 'Hoặc chọn lại bài cũ từ lịch sử (có gợi ý)', type: 4, required: false, autocomplete: true },
    { name: 'ten', description: 'Tên hiển thị mới (tuỳ chọn)', type: 3, required: false, max_length: 110 },
    { name: 'loi', description: 'Từ khóa lời nhạc LRCLIB mới (tuỳ chọn)', type: 3, required: false, max_length: 110 }
  ] },
  { type: 1, name: 'phatlai', description: 'Phát lại một bài nhạc từ lịch sử OP', options: [
    midMus,
    { name: 'ten', description: 'Ghi đè tên hiển thị (tuỳ chọn)', type: 3, required: false, max_length: 110 },
    { name: 'loi', description: 'Ghi đè từ khóa lời nhạc (tuỳ chọn)', type: 3, required: false, max_length: 110 }
  ] },
  { type: 1, name: 'lichsu', description: 'Xem 10 bài nhạc OP đã gắn gần nhất' },
  { type: 1, name: 'dung', description: 'Gỡ bài nhạc đang gắn trên web' },
  { type: 1, name: 'xem', description: 'Xem bài nhạc hiện đang được gắn trên web' }
] });

commands.push({ name: 'qthemnhac', description: '[OP] Gắn & phát ngay một bài nhạc lên Dynamic Island toàn Quizgame', options: [
  { name: 'url', description: 'Link YouTube, Spotify, SoundCloud hoặc file .mp3/.m4a/.ogg', type: 3, required: true, max_length: 500 },
  { name: 'ten', description: 'Tên bài hát hiển thị (bỏ trống = tự lấy)', type: 3, required: false, max_length: 110 },
  { name: 'loi', description: 'Từ khóa tìm lời nhạc LRCLIB (tuỳ chọn)', type: 3, required: false, max_length: 110 }
] });

commands.push({ name: 'qchangenhac', description: '[OP] Đổi nhanh bài nhạc đang phát, phát lại từ lịch sử, hoặc sửa tên/lời', options: [
  { name: 'url', description: 'Link bài nhạc mới (bỏ trống nếu chọn id hoặc chỉ sửa tên/lời)', type: 3, required: false, max_length: 500 },
  { name: 'id', description: 'Hoặc chọn ID bài nhạc cũ trong lịch sử (gõ để xem gợi ý)', type: 4, required: false, autocomplete: true },
  { name: 'ten', description: 'Tên hiển thị mới (tuỳ chọn)', type: 3, required: false, max_length: 110 },
  { name: 'loi', description: 'Từ khóa lời nhạc LRCLIB mới (tuỳ chọn)', type: 3, required: false, max_length: 110 }
] });

commands.push({ name: 'qtatnhac', description: '[OP] Tắt / gỡ ngay bài nhạc OP đang phát trên toàn Quizgame' });

commands.push({ name: 'quserinfo', description: '[OP] Xem hồ sơ tổng hợp thiết bị, IP & hoạt động của 1 học sinh', options: [
  { name: 'target', description: 'Tên học sinh hoặc 8 ký tự đầu mã máy (gõ để xem gợi ý)', type: 3, required: true, autocomplete: true, max_length: 100 }
] });

commands.push({ name: 'qdondep', description: '[OP] Dọn dẹp hệ thống: xóa ban hết hạn, đóng thông báo quá hạn, dọn log cũ', options: [
  { name: 'loai', description: 'Chọn mục cần dọn dẹp', type: 3, required: false, choices: [
    { name: 'Xóa các lệnh ban IP / thiết bị đã hết hạn', value: 'expired_bans' },
    { name: 'Đóng các thông báo web đã quá hạn', value: 'expired_ann' },
    { name: 'Dọn nhật ký truy cập cũ hơn 30 ngày', value: 'old_logs_30d' }
  ] }
] });

// /qthietbi <module> — quản lý liên kết 3 thiết bị / 1 tên & mã xác nhận 6 số (OP)
commands.push(require('../api/_lib/link').commandSpec('qthietbi'));

module.exports = { commands };

if (require.main === module) {
  if (!APP_ID || !BOT_TOKEN) {
    console.error('❌ Cần DISCORD_APP_ID và DISCORD_BOT_TOKEN trong env.');
    process.exit(1);
  }
  const url = GUILD_ID
    ? `https://discord.com/api/v10/applications/${APP_ID}/guilds/${GUILD_ID}/commands`
    : `https://discord.com/api/v10/applications/${APP_ID}/commands`;

  (async () => {
    console.log('→ Đang đăng ký', commands.length, 'lệnh lên', GUILD_ID ? 'guild ' + GUILD_ID : 'global scope…');
    const r = await fetch(url, {
      method: 'PUT',
      headers: { Authorization: 'Bot ' + BOT_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands)
    });
    const text = await r.text();
    if (!r.ok) { console.error('❌ Lỗi', r.status, text); process.exit(1); }
    console.log('✅ Xong. Đã đăng ký', commands.length, 'lệnh.');
    console.log('   Trong Discord: Ctrl+R để refresh, rồi gõ / để thấy danh sách.');
  })();
}