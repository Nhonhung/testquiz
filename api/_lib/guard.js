require('./env');
// api/_lib/guard.js — DÙNG CHUNG cho log.js / status.js / bans.js / files.js / views.js
//  • Kiểm tra tên: phải có 11A1 + mọi từ còn lại thuộc CÙNG MỘT người trong danh sách lớp
//  • Tên được GHIM vào mã thiết bị (vid), không phụ thuộc IP. 1 tên ↔ 1 vid, trừ khi danh sách lớp thật sự có đủ người trùng tên
//  • Chỉ lúc người dùng CHỦ ĐỘNG nhập tên (checkname / ack) mới có thể bị auto-ban; /api/log không bao giờ ban
//  • Tên đã bị từ chối thì không được nhập lại (trừ khi giờ nó đã đúng)
//  • Mã thiết bị bền: cookie phía server + localStorage + dấu vân tay phần cứng (fp); ban thiết bị CHỈ khóa theo mã máy (không ban IP)
//  • IP chỉ để hiển thị / ghi log, và ban IP do admin chủ động (blocked_ips.via='admin')
// Thư mục bắt đầu bằng "_" nên Vercel KHÔNG coi đây là một endpoint.
'use strict';
const crypto = require('crypto');
const { isBypass } = require('../bypass');
const L = require('./link');

const CONFIG = { prefix: '🎮 ', footer: '🎮 Quizgame', cmd: 'q', helpTitle: '🎮 Hướng dẫn bot Quizgame', helpFooter: 'Quizgame Bot • Gõ /q để thấy tất cả lệnh' };   // cmd = tiền tố tên lệnh bot ('' hoặc 'q')
const decayDays = () => { const n = parseFloat(process.env.VIOLATION_DECAY_DAYS); return Number.isFinite(n) && n >= 0 ? n : 30; };   // 0 = tắt hồi phục
const FP_BLOCK = () => String(process.env.FP_BLOCK || '') === '1';
// ONLINE (lệnh /online): máy ghi last_at nhiều nhất mỗi PRESENCE_WRITE_MS (web hỏi /api/status ~12 giây/lần); coi là online nếu last_at trong ONLINE_WINDOW_MS.
// 20s ghi + 12s±15% poll → tuổi last_at tối đa ≈ 28s nên cửa sổ 45s đủ rộng. Đổi bằng biến môi trường nếu cần.
const envMs = (k, d, min) => { const n = parseInt(process.env[k], 10); return Number.isFinite(n) && n >= min ? n : d; };
const PRESENCE_WRITE_MS = () => envMs('PRESENCE_WRITE_MS', 20000, 5000);
const ONLINE_WINDOW_MS = () => envMs('ONLINE_WINDOW_MS', 45000, 15000);
// Tự lành (MẶC ĐỊNH TẮT): >0 = số ngày. Ghim của máy chưa từng có log + không hoạt động quá số ngày đó thì KHÔNG còn chiếm chỗ khi người khác bị "taken".
const healDays = () => { const n = parseFloat(process.env.PIN_AUTOHEAL_DAYS); return Number.isFinite(n) && n > 0 ? n : 0; };

const NAME_LIST = [
'Lê Hữu Minh Anh','Nguyễn Thị Mai Anh','Nịnh Hoàng Anh','Lê Thiện Ân',
// ── 2 bạn Phạm Văn Bảo trùng hẳn họ tên: phân biệt bằng ĐUÔI NGÀY (tag) — gõ "Bảo 21/6 11a1" hoặc "Bảo 1/9 11a1".
{ full: 'Phạm Văn Bảo', tag: '21/6' },
{ full: 'Phạm Văn Bảo', tag: '1/9' },
'Đỗ Văn Đức','Trần Thị Gia Hân','Nguyễn Tất Giỏi','Phạm Thị Thanh Hiền',
'Nguyễn Văn Huy','Nguyễn Duy Khang','Võ Anh Khoa','Phan Thục Linh','Trương Diễm Linh',
'Đặng Văn Lợi','Lê Thị Mỹ Ly','Nguyễn Đăng Kiều My','Nguyễn Thị Trà My','Lê Hoàng Thanh Ngân',
'Nguyễn Mộng Ngân','Nguyễn Thị Bảo Ngọc','Huỳnh Thị Thảo Nguyên','Nguyễn Trọng Nguyên','Nguyễn Thị Ngọc Như',
'Trần Đăng Quân','Doãn Hoài Quốc','Trần Ngọc Bảo Quyên','Nguyễn Thị Như Quỳnh','Vũ Minh Thắng',
'Phạm Đức Thịnh','Trần Ngọc Như Thùy','Nguyễn Hồ Nhã Thy','Lê Minh Tiến','Hà Thị Huyền Trâm',
'Nguyễn Lê Cẩm Tú','Nguyễn Trần Ngọc Tú','Nguyễn Trần Thanh Tú','Nguyễn Gia Tuệ','Trương Thị Phương Uyên',
'Hoàng Thị Hà Vi','Vũ Thành Vinh','Huỳnh Duy Vương','Nguyễn Hoàng Vy'
];

const cut = (v, n) => String(v == null ? '' : v).slice(0, n);
const validIp = (ip) => /^[0-9a-fA-F:.]{3,64}$/.test(ip || '');
const cleanId = (v) => /^[A-Za-z0-9_-]{8,64}$/.test(String(v || '')) ? String(v) : '';
const cleanFp = (v) => /^[0-9a-f]{16,64}$/.test(String(v || '')) ? String(v) : '';
const fmtVN = (iso) => { try { return new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }); } catch (e) { return iso; } };

const norm = s => String(s || '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[\u0111\u0110]/g, 'd')
  .toLowerCase().replace(/\s+/g, ' ').trim();

/* Danh sách lớp → ROSTER. Mục là chuỗi "Họ Tên" hoặc { full, tag?, label?, todo? }.
   tag = ĐUÔI NGÀY ("21/6") để phân biệt người trùng hẳn tên. Mục có tag chỉ nhập được kèm đúng đuôi ngày; mục không tag thì không nhận đuôi ngày.
   id = họ tên chuẩn hóa ("nguyen van huy") — đây là giá trị lưu trong name_owners.cands (giữ nguyên id cũ để ghim cũ vẫn khớp);
   nếu 2 mục trùng hẳn họ tên thì id có thêm " #tag". */
const normTag = s => { const m = String(s || '').match(/^\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*$/); if (!m) return ''; const d = +m[1], mo = +m[2]; return (d >= 1 && d <= 31 && mo >= 1 && mo <= 12) ? d + '/' + mo : ''; };
const ROSTER = NAME_LIST.map(e => typeof e === 'string' ? { full: e } : e).map(e => {
  const nm = norm(e.full);
  return { full: e.full, tag: normTag(e.tag), label: e.label || e.full + (e.tag ? ' · ' + normTag(e.tag) : ''), todo: e.todo || '', norm: nm, toks: nm.split(' '), given: String(e.full).trim().split(/\s+/).pop() };
});
ROSTER.forEach(r => { r.id = ROSTER.filter(x => x.norm === r.norm).length > 1 ? r.norm + ' #' + (r.tag || '0') : r.norm; });
const ROSTER_BY_ID = new Map(ROSTER.map(r => [r.id, r]));
// Lựa chọn hiện cho người dùng khi tên gõ trùng nhiều người: { label: "Phạm Văn Bảo · 21/6", name: "Phạm Văn Bảo 21/6 11a1" } (name gửi lại server là hợp lệ, trỏ đúng 1 người)
const choicesFor = ids => ids.map(id => ROSTER_BY_ID.get(id)).filter(Boolean).map(r => ({ label: r.label, name: r.full + (r.tag ? ' ' + r.tag : '') + ' 11a1' }));
const rosterLabel = id => { const r = ROSTER_BY_ID.get(String(id)); return r ? r.label : String(id); };   // id → tên hiển thị (không thấy trong danh sách thì trả lại id)

/* ================= PHÂN TÍCH TÊN ================= */
// "11a1" đứng riêng, HOẶC dính liền ngay sau đuôi ngày ("bao21/611a1", "bao1/911a1")
const CLASS_SRC = '(?<!\\d)11\\s*a1(?!\\d)|(?<=\\d\\s*[\\/\\-.]\\s*\\d{1,2})11\\s*a1(?!\\d)';
const CLASS_RE = new RegExp(CLASS_SRC);
const CLASS_RE_G = new RegExp(CLASS_SRC, 'g');
const DATE_RE_G = /(?<!\d)(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?!\d)/g;   // 21/6 · 21-6 · 21.06 · 1/9 · 01/09 (bắt buộc có dấu phân cách, "19" KHÔNG phải 1/9)
const countWords = a => { const m = {}; a.forEach(w => { m[w] = (m[w] || 0) + 1; }); return m; };

// Hợp lệ khi: có đúng 1 "11a1" (HOA/thường, "11 a1" cũng được, dính liền "huy11a1" cũng được)
// và MỌI từ còn lại đều thuộc CÙNG MỘT người trong danh sách lớp (họ / tên đệm / tên, thứ tự nào cũng được,
// có dấu hay không dấu) VÀ phải có TÊN (từ cuối) của người đó. Không được còn số (trừ ĐUÔI NGÀY hợp lệ của người có tag), không được lặp từ
// (trừ khi chính họ tên người đó lặp từ, VD "Nguyễn Trọng Nguyên" → nguyen·trong·nguyen).
// Kết quả: { ok:true, words, key, tag, cands:[id…] } · { ok:false, code } · code 'needtag' = trùng tên có đuôi ngày nhưng gõ thiếu đuôi (KHÔNG phải sai danh sách → không ban).
function analyzeName(name) {
  const n = norm(name);
  if (!CLASS_RE.test(n)) return { ok: false, code: 'noclass' };
  if ((n.match(CLASS_RE_G) || []).length > 1) return { ok: false, code: 'twoclass' };
  let rest = n.replace(CLASS_RE, ' '), tag = '';
  const dates = Array.from(rest.matchAll(DATE_RE_G));
  if (dates.length > 1) return { ok: false, code: 'baddate' };
  if (dates.length === 1) { tag = normTag(dates[0][0]); if (!tag) return { ok: false, code: 'digits' }; rest = rest.replace(dates[0][0], ' '); }
  if (/\d/.test(rest)) return { ok: false, code: 'digits' };
  const words = rest.replace(/[^a-z]+/g, ' ').trim().split(' ').filter(Boolean);
  if (!words.length) return { ok: false, code: 'noname' };
  const wc = countWords(words);
  if (Object.keys(wc).some(w => wc[w] > 1) && !ROSTER.some(r => { const tc = countWords(r.toks); return Object.keys(wc).every(w => (tc[w] || 0) >= wc[w]); })) return { ok: false, code: 'dupword' };
  // BẮT BUỘC có TÊN (từ cuối) của chính người đó: "Thuc", "Nguyen", "Thi", "Van"… (họ / tên đệm đứng một mình) KHÔNG còn lọt.
  const hits = ROSTER.filter(r => { const tc = countWords(r.toks); return Object.keys(wc).every(w => (tc[w] || 0) >= wc[w]) && words.includes(r.toks[r.toks.length - 1]); });
  if (!hits.length) return { ok: false, code: 'notinlist' };
  let cands;
  if (tag) {   // có đuôi ngày → chỉ những người CÓ đúng đuôi đó mới hợp lệ (Anh 21/6, Bảo 5/5 … → sai danh sách)
    cands = hits.filter(r => r.tag === tag);
    if (!cands.length) return { ok: false, code: 'notinlist' };
  } else {
    const plain = hits.filter(r => !r.tag), tagged = hits.filter(r => r.tag);
    if (plain.length) cands = plain;
    else if (tagged.length === 1) cands = tagged;   // họ tên đầy đủ chỉ khớp ĐÚNG 1 người có đuôi ngày → rõ ràng, không cần đuôi
    else { const tags = tagged.map(r => r.tag), g = tagged[0].given; return { ok: false, code: 'needtag', tags, message: 'Có ' + tagged.length + ' bạn tên ' + g + ', hãy thêm ngày: ' + tags.map(t => g + ' ' + t + ' 11a1').join(' hoặc '), options: choicesFor(tagged.map(r => r.id)) }; }
  }
  return { ok: true, words, tag, key: words.slice().sort().join(' ') + (tag ? ' #' + tag : ''), cands: cands.map(r => r.id) };
}
function validName(name) { return analyzeName(name).ok; }

// Có cách xếp mỗi thiết bị vào 1 người KHÁC NHAU trong lớp không? (ghép cặp hai phía)
function canAssign(lists) {
  const owner = new Map();
  const tryDev = (d, seen) => {
    for (const p of lists[d]) {
      if (seen.has(p)) continue; seen.add(p);
      if (!owner.has(p) || tryDev(owner.get(p), seen)) { owner.set(p, d); return true; }
    }
    return false;
  };
  for (let d = 0; d < lists.length; d++) if (!tryDev(d, new Set())) return false;
  return true;
}

const MSG = {
  invalid: 'Tên không có trong danh sách lớp. Nhập tên của bạn (hoặc họ tên đầy đủ) kèm 11A1. VD: Quốc 11a1',
  repeat: 'Tên này đã bị từ chối trước đó nên không được nhập lại. Hãy nhập đúng tên của bạn (tên hoặc họ tên đầy đủ trong danh sách lớp + 11A1).',
  taken: 'Tên này đã được liên kết trên thiết bị khác. Nhập Mã xác nhận 6 số để liên kết thiết bị này (tối đa 3 thiết bị/tên), hoặc gửi mã máy bên dưới cho admin (OP) để được cấp mã / đổi thiết bị.',
  released: 'Tên này đã được admin gỡ khỏi thiết bị này nên không dùng lại được ở đây. Hãy nhập một tên khác (đúng tên của bạn).',
  needtag: 'Có nhiều bạn trùng tên, hãy thêm ngày (VD: Bảo 21/6 11a1).',
  choose: 'Tên này trùng nhiều bạn trong lớp. Hãy chọn đúng họ tên đầy đủ của bạn:'
};

/* ================= SUPABASE ================= */
function makeCtx(req) {
  const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) return null;
  const hd = req.headers || {};
  const xff = String(hd['x-vercel-forwarded-for'] || hd['x-forwarded-for'] || '').split(',')[0].trim();   // x-vercel-forwarded-for do Vercel đặt, client không giả được
  const ip = xff || hd['x-real-ip'] || (req.socket && req.socket.remoteAddress) || '';
  return {
    base: SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/',
    H: { apikey: SUPABASE_SERVICE_KEY, Authorization: 'Bearer ' + SUPABASE_SERVICE_KEY, 'Content-Type': 'application/json' },
    ip: ip, now: new Date(), nowIso: new Date().toISOString(), req: req
  };
}
async function sget(c, path) {
  const r = await fetch(c.base + path, { headers: c.H, cache: 'no-store' });
  if (!r.ok) throw new Error('db ' + r.status);
  return r.json();
}
async function supsert(c, table, key, row) {
  const r = await fetch(c.base + table + '?on_conflict=' + key, {
    method: 'POST', headers: Object.assign({ Prefer: 'resolution=merge-duplicates,return=minimal' }, c.H), body: JSON.stringify(row)
  });
  if (!r.ok) throw new Error('db ' + r.status);
}
async function sdel(c, table, qs) {
  const r = await fetch(c.base + table + '?' + qs, { method: 'DELETE', headers: c.H });
  if (!r.ok) throw new Error('db ' + r.status);
}
const active = (row, now) => !row.expires_at || new Date(row.expires_at) > now;

/* ================= WEBHOOK DISCORD (không còn rơi tin) =================
   Trước đây gọi fetch() rồi trả lời ngay → Vercel đóng function trước khi tin kịp gửi nên "lâu lâu" ban/rename không hiện.
   Giờ: mọi tin được xếp vào hàng chờ, và withFlush() ĐỢI gửi xong rồi mới trả lời client. Có timeout, tự gửi lại khi bị Discord giới hạn (429). */
const pending = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clip = (v, n, d) => { v = String(v == null ? '' : v).trim(); return (v || d || '—').slice(0, n); };
function cleanEmbed(e) {   // Discord từ chối CẢ tin nếu có field rỗng / quá dài
  e = Object.assign({}, e);
  if (e.title) e.title = clip(e.title, 256);
  if (e.description) e.description = clip(e.description, 4000);
  if (Array.isArray(e.fields)) e.fields = e.fields.slice(0, 25).map(f => ({ name: clip(f.name, 256), value: clip(f.value, 1024), inline: !!f.inline }));
  if (e.author && e.author.name != null) e.author = Object.assign({}, e.author, { name: clip(e.author.name, 256, '(chưa có tên)') });
  if (e.footer && e.footer.text) e.footer = { text: clip(e.footer.text, 2048) };
  return e;
}
function postHook(url, payload) {
  if (!url) return Promise.resolve(false);
  const body = JSON.stringify(Object.assign({ allowed_mentions: { parse: [] } }, payload, payload.embeds ? { embeds: payload.embeds.map(cleanEmbed) } : {}));
  const run = async () => {
    for (let a = 0; a < 3; a++) {
      const ac = typeof AbortController === 'function' ? new AbortController() : null, t = ac ? setTimeout(() => ac.abort(), 4500) : 0;
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, signal: ac ? ac.signal : undefined });
        clearTimeout(t);
        if (r.status === 429) { let w = 1200; try { const j = await r.json(); w = Math.min(3500, Math.ceil((j.retry_after || 1) * 1000) + 100); } catch (e) {} await sleep(w); continue; }
        if (!r.ok) { console.error('[webhook] Discord trả', r.status, String(await r.text().catch(() => '')).slice(0, 300)); return false; }
        return true;
      } catch (e) { clearTimeout(t); if (a === 2) console.error('[webhook] không gửi được:', e && e.message); else await sleep(300); }
    }
    return false;
  };
  const p = run(); pending.push(p); keepAlive(p); return p;
}
// Vercel: waitUntil giữ function sống cho tới khi tin gửi xong (không cần cài thêm gói)
function keepAlive(p) {
  try {
    const ctx = globalThis[Symbol.for('@vercel/request-context')];
    const wu = ctx && ctx.get && ctx.get() && ctx.get().waitUntil;
    if (typeof wu === 'function') wu(p);
  } catch (e) {}
}
function webhook(embed) {   // kênh admin (ban / rename / whitelist…)
  const u = process.env.DISCORD_ADMIN_WEBHOOK;
  if (!u) { console.warn('[webhook] thiếu biến môi trường DISCORD_ADMIN_WEBHOOK nên không gửi được thông báo admin'); return Promise.resolve(false); }
  return postHook(u, { username: 'ZLS Admin', embeds: [Object.assign({}, CONFIG.footer ? { footer: { text: CONFIG.footer } } : {}, embed)] });
}
async function flush(maxMs) {
  const all = Promise.allSettled(pending.splice(0));
  if (!maxMs) return all;
  let t; const cap = new Promise(r => { t = setTimeout(r, maxMs); });
  try { await Promise.race([all, cap]); } finally { clearTimeout(t); }
}
// Bọc handler: mọi tin webhook xếp hàng trong lúc xử lý sẽ được gửi XONG rồi mới trả lời client
function withFlush(handler, maxMs) {
  maxMs = maxMs || 4500;
  return async function (req, res) {
    ['end', 'json', 'send'].forEach(m => {
      if (typeof res[m] !== 'function') return;
      const orig = res[m].bind(res);
      res[m] = (...a) => { flush(maxMs).then(() => orig(...a), () => orig(...a)); return res; };
    });
    return handler(req, res);
  };
}
const code = v => '`' + String(v || '—') + '`';   // ô code: bấm vào là copy được trên Discord

/* ================= WHITELIST (file bypass.js + biến môi trường + bảng whitelist do bot /whitelist thêm) =================
   ip / mã máy : bỏ qua kiểm tra tên VÀ không bao giờ bị ban.     tên : chỉ bỏ qua kiểm tra tên (danh sách lớp, trùng tên). */
const nameSlug = s => norm(s).replace(/[^a-z0-9]/g, '');
let WL = { at: 0, ips: new Set(), vids: [], names: new Set(), rows: [] };
async function loadWhitelist(c, force) {
  if (!force && Date.now() - WL.at < 15000) return WL;
  const next = { at: Date.now(), ips: new Set(), vids: [], names: new Set(), rows: [] };
  try {
    const rows = await sget(c, 'whitelist?select=*&limit=1000');
    next.rows = rows;
    rows.forEach(r => { if (r.kind === 'ip') next.ips.add(r.value); else if (r.kind === 'vid') next.vids.push(String(r.value).toLowerCase()); else if (r.kind === 'name') next.names.add(r.value); });
  } catch (e) { /* chưa có bảng whitelist → chỉ dùng bypass.js */ }
  WL = next; return WL;
}
// { device: ip/mã máy được miễn (tên + ban), name: tên được miễn kiểm tra tên }
async function whiteInfo(c, ip, vid, name) {
  const w = await loadWhitelist(c);
  const v = String(vid || '').toLowerCase();
  const device = isBypass(ip, vid) || (ip && w.ips.has(ip)) || (v && w.vids.some(p => v.indexOf(p) === 0));
  const nm = !!(name && w.names.has(nameSlug(name)));
  return { device: !!device, name: nm, any: !!(device || nm) };
}

/* ================= MÃ THIẾT BỊ BỀN (token có chữ ký) =================
   Cookie HttpOnly `zls_did` = "<id>_<hmac16>" ký bằng env DEVICE_SECRET. "vid" dùng khắp DB là phần <id> (đã xác thực);
   client giữ nguyên token. Mã thô do client gửi chỉ được nhận nếu đã tồn tại sẵn trong DB (máy cũ trước khi có chữ ký),
   mã thô chưa từng thấy → server tự sinh mã mới (nên không giả được vid để lọt whitelist). */
function readCookie(req, name) {
  const m = String((req.headers && req.headers.cookie) || '').split(';').map(s => s.trim()).find(s => s.indexOf(name + '=') === 0);
  return m ? decodeURIComponent(m.slice(name.length + 1)) : '';
}
const SECRET = () => String(process.env.DEVICE_SECRET || '');
let warnedNoSecret = false;
const hmac16 = id => crypto.createHmac('sha256', SECRET()).update(String(id)).digest('hex').slice(0, 16);
function tokenFor(id) {
  id = String(id || '');
  if (!SECRET() || !/^[A-Za-z0-9-]{8,47}$/.test(id)) return id;
  return id + '_' + hmac16(id);
}
function parseToken(t) {   // trả về id nếu chữ ký đúng, ngược lại ''
  t = String(t || ''); const i = t.lastIndexOf('_');
  if (!SECRET() || i < 8) return '';
  const id = t.slice(0, i), m = t.slice(i + 1);
  if (!/^[A-Za-z0-9-]{8,47}$/.test(id) || !/^[0-9a-f]{16}$/.test(m)) return '';
  try { return crypto.timingSafeEqual(Buffer.from(m), Buffer.from(hmac16(id))) ? id : ''; } catch (e) { return ''; }
}
async function knownVid(c, id) {   // true / false / null (lỗi DB)
  try {
    const q = encodeURIComponent(id);
    const r = await Promise.all(['devices', 'name_owners', 'blocked_devices'].map(t => sget(c, t + '?select=vid&vid=eq.' + q + '&limit=1')));
    return r.some(x => x.length > 0);
  } catch (e) { return null; }
}
function mintFor(raw) {   // UUID-dạng, xác định theo `raw` + DEVICE_SECRET
  const h = crypto.createHmac('sha256', SECRET()).update('mint:' + String(raw)).digest('hex');
  return h.slice(0, 8) + '-' + h.slice(8, 12) + '-4' + h.slice(13, 16) + '-a' + h.slice(17, 20) + '-' + h.slice(20, 32);
}
async function resolveVid(c, req, res, clientVid) {
  const secure = String((req.headers && req.headers['x-forwarded-proto']) || '').indexOf('https') === 0 ? '; Secure' : '';
  const setCk = v => { try { res.setHeader('Set-Cookie', 'zls_did=' + v + '; Path=/; Max-Age=34560000; HttpOnly; SameSite=Lax' + secure); } catch (e) {} };
  const ckRaw = cleanId(readCookie(req, 'zls_did')), clRaw = cleanId(clientVid);
  if (!SECRET()) {   // chưa đặt DEVICE_SECRET → hành vi cũ (tin mã client gửi)
    if (!warnedNoSecret) { warnedNoSecret = true; console.warn('[device] thiếu biến môi trường DEVICE_SECRET: mã thiết bị chưa được ký nên vẫn giả mạo được. Hãy đặt DEVICE_SECRET.'); }
    const v = ckRaw || clRaw || crypto.randomUUID();
    if (v !== ckRaw) setCk(v);
    return v;
  }
  const ck = parseToken(ckRaw);
  if (ck) return ck;
  const cl = parseToken(clRaw);
  if (cl) { setCk(tokenFor(cl)); return cl; }
  if (String(process.env.ALLOW_LEGACY_VID || '1') !== '0') {   // máy cũ chưa có chữ ký: chỉ nhận mã ĐÃ TỒN TẠI trong DB
    for (const raw of [ckRaw, clRaw]) {
      if (!raw) continue;
      if (/_[0-9a-f]{16}$/.test(raw)) continue;   // dạng token nhưng chữ ký sai → KHÔNG nhận (chống giả chữ ký để mượn mã máy đã whitelist / ban)
      const k = await knownVid(c, raw);
      if (k === true) { setCk(tokenFor(raw)); return raw; }
      if (k === null) return raw;   // DB lỗi → tạm tin, không đổi cookie
    }
  }
  // Mã chưa từng thấy: cấp mã mới theo cách XÁC ĐỊNH từ mã client đang giữ (HMAC có khóa bí mật) thay vì UUID ngẫu nhiên.
  // → cùng một máy luôn ra cùng một mã dù nhiều request chạy song song lúc mở trang, cookie chưa kịp lưu, phản hồi bị rớt khi wifi chập chờn hay đổi mạng;
  //   kẻ gian vẫn không chọn được mã đích (không biết khóa) nên không giả được mã whitelist.
  const base = clRaw || ckRaw;
  const id = base ? mintFor(base) : crypto.randomUUID(); setCk(tokenFor(id)); return id;
}

// Ghi nhận thiết bị. Trả { created } để biết có phải lần chạm đầu của vid này không.
async function recordDevice(c, vid, fp, ip, name, hwfp) {
  try {
    const rows = await sget(c, 'devices?select=*&vid=eq.' + encodeURIComponent(vid) + '&limit=1');
    const old = rows[0];
    const list = String((old && old.ips) || '').split(',').filter(Boolean);
    if (ip && validIp(ip) && list.indexOf(ip) < 0) list.push(ip);
    const ips = list.slice(-8).join(',');
    const cleanHw = cleanFp(hwfp);
    if (old && old.fp === (fp || old.fp) && old.last_ip === ip && (old.visitor_name || '') === (name || old.visitor_name || '') && Date.now() - new Date(old.last_at).getTime() < PRESENCE_WRITE_MS()) return { created: false };   // (trước đây 10 phút → last_at không phản ánh "đang online")
    const baseRow = {
      vid: vid, fp: fp || (old && old.fp) || '', first_ip: (old && old.first_ip) || ip, last_ip: ip, ips: ips,
      visitor_name: name || (old && old.visitor_name) || '', first_at: (old && old.first_at) || c.nowIso, last_at: c.nowIso
    };
    if (cleanHw) {
      try {
        await supsert(c, 'devices', 'vid', Object.assign({}, baseRow, { hwfp: cleanHw }));
        return { created: !old };
      } catch (eHw) { /* chưa chạy supabase_link_sync.sql → ghi không cần cột hwfp */ }
    }
    await supsert(c, 'devices', 'vid', baseRow);
    return { created: !old };
  } catch (e) { return { created: false, error: true }; }   // chưa chạy SQL → bỏ qua, không làm hỏng việc ghi log
}
// Ghi nhận + (chỉ ở lần chạm đầu của vid) báo admin nếu máy mới trùng đời với máy đang bị ban. KHÔNG chặn.
async function touchDevice(c, vid, fp, ip, name, st, hwfp) {
  const r = await recordDevice(c, vid, fp, ip, name, hwfp);
  if (r.created && st && st.suspect) warnEvasion(c, vid, ip, st.suspect);
  return r;
}
function warnEvasion(c, vid, ip, sus) {
  return webhook({ title: CONFIG.prefix + '🕵️ Nghi né ban (máy lạ cùng đời với máy đang bị ban)', color: 0xf5a623, timestamp: c.nowIso,
    description: 'Chỉ **cảnh báo**, chưa chặn: hai máy cùng đời có dấu vân tay giống hệt nhau. Nếu đúng là người bị ban đổi máy / xóa dữ liệu thì ban mã mới bằng lệnh bên dưới.',
    fields: [
      { name: '🔑 Mã mới (chưa bị ban)', value: code(vid) }, { name: '🔑 Mã máy đang bị ban', value: code(sus.vid) },
      { name: 'IP', value: code(ip), inline: true }, { name: 'Tên máy bị ban', value: sus.name || '—', inline: true },
      { name: 'Lệnh ban mã mới', value: code('/' + CONFIG.cmd + 'bandevice vid:' + vid) } ] });
}

/* ================= BAN THIẾT BỊ ================= */
async function banDevice(c, o) {
  let fp = cleanFp(o.fp);
  if (!fp) { try { const d = await sget(c, 'devices?select=fp&vid=eq.' + encodeURIComponent(o.vid) + '&limit=1'); fp = (d[0] && d[0].fp) || ''; } catch (e) {} }
  await supsert(c, 'blocked_devices', 'vid', {
    vid: o.vid, fp: fp, reason: cut(o.reason, 300) || 'Bạn đã vi phạm quy định của trang.',
    visitor_name: cut(o.name, 60), expires_at: o.expires || null, created_at: c.nowIso, via: o.via || 'admin'
  });
  return fp;
}
async function unbanDevice(c, vid) {
  let fp = '';
  try { const r = await sget(c, 'blocked_devices?select=fp&vid=eq.' + encodeURIComponent(vid) + '&limit=1'); fp = (r[0] && r[0].fp) || ''; } catch (e) {}
  await sdel(c, 'blocked_devices', 'vid=eq.' + encodeURIComponent(vid));
  // gỡ luôn các dòng cũ do cơ chế \"bắt lại bằng dấu vân tay\" (via=fp) của phiên bản trước
  if (fp) { try { await sdel(c, 'blocked_devices', 'fp=eq.' + encodeURIComponent(fp) + '&via=eq.fp'); } catch (e) {} }
  return {};
}

// Ban IP CHỈ có hiệu lực với hàng do admin chủ động tạo (via='admin'). Hàng cũ (via null / legacy-auto) bị bỏ qua.
async function ipBan(c, ip) {
  if (!validIp(ip)) return null;
  try {
    const rows = await sget(c, 'blocked_ips?select=*&ip=eq.' + encodeURIComponent(ip) + '&limit=1');
    const r = rows[0];
    if (r && r.via === 'admin' && active(r, c.now)) return { blocked: true, reason: r.reason || '', until: r.expires_at || null };
  } catch (e) {}
  return null;
}

// Trả { blocked, reason, until, by, suspect? } — IP (chỉ ban admin chủ động) + mã thiết bị.
// fp KHÔNG còn chặn cứng: vid mới trùng fp máy bị ban chỉ trả về `suspect` để báo admin (bật cách cũ bằng env FP_BLOCK=1).
async function banStatus(c, vid, fp, ip) {
  if ((await whiteInfo(c, ip, vid, '')).device) return { blocked: false, white: true };
  const b = await ipBan(c, ip);
  if (b) return Object.assign({ by: 'ip' }, b);
  fp = cleanFp(fp);
  let rows = [];
  try {
    const conds = ['vid.eq.' + vid]; if (fp) conds.push('fp.eq.' + fp);
    rows = await sget(c, 'blocked_devices?select=*&or=(' + conds.join(',') + ')&limit=30');
  } catch (e) { console.error('[ban] không đọc được blocked_devices (fail-open):', e && e.message); return { blocked: false }; }
  const fpMode = FP_BLOCK();
  const act = rows.filter(r => active(r, c.now) && (fpMode || r.via !== 'fp'));   // dòng via=fp của bản cũ chỉ còn hiệu lực khi FP_BLOCK=1
  const mine = act.find(r => r.vid === vid);
  if (mine) return { blocked: true, reason: mine.reason || '', until: mine.expires_at || null, by: 'device' };
  const hit = fp && act.find(r => r.fp === fp && r.vid !== vid);
  if (!hit) return { blocked: false };
  if (!fpMode) return { blocked: false, suspect: { vid: hit.vid, name: hit.visitor_name || '' } };
  let known = true;   // ----- cách cũ (FP_BLOCK=1): mã mới chưa từng ghi nhận mà trùng fp máy bị ban → chặn cứng
  try { known = (await sget(c, 'devices?select=vid&vid=eq.' + encodeURIComponent(vid) + '&limit=1')).length > 0; } catch (e) { known = true; }
  if (known) return { blocked: false };
  try {
    await supsert(c, 'blocked_devices', 'vid', { vid: vid, fp: fp, reason: hit.reason, visitor_name: hit.visitor_name || '', expires_at: hit.expires_at || null, created_at: c.nowIso, via: 'fp' });
    const v = await sget(c, 'name_violations?select=count&visitor_id=eq.' + encodeURIComponent(hit.vid) + '&limit=1');
    if (v[0]) await supsert(c, 'name_violations', 'visitor_id', { visitor_id: vid, count: v[0].count || 1, last_at: c.nowIso });
  } catch (e) {}
  webhook({ title: CONFIG.prefix + '🕵️ Né ban (FP_BLOCK=1): đã chặn mã mới', color: 0xf5a623, timestamp: c.nowIso, fields: [
    { name: '🔑 Mã mới', value: code(vid) }, { name: '🔑 Trùng máy bị ban', value: code(hit.vid) }, { name: 'IP', value: code(ip), inline: true } ] });
  return { blocked: true, reason: hit.reason || '', until: hit.expires_at || null, by: 'fp' };
}

/* ================= KIỂM TRA TÊN ================= */
function escalation(level) {
  const t = [60e3, 3600e3, 86400e3, 7 * 86400e3, 30 * 86400e3, 365 * 86400e3, null];
  return t[Math.min(level - 1, t.length - 1)];
}

async function autoBan(c, p, name) {
  let lvl = 1, decayed = false;
  try {
    const g = await sget(c, 'name_violations?select=count,last_at&visitor_id=eq.' + encodeURIComponent(p.vid) + '&limit=1');
    if (g[0]) {
      const days = decayDays(), age = g[0].last_at ? Date.now() - new Date(g[0].last_at).getTime() : 0;
      if (days > 0 && age > days * 86400e3) { lvl = 1; decayed = true; } else lvl = (g[0].count || 0) + 1;
    }
    await supsert(c, 'name_violations', 'visitor_id', { visitor_id: p.vid, count: lvl, last_at: c.nowIso });
  } catch (e) {}
  const durMs = escalation(lvl);
  const expires = durMs == null ? null : new Date(Date.now() + durMs).toISOString();
  try { await banDevice(c, { vid: p.vid, fp: p.fp, reason: MSG.invalid, name: name, expires: expires, via: 'auto' }); } catch (e) {}
  try { await supsert(c, 'rename_flags', 'visitor_id', { visitor_id: p.vid, visitor_name: name, created_at: c.nowIso }); } catch (e) {}
  webhook({ title: CONFIG.prefix + '⚠️ Ban tự động (nhập tên sai)', color: 0xd33, timestamp: c.nowIso, fields: [
    { name: 'Tên đã nhập', value: cut(name, 100) || '—' }, { name: 'IP', value: code(p.ip), inline: true },
    { name: 'Lần vi phạm', value: '#' + lvl + (decayed ? ' (đã hồi phục về bậc 1)' : ''), inline: true }, { name: 'Hết hạn', value: expires ? fmtVN(expires) : 'vĩnh viễn', inline: true },
    { name: '🔑 Mã máy', value: code(p.vid) } ] });
  return { level: lvl, until: expires };
}

// Khóa ghim: tên hợp lệ → key chuẩn của danh sách lớp; tên ngoài danh sách (chỉ lọt nhờ whitelist) → 'b:<slug>'
const pinKey = (name, a) => (a && a.ok) ? a.key : 'b:' + nameSlug(name).slice(0, 60);
const pinHit = (mine, name, a) => !!mine && ((a.ok && mine.name_key === a.key) || (!!nameSlug(mine.visitor_name) && nameSlug(mine.visitor_name) === nameSlug(name)));
// Dấu "đã nhả" CHỈ có nghĩa khi tên đã được chuyển cho MÁY KHÁC (máy cũ không được giành lại).
// Không máy nào đang giữ tên (VD: dấu sót lại từ lần xóa log của bản cũ, hoặc admin nhả mà chưa ai nhập) → gỡ dấu, cho ghim lại bình thường.
async function isReleased(c, vid, key) {
  const enc = encodeURIComponent;
  try {
    const mark = await sget(c, 'name_released?select=vid&vid=eq.' + enc(vid) + '&name_key=eq.' + enc(key) + '&limit=1');
    if (!mark.length) return false;
    const holder = await sget(c, 'name_owners?select=vid&name_key=eq.' + enc(key) + '&vid=neq.' + enc(vid) + '&limit=1');
    if (holder.length) return true;
    try { await sdel(c, 'name_released', 'vid=eq.' + enc(vid) + '&name_key=eq.' + enc(key)); } catch (e) {}
    return false;
  } catch (e) { return false; }
}
// Nhả tên khỏi 1 thiết bị: ghi dấu "đã nhả" (vid cũ không ghim lại đúng tên đó), xóa ghim, xóa name_rejects của tên, bắt vid cũ nhập lại tên
async function releaseOwner(c, o, opts) {
  opts = opts || {};
  try { await supsert(c, 'name_released', 'vid,name_key', { vid: o.vid, name_key: o.name_key, created_at: c.nowIso }); } catch (e) { console.error('[release] chưa có bảng name_released?', e && e.message); }
  await sdel(c, 'name_owners', 'vid=eq.' + encodeURIComponent(o.vid));
  try { await sdel(c, 'name_rejects', 'name_key=eq.' + encodeURIComponent(o.name_key)); } catch (e) {}
  // chủ thật có thể đã gõ tên theo CÁCH KHÁC (VD ghim là "Huy", chủ thật từng gõ "Nguyễn Văn Huy") → quét mọi name_rejects cùng người trong danh sách lớp
  try {
    const mineIds = new Set(String(o.cands || '').split(';').filter(Boolean));
    if (mineIds.size) {
      const rj = await sget(c, 'name_rejects?select=vid,name_key&limit=1000');
      for (const r of rj) {
        if (String(r.name_key).indexOf(':') >= 0) continue;
        const ra = analyzeName(r.name_key + ' 11a1');
        if (ra.ok && ra.cands.some(x => mineIds.has(x))) { try { await sdel(c, 'name_rejects', 'vid=eq.' + encodeURIComponent(r.vid) + '&name_key=eq.' + encodeURIComponent(r.name_key)); } catch (e) {} }
      }
    }
  } catch (e) {}
  if (opts.flag !== false) { try { await supsert(c, 'rename_flags', 'visitor_id', { visitor_id: o.vid, visitor_name: o.visitor_name || '', created_at: c.nowIso }); } catch (e) {} }
}
// 2 máy chưa xác thực cùng ghim 1 lúc → sau khi ghi, sắp theo (created_at, vid) và xếp dần;
// các máy đã liên kết hợp lệ (via = link | sync-link | admin) của cùng 1 người được tính chung 1 chỗ trong lớp (tối đa max_devices).
async function lostRace(c, vid) {
  let rows; try { rows = await sget(c, 'name_owners?select=vid,cands,created_at,via&limit=1000'); } catch (e) { return false; }
  const list = rows.filter(r => String(r.cands || '')).sort((x, y) => String(x.created_at).localeCompare(String(y.created_at)) || String(x.vid).localeCompare(String(y.vid)));
  const acc = [], personCounts = new Map();
  const maxD = L.defaultMaxDevices();
  let lost = false;
  for (const r of list) {
    const cs = String(r.cands).split(';').filter(Boolean);
    const isLinkedDevice = r.via === 'link' || r.via === 'sync-link' || r.via === 'admin';
    if (cs.length === 1) {
      const pid = cs[0], cnt = personCounts.get(pid) || 0;
      if (cnt > 0) {
        if (isLinkedDevice && cnt < maxD) { personCounts.set(pid, cnt + 1); continue; }
        if (r.vid === vid) lost = true;
        continue;
      }
      acc.push(cs);
      if (!canAssign(acc)) { acc.pop(); if (r.vid === vid) lost = true; }
      else personCounts.set(pid, 1);
    } else {
      acc.push(cs);
      if (!canAssign(acc)) { acc.pop(); if (r.vid === vid) lost = true; }
    }
  }
  return lost;
}

// Ghim "chết": do người dùng tự ghim (không phải admin/whitelist), đã quá days ngày, máy không hoạt động trong days ngày và chưa từng có dòng log nào
async function pinIsDead(c, o, days) {
  const cutoff = Date.now() - days * 864e5, enc = encodeURIComponent;
  if (o.via === 'bypass' || o.via === 'admin' || !String(o.cands || '')) return false;
  if (!o.created_at || new Date(o.created_at).getTime() > cutoff) return false;
  try {
    const d = await sget(c, 'devices?select=last_at&vid=eq.' + enc(o.vid) + '&limit=1');
    if (d[0] && d[0].last_at && new Date(d[0].last_at).getTime() > cutoff) return false;
    return (await sget(c, 'access_logs?select=id&visitor_id=eq.' + enc(o.vid) + '&limit=1')).length === 0;
  } catch (e) { return false; }
}

// p = { vid, fp, hwfp, ip, name, link_code }. opts.ban = true CHỈ khi người dùng đang chủ động nhập tên (checkname / ack).
// Mặc định (ghi log thụ động) KHÔNG BAO GIỜ ban và không ghi name_rejects.
// Hỗ trợ liên kết tối đa 3 thiết bị / 1 người qua link_code (6 số) + đồng bộ 2 web (sync_token).
async function judgeName(c, p, opts) {
  const ban = !!(opts && opts.ban);
  const name = cut(p.name, 60), enc = encodeURIComponent;
  const givenCode = L.cleanLinkCode(p.link_code);
  const a = analyzeName(name), key = pinKey(name, a);
  let mine = null, dbOk = true;
  try { mine = (await sget(c, 'name_owners?select=*&vid=eq.' + enc(p.vid) + '&limit=1'))[0] || null; }
  catch (e) { dbOk = false; console.error('[judge] không đọc được name_owners:', e && e.message); }
  if (mine && pinHit(mine, name, a)) {   // 1) đã ghim đúng tên này vào vid → vào luôn, không phụ thuộc IP / whitelist
    const priv = /^b:/.test(String(mine.name_key || '')) || mine.via === 'bypass' || mine.via === 'admin';
    if (a.ok || priv) {
      const pid = L.singlePersonId(mine) || (priv ? String(mine.name_key || '') : '');
      return {
        ok: true,
        pinned: true,
        owner_name: mine.visitor_name || name,
        person_id: pid,
        sync_token: L.makeSyncToken(module.exports, { personId: pid, visitorName: mine.visitor_name || name, vid: p.vid })
      };
    }
    if (a.code === 'needtag' && String(mine.cands || '').split(';').some(x => (ROSTER_BY_ID.has(x) && ROSTER_BY_ID.get(x).tag) || (!ROSTER_BY_ID.has(x) && ROSTER.some(r => r.tag && r.norm === x)))) {
      return { ok: true, pinned: true, legacy: true, owner_name: mine.visitor_name || name };
    }
    try { await sdel(c, 'name_owners', 'vid=eq.' + enc(p.vid)); } catch (e) { console.error('[judge] không thu hồi được ghim cũ:', e && e.message); }
    mine = null;
  }
  // Thiết bị ĐÃ liên kết hợp lệ với 1 học sinh thì không được tự ý đổi sang tên khác nếu không có cờ rename của OP
  if (mine && dbOk) {
    const priv = /^b:/.test(String(mine.name_key || '')) || mine.via === 'bypass' || mine.via === 'admin';
    const curValid = analyzeName(mine.visitor_name || '').ok || priv;
    if (curValid) {
      let hasRenameFlag = false;
      try { hasRenameFlag = (await sget(c, 'rename_flags?select=visitor_id&visitor_id=eq.' + enc(p.vid) + '&limit=1')).length > 0; } catch (e) {}
      if (!hasRenameFlag) {
        return {
          ok: false,
          code: 'already_linked',
          passive: !ban,
          owner_name: mine.visitor_name || '',
          device: p.vid,
          message: 'Thiết bị này đã liên kết cố định với tên "' + (mine.visitor_name || mine.name_key) + '". Muốn đổi tên hoặc chuyển thiết bị cần Admin (OP) can thiệp.'
        };
      }
    }
  }
  // 2) whitelist (ip / mã máy / tên): nhập tên GÌ CŨNG ĐƯỢC — kiểm tra TRƯỚC mọi luật khác (danh sách lớp, trùng tên, "đã nhả", "đã từ chối").
  if ((await whiteInfo(c, p.ip, p.vid, name)).any) {
    if (dbOk) { try { await supsert(c, 'name_owners', 'vid', { vid: p.vid, name_key: key, visitor_name: name, cands: '', created_at: c.nowIso, via: 'bypass' }); } catch (e) { console.error('[pin] không ghim được (đã chạy supabase_migration_pin_device.sql chưa?):', e && e.message); } }
    return { ok: true, bypass: true, owner_name: name, person_id: key, sync_token: L.makeSyncToken(module.exports, { personId: key, visitorName: name, vid: p.vid }) };
  }
  if (!dbOk && !ban) return { ok: true, degraded: true };
  if (dbOk && await isReleased(c, p.vid, key)) return { ok: false, code: 'released', message: MSG.released };
  const rejKey = a.ok ? a.key : 'x:' + norm(name).slice(0, 60);
  const isRejected = async () => { try { return (await sget(c, 'name_rejects?select=vid&vid=eq.' + enc(p.vid) + '&name_key=eq.' + enc(rejKey) + '&limit=1')).length > 0; } catch (e) { return false; } };
  const markRejected = async () => { try { await supsert(c, 'name_rejects', 'vid,name_key', { vid: p.vid, name_key: rejKey, created_at: c.nowIso }); } catch (e) {} };

  if (!a.ok && a.code === 'needtag') return { ok: false, code: 'needtag', message: a.message || MSG.needtag, tags: a.tags, options: a.options, passive: !ban };   // thiếu đuôi ngày: hướng dẫn, KHÔNG ban
  // Quên gõ lớp 11A1 nhưng phần họ tên thật sự khớp học sinh trong lớp → nhắc thêm lớp 11A1, KHÔNG auto-ban oan!
  if (!a.ok && a.code === 'noclass') {
    const probe = analyzeName(name + ' 11a1');
    if (probe.ok || probe.code === 'needtag' || probe.code === 'choose') {
      return {
        ok: false,
        code: 'noclass',
        passive: !ban,
        options: probe.ok && probe.cands.length > 1 ? choicesFor(probe.cands) : (probe.options || undefined),
        message: 'Bạn quên nhập lớp 11A1! Hãy nhập kèm lớp — ví dụ: ' + name.trim() + ' 11A1'
      };
    }
  }
  if (!a.ok) {
    if (!ban) return { ok: false, code: 'invalid', passive: true, message: MSG.invalid };   // tên cũ trước khi có luật: chỉ bắt nhập lại, KHÔNG ban
    if (await isRejected()) return { ok: false, code: 'repeat', message: MSG.repeat };
    await markRejected();
    const bn = await autoBan(c, p, name);
    return { ok: false, code: 'invalid', message: MSG.invalid, ban: bn };
  }
  // Tên trùng nhiều người (VD "Anh" = 3 bạn): KHÔNG ghim chung nữa, bắt chọn đúng họ tên đầy đủ (không ban, không ghi name_rejects).
  if (a.cands.length > 1) return { ok: false, code: 'choose', message: MSG.choose, options: choicesFor(a.cands), passive: !ban };
  if (!dbOk) return { ok: true, degraded: true };

  const personId = a.cands[0];
  let others;
  try { others = await sget(c, 'name_owners?select=vid,cands,visitor_name,created_at,via&vid=neq.' + enc(p.vid) + '&limit=1000'); } catch (e) { return { ok: true, degraded: true }; }

  // Xử lý PIN_AUTOHEAL_DAYS cho ghim mồ côi "chết" nếu có bật
  let samePersonOwners = L.ownersOfPerson(others, personId);
  const mkLists = () => [a.cands].concat(L.collapseOwnersForAssign(others));
  let lists = mkLists();

  if (!canAssign(lists) && healDays() > 0 && !givenCode) {
    const near = others.filter(o => String(o.cands || '').split(';').some(x => a.cands.indexOf(x) >= 0)).sort((x, y) => String(x.created_at).localeCompare(String(y.created_at)));
    for (const o of near) {
      if (!(await pinIsDead(c, o, healDays()))) continue;
      try { await sdel(c, 'name_owners', 'vid=eq.' + enc(o.vid)); } catch (e) { continue; }
      others = others.filter(x => x !== o);
      samePersonOwners = L.ownersOfPerson(others, personId);
      lists = mkLists();
      webhook({ title: CONFIG.prefix + '🧹 Tự dọn ghim tên "chết" (PIN_AUTOHEAL_DAYS)', color: 0x6b7280, timestamp: c.nowIso, fields: [
        { name: 'Tên đã ghim', value: o.visitor_name || '—', inline: true }, { name: '🔑 Mã máy bị gỡ ghim', value: code(o.vid) },
        { name: 'Lý do', value: 'Ghim > ' + healDays() + ' ngày, máy chưa từng có log và không hoạt động. Nhường chỗ cho máy ' + code(p.vid) } ] });
      if (canAssign(lists)) break;
    }
  }

  // Nhánh LIÊN KẾT THIẾT BỊ THỨ 2 / THỨ 3 BẰNG MÃ XÁC NHẬN 6 SỐ (khi tên đã có >=1 thiết bị giữ)
  if (samePersonOwners.length > 0 && givenCode && ban) {
    const rl = await L.checkCodeRateLimit(module.exports, c, p.vid, personId);
    if (rl.blocked) {
      return {
        ok: false,
        code: 'rate_limited',
        device: p.vid,
        message: 'Bạn đã nhập sai mã xác nhận quá 5 lần. Vui lòng đợi 15 phút hoặc gửi mã máy bên dưới cho admin (OP) hỗ trợ.'
      };
    }
    const { code: expectedCode, cfg } = await L.getCodeForPerson(module.exports, c, personId);
    if (cfg.locked) {
      return {
        ok: false,
        code: 'op_locked',
        op_required: true,
        device_count: samePersonOwners.length,
        max_devices: cfg.max_devices,
        device: p.vid,
        message: 'Quyền tự liên kết của tên này đang khóa. Hãy gửi mã thiết bị bên dưới cho admin (OP) để được thêm hoặc đổi thiết bị.'
      };
    }
    if (samePersonOwners.length >= cfg.max_devices) {
      return {
        ok: false,
        code: 'max_devices',
        op_required: true,
        device_count: samePersonOwners.length,
        max_devices: cfg.max_devices,
        device: p.vid,
        message: 'Tên "' + rosterLabel(personId) + '" đã đạt tối đa ' + samePersonOwners.length + '/' + cfg.max_devices + ' thiết bị. Vui lòng liên hệ admin (OP) để gỡ bớt hoặc đổi thiết bị.'
      };
    }
    if (!L.safeEqStr(givenCode, expectedCode)) {
      await L.recordFailedCode(module.exports, c, p.vid, personId);
      return {
        ok: false,
        code: 'bad_code',
        need_link_code: true,
        device_count: samePersonOwners.length,
        max_devices: cfg.max_devices,
        device: p.vid,
        message: 'Mã xác nhận 6 số chưa đúng! Hãy kiểm tra lại mã liên kết (hoặc gửi mã máy bên dưới nhờ admin OP cấp mã).'
      };
    }
    // Kiểm tra vẫn còn chỗ hợp lệ trong danh sách lớp (khi bỏ qua các máy cùng personId)
    const listsWithoutSelf = [[personId]].concat(L.collapseOwnersForAssign(others).filter(cs => !(cs.length === 1 && cs[0] === personId)));
    if (!canAssign(listsWithoutSelf)) {
      return { ok: false, code: 'taken', device: p.vid, message: MSG.taken };
    }
    try {
      await supsert(c, 'name_owners', 'vid', { vid: p.vid, name_key: a.key, visitor_name: name, cands: personId, created_at: c.nowIso, via: 'link' });
    } catch (e) {
      console.error('[link] không ghim được thiết bị liên kết:', e && e.message);
      return { ok: false, code: 'db', message: 'Lỗi lưu liên kết thiết bị, hãy thử lại.' };
    }
    await L.clearCodeFailures(module.exports, c, p.vid, personId);
    try { await sdel(c, 'name_rejects', 'vid=eq.' + enc(p.vid) + '&name_key=eq.' + enc(a.key)); } catch (e) {}
    try { await sdel(c, 'rename_flags', 'visitor_id=eq.' + enc(p.vid)); } catch (e) {}
    const newCount = samePersonOwners.length + 1;
    webhook({
      title: CONFIG.prefix + '🔗 Đã liên kết thiết bị ' + newCount + '/' + cfg.max_devices,
      color: 0x10b981,
      timestamp: c.nowIso,
      fields: [
        { name: '👤 Học sinh', value: rosterLabel(personId) + ' (' + name + ')', inline: true },
        { name: '📱 Thiết bị', value: newCount + '/' + cfg.max_devices, inline: true },
        { name: '🌐 IP', value: code(p.ip), inline: true },
        { name: '🔑 Mã máy vừa liên kết', value: code(p.vid) }
      ]
    });
    return {
      ok: true,
      pinned: true,
      linked: true,
      owner_name: name,
      person_id: personId,
      device_count: newCount,
      max_devices: cfg.max_devices,
      sync_token: L.makeSyncToken(module.exports, { personId, visitorName: name, vid: p.vid })
    };
  }

  const taken = async () => {
    const { cfg } = await L.getCodeForPerson(module.exports, c, personId);
    const devCnt = samePersonOwners.length;
    const canLinkMore = !cfg.locked && devCnt > 0 && devCnt < cfg.max_devices;
    const extraMeta = {
      need_link_code: canLinkMore,
      op_required: !!cfg.locked || devCnt >= cfg.max_devices,
      device_count: devCnt,
      max_devices: cfg.max_devices,
      person_label: rosterLabel(personId)
    };
    if (!ban) return Object.assign({ ok: false, code: 'taken', passive: true, message: MSG.taken }, extraMeta);
    const rej = await isRejected();
    if (!rej) await markRejected();
    const blk = others.filter(o => String(o.cands || '').split(';').some(x => a.cands.indexOf(x) >= 0));
    const fl = [{ name: 'Tên nhập', value: name || '—' }, { name: 'IP', value: code(p.ip), inline: true }, { name: '🔑 Mã máy MỚI (máy vừa cần liên kết)', value: code(p.vid) }];
    if (blk.length) fl.push({ name: '🔒 Máy đang liên kết (' + blk.length + '/' + cfg.max_devices + ')', value: blk.slice(0, 4).map(o => code(o.vid) + ' · ' + (o.visitor_name || '—')).join('\n') + (blk.length > 4 ? '\n… và ' + (blk.length - 4) + ' máy nữa' : '') });
    if (blk.length === 1) fl.push({ name: '👉 Chuyển / thêm máy (OP)', value: code('/' + CONFIG.cmd + 'freename target:' + blk[0].vid + ' to:' + p.vid) + '\nhoặc ' + code('/' + CONFIG.cmd + 'thietbi them ten:' + rosterLabel(personId) + ' vid:' + p.vid) });
    else fl.push({ name: '👉 Quản lý thiết bị (OP)', value: 'Dùng ' + code('/' + CONFIG.cmd + 'thietbi xem') + ' hoặc ' + code('/' + CONFIG.cmd + 'freename target:' + p.vid) });
    webhook({ title: CONFIG.prefix + '🪪 Yêu cầu liên kết / trùng tên (' + blk.length + '/' + cfg.max_devices + ' máy)', color: 0xf5a623, timestamp: c.nowIso, fields: fl });
    return Object.assign(rej ? { ok: false, code: 'repeat', message: MSG.repeat } : { ok: false, code: 'taken', message: MSG.taken }, extraMeta);
  };

  if (!canAssign(lists)) return taken();
  try { await supsert(c, 'name_owners', 'vid', { vid: p.vid, name_key: a.key, visitor_name: name, cands: a.cands.join(';'), created_at: c.nowIso, via: 'pin' }); }
  catch (e) { console.error('[pin] không ghim được (đã chạy supabase_migration_pin_device.sql chưa?):', e && e.message); return { ok: true, degraded: true }; }
  if (await lostRace(c, p.vid)) { try { await sdel(c, 'name_owners', 'vid=eq.' + enc(p.vid)); } catch (e) {} return taken(); }
  try { await sdel(c, 'name_rejects', 'vid=eq.' + enc(p.vid) + '&name_key=eq.' + enc(a.key)); } catch (e) {}
  if (mine && mine.vid === p.vid) { /* đã ghi đè sau khi có cờ rename */ }
  const { code: firstCode, formatted: firstCodeFmt, cfg } = await L.getCodeForPerson(module.exports, c, personId);
  return {
    ok: true,
    pinned: true,
    created: true,
    first_link: true,
    owner_name: name,
    person_id: personId,
    link_code: firstCode,
    link_code_fmt: firstCodeFmt,
    device_count: 1,
    max_devices: cfg.max_devices,
    sync_token: L.makeSyncToken(module.exports, { personId, visitorName: name, vid: p.vid })
  };
}

// Tên hiển thị của vid ĐÃ XÁC THỰC (lấy từ bảng ghim tên, không tin tên do client gửi) — dùng cho views / downloads / files
async function nameOf(c, vid) {
  const enc = encodeURIComponent;
  try { const o = await sget(c, 'name_owners?select=visitor_name&vid=eq.' + enc(vid) + '&limit=1'); if (o[0] && o[0].visitor_name) return o[0].visitor_name; } catch (e) {}
  try { const d = await sget(c, 'devices?select=visitor_name&vid=eq.' + enc(vid) + '&limit=1'); if (d[0] && d[0].visitor_name) return d[0].visitor_name; } catch (e) {}
  return '';
}

module.exports = {
  PRESENCE_WRITE_MS, ONLINE_WINDOW_MS, healDays, pinIsDead, choicesFor, CONFIG, NAME_LIST, ROSTER, ROSTER_BY_ID, rosterLabel, normTag, norm, analyzeName, validName, canAssign, MSG, escalation, decayDays, FP_BLOCK,
  cut, validIp, cleanId, cleanFp, fmtVN, active, makeCtx, sget, supsert, sdel, webhook,
  resolveVid, tokenFor, parseToken, recordDevice, touchDevice, warnEvasion, banDevice, unbanDevice, banStatus, ipBan, autoBan, judgeName,
  pinKey, pinHit, isReleased, releaseOwner, nameOf, isBypass, L,
  postHook, flush, keepAlive, withFlush, code, nameSlug, loadWhitelist, whiteInfo, clip
};
