// devname.test.js — kiểm tra api/_lib/devname.js. Chạy: node devname.test.js [thư mục repo]   (mặc định: thư mục chứa file này)
// LƯU Ý TRUNG THỰC:
//  • UA ở đây được DỰNG LẠI theo định dạng đã biết của từng trình duyệt/app, KHÔNG phải bản ghi từ máy thật. Máy thật (nhất là iOS 26) chưa kiểm chứng.
//  • Test chạy trên bản sao devname.js + bảng devnames.json GIẢ (fixture, chỉ vài dòng) để kết quả không phụ thuộc bảng thật của repo.
//    Fixture chỉ kiểm tra "cơ chế tra bảng", không khẳng định tên thương mại thật.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const repo = path.resolve(process.argv[2] || __dirname);
const src = path.join(repo, 'api', '_lib', 'devname.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'devname-test-'));
fs.copyFileSync(src, path.join(tmp, 'devname.js'));
fs.writeFileSync(path.join(tmp, 'devnames.json'), JSON.stringify({
  a: { 'iPhone16,1': 'iPhone 15 Pro', 'iPhone12,1': 'iPhone 11', 'iPhone14,5': 'iPhone 13', 'iPad13,4': 'iPad Pro 11" (đời 3)' },
  m: { 'sm-s918b': 'Samsung Galaxy S23 Ultra', 'sm-a546b': 'Samsung Galaxy A54 5G' }
}));
fs.writeFileSync(path.join(tmp, 'devnames.extra.json'), '{}');
const D = require(path.join(tmp, 'devname.js'));

let pass = 0, fail = 0; const bad = [];
function t(name, input, check, why) {
  let r; try { r = D.resolve(input); } catch (e) { r = { label: 'LỖI ' + e.message, exact: null }; }
  const res = check(r);
  if (res === true) pass++; else { fail++; bad.push(name + '\n    nhãn: ' + r.label + '\n    exact: ' + r.exact + (typeof res === 'string' ? '\n    ' + res : '') + '\n    LÝ DO mong đợi: ' + why); }
}
const has = (...s) => r => s.every(x => r.label.indexOf(x) >= 0) || 'thiếu: ' + s.join(' | ');
const not = (...s) => r => s.every(x => r.label.indexOf(x) < 0) || 'không được chứa: ' + s.join(' | ');
const all = (...f) => r => { for (const g of f) { const x = g(r); if (x !== true) return x; } return true; };
const notExact = r => r.exact === false || 'exact phải = false';

/* ───────── UA (dựng theo định dạng) ───────── */
const SAF = (os, v) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v} Mobile/15E148 Safari/604.1`;
const CRIOS = os => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.153 Mobile/15E148 Safari/604.1`;
const FXIOS = os => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15`;
const FB = (os, dv, sv) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/460.0.0.45.108;FBBV/1;${dv ? 'FBDV/' + dv + ';' : ''}FBMD/iPhone;FBSN/iOS;${sv ? 'FBSV/' + sv + ';' : ''}FBSS/3;FBID/phone;FBLC/vi_VN;FBOP/5]`;
const INAPP = (os, tag) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 ${tag}`;
const IPAD = os => `Mozilla/5.0 (iPad; CPU OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1`;
const MACUA = v => `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v} Safari/605.1.15`;
const ACHR = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

/* ───────── iPhone: Safari ───────── */
t('iPhone Safari 15, 375x667 (nhiều máy trùng)', { ua: SAF('15_7', '15.6.1'), screen: '375x667@2' }, all(has('chưa chốt được đời'), notExact), 'màn 375×667 là của 6/6s/7/8/SE; iOS 15 vẫn còn 6s/7/SE2016… → >1 ứng viên');
t('iPhone Safari 17, 393x852 → 15/15 Pro (không chọn bừa)', { ua: SAF('17_5', '17.5'), screen: '393x852@3' }, all(has('chưa chốt được đời', '15'), notExact), '15 và 15 Pro cùng 393×852 và cùng chạy iOS 17');
t('iPhone Safari 16, 393x852 chỉ 14 Pro → ghi "suy từ màn hình", không exact', { ua: SAF('16_6', '16.6'), screen: '393x852@3' }, all(has('14 Pro', 'suy từ màn hình'), notExact), 'chỉ còn 1 ứng viên theo bảng nhưng đó là SUY LUẬN (Private Browsing 17+/Phóng to màn hình có thể làm sai) → không được đánh dấu chắc chắn');
t('iPhone Safari 18, 390x844 (12…16e)', { ua: SAF('18_3', '18.3'), screen: '390x844@3' }, all(has('chưa chốt được đời'), notExact), 'iOS 18 chạy được 12/12 Pro/13/13 Pro/14/16e trên cùng màn 390×844');
t('iPhone Safari 18, 414x896@2 → XR/11 (không chọn 1)', { ua: SAF('18_3', '18.3'), screen: '414x896@2' }, all(has('XR / 11', 'chưa chốt được đời'), notExact), 'XR (iOS ≤18) và 11 cùng màn');
t('iPhone Safari 26 → ẩn đời máy, KHÔNG đoán', { ua: SAF('18_6', '26.0'), screen: '393x852@3' }, all(has('Safari 26 ẩn đời máy'), not('15 Pro', '16', '14 Pro'), notExact), 'Safari 26: số đo màn hình có thể bị chuẩn hóa/chưa xác nhận → không suy đời');
t('iPhone Safari 26 + người dùng tự chọn 11 → ghi rõ tự chọn', { ua: SAF('18_6', '26.0'), screen: '393x852@3', pick: 'iPhone 11' }, all(has('iPhone 11', '(người dùng tự chọn)'), notExact, r => r.model === 'iPhone 11 (tự chọn)' || 'model phải gắn "(tự chọn)"'), 'dữ liệu tự khai, không phải kiểm chứng');
t('Safari 26 + pick rác → bỏ qua', { ua: SAF('18_6', '26.0'), pick: 'iPhone 99 Ultra' }, all(has('ẩn đời máy'), not('99')), 'pick không nằm trong PICKS → không dùng');
t('Safari 26 + pick kiểu mã máy thật → không chấp nhận', { ua: SAF('18_6', '26.0'), pick: 'iPhone16,1' }, all(has('ẩn đời máy'), not('16,1')), 'pick không được giả mạo mã máy thật');
t('Safari 25 (thật) KHÔNG dùng pick', { ua: SAF('18_3', '18.3'), screen: '414x896@2', pick: 'iPhone 11' }, all(has('XR / 11'), not('tự chọn')), 'pick chỉ áp dụng khi Safari ≥ 26');
t('Safari 26 iPhone Air + pick', { ua: SAF('18_6', '26.1'), pick: 'iPhone Air' }, has('iPhone Air', '(người dùng tự chọn)'), 'Air nằm trong PICKS');
const IPADSAF = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
t('iPad Safari 26 + người dùng tự chọn iPad Air 11" (M2) → ghi rõ tự chọn, Máy tính bảng', { ua: IPADSAF, touch: 5, pick: 'iPad Air 11" (M2)' }, has('iPad Air 11" (M2)', '(người dùng tự chọn)', 'iPadOS'), 'IPAD_PICKS');
t('iPad Safari 26 + pick rác / pick iPhone → bỏ qua', { ua: IPADSAF, touch: 5, pick: 'iPhone 11' }, all(has('ẩn đời máy'), not('tự chọn')), 'iPad không nhận pick iPhone');
t('iPhone Safari 26 + pick iPad → bỏ qua', { ua: SAF('18_6', '26.0'), pick: 'iPad Pro 13" (M4)' }, all(has('ẩn đời máy'), not('tự chọn')), 'iPhone không nhận pick iPad');

/* ───────── Chrome / Firefox iOS ───────── */
t('Chrome iOS 17 thật (OS 17_5), 393x852', { ua: CRIOS('17_5'), screen: '393x852@3' }, all(has('chưa chốt được đời'), notExact, not('(iOS 26+')), 'UA có OS 17_5 thật; 15 và 15 Pro trùng màn');
t('Chrome iOS UA đóng băng 18_6, 402x874', { ua: CRIOS('18_6'), screen: '402x874@3' }, all(has('chưa chốt được đời', 'chỉ tham khảo'), notExact), 'OS 18_6 có thể là iOS 26 (UA đóng băng); chưa xác nhận Chrome iOS có bị chuẩn hóa màn hình không → cảnh báo');
t('Chrome iOS đóng băng, 420x912 (chỉ iPhone Air) → không exact', { ua: CRIOS('18_6'), screen: '420x912@3' }, all(has('chỉ tham khảo'), notExact), 'một ứng viên duy nhất nhưng UA đóng băng → vẫn phải kèm cảnh báo');
t('Firefox iOS UA 18_6, 414x896@2', { ua: FXIOS('18_6'), screen: '414x896@2' }, all(has('chỉ tham khảo'), notExact), 'như Chrome iOS');
t('Chrome iOS OS 26_0 ghi thẳng, 414x896@2 (chỉ iPhone 11 theo bảng)', { ua: CRIOS('26_0'), screen: '414x896@2' }, all(has('chỉ tham khảo'), notExact), 'iOS 26 → kể cả chỉ còn 1 ứng viên cũng không được ghi chắc');

/* ───────── App trong iOS ───────── */
t('Facebook iOS có FBDV iPhone16,1', { ua: FB('17_5', 'iPhone16,1', '17.5'), screen: '393x852@3' }, all(has('iPhone 15 Pro', 'iOS 17.5'), r => r.exact === true || 'exact phải true'), 'FBDV = mã máy thật do app đưa');
t('Facebook iOS FBDV mã lạ (không có trong bảng) → chỉ mã, không đoán tên', { ua: FB('17_5', 'iPhone99,9', '17.5') }, all(has('iPhone99,9'), not('iPhone 1'), notExact), 'mã không có trong bảng → không đoán tên thương mại');
t('Facebook iOS KHÔNG có FBDV, 393x852', { ua: FB('17_5', '', '17.5'), screen: '393x852@3' }, all(has('chưa chốt được đời'), notExact), 'không có FBDV → như Safari: suy từ màn hình');
t('Facebook iOS FBSV 26.0 không FBDV: dùng FBSV làm iOS thật', { ua: FB('18_6', '', '26.0'), screen: '393x852@3' }, all(has('iOS 26.0'), notExact, has('chỉ tham khảo')), 'FBSV cho iOS thật = 26 → màn hình có thể bị chuẩn hóa → cảnh báo');
t('Instagram iOS: UA có mã máy thật "(iPhone14,5; iOS …)"', { ua: INAPP('17_5', 'Instagram 330.0.0.32.120 (iPhone14,5; iOS 17_5; vi_VN; vi; scale=3.00; 1170x2532; 123) '), screen: '390x844@3' }, all(has('iPhone 13', 'iOS 17.5'), r => r.exact === true || 'exact true'), 'UA Instagram ghi mã phần cứng thật trong ngoặc; parser lấy theo mẫu iPhoneNN,N (người dùng vẫn có thể giả UA — mọi trường client đều tự khai)');
t('Zalo iOS (Version/26, không FBDV) → ẩn đời máy', { ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1 Zalo/24.1', screen: '393x852@3' }, all(has('ẩn đời máy'), not('15 Pro', '16'), notExact), 'trước đây trình duyệt trong app bị loại khỏi nhánh "ẩn" nên vẫn đoán theo màn hình');
t('Messenger iOS không FBDV, iOS 17', { ua: FB('17_5', '', '17.5').replace('FBIOS', 'FBIOS;FBAN/MessengerForiOS'), screen: '428x926@3' }, all(has('chưa chốt được đời'), notExact), '12 Pro Max/13 Pro Max/14 Plus đều chạy iOS 17');
t('iPod touch (UA iPod) → không gọi là iPhone', { ua: 'Mozilla/5.0 (iPod touch; CPU iPhone OS 15_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1', screen: '320x568@2' }, all(has('iPod touch'), not('iPhone 5s', 'SE')), 'iPod touch 7 cùng màn 320×568 với SE (2016)');

/* ───────── iPad ───────── */
t('iPad UA iPad, 820x1180', { ua: IPAD('17_5'), screen: '820x1180@2' }, all(has('chưa phân biệt đời'), notExact), 'nhiều đời iPad cùng 820×1180');
t('iPad UA Mac (xem bản máy tính) touch=5', { ua: MACUA('17.5'), screen: '820x1180@2', touch: 5 }, all(has('chưa phân biệt đời', 'chế độ xem máy tính'), not('Mac (')), 'Mac thật có maxTouchPoints=0; 5 = iPadOS');
t('Mac Safari touch=0 KHÔNG bị coi là iPad', { ua: MACUA('17.5'), touch: 0 }, not('iPad'), 'Mac thật');
t('iPad Safari 26 → ẩn đời máy', { ua: IPAD('18_6').replace('Version/17.5', 'Version/26.0'), screen: '820x1180@2' }, all(has('iPad (Safari 26 ẩn đời máy)'), not('820')), 'không đoán');
t('iPad Mac-UA Safari 26 → ẩn đời máy', { ua: MACUA('26.0'), touch: 5, screen: '820x1180@2' }, all(has('iPad', 'ẩn đời máy'), notExact), 'như trên');
t('iPad Chrome UA đóng băng 18_6', { ua: 'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.153 Mobile/15E148 Safari/604.1', screen: '820x1180@2' }, all(has('chưa phân biệt đời', 'chỉ tham khảo'), notExact), 'chưa xác nhận Chrome iPad có bị chuẩn hóa');
t('FBDV iPad13,4', { ua: FB('17_5', 'iPad13,4', '17.5').replace('iPhone;', 'iPad;') }, has('iPad Pro 11'), 'mã máy thật');

/* ───────── Android ───────── */
t('Chrome Android + Client Hints (SM-S918B)', { ua: ACHR, model: 'SM-S918B', platVer: '14.0.0', chPlat: 'Android' }, all(has('Samsung Galaxy S23 Ultra', 'Android 14'), r => r.exact === true || 'exact true'), 'model thật từ CH, có trong bảng');
t('Chrome Android KHÔNG có CH (UA rút gọn K)', { ua: ACHR }, all(has('trình duyệt này không cho biết model'), notExact), 'UA chỉ có "K"');
t('Samsung Internet (model trong UA)', { ua: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36' }, has('Samsung Galaxy S23 Ultra', 'Android 14'), 'UA Samsung Internet vẫn có model thật');
t('Firefox Android → không có model', { ua: 'Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0' }, all(has('Firefox không cho biết model'), notExact), 'Firefox ẩn model');
t('Samsung họ máy (SM-A546E chưa có trong bảng)', { ua: ACHR, model: 'SM-A546E', platVer: '14.0.0', chPlat: 'Android' }, has('Galaxy A54 5G'), 'cùng họ A546, khác hậu tố vùng');
t('Samsung Tab S9 FE+ (SM-X616B) — đã sửa lỗi bảng', { ua: ACHR, model: 'SM-X616B', platVer: '14.0.0', chPlat: 'Android' }, all(has('Tab S9 FE+ 5G'), not('Tab S9 FE 5G')), 'nguồn SamMobile/GSMArena: X616B = S9 FE+ 5G (trước đây ghi nhầm S9 FE 5G)');
t('Samsung Tab S9 FE (SM-X510)', { ua: ACHR, model: 'SM-X510', platVer: '14.0.0', chPlat: 'Android' }, all(has('Tab S9 FE'), not('S6 Lite', 'FE+')), 'X510 = S9 FE Wi-Fi (trước đây ghi nhầm S6 Lite 2022)');
t('Samsung SM-T875 (bỏ khỏi bảng vì chưa xác minh) → chỉ mã', { ua: ACHR, model: 'SM-T875', platVer: '13.0.0', chPlat: 'Android' }, all(has('SM-T875', 'chưa có tên thương mại'), not('5G')), 'không đoán');
t('Mã Xiaomi lạ 23049PCD8G → chỉ mã, KHÔNG gán hãng', { ua: ACHR, model: '23049PCD8G', platVer: '14.0.0', chPlat: 'Android' }, all(has('23049PCD8G', 'chưa có tên thương mại'), not('Xiaomi', 'Redmi', 'POCO'), notExact), 'regex số kiểu Xiaomi đã bỏ vì có thể trùng hãng khác');
t('Mã CPH lạ → "OPPO / OnePlus", không chọn một', { ua: ACHR, model: 'CPH2447', platVer: '14.0.0', chPlat: 'Android' }, all(has('OPPO / OnePlus', 'CPH2447', 'chưa có tên thương mại'), notExact), 'một số OnePlus dùng mã CPH');
t('Mã Honor/Huawei kiểu STK-LX1 → chỉ mã', { ua: ACHR, model: 'STK-LX1', platVer: '10.0.0', chPlat: 'Android' }, all(has('STK-LX1'), not('HUAWEI', 'HONOR')), 'Honor 9X và Huawei Y9 Prime cùng mã');
t('vivo ghi sẵn hãng trong model ("vivo 1906") → giữ hãng', { ua: ACHR, model: 'vivo 1906', platVer: '9.0.0', chPlat: 'Android' }, all(has('vivo', '1906'), notExact), 'hãng nằm trong chuỗi model gốc');
t('realme RMX3501 chưa có trong bảng', { ua: ACHR, model: 'RMX3501', platVer: '13.0.0', chPlat: 'Android' }, all(has('realme', 'RMX3501', 'chưa có tên thương mại'), notExact), 'tiền tố RMX chỉ của realme');
t('Pixel 8 Pro (CH đưa sẵn tên)', { ua: ACHR, model: 'Pixel 8 Pro', platVer: '14.0.0', chPlat: 'Android' }, has('Google Pixel 8 Pro'), 'Chrome trên Pixel trả tên thương mại');
t('Android tablet (không có "Mobile")', { ua: 'Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36' }, r => r.device === 'Máy tính bảng' || 'device phải là Máy tính bảng', 'UA tablet Android không có "Mobile"');
t('Android bật xem bản máy tính (UA Linux) + CH Android', { ua: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', model: 'SM-S918B', platVer: '14.0.0', chPlat: 'Android' }, has('Samsung Galaxy S23 Ultra'), 'CH platform=Android → vẫn là Android');

/* ───────── Windows / Mac / Linux / ChromeOS ───────── */
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
t('Windows Chrome CH platformVersion 15 → Windows 11', { ua: WIN, platVer: '15.0.0' }, has('Windows 11'), 'platformVersion ≥ 13 = Windows 11');
t('Windows Chrome CH platformVersion 10 → Windows 10', { ua: WIN, platVer: '10.0.0' }, all(has('Windows 10'), not('Windows 11')), 'platformVersion 1–12 = Windows 10');
t('Windows Firefox (không CH) → "Windows 10/11", không khẳng định', { ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0' }, all(has('Windows 10/11'), notExact), 'UA luôn ghi NT 10.0 cho cả 10 lẫn 11');
t('Windows Safari/Edge cũ không CH', { ua: WIN.replace('Chrome/126.0.0.0 Safari/537.36', 'Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0') }, has('Windows 10/11'), 'không có CH → không chọn 10 hay 11');
t('Windows ARM (CH arm)', { ua: WIN, platVer: '15.0.0', arch: 'arm' }, has('Windows 11', 'ARM'), 'CH architecture=arm');
t('Mac Intel Chrome (GPU Intel)', { ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', gpu: 'ANGLE (Intel Inc., Intel(R) Iris(TM) Plus Graphics, OpenGL 4.1)', platVer: '13.4.0', arch: 'x86' }, all(has('Mac (Intel)', 'macOS 13')), 'GPU Intel chỉ có trên Mac Intel');
t('Mac Apple Silicon Chrome (GPU Apple M2)', { ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', gpu: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', platVer: '14.5.0', arch: 'arm' }, has('chip Apple M2', 'macOS 14'), 'tên chip có trong GPU');
t('Mac Safari "Apple GPU" trơn → KHÔNG khẳng định chip', { ua: MACUA('17.5'), gpu: 'Apple GPU', touch: 0 }, all(has('chưa rõ chip'), not('Apple Silicon', 'chip Apple')), 'Safari che GPU; "Apple GPU" không chứng minh được chip');
t('Mac Chrome CH arch=arm không GPU chip → Apple Silicon (có CH)', { ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', gpu: '', platVer: '14.5.0', arch: 'arm' }, has('chip Apple Silicon'), 'Client Hints architecture = arm');
t('Linux', { ua: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36' }, has('Linux'), 'UA Linux');
t('ChromeOS', { ua: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36' }, r => r.os === 'ChromeOS' || 'os phải là ChromeOS', 'UA CrOS');

/* ───────── fromRow (log cũ) ───────── */
const fr = D.fromRow({ ua: SAF('18_6', '26.0'), screen: '393x852@3', device_model: 'iPhone 11 (tự chọn)' });
t('fromRow dựng lại nhãn tự chọn', { ua: SAF('18_6', '26.0'), pick: 'iPhone 11' }, r => r.label === fr || 'fromRow ≠ resolve: ' + fr, 'nhãn log cũ phải khớp');
if (!/người dùng tự chọn/.test(fr)) { fail++; bad.push('fromRow thiếu "người dùng tự chọn": ' + fr); } else pass++;
const fr2 = D.fromRow({ ua: SAF('18_6', '26.0'), screen: '393x852@3', device_model: 'iPhone 17 Pro Max' });
if (/tự chọn/.test(fr2) || /17 Pro Max/.test(fr2)) { fail++; bad.push('fromRow: device_model giả không có hậu tố tự chọn bị chấp nhận: ' + fr2); } else pass++;

/* ───────── quét toàn bộ bảng màn hình×iOS: ĐỜI MÁY nào cũng KHÔNG được ra "exact:true" khi suy từ màn hình ───────── */
let scan = 0, scanBad = 0;
['320x568@2', '375x667@2', '414x736@3', '375x812@3', '414x896@2', '414x896@3', '390x844@3', '428x926@3', '393x852@3', '430x932@3', '402x874@3', '440x956@3', '420x912@3'].forEach(k => {
  for (let v = 8; v <= 26; v++) {
    const r = D.resolve({ ua: SAF(v + '_0', v + '.0'.replace('26.0', '18.6')), screen: k }); scan++;
    if (r.exact !== false) { scanBad++; bad.push('quét ' + k + ' iOS ' + v + ' → exact=' + r.exact + ' ' + r.label); }
  }
});
if (!scanBad) pass++; else fail++;

console.log(bad.length ? '\nCA SAI:\n' + bad.map(x => ' ✗ ' + x).join('\n') : '');
console.log('\nKết quả: ' + pass + ' PASS / ' + fail + ' FAIL (đã quét thêm ' + scan + ' tổ hợp màn hình×iOS)');
process.exit(fail ? 1 : 0);
