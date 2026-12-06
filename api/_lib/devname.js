// api/_lib/devname.js — XÁC ĐỊNH TÊN THIẾT BỊ ở SERVER (dùng chung cho log.js / logs.js / discord.js)
//  • Android: mã model THẬT (Chrome chỉ đưa qua Client Hints; User-Agent bị rút gọn thành "K") → tra bảng devnames.json → tên thương mại
//             (Samsung Galaxy S23 Ultra, Xiaomi Redmi Note 13, realme 10, OPPO A18, vivo V30 …), kèm mã gốc trong ngoặc để đối chiếu.
//  • iPhone/iPad: Safari KHÔNG cho web biết đời máy. Nếu app (Facebook / Instagram…) có đưa mã nội bộ "iPhone16,1" → tên chính xác.
//             Còn lại: chỉ SUY từ kích thước màn hình + bản iOS. Suy luận này KHÔNG đáng tin tuyệt đối (Safari 26 có Advanced Fingerprinting Protection,
//             Safari 17+ Private Browsing cố định số đo màn hình, iPhone có "Phóng to màn hình" — chưa xác minh) nên: >1 ứng viên → "chưa chốt";
//             chỉ còn 1 ứng viên → vẫn ghi "(suy từ màn hình)" và exact=false; iOS 26+/UA đóng băng → luôn kèm cảnh báo, không bao giờ exact.
//             Safari 26+ (Version/26): KHÔNG đoán, ghi "ẩn đời máy" (hoặc đời do người dùng TỰ CHỌN, luôn gắn nhãn tự chọn).
//  • iOS: phiên bản THẬT lấy từ Version/x (Safari 26+ bị Apple "đóng băng" phần OS trong UA ở 18_6) hoặc FBSV (app Facebook).
//  • Windows 10/11 (Client Hints platformVersion ≥ 13 = Windows 11), macOS + chip Apple M (từ GPU), Linux, ChromeOS.
// Bảng thêm tay: api/_lib/devnames.extra.json  { "mã máy (không phân biệt hoa thường)": "Tên hiển thị" }
'use strict';
let DB = { m: {}, a: {} }, EXTRA = {};
try { DB = require('./devnames.json'); } catch (e) {}
try { EXTRA = require('./devnames.extra.json') || {}; } catch (e) {}
const M = DB.m || {}, A = DB.a || {};
const X = {}; Object.keys(EXTRA).forEach(k => { if (!/^_/.test(k)) X[String(k).toLowerCase()] = String(EXTRA[k]); });

/* ───────── iPhone: [tên, iOS tối thiểu, iOS tối đa hỗ trợ] theo kích thước CSS (rộng x cao @dpr) ───────── */
const IP = {
  '320x568@2': [['5s', 7, 12], ['SE (2016)', 9, 15]],
  '375x667@2': [['6', 8, 12], ['6s', 9, 15], ['7', 10, 15], ['8', 11, 16], ['SE (2020)', 13, 99], ['SE (2022)', 15, 99]],
  '414x736@3': [['6 Plus', 8, 12], ['6s Plus', 9, 15], ['7 Plus', 10, 15], ['8 Plus', 11, 16]],
  '375x812@3': [['X', 11, 16], ['XS', 12, 18], ['11 Pro', 13, 99], ['12 mini', 14, 99], ['13 mini', 15, 99]],
  '414x896@2': [['XR', 12, 18], ['11', 13, 99]],
  '414x896@3': [['XS Max', 12, 18], ['11 Pro Max', 13, 99]],
  '390x844@3': [['12', 14, 99], ['12 Pro', 14, 99], ['13', 15, 99], ['13 Pro', 15, 99], ['14', 16, 99], ['16e', 18, 99], ['17e', 26, 99]],
  '428x926@3': [['12 Pro Max', 14, 99], ['13 Pro Max', 15, 99], ['14 Plus', 16, 99]],
  '393x852@3': [['14 Pro', 16, 99], ['15', 17, 99], ['15 Pro', 17, 99], ['16', 18, 99]],
  '430x932@3': [['14 Pro Max', 16, 99], ['15 Plus', 17, 99], ['15 Pro Max', 17, 99], ['16 Plus', 18, 99]],
  '402x874@3': [['16 Pro', 18, 99], ['17', 26, 99], ['17 Pro', 26, 99]],
  '440x956@3': [['16 Pro Max', 18, 99], ['17 Pro Max', 26, 99]],
  '420x912@3': [['Air', 26, 99]]
};
/* Đời iPhone do NGƯỜI DÙNG TỰ CHỌN (khi Safari 26+ ẩn đời máy). Chỉ chấp nhận đúng các giá trị này (client gửi device_pick). */
const PICKS = ['11', '11 Pro', '11 Pro Max', 'SE (2020)', 'SE (2022)', '12 mini', '12', '12 Pro', '12 Pro Max', '13 mini', '13', '13 Pro', '13 Pro Max',
  '14', '14 Plus', '14 Pro', '14 Pro Max', '15', '15 Plus', '15 Pro', '15 Pro Max', '16e', '16', '16 Plus', '16 Pro', '16 Pro Max', '17e', '17', 'Air', '17 Pro', '17 Pro Max'].map(x => 'iPhone ' + x);
const IPAD_PICKS = ['iPad (đời 7)', 'iPad (đời 8)', 'iPad (đời 9)', 'iPad (đời 10)', 'iPad (A16)', 'iPad mini (đời 5)', 'iPad mini (đời 6)', 'iPad mini (A17 Pro)', 'iPad Air (đời 3)', 'iPad Air (đời 4)', 'iPad Air (đời 5)', 'iPad Air 11" (M2)', 'iPad Air 13" (M2)', 'iPad Air 11" (M3)', 'iPad Air 13" (M3)', 'iPad Pro 11" (đời 1–4)', 'iPad Pro 11" (M4)', 'iPad Pro 11" (M5)', 'iPad Pro 12.9" (đời 3–6)', 'iPad Pro 13" (M4)', 'iPad Pro 13" (M5)'];   // iPad Safari 26+ cũng ẩn đời máy → cho người dùng tự chọn
const PICK_TAG = ' (tự chọn)';   // ghi vào device_model để log cũ dựng lại được nhãn mà không cần thêm cột DB
/* iPad: kích thước CSS → các dòng máy có màn đó (Apple không cho web biết đời) */
const IPAD = {
  '768x1024@2': 'iPad / iPad Air / iPad mini / iPad Pro 9.7" (màn 768×1024)',
  '744x1133@2': 'iPad mini (đời 6 / A17 Pro)',
  '810x1080@2': 'iPad 10.2" (đời 7 / 8 / 9)',
  '820x1180@2': 'iPad (đời 10 / A16) / iPad Air (đời 4 / 5 / M2 / M3 11")',
  '834x1112@2': 'iPad Pro 10.5" / iPad Air (đời 3)',
  '834x1194@2': 'iPad Pro 11" (đời 1–4)',
  '834x1210@2': 'iPad Pro 11" (M4 / M5)',
  '1024x1366@2': 'iPad Pro 12.9" (đời 1–6) / iPad Air 13" (M2 / M3)',
  '1032x1376@2': 'iPad Pro 13" (M4 / M5)'
};

/* ───────── Samsung: họ máy khi mã đầy đủ chưa có trong bảng (SM-A546E → A546) ───────── */
const SS = {
  S901: 'Galaxy S22', S906: 'Galaxy S22+', S908: 'Galaxy S22 Ultra', S911: 'Galaxy S23', S916: 'Galaxy S23+', S918: 'Galaxy S23 Ultra', S711: 'Galaxy S23 FE',
  S921: 'Galaxy S24', S926: 'Galaxy S24+', S928: 'Galaxy S24 Ultra', S721: 'Galaxy S24 FE', S931: 'Galaxy S25', S936: 'Galaxy S25+', S938: 'Galaxy S25 Ultra', S937: 'Galaxy S25 Edge',
  G991: 'Galaxy S21 5G', G996: 'Galaxy S21+ 5G', G998: 'Galaxy S21 Ultra 5G', G990: 'Galaxy S21 FE 5G', G780: 'Galaxy S20 FE', G781: 'Galaxy S20 FE 5G',
  A055: 'Galaxy A05', A057: 'Galaxy A05s', A065: 'Galaxy A06', A042: 'Galaxy A04e', A045: 'Galaxy A04', A047: 'Galaxy A04s',
  A135: 'Galaxy A13', A136: 'Galaxy A13 5G', A145: 'Galaxy A14', A146: 'Galaxy A14 5G', A155: 'Galaxy A15', A156: 'Galaxy A15 5G', A165: 'Galaxy A16', A166: 'Galaxy A16 5G',
  A225: 'Galaxy A22', A226: 'Galaxy A22 5G', A235: 'Galaxy A23', A236: 'Galaxy A23 5G', A245: 'Galaxy A24', A256: 'Galaxy A25 5G', A266: 'Galaxy A26 5G',
  A325: 'Galaxy A32', A326: 'Galaxy A32 5G', A336: 'Galaxy A33 5G', A346: 'Galaxy A34 5G', A356: 'Galaxy A35 5G', A366: 'Galaxy A36 5G',
  A525: 'Galaxy A52', A526: 'Galaxy A52 5G', A528: 'Galaxy A52s 5G', A536: 'Galaxy A53 5G', A546: 'Galaxy A54 5G', A556: 'Galaxy A55 5G', A566: 'Galaxy A56 5G',
  A725: 'Galaxy A72', A736: 'Galaxy A73 5G',
  F731: 'Galaxy Z Flip5', F741: 'Galaxy Z Flip6', F766: 'Galaxy Z Flip7', F761: 'Galaxy Z Flip7 FE', F946: 'Galaxy Z Fold5', F956: 'Galaxy Z Fold6', F966: 'Galaxy Z Fold7', F936: 'Galaxy Z Fold4', F721: 'Galaxy Z Flip4',
  S901X: 0,
  G980: 'Galaxy S20', G981: 'Galaxy S20 5G', G985: 'Galaxy S20+', G986: 'Galaxy S20+ 5G', G988: 'Galaxy S20 Ultra', G770: 'Galaxy S10 Lite', G973: 'Galaxy S10', G975: 'Galaxy S10+', G970: 'Galaxy S10e',
  N970: 'Galaxy Note10', N975: 'Galaxy Note10+', N980: 'Galaxy Note20', N981: 'Galaxy Note20 5G', N985: 'Galaxy Note20 Ultra', N986: 'Galaxy Note20 Ultra 5G',
  A015: 'Galaxy A01', A022: 'Galaxy A02', A032: 'Galaxy A03', A035: 'Galaxy A03', A037: 'Galaxy A03s', A025: 'Galaxy A02s', A105: 'Galaxy A10', A107: 'Galaxy A10s', A115: 'Galaxy A11', A125: 'Galaxy A12', A127: 'Galaxy A12',
  A205: 'Galaxy A20', A207: 'Galaxy A20s', A215: 'Galaxy A21', A217: 'Galaxy A21s', A305: 'Galaxy A30', A307: 'Galaxy A30s', A315: 'Galaxy A31', A505: 'Galaxy A50', A507: 'Galaxy A50s', A515: 'Galaxy A51', A516: 'Galaxy A51 5G',
  A705: 'Galaxy A70', A715: 'Galaxy A71', A716: 'Galaxy A71 5G', A805: 'Galaxy A80', A525X: 0,
  A075: 'Galaxy A07', A076: 'Galaxy A07 5G', A175: 'Galaxy A17', A176: 'Galaxy A17 5G', A366X: 0,
  M127: 'Galaxy M12', M135: 'Galaxy M13', M136: 'Galaxy M13 5G', M146: 'Galaxy M14 5G', M156: 'Galaxy M15 5G', M236: 'Galaxy M23 5G', M326: 'Galaxy M32 5G', M336: 'Galaxy M33 5G', M346: 'Galaxy M34 5G', M526: 'Galaxy M52 5G', M536: 'Galaxy M53 5G', M546: 'Galaxy M54 5G', M556: 'Galaxy M55 5G', M156X: 0,
  E156: 'Galaxy F15 5G', E546: 'Galaxy F54 5G', E146: 'Galaxy F14 5G', E236: 'Galaxy F23 5G',
  X110: 'Galaxy Tab A9', X115: 'Galaxy Tab A9 (LTE)', X210: 'Galaxy Tab A9+', X216: 'Galaxy Tab A9+ 5G', X200: 'Galaxy Tab A8', X205: 'Galaxy Tab A8 (LTE)', T290: 'Galaxy Tab A 8.0 (2019)', T510: 'Galaxy Tab A 10.1 (2019)', T295: 'Galaxy Tab A 8.0 (2019)',
  X700: 'Galaxy Tab S8', X706: 'Galaxy Tab S8 5G', X800: 'Galaxy Tab S8+', X806: 'Galaxy Tab S8+ 5G', X900: 'Galaxy Tab S8 Ultra', X906: 'Galaxy Tab S8 Ultra 5G',
  X710: 'Galaxy Tab S9', X716: 'Galaxy Tab S9 5G', X810: 'Galaxy Tab S9+', X816: 'Galaxy Tab S9+ 5G', X910: 'Galaxy Tab S9 Ultra', X916: 'Galaxy Tab S9 Ultra 5G',
  P610: 'Galaxy Tab S6 Lite', P615: 'Galaxy Tab S6 Lite (LTE)', T870: 'Galaxy Tab S7', T970: 'Galaxy Tab S7+', T976: 'Galaxy Tab S7+ 5G', T730: 'Galaxy Tab S7 FE', T736: 'Galaxy Tab S7 FE 5G',
  X510: 'Galaxy Tab S9 FE', X516: 'Galaxy Tab S9 FE 5G', X610: 'Galaxy Tab S9 FE+', X616: 'Galaxy Tab S9 FE+ 5G'
};
Object.keys(SS).forEach(k => { if (SS[k] === 0) delete SS[k]; });

/* ───────── đoán hãng từ tiền tố mã (khi mã chưa có trong bảng) ─────────
   CHỈ giữ tiền tố gắn với MỘT hãng. Đã BỎ (không xác minh được, có thể ghi sai hãng): mã số kiểu Xiaomi (\d{2}\d{6,7}…, 2\d{3}…),
   tiền tố HUAWEI/HONOR (Honor từng là thương hiệu con của Huawei, cùng tiền tố, vd STK-LX1), OnePlus/Infinix/TECNO theo regex rộng, I\d{4}, AI\d{4}, I00.
   CPH\d: có cả máy OPPO lẫn OnePlus dùng mã CPH → ghi "OPPO / OnePlus", không chọn một. */
function guessBrand(m) {
  if (/^(SM-|GT-|SCH-|SHV-|SGH-|SC-|SCV|SCG)/i.test(m)) return 'Samsung';
  if (/^CPH\d/i.test(m)) return 'OPPO / OnePlus';
  if (/^RMX\d/i.test(m)) return 'realme';
  if (/^(V\d{4}|PD\d{4})/i.test(m)) return 'vivo';
  if (/^(Redmi|POCO|Mi |MI |MIX|Xiaomi)/i.test(m)) return 'Xiaomi';
  if (/^Pixel/i.test(m)) return 'Google';
  if (/^(XT\d|moto)/i.test(m)) return 'Motorola';
  if (/^(LM-|LG-|LGM|LGE)/i.test(m)) return 'LG';
  if (/^(ASUS|ZS\d|ZB\d)/i.test(m)) return 'ASUS';
  if (/^(Nokia|TA-\d)/i.test(m)) return 'Nokia';
  if (/^Infinix/i.test(m)) return 'Infinix';
  if (/^TECNO/i.test(m)) return 'TECNO';
  if (/^itel/i.test(m)) return 'itel';
  if (/^ONEPLUS/i.test(m)) return 'OnePlus';
  return '';
}
const startsWithBrand = (name, brand) => !brand || new RegExp('^' + brand.split(' ')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(name);

function rawBrand(raw) {   // hãng ghi sẵn trong chuỗi model gốc ("vivo 1906", "OPPO A18") — cleanModel cắt mất nên lấy riêng
  const x = /^(Xiaomi|OPPO|vivo|realme|HUAWEI|HONOR)\s+\S/i.exec(String(raw || '').trim());
  return x ? ({ xiaomi: 'Xiaomi', oppo: 'OPPO', vivo: 'vivo', realme: 'realme', huawei: 'HUAWEI', honor: 'HONOR' })[x[1].toLowerCase()] : '';
}
function cleanModel(raw) {
  let m = String(raw || '').trim();
  m = m.replace(/\s+Build\/.*$/i, '').replace(/;\s*wv\b.*$/i, '').replace(/^SAMSUNG[\s_-]+/i, '').replace(/^(motorola|Xiaomi|OPPO|vivo|realme|HUAWEI|HONOR)\s+(?=\S)/i, (x, b) => /^(motorola)$/i.test(b) ? 'moto ' : '').trim();
  if (m === 'K' || m === 'wv' || /^(Android|Mobile|Tablet|Linux|U|en|vi)$/i.test(m) || m.length < 2) return '';
  return m;
}
/* tra mã → tên. Trả { name, exact } */
function lookupModel(m) {
  if (!m) return { name: '', exact: false };
  const lc = m.toLowerCase();
  const variants = [lc, lc.replace(/\/ds$|\/dsn$|\/dsm$/, ''), lc.replace(/[_\s]+/g, '-'), lc.replace(/^moto\s+/, 'moto ')];
  for (const v of variants) {
    if (X[v]) return { name: X[v], exact: true };
    if (M[v]) return { name: M[v], exact: true };
  }
  const base = lc.replace(/\/.*$/, '');
  if (/^sm-/.test(base)) {   // Samsung: thử đổi chữ cái vùng cuối (SM-A546E ↔ SM-A546B ↔ SM-A546U …)
    const stem = base.replace(/[a-z]\d?$/, '');
    if (stem !== base && stem.length >= 6) {
      for (const suf of ['b', 'e', 'f', 'u', 'u1', 'n', '0', 'w', 'b/ds', 'd', 'g', 'x']) {
        if (M[stem + suf]) return { name: M[stem + suf], exact: true };
        if (X[stem + suf]) return { name: X[stem + suf], exact: true };
      }
    }
    const fam = /^sm-([a-z]\d{3})/.exec(base);
    if (fam && SS[fam[1].toUpperCase()]) return { name: 'Samsung ' + SS[fam[1].toUpperCase()], exact: true };
  }
  if (/^pixel\b/.test(lc)) return { name: 'Google ' + m, exact: true };   // Chrome đã đưa sẵn tên "Pixel 8 Pro"
  return { name: '', exact: false };
}

/* ───────── phiên bản hệ điều hành ───────── */
function iosVersion(ua) {
  const fb = (/FBSV\/([\d.]+)/.exec(ua) || [])[1];
  if (fb) return { v: fb, known: true };
  const o = /OS (\d+)[_.](\d+)(?:[_.](\d+))?/.exec(ua);
  const os = o ? o[1] + '.' + o[2] + (o[3] ? '.' + o[3] : '') : '';
  const sv = (/Version\/(\d+(?:\.\d+)*)/.exec(ua) || [])[1];   // Safari / WebView: số THẬT (Safari 26 = iOS 26)
  if (sv && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)) return { v: sv, known: true };
  // UA bị Apple đóng băng ở 18_6 (iOS 26 trở lên) → chỉ biết "từ 18.6 trở lên"
  if (os === '18.6' || /^18\.6\.\d$/.test(os)) return { v: '18.6', known: false, frozen: true };
  return { v: os, known: !!os };
}
function parseScreen(s) {
  const m = /(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)@([\d.]+)/.exec(String(s || '')); if (!m) return null;
  const w = Math.round(+m[1]), h = Math.round(+m[2]);
  return { w: Math.min(w, h), h: Math.max(w, h), dpr: Math.round(+m[3]) };
}
const scrKey = p => p ? p.w + 'x' + p.h + '@' + p.dpr : '';

function apple(r) {
  const ua = String(r.ua || '');
  const desktopUA = !/iPhone|iPad|iPod/.test(ua) && /Macintosh/.test(ua);   // iPad bật "xem bản máy tính" (hoặc iPadOS 13+ mặc định)
  const id = (/(iPhone|iPad|iPod)\d+,\d+/.exec(ua) || [''])[0];
  const iv = desktopUA ? { v: ((/Version\/(\d+(?:\.\d+)*)/.exec(ua) || [])[1]) || '', known: !!(/Version\//.test(ua)) } : iosVersion(ua);
  const kind = desktopUA || /iPad/.test(ua) ? 'ipad' : 'iphone';
  const maj = parseInt(iv.v, 10) || 0;
  const tail = iv.v ? ' · ' + (kind === 'ipad' ? 'iPadOS ' : 'iOS ') + iv.v + (iv.frozen ? '+ (có thể là iOS 26)' : '') : '';
  const osName = iv.v ? (kind === 'ipad' ? 'iPadOS ' : 'iOS ') + iv.v + (iv.frozen ? '+' : '') : (kind === 'ipad' ? 'iPadOS' : 'iOS');
  const desk = desktopUA ? ' · chế độ xem máy tính' : '';
  const p = parseScreen(r.screen);

  if (id && A[id]) return { label: A[id] + desk + tail, model: id, exact: true, device: /iPad/.test(id) ? 'Máy tính bảng' : 'Điện thoại', os: osName };
  if (id) return { label: id.replace(/\d.*/, '') + ' (mã ' + id + ')' + desk + tail, model: id, exact: false, device: /iPad/.test(id) ? 'Máy tính bảng' : 'Điện thoại', os: osName };

  /* Safari 26+ (iOS/iPadOS 26) bật sẵn "Advanced Fingerprinting Protection" cho mọi chế độ duyệt. Các bài viết kỹ thuật bên thứ ba mô tả số đo
     màn hình/cửa sổ bị trả về giá trị cố định/chuẩn hóa, nhưng mô tả của chính WebKit nói nhắm vào "script fingerprint đã biết" → phạm vi chính xác
     CHƯA XÁC NHẬN. Vì đoán theo màn hình có thể sai (iPhone 11 báo giống 15 Pro), gặp Version/26+ (không phải Chrome/Firefox iOS) thì KHÔNG đoán.
     Trình duyệt trong app (Zalo/Line/TikTok…) mà có Version/26 nhưng không có FBDV cũng không đoán. */
  const sv = parseInt((/Version\/(\d+)/.exec(ua) || [])[1], 10) || 0;
  const inApp = /FBAN|FBAV|FBSV|FBDV|Instagram|Zalo|Line\/|Messenger|TikTok|MicroMessenger/i.test(ua);
  const afp = !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua) && sv >= 26;
  if (afp) {
    const base = kind === 'ipad' ? 'iPad' : 'iPhone';
    const who = inApp ? 'trình duyệt trong app, iOS ' + sv + ' ẩn đời máy' : 'Safari ' + sv + ' ẩn đời máy';
    const pk = (kind === 'iphone' ? PICKS : IPAD_PICKS).indexOf(String(r.pick || '')) >= 0 ? String(r.pick) : '';
    if (pk) return { label: pk + ' (người dùng tự chọn)' + desk + tail, model: pk + PICK_TAG, exact: false, picked: true, device: kind === 'ipad' ? 'Máy tính bảng' : 'Điện thoại', os: osName };
    return { label: base + ' (' + who + ')' + desk + tail, model: '', exact: false, hidden: true, device: kind === 'ipad' ? 'Máy tính bảng' : 'Điện thoại', os: osName };
  }

  /* iPod touch: cùng màn 320×568 với iPhone 5s/SE (2016) → không được gọi là iPhone */
  if (/iPod/.test(ua)) return { label: 'iPod touch (chưa phân biệt đời)' + tail, model: '', exact: false, device: 'Điện thoại', os: osName };

  /* Chrome/Firefox/Edge iOS hoặc app có UA đóng băng 18_6 / iOS ≥ 26: CHƯA xác nhận được màn hình có bị chuẩn hóa như Safari 26 hay không
     → vẫn liệt kê ứng viên nhưng nói rõ "chỉ tham khảo", và không bao giờ coi là chắc chắn. */
  const scrNote = (maj >= 26 || iv.frozen) ? ' (iOS 26+: số đo màn hình có thể bị chuẩn hóa, chỉ tham khảo)' : '';

  if (kind === 'ipad') {
    const k = scrKey(p), g = IPAD[k];
    return { label: (g || 'iPad' + (p ? ' (màn ' + p.w + '×' + p.h + ')' : '')) + ' (chưa phân biệt đời)' + scrNote + desk + tail, model: '', exact: false, device: 'Máy tính bảng', os: osName };
  }
  if (!p) return { label: 'iPhone (không rõ đời)' + tail, model: '', exact: false, device: 'Điện thoại', os: osName };
  const list = IP[scrKey(p)] || [];
  // đã biết chắc iOS thật → khoảng [maj, maj]; UA đóng băng → "từ 18 trở lên"; không biết gì → bỏ lọc
  let lo = 0, hi = 99;
  if (maj) { if (iv.known) { lo = hi = maj; } else if (iv.frozen) { lo = 18; hi = 99; } else { lo = hi = maj; } }
  const c = list.filter(x => (!maj || (x[1] <= hi && x[2] >= lo))).map(x => x[0]);
  if (!c.length) return { label: 'iPhone (không rõ đời · màn ' + scrKey(p) + ')' + desk + tail, model: '', exact: false, device: 'Điện thoại', os: osName };
  // suy từ màn hình (không phải mã máy thật) → luôn exact:false và ghi rõ; nếu có cảnh báo iOS 26+/UA đóng băng thì coi như chưa chốt
  if (c.length === 1 && !scrNote) return { label: 'iPhone ' + c[0] + ' (suy từ màn hình)' + desk + tail, model: '', exact: false, device: 'Điện thoại', os: osName };
  return { label: 'iPhone ' + c.join(' / ') + ' (chưa chốt được đời)' + scrNote + desk + tail, model: '', exact: false, device: 'Điện thoại', os: osName };
}

/* ───────── hàm chính ─────────
   r = { ua, model (Client Hints), platVer, arch, touch, screen "WxH@dpr", gpu, chPlat, device, os, pick (đời iPhone người dùng tự chọn) }  */
function resolve(r) {
  r = r || {}; const ua = String(r.ua || '');
  const touch = parseInt(r.touch, 10) || 0;

  /* iPhone / iPad (kể cả iPad dùng UA Mac) */
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch >= 5)) return apple(r);   // Mac thật có maxTouchPoints = 0; iPadOS (UA Mac) có 5

  /* Android (kể cả khi trình duyệt bật "xem bản máy tính") */
  if (/Android/.test(ua) || r.chPlat === 'Android') {
    const fromUA = cleanModel((/Android [\d.]+;\s*([^;)]+)/.exec(ua) || [])[1]);
    const reduced = /Android [\d.]+;\s*K\b/.test(ua) || (/Android 10;/.test(ua) && !fromUA);   // Chrome rút gọn UA: "Android 10; K"
    const m = cleanModel(r.model) || fromUA;
    const uaVer = (/Android ([\d.]+)/.exec(ua) || [])[1] || '';
    const ver = r.platVer ? String(r.platVer).split('.')[0] : (reduced ? '' : uaVer.split('.')[0]);
    const osName = ver ? 'Android ' + ver : 'Android';
    const tab = !/Mobile/.test(ua) && /Android/.test(ua);
    const dev = tab ? 'Máy tính bảng' : 'Điện thoại';
    if (!m) {
      const why = /Firefox/.test(ua) ? 'Firefox không cho biết model' : (!/Android/.test(ua) ? 'trình duyệt đang bật chế độ xem máy tính' : 'trình duyệt này không cho biết model');
      return { label: (tab ? 'Máy tính bảng' : 'Điện thoại') + ' Android (' + why + ')' + (ver ? ' · Android ' + ver : ''), model: '', exact: false, device: dev, os: osName };
    }
    const f = lookupModel(m), brand = guessBrand(m) || rawBrand(r.model) || rawBrand((/Android [\d.]+;\s*([^;)]+)/.exec(ua) || [])[1]);
    let name = f.name;
    if (!name) {   // chưa có trong bảng: ghi hãng + mã gốc, đánh dấu chưa chắc
      name = startsWithBrand(m, brand) || !brand ? m : brand + ' ' + m;
      return { label: name + ' (chưa có tên thương mại trong bảng)' + (ver ? ' · Android ' + ver : ''), model: m, exact: false, device: dev, os: osName };
    }
    const showCode = name.toLowerCase().replace(/[^a-z0-9]/g, '').indexOf(m.toLowerCase().replace(/[^a-z0-9]/g, '')) < 0;
    return { label: name + (showCode ? ' (' + m + ')' : '') + (ver ? ' · Android ' + ver : ''), model: m, exact: true, device: dev, os: osName };
  }

  /* Windows */
  if (/Windows NT/.test(ua)) {
    const mj = parseInt(String(r.platVer || '0').split('.')[0], 10);
    const w = mj >= 13 ? 'Windows 11' : (mj >= 1 ? 'Windows 10' : (/Windows NT 10/.test(ua) ? 'Windows 10/11' : /Windows NT 6\.3/.test(ua) ? 'Windows 8.1' : /Windows NT 6\.1/.test(ua) ? 'Windows 7' : 'Windows'));
    return { label: 'Máy tính ' + w + (/ARM|arm64/i.test(r.arch || '') ? ' (ARM)' : ''), model: '', exact: !!mj, device: 'Máy tính để bàn', os: w };
  }
  /* macOS */
  if (/Macintosh|Mac OS X/.test(ua)) {
    const g = String(r.gpu || ''), chip = /Apple (M\d+(?:\s(?:Pro|Max|Ultra))?)/i.exec(g);
    const pv = String(r.platVer || '').split('.');
    const macV = pv[0] && +pv[0] > 0 ? pv[0] : '';   // Safari bị đóng băng ở 10_15_7 nên chỉ tin Client Hints
    const tail = macV ? ' · macOS ' + macV : '';
    // chỉ khẳng định chip khi có bằng chứng: tên chip trong GPU ("Apple M2"), hoặc Client Hints architecture = arm. "Apple GPU" trơn (Safari che) → không đủ dữ liệu.
    // GPU Intel/AMD chỉ có trên Mac Intel (Mac chip Apple không có) → "Mac (Intel)" là suy luận hợp lý, nhưng ghi đúng là theo GPU.
    let lab = chip ? 'Mac (chip Apple ' + chip[1] + ')' : /^arm/i.test(r.arch || '') ? 'Mac (chip Apple Silicon)' : /Intel/i.test(g) ? 'Mac (Intel)' : /AMD|Radeon/i.test(g) ? 'Mac (AMD)' : 'Mac (chưa rõ chip)';
    return { label: lab + tail, model: '', exact: false, device: 'Máy tính để bàn', os: macV ? 'macOS ' + macV : 'macOS' };
  }
  if (/CrOS/.test(ua)) return { label: 'Chromebook', model: '', exact: false, device: 'Máy tính để bàn', os: 'ChromeOS' };
  if (/Linux|X11/.test(ua)) return { label: 'Máy tính Linux', model: '', exact: false, device: 'Máy tính để bàn', os: 'Linux' };
  return { label: String(r.device || 'Không xác định') + (r.os ? ' · ' + r.os : ''), model: '', exact: false, device: String(r.device || ''), os: String(r.os || '') };
}

/* log CŨ trong DB: dựng lại nhãn từ UA + model + màn hình đã lưu. Không đủ dữ liệu → trả null (giữ nhãn cũ) */
function fromRow(e) {
  e = e || {}; const ua = String(e.ua || '');
  if (/iPhone|iPad|iPod/.test(ua)) {
    const pm = /^(iPhone .+?) \(tự chọn\)$/.exec(String(e.device_model || ''));   // đời máy người dùng tự chọn lúc đó
    return apple({ ua, screen: e.screen, pick: pm ? pm[1] : '' }).label;
  }
  if (/Macintosh/.test(ua) && /^iPad/.test(e.device_label || '')) return apple({ ua, screen: e.screen, touch: 5 }).label;
  if (/Android/.test(ua)) {
    const m = cleanModel(e.device_model) || cleanModel((/Android [\d.]+;\s*([^;)]+)/.exec(ua) || [])[1]);
    if (!m) return null;
    const keepVer = (/·\s*(Android\s*\d+)/.exec(e.device_label || '') || [])[1];   // bản Android thật đã ghi từ Client Hints lúc đó
    const r = resolve({ ua, model: m, platVer: keepVer ? keepVer.replace(/\D+/g, '') : '' });
    return r.exact ? r.label : null;
  }
  return null;
}

module.exports = { resolve, fromRow, lookupModel, cleanModel, guessBrand, PICKS };
