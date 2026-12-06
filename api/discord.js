require('./_lib/env');
// POST /api/discord — QUIZGAME BOT (bot Discord RIÊNG của quizgame, KHÔNG dùng chung với bot của web Git)
// Lệnh có tiền tố q: /qlog /qtimkiem /qstatus /qbans /qban /qunban /qrename /qunrename /qxoa /qexport /qthongke /qwhoami /qhelp /qbandevice /qunbandevice /qwhitelist /qunwhitelist /qfreename
// Env (đặt ở project Vercel của QUIZGAME): DISCORD_PUBLIC_KEY, DISCORD_ADMIN_IDS, SUPABASE_URL, SUPABASE_SERVICE_KEY, DISCORD_ADMIN_WEBHOOK
module.exports.config = { api: { bodyParser: false } };

const crypto = require('crypto');
const G = require('./_lib/guard');
const DN = require('./_lib/devname');
const devLabel = (e) => { try { return DN.fromRow(e) || e.device_label; } catch (x) { return e.device_label; } };
const env = k => process.env[k] || '';
const cut = (v, n) => String(v == null ? '' : v).slice(0, n);
const validIp = ip => /^[0-9a-fA-F:.]{3,64}$/.test(ip || '');
const fmtVN = iso => { try { return new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }); } catch (e) { return iso; } };
const PAGE = 4;
const CMD_PREFIX = G.CONFIG.cmd || '';
const C = n => '/' + CMD_PREFIX + n;   // tên lệnh hiển thị đúng với từng bot (/freename · /qfreename)
const baseCmd = n => { n = String(n || ''); return CMD_PREFIX ? (n.indexOf(CMD_PREFIX) === 0 ? n.slice(CMD_PREFIX.length) : '') : n; };

/* Màu cho các loại embed */
const CLR = { info: 0x2fbf8f, ok: 0x2a9d5c, warn: 0xf5a623, danger: 0xd33, muted: 0x6b7280 };

function readRaw(req) {
  if (typeof req.body === 'string') return Promise.resolve(req.body);
  if (Buffer.isBuffer(req.body)) return Promise.resolve(req.body.toString('utf8'));
  return new Promise((res, rej) => {
    let d = ''; req.setEncoding('utf8');
    req.on('data', c => { d += c; if (d.length > 1e6) { req.destroy(); rej(new Error('too large')); } });
    req.on('end', () => res(d)); req.on('error', rej);
  });
}

function verify(raw, sig, ts) {
  const pk = env('DISCORD_PUBLIC_KEY');
  if (!pk || !sig || !ts) return false;
  try {
    const prefix = Buffer.from('302a300506032b6570032100', 'hex');
    const key = crypto.createPublicKey({ key: Buffer.concat([prefix, Buffer.from(pk, 'hex')]), format: 'der', type: 'spki' });
    return crypto.verify(null, Buffer.from(ts + raw), key, Buffer.from(sig, 'hex'));
  } catch (e) { return false; }
}

function sb() {
  const u = env('SUPABASE_URL').replace(/\/$/, '') + '/rest/v1/';
  const k = env('SUPABASE_SERVICE_KEY');
  return { u, h: { apikey: k, Authorization: 'Bearer ' + k, 'Content-Type': 'application/json' } };
}
async function sbGet(p) {
  const { u, h } = sb();
  const r = await fetch(u + p, { headers: h, cache: 'no-store' });
  if (!r.ok) throw new Error('db ' + r.status);
  return r.json();
}
async function sbHeadCount(p) {
  const { u, h } = sb();
  const r = await fetch(u + p, { method: 'HEAD', headers: Object.assign({ Prefer: 'count=exact' }, h) });
  if (!r.ok) throw new Error('db ' + r.status);
  const cr = r.headers.get('content-range') || '0/0';
  return parseInt(cr.split('/')[1] || '0', 10) || 0;
}
async function sbUpsert(t, k, row) {
  const { u, h } = sb();
  const r = await fetch(u + t + '?on_conflict=' + k, {
    method: 'POST',
    headers: Object.assign({ Prefer: 'resolution=merge-duplicates,return=minimal' }, h),
    body: JSON.stringify(row)
  });
  if (!r.ok) throw new Error('db ' + r.status);
}
async function sbDelete(t, q) {
  const { u, h } = sb();
  const r = await fetch(u + t + '?' + q, { method: 'DELETE', headers: h });
  if (!r.ok) throw new Error('db ' + r.status);
}

function parseDuration(s) {
  if (!s) return { amount: 1, unit: 'day', forever: false };
  s = String(s).trim().toLowerCase();
  if (['forever', 'inf', 'vĩnhviễn', 'vinhvien', 'vv'].includes(s)) return { forever: true };
  const m = s.match(/^(\d+)\s*([a-zà-ỹ]+)$/i);
  if (!m) return { invalid: true };
  const n = parseInt(m[1], 10), u = m[2];
  const map = {
    s: 'second', sec: 'second', second: 'second', 'giây': 'second', giay: 'second',
    m: 'minute', min: 'minute', minute: 'minute', 'phút': 'minute', phut: 'minute',
    h: 'hour', hour: 'hour', 'giờ': 'hour', gio: 'hour',
    d: 'day', day: 'day', 'ngày': 'day', ngay: 'day',
    w: 'week', week: 'week', 'tuần': 'week', tuan: 'week',
    mo: 'month', month: 'month', 'tháng': 'month', thang: 'month',
    y: 'year', year: 'year', 'năm': 'year', nam: 'year'
  };
  if (!map[u]) return { invalid: true };
  return { amount: n, unit: map[u], forever: false };
}
function calcExpires(o) {
  if (o.forever) return null;
  const n = parseInt(o.amount, 10);
  if (!(n > 0 && n <= 999)) return null;
  const d = new Date();
  if (o.unit === 'second') d.setTime(d.getTime() + n * 1000);
  else if (o.unit === 'minute') d.setTime(d.getTime() + n * 60000);
  else if (o.unit === 'hour') d.setUTCHours(d.getUTCHours() + n);
  else if (o.unit === 'day') d.setUTCDate(d.getUTCDate() + n);
  else if (o.unit === 'week') d.setUTCDate(d.getUTCDate() + 7 * n);
  else if (o.unit === 'month') d.setUTCMonth(d.getUTCMonth() + n);
  else if (o.unit === 'year') d.setUTCFullYear(d.getUTCFullYear() + n);
  return d.toISOString();
}

function checkAdmin(it) {
  const list = env('DISCORD_ADMIN_IDS').split(',').map(x => x.trim()).filter(Boolean);
  const uid = (it.member && it.member.user && it.member.user.id) || (it.user && it.user.id) || '';
  if (!list.length) return { ok: false, needSetup: true, uid: uid };
  return { ok: list.includes(uid), uid: uid };
}
function denyMsg(a, what) {
  if (a.needSetup) {
    return eph('', { embeds: [{
      title: '⛔ Chưa cấu hình quyền admin',
      color: CLR.danger,
      description: 'Bot chưa được cấu hình quyền admin.\n\n**Discord ID của bạn:** `' + a.uid + '`\n\n💡 Thêm ID này vào biến môi trường `DISCORD_ADMIN_IDS` trên Vercel, redeploy rồi thử lại.'
    }] });
  }
  return eph('', { embeds: [{
    title: '⛔ Không có quyền',
    color: CLR.danger,
    description: 'Bạn không có quyền dùng ' + (what || 'lệnh') + ' này.\n\n**ID của bạn:** `' + a.uid + '`'
  }] });
}

function reply(content, opts) {
  const d = { content: String(content || '').slice(0, 1990) };
  if (opts) {
    if (opts.embeds) d.embeds = opts.embeds;
    if (opts.components) d.components = opts.components;
    if (opts.flags) d.flags = opts.flags;
  }
  return { type: 4, data: d };
}
function eph(content, opts) { return reply(content, Object.assign({ flags: 64 }, opts || {})); }
function withTimeout(p, ms, fallback) {
  let t;
  return Promise.race([p, new Promise(r => { t = setTimeout(() => r(fallback), ms); })]).finally(() => clearTimeout(t));
}

/* ========== HELPER: Embed thông báo thành công / lỗi đơn giản ========== */
function okEmbed(title, fields, desc) {
  const e = { title, color: CLR.ok, timestamp: new Date().toISOString(), fields: fields || [] };
  if (desc) e.description = desc;
  return e;
}
function errEmbed(title, desc) {
  return { title, color: CLR.danger, description: desc, timestamp: new Date().toISOString() };
}
function infoEmbed(title, desc, fields) {
  const e = { title, color: CLR.info, timestamp: new Date().toISOString() };
  if (desc) e.description = desc;
  if (fields) e.fields = fields;
  return e;
}
function warnEmbed(title, desc, fields) {
  const e = { title, color: CLR.warn, timestamp: new Date().toISOString() };
  if (desc) e.description = desc;
  if (fields) e.fields = fields;
  return e;
}
function adminFooter(it) {
  const name = (it.member && it.member.user && it.member.user.username) || 'admin';
  return '👤 ' + name;
}

/* ========== EMBED LOG (trong /log, /timkiem) ========== */
function logEmbed(e) {
  const fields = [
    { name: '📍 Màn', value: String(e.subject || '—').slice(0, 80), inline: true },
    { name: '🌐 IP', value: '`' + String(e.ip || '—').slice(0, 60) + '`', inline: true },
    { name: '📱 Thiết bị', value: String(devLabel(e) || e.device || '—').slice(0, 100), inline: false },
    { name: '🔑 Mã máy (bấm vào để copy)', value: G.code(e.visitor_id), inline: false }
  ];
  return {
    color: 0x2fbf8f,
    author: { name: '🎮 ' + String(e.visitor_name || '(chưa có tên)').slice(0, 90) },
    description: '🕐 ' + fmtVN(e.created_at),
    fields: fields
  };
}

/* ========== PHÂN TRANG ========== */
const joinLines = (arr, max) => { let out = '', n = 0; for (const l of arr) { if ((out + l).length + 1 > max) break; out += (out ? '\n' : '') + l; n++; } return (out || '_không có_') + (n < arr.length ? '\n… và ' + (arr.length - n) + ' mục nữa' : ''); };
function pagiRow(cmd, page, total, extra) {
  const last = Math.max(0, total - 1), enc = extra ? ':' + extra : '';
  const mk = (act, label, target, style, disabled) => ({
    type: 2, style: style, label: label, disabled: !!disabled,
    custom_id: cmd + ':' + act + ':' + target + ':' + total + enc
  });
  return [{
    type: 1,
    components: [
      mk('f', '⏮ Đầu', 0, 2, page <= 0),
      mk('p', '◀ Trước', Math.max(0, page - 1), 1, page <= 0),
      mk('n', 'Sau ▶', Math.min(last, page + 1), 1, page >= last),
      mk('l', 'Cuối ⏭', last, 2, page >= last)
    ]
  }];
}
function pagiInfo(page, total) { return '📄 Trang **' + (page + 1) + '/' + Math.max(1, total) + '**'; }

function parseCid(cid) {
  const p = String(cid || '').split(':');
  const i = /^[fpnl]$/.test(p[1] || '') ? 2 : 1;
  const page = parseInt(p[i], 10), total = parseInt(p[i + 1], 10);
  return {
    cmd: p[0],
    page: Number.isFinite(page) ? page : 0,
    total: Math.max(1, Number.isFinite(total) ? total : 1),
    enc: p.slice(i + 2).join(':')
  };
}
const encodeQ = q => Buffer.from(q).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const decodeQ = s => { try { return s ? Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8') : ''; } catch (e) { return ''; } };
function clampQ(q, maxBytes) {
  let out = '', n = 0;
  for (const ch of String(q)) { const b = Buffer.byteLength(ch); if (n + b > maxBytes) break; out += ch; n += b; }
  return out;
}
function searchClause(q) {
  const pat = '*' + q.replace(/[\\%,()]/g, m => '\\' + m) + '*';
  return '(visitor_name.ilike.' + pat + ',visitor_id.ilike.' + pat + ',ip.ilike.' + pat + ',subject.ilike.' + pat + ',device_label.ilike.' + pat + ',device_model.ilike.' + pat + ')';
}

async function fetchPage(filter, page, total) {
  const getRows = p => sbGet('access_logs?select=*&order=created_at.desc&limit=' + PAGE + '&offset=' + (p * PAGE) + filter);
  let p = Math.max(0, page), rows;
  if (total == null) {
    let cnt;
    const arr = await Promise.all([sbHeadCount('access_logs?select=id' + filter), getRows(p)]);
    cnt = arr[0]; rows = arr[1];
    if (!cnt) return null;
    total = Math.max(1, Math.ceil(cnt / PAGE));
    if (p > total - 1) { p = total - 1; rows = await getRows(p); }
  } else {
    total = Math.max(1, total); p = Math.min(total - 1, p); rows = await getRows(p);
  }
  return { rows: rows, page: p, total: total };
}
async function buildPageLog(page, total) {
  const r = await fetchPage('', page, total);
  if (!r) return { content: '📭 Chưa có log nào.', embeds: [], components: [] };
  return { content: pagiInfo(r.page, r.total), embeds: r.rows.map(logEmbed), components: pagiRow('lg', r.page, r.total) };
}
async function buildPageSearch(page, q, total) {
  const r = await fetchPage('&or=' + encodeURIComponent(searchClause(q)), page, total);
  if (!r) return { content: '🔍 Không có kết quả cho `' + q + '`.', embeds: [], components: [] };
  return { content: '🔍 `' + q + '` — ' + pagiInfo(r.page, r.total), embeds: r.rows.map(logEmbed), components: pagiRow('tk', r.page, r.total, encodeQ(q)) };
}

// Gửi qua guard: xếp hàng, tự gửi lại khi bị Discord giới hạn (429), và withFlush đợi gửi xong mới trả lời bot
function notifyAdmin(embed) { return G.webhook(embed); }

/* ========== HELPER: tìm UUID đầy đủ từ tiền tố ========== */
async function resolveVid(prefix, table) {
  try {
    const rows = await sbGet(table + '?select=visitor_id,visitor_name,ip,created_at&visitor_id=ilike.' + encodeURIComponent(prefix) + '*&order=created_at.desc&limit=10');
    if (rows.length === 0) return { ok: false, error: 'notfound' };
    if (rows.length === 1) return { ok: true, vid: rows[0].visitor_id, info: rows[0], multiple: false };
    return { ok: true, vid: rows[0].visitor_id, info: rows[0], multiple: true, total: rows.length };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/* ========== COMMANDS ========== */
async function cmdLog(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a);
  const data = await buildPageLog(0);
  return reply(data.content, { embeds: data.embeds, components: data.components });
}
async function cmdSearch(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a);
  const q = clampQ(optVal(it, 'query'), 60);
  if (!q) return eph('', { embeds: [errEmbed('❌ Thiếu từ khóa', 'Bạn cần nhập từ khóa để tìm kiếm.')] });
  const data = await buildPageSearch(0, q);
  return reply(data.content, { embeds: data.embeds, components: data.components });
}
// bỏ dấu, hoa/thường, bỏ "11a1", chuẩn hóa đuôi ngày ("21/06" → "21/6")
const stripCls = s => G.norm(s).replace(/(?<!\d)11\s*a1(?!\d)/g, ' ').replace(/(?<!\d)\d{1,2}\s*[\/\-.]\s*\d{1,2}(?!\d)/g, m => G.normTag(m) || m).replace(/\s+/g, ' ').trim();
const sortedWords = s => s.split(' ').filter(Boolean).sort().join(' ');
const prefixTokens = (hay, n) => { const ht = hay.split(' ').filter(Boolean); return n.split(' ').filter(Boolean).every(t => ht.some(h => h.indexOf(t) === 0)); };
// Tên người dùng gõ có khớp 1 chuỗi tên không? exact = cùng bộ từ (mọi thứ tự); loose = mỗi từ gõ là tiền tố của 1 từ trong tên
const nameExact = (hay, n) => !!hay && sortedWords(stripCls(hay)) === sortedWords(n);
const nameLoose = (hay, n) => !!hay && prefixTokens(stripCls(hay), n);
function pickByName(list, getNames, target) {
  const n = stripCls(target); if (n.length < 2) return [];
  const ex = list.filter(x => getNames(x).some(h => nameExact(h, n)));
  return ex.length ? ex : list.filter(x => getNames(x).some(h => nameLoose(h, n)));
}
// name_owners: so với name_key, từng người trong danh sách lớp (cands) và tên đã nhập
const ownerNames = o => [String(o.name_key || '').replace(/^b:/, '').replace(/#/g, ' '), o.visitor_name].concat(String(o.cands || '').split(';').filter(Boolean).map(id => { const r = G.ROSTER_BY_ID.get(id); return r ? r.norm + (r.tag ? ' ' + r.tag : '') : id.replace(/#/g, ' '); }));
const matchOwners = (rows, target) => pickByName(rows, ownerNames, target);
const personOf = o => {   // người trong danh sách lớp mà tên này có thể là
  const cs = String(o.cands || '').split(';').filter(Boolean);
  if (!cs.length) return '— (tên lọt nhờ whitelist, không thuộc danh sách lớp)';
  return cs.slice(0, 3).map(G.rosterLabel).join(' / ') + (cs.length > 3 ? ' …' : '');
};
// Máy MỚI vừa bị báo "tên đã có người dùng" (mã này hiện trên web + trong thông báo admin) KHÔNG nằm trong name_owners vì nó chưa giữ tên nào.
// Tra ngược: máy đó đã xin những tên nào (name_rejects / devices) → máy nào đang giữ người đó trong danh sách lớp.
async function blockersOfDevice(owners, prefix) {
  const pre = encodeURIComponent(prefix) + '*';
  const [rej, devs, flags] = await Promise.all([
    sbGet('name_rejects?select=vid,name_key,created_at&vid=ilike.' + pre + '&order=created_at.desc&limit=50').catch(() => []),
    sbGet('devices?select=vid,visitor_name&vid=ilike.' + pre + '&limit=10').catch(() => []),
    // máy mới bị "taken" khi ghi log THỤ ĐỘNG (chưa từng checkname) không có name_rejects; log.js lưu tên đã thử vào rename_flags → dùng làm nguồn thứ 3
    sbGet('rename_flags?select=visitor_id,visitor_name&visitor_id=ilike.' + pre + '&limit=10').catch(() => [])
  ]);
  const vids = Array.from(new Set(rej.map(r => r.vid).concat(devs.map(d => d.vid), flags.map(f => f.visitor_id))));
  if (!vids.length) return null;
  if (vids.length > 1) return { rows: [], via: 'device', ambiguous: vids };
  const vid = vids[0], dev = { vid: vid, name: ((devs.find(d => d.vid === vid) || {}).visitor_name) || '' };
  const tried = [];
  rej.forEach(r => { if (String(r.name_key).indexOf(':') < 0) tried.push(G.analyzeName(r.name_key + ' 11a1')); });   // name_key = các từ đã sắp xếp; bỏ khóa 'x:' / 'b:'
  if (dev.name) tried.push(G.analyzeName(dev.name));
  flags.filter(f => f.visitor_id === vid && f.visitor_name).forEach(f => tried.push(G.analyzeName(f.visitor_name)));
  for (const a of tried) {
    if (!a.ok) continue;
    const blk = owners.filter(o => o.vid !== vid && String(o.cands || '').split(';').some(x => a.cands.indexOf(x) >= 0));
    if (blk.length) return { rows: blk, via: 'device', dev: dev, tryKey: a.key };
  }
  return { rows: [], via: 'device', dev: dev };
}
// Trả { rows, via, dev?, tryKey?, ambiguous? }:  via = 'owner' (mã máy đang giữ tên) · 'name' (tên, không phân biệt dấu) · 'device' (mã máy MỚI bị từ chối → rows = các máy đang chặn nó)
async function findOwners(target) {
  target = String(target || '').trim();
  const rows = await sbGet('name_owners?select=*&order=created_at.desc&limit=1000');
  const idLike = /^[A-Za-z0-9_-]{4,64}$/.test(target);   // mã máy cũ (do trình duyệt cũ tự sinh) có thể chứa chữ ngoài a–f
  if (idLike) {   // thử mã máy trước; không ra thì mới thử tên (VD tên "Dede" toàn chữ a–f)
    const t = target.toLowerCase(), hit = rows.filter(r => String(r.vid).toLowerCase().indexOf(t) === 0);
    if (hit.length) return { rows: hit, via: 'owner' };
  }
  const byName = matchOwners(rows, target);
  if (byName.length) return { rows: byName, via: 'name' };
  if (idLike && target.length >= 6) { const d = await blockersOfDevice(rows, target); if (d) return d; }
  return { rows: [], via: '' };
}

async function cmdAutocomplete(it) {
  if (baseCmd(it.data && it.data.name) === 'thongbao') { try { return await Ann.autocomplete(it); } catch (e) { return { type: 8, data: { choices: [] } }; } }
  if (baseCmd(it.data && it.data.name) === 'thietbi') { try { return await Lnk.autocomplete(it); } catch (e) { return { type: 8, data: { choices: [] } }; } }
  if (baseCmd(it.data && it.data.name) === 'trandau') { try { return await Duel.autocomplete(it); } catch (e) { return { type: 8, data: { choices: [] } }; } }
  if (['nhac', 'changenhac'].includes(baseCmd(it.data && it.data.name))) { try { return await Mus.autocomplete(it); } catch (e) { return { type: 8, data: { choices: [] } }; } }
  const a = checkAdmin(it); if (!a.ok) return { type: 8, data: { choices: [] } };
  const name = baseCmd(it.data && it.data.name);
  const opts = it.data.options || [];
  const focused = opts.find(o => o.focused) || opts[0] || {};
  const q = String(focused.value || '').trim();
  const ch = (label, value) => ({ name: String(label).slice(0, 100), value: String(value).slice(0, 100) });
  let choices = [];
  try {
    if (name === 'freename' && focused.name === 'target') {          // "Tên · 8 ký tự đầu mã máy" lấy từ name_owners
      const rows = await sbGet('name_owners?select=vid,visitor_name,name_key,cands&order=created_at.desc&limit=1000');
      const list = q ? (/^[0-9a-f-]{2,64}$/i.test(q) && rows.some(r => r.vid.indexOf(q.toLowerCase()) === 0) ? rows.filter(r => r.vid.indexOf(q.toLowerCase()) === 0) : matchOwners(rows, q)) : rows;
      choices = list.slice(0, 25).map(r => ch((r.visitor_name || r.name_key) + ' · ' + String(r.vid).slice(0, 8), r.vid));
    } else if (name === 'freename' && focused.name === 'to') {       // máy nhận tên: thiết bị vào gần đây
      const rows = await sbGet('devices?select=vid,visitor_name,last_ip,last_at&order=last_at.desc&limit=200');
      const t = q.toLowerCase();
      choices = rows.filter(r => !t || r.vid.indexOf(t) === 0 || nameLoose(r.visitor_name, stripCls(q))).slice(0, 25)
        .map(r => ch((r.visitor_name || '(chưa có tên)') + ' · ' + String(r.vid).slice(0, 8) + ' · ' + (r.last_ip || '—'), r.vid));
    } else if ((name === 'rename' || name === 'bandevice') && focused.name === 'vid') {
      const rows = await sbGet('devices?select=vid,visitor_name,last_ip,last_at&order=last_at.desc&limit=200');
      const t = q.toLowerCase();
      choices = rows.filter(r => !t || String(r.vid).toLowerCase().indexOf(t) === 0 || nameLoose(r.visitor_name, stripCls(q))).slice(0, 25)
        .map(r => ch((r.visitor_name || '(chưa có tên)') + ' · ' + String(r.vid).slice(0, 8) + ' · ' + (r.last_ip || '—'), r.vid));
    } else if (name === 'unrename' && focused.name === 'vid') {
      const rows = await sbGet('rename_flags?select=visitor_id,visitor_name&order=created_at.desc&limit=100');
      const t = q.toLowerCase();
      choices = rows.filter(r => !t || String(r.visitor_id).toLowerCase().indexOf(t) === 0 || nameLoose(r.visitor_name, stripCls(q))).slice(0, 25)
        .map(r => ch((r.visitor_name || '(chưa có tên)') + ' · ' + String(r.visitor_id).slice(0, 8), r.visitor_id));
    } else if (name === 'unbandevice' && focused.name === 'vid') {
      const act = '&or=' + encodeURIComponent('(expires_at.is.null,expires_at.gt.' + new Date().toISOString() + ')');
      const rows = await sbGet('blocked_devices?select=vid,visitor_name,reason&order=created_at.desc&limit=100' + act);
      const t = q.toLowerCase();
      choices = rows.filter(r => !t || String(r.vid).toLowerCase().indexOf(t) === 0 || nameLoose(r.visitor_name, stripCls(q))).slice(0, 25)
        .map(r => ch((r.visitor_name || '(chưa có tên)') + ' · ' + String(r.vid).slice(0, 8), r.vid));
    } else if (name === 'ten' && focused.name === 'ten') {
      const nq = G.norm(q);
      choices = G.ROSTER.filter(r => !nq || r.norm.includes(nq) || G.norm(r.label).includes(nq)).slice(0, 25)
        .map(r => ch(r.label, r.label));
    } else {                                                          // /timkiem (gợi ý cũ)
      const rows = await sbGet('access_logs?select=visitor_name,visitor_id,ip&order=created_at.desc&limit=200');
      const seen = new Set(), lq = q.toLowerCase();
      outer: for (const r of rows) for (const v of [r.visitor_name, r.visitor_id, r.ip]) {
        if (!v) continue;
        const key = String(v).slice(0, 40);
        if (seen.has(key)) continue; seen.add(key);
        if (!lq || key.toLowerCase().includes(lq)) choices.push(ch(key, key));
        if (choices.length >= 25) break outer;
      }
    }
  } catch (e) {}
  return { type: 8, data: { choices: choices.slice(0, 25) } };
}

async function cmdBans(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a);
  const now = new Date().toISOString();
  const or = encodeURIComponent('(expires_at.is.null,expires_at.gt.' + now + ')');
  const [rows, devs] = await Promise.all([
    sbGet('blocked_ips?select=*&order=created_at.desc&or=' + or),
    sbGet('blocked_devices?select=*&order=created_at.desc&or=' + or).catch(() => [])
  ]);
  const eff = rows.filter(r => r.via === 'admin'), legacy = rows.filter(r => r.via !== 'admin');
  const inertFp = d => d.via === 'fp' && !G.FP_BLOCK();
  if (!eff.length && !legacy.length && !devs.length) {
    return reply('', { embeds: [okEmbed('✅ Không có IP / thiết bị nào đang bị ban', [], 'Hiện tại không có ai đang bị chặn truy cập.')] });
  }
  const devDesc = devs.slice(0, 10).map(d =>
    '🔒 **' + G.code(d.vid) + '**' + (d.visitor_name ? ' · ' + d.visitor_name : '') + (inertFp(d) ? ' _(cũ: bắt theo dấu vân tay — KHÔNG còn hiệu lực)_' : '') + '\n' +
    '> ⏱ Hết hạn: ' + (d.expires_at ? fmtVN(d.expires_at) : 'vĩnh viễn') + '\n' +
    '> 📝 Lý do: ' + String(d.reason || '—').slice(0, 120)
  ).join('\n\n');
  const ipLine = b => '🚫 **`' + b.ip + '`**' + (b.visitor_name ? ' · ' + b.visitor_name : '') + '\n' +
    '> ⏱ Hết hạn: ' + (b.expires_at ? fmtVN(b.expires_at) : 'vĩnh viễn') + '\n' + '> 📝 Lý do: ' + String(b.reason || '—').slice(0, 120);
  const parts = [];
  if (devDesc) parts.push('**🔒 THIẾT BỊ (' + devs.length + ')**\n' + devDesc);
  if (eff.length) parts.push('**🌐 IP do admin ban (' + eff.length + ')**\n' + eff.slice(0, 15).map(ipLine).join('\n\n'));
  if (legacy.length) parts.push('**⚠️ IP CŨ — KHÔNG còn hiệu lực (' + legacy.length + ')**\n' + legacy.slice(0, 8).map(b => '▫️ `' + b.ip + '`' + (b.visitor_name ? ' · ' + b.visitor_name : '') + ' · ' + String(b.reason || '—').slice(0, 60)).join('\n') + '\n_Dọn bằng SQL:_ `delete from blocked_ips where via is distinct from \'admin\';`');
  return reply('', { embeds: [{
    title: '🚫 Đang bị ban · ' + devs.length + ' thiết bị · ' + eff.length + ' IP' + (legacy.length ? ' · ' + legacy.length + ' IP cũ (vô hiệu)' : ''),
    description: parts.join('\n\n').slice(0, 4000),
    color: CLR.danger, timestamp: now,
    footer: { text: 'IP wifi / 4G dùng chung nhiều người — ưu tiên ' + C('bandevice') }
  }] });
}

async function cmdStatus(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a);
  const now = new Date().toISOString();
  const or = encodeURIComponent('(expires_at.is.null,expires_at.gt.' + now + ')');
  const cutoff = new Date(Date.now() - G.ONLINE_WINDOW_MS()).toISOString();
  const arr = await Promise.all([
    sbGet('blocked_ips?select=*&order=created_at.desc&or=' + or),
    sbGet('rename_flags?select=*&order=created_at.desc&limit=50'),
    sbGet('blocked_devices?select=*&order=created_at.desc&or=' + or).catch(() => []),
    sbGet('devices?select=vid&last_at=gte.' + encodeURIComponent(cutoff) + '&limit=500').catch(() => []),
    sbGet('name_owners?select=vid,cands&limit=1000').catch(() => []),
    require('./_lib/music').current(gctx()).catch(() => null)
  ]);
  const eff = arr[0].filter(b => b.via === 'admin'), legacy = arr[0].filter(b => b.via !== 'admin'), flags = arr[1], devBans = arr[2];
  const liveCnt = arr[3].length, owners = arr[4], curMusic = arr[5];
  const linkedStudents = new Set(owners.map(o => G.L.singlePersonId(o)).filter(Boolean)).size;
  const devList = joinLines(devBans.map(b => '🔒 ' + G.code(b.vid) + ' · ' + (b.visitor_name || '—') + ' · ' + (b.expires_at ? fmtVN(b.expires_at) : 'vĩnh viễn') + (b.via === 'fp' && !G.FP_BLOCK() ? ' _(cũ, vô hiệu)_' : '')), 1000);
  const banList = joinLines(eff.map(b => '🚫 `' + b.ip + '` · ' + (b.visitor_name || '—') + ' · ' + (b.expires_at ? fmtVN(b.expires_at) : 'vĩnh viễn')), 1000);
  const flagList = joinLines(flags.map(f => '✏️ ' + (f.visitor_name || '(chưa có tên)') + ' · ' + G.code(f.visitor_id)), 1000);
  const extraFields = await OpEx.extraStatusFields(gctx()).catch(() => []);
  const fields = [
    { name: '📡 Tổng quan trực tiếp', value: '🟢 Online: **' + liveCnt + '** máy · 🔗 Đã liên kết: **' + linkedStudents + '/' + G.ROSTER.length + '** học sinh (**' + owners.length + '** thiết bị) · 🎵 Nhạc OP: ' + (curMusic ? '**' + cut(curMusic.title, 45) + '**' : '_không gắn_') }
  ].concat(extraFields, [
    { name: '🔒 Thiết bị bị ban · ' + devBans.length, value: devList },
    { name: '🚫 IP do admin ban · ' + eff.length, value: banList }
  ]);
  if (legacy.length) fields.push({ name: '⚠️ IP cũ KHÔNG còn hiệu lực · ' + legacy.length, value: joinLines(legacy.map(b => '▫️ `' + b.ip + '`'), 600) + '\nDọn: `delete from blocked_ips where via is distinct from \'admin\';`' });
  fields.push({ name: '✏️ Chờ nhập lại tên · ' + flags.length, value: flagList });
  return reply('', { embeds: [{ title: '📊 Trạng thái hệ thống', color: CLR.info, timestamp: now, fields: fields,
    footer: { text: (G.CONFIG.footer || 'ZLS Admin') + ' • ' + fmtVN(now) } }] });
}

async function cmdBan(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a);
  const opts = it.data.options || [];
  const ip = String((opts.find(o => o.name === 'ip') || {}).value || '').trim();
  const reason = String((opts.find(o => o.name === 'reason') || {}).value || '').trim();
  const timeStr = String((opts.find(o => o.name === 'time') || {}).value || '').trim();
  if (!validIp(ip)) return eph('', { embeds: [errEmbed('❌ IP không hợp lệ', 'IP bạn nhập không đúng định dạng.')] });
  if ((await G.whiteInfo(gctx(), ip, '', '')).device) return eph('', { embeds: [errEmbed('⛔ IP trong whitelist', 'IP `' + ip + '` nằm trong whitelist nên không thể ban. Dùng `' + C('unwhitelist') + ' ip:' + ip + '` trước nếu muốn ban.')] });
  const dur = parseDuration(timeStr);
  if (dur.invalid) return eph('', { embeds: [errEmbed('❌ Thời gian không hợp lệ', 'Ví dụ hợp lệ: `30m`, `1h`, `3d`, `1w`, `forever`.')] });
  const expires = calcExpires(dur);
  const now = new Date().toISOString();
  const finalReason = cut(reason, 300) || 'Bạn đã vi phạm quy định của trang.';
  try {
    await sbUpsert('blocked_ips', 'ip', {
      ip: ip,
      reason: finalReason,
      visitor_name: '',
      expires_at: expires,
      created_at: now,
      via: 'admin'   // chỉ hàng via='admin' mới có hiệu lực
    });
  } catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message)] }); }

  const embed = {
    title: '🚫 Đã ban IP thành công',
    color: CLR.danger,
    timestamp: now,
    fields: [
      { name: '🌐 IP', value: '`' + ip + '`', inline: true },
      { name: '⏱ Hết hạn', value: expires ? fmtVN(expires) : '**Vĩnh viễn**', inline: true },
      { name: '📝 Lý do', value: finalReason.slice(0, 1000) },
      { name: '⚠️ Lưu ý', value: 'IP wifi / 4G dùng chung nhiều người nên ban IP dễ chặn nhầm. Ưu tiên ' + C('bandevice') + ' (ban theo mã máy).' }
    ],
    footer: { text: adminFooter(it) }
  };

  notifyAdmin({
    title: '🚫 Ban IP (từ Discord)',
    color: CLR.danger, timestamp: now,
    fields: [
      { name: 'IP', value: '`' + ip + '`', inline: true },
      { name: 'Hết hạn', value: expires ? fmtVN(expires) : 'vĩnh viễn', inline: true },
      { name: 'Bởi', value: (it.member && it.member.user && it.member.user.username) || 'admin', inline: true },
      { name: 'Lý do', value: finalReason.slice(0, 1000) }
    ]
  });
  return reply('', { embeds: [embed] });
}

async function cmdUnban(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a);
  const ip = optVal(it, 'ip');
  if (!validIp(ip)) return eph('', { embeds: [errEmbed('❌ IP không hợp lệ', 'IP bạn nhập không đúng định dạng.')] });
  try { await sbDelete('blocked_ips', 'ip=eq.' + encodeURIComponent(ip)); }
  catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message)] }); }

  notifyAdmin({
    title: '✅ Gỡ ban IP (từ Discord)',
    color: CLR.ok, timestamp: new Date().toISOString(),
    fields: [
      { name: 'IP', value: '`' + ip + '`' },
      { name: 'Bởi', value: (it.member && it.member.user && it.member.user.username) || 'admin' }
    ]
  });
  return reply('', { embeds: [{
    title: '✅ Đã gỡ ban IP',
    color: CLR.ok,
    timestamp: new Date().toISOString(),
    fields: [{ name: '🌐 IP', value: '`' + ip + '`' }],
    footer: { text: adminFooter(it) }
  }] });
}

async function cmdRename(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a);
  const target = optVal(it, 'vid'), oldName = cut(optVal(it, 'oldname'), 60);
  if (!target) return eph('', { embeds: [errEmbed('❌ Thiếu mã thiết bị', 'Nhập mã thiết bị (8 ký tự đầu cũng được) hoặc tên người dùng.')] });
  let f = [];
  try { f = await findDevices(target); } catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi tra cứu database', e.message)] }); }
  if (!f.length && /^[0-9a-f-]{32,64}$/i.test(target)) f = [{ vid: target.toLowerCase(), name: '', ip: '', at: '' }];
  if (!f.length) return eph('', { embeds: [errEmbed('❌ Không tìm thấy thiết bị', 'Không có thiết bị nào khớp `' + target + '`.')] });
  if (f.length > 1) return eph('', { embeds: [warnEmbed('⚠️ Có ' + f.length + ' thiết bị khớp — chưa bắt ai nhập lại tên', 'Chạy lại với **mã thiết bị** cho đúng máy (bấm vào ô để copy):\n' + listDevices(f))] });
  const d = f[0], now = new Date().toISOString();
  try { await sbUpsert('rename_flags', 'visitor_id', { visitor_id: d.vid, visitor_name: oldName || d.name || '', created_at: now }); }
  catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message)] }); }
  notifyAdmin({ title: '✏️ Bắt nhập lại tên (từ Discord)', color: CLR.warn, timestamp: now, fields: [
    { name: '🔑 Mã thiết bị', value: G.code(d.vid) }, { name: 'Tên cũ', value: oldName || d.name || '—', inline: true }, { name: 'Bởi', value: adminName(it), inline: true } ] });
  const fields = [{ name: '🔑 Mã thiết bị', value: G.code(d.vid) }, { name: '👤 Tên cũ', value: oldName || d.name || '(chưa có tên)', inline: true }];
  if (d.ip) fields.push({ name: '🌐 IP gần nhất', value: '`' + d.ip + '`', inline: true });
  if (d.at) fields.push({ name: '🕐 Lần truy cập gần nhất', value: fmtVN(d.at), inline: true });
  return reply('', { embeds: [{ title: '✏️ Đã bật cờ bắt nhập lại tên', color: CLR.warn, timestamp: now,
    description: 'Người dùng này sẽ được yêu cầu nhập lại tên ở lần truy cập tiếp theo (nếu đang mở trang thì hỏi ngay). Tên đang ghim vẫn giữ cho tới khi họ nhập tên mới.',
    fields: fields, footer: { text: adminFooter(it) } }] });
}

async function cmdUnrename(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a);
  const target = optVal(it, 'vid');
  if (!target) return eph('', { embeds: [errEmbed('❌ Thiếu mã thiết bị', 'Nhập mã thiết bị (8 ký tự đầu cũng được) hoặc tên người dùng.')] });
  let flags = [];
  try { flags = await sbGet('rename_flags?select=*&order=created_at.desc&limit=1000'); } catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message)] }); }
  let hit = [];
  if (/^[0-9a-f-]{4,64}$/i.test(target)) hit = flags.filter(f => String(f.visitor_id).toLowerCase().indexOf(target.toLowerCase()) === 0);
  if (!hit.length) hit = pickByName(flags, f => [f.visitor_name], target);
  if (!hit.length) return eph('', { embeds: [{ title: 'ℹ️ Không có gì để hủy', color: CLR.muted, description: 'Không có thiết bị nào khớp `' + target + '` trong danh sách chờ nhập lại tên.' }] });
  if (hit.length > 1) return eph('', { embeds: [warnEmbed('⚠️ Có ' + hit.length + ' thiết bị khớp — chưa hủy ai', 'Chạy lại với **mã thiết bị**:\n' + hit.slice(0, 8).map(f => '• ' + G.code(f.visitor_id) + ' · ' + (f.visitor_name || '—')).join('\n'))] });
  const f = hit[0];
  try { await sbDelete('rename_flags', 'visitor_id=eq.' + encodeURIComponent(f.visitor_id)); } catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message)] }); }
  notifyAdmin({ title: '↩ Hủy bắt nhập lại tên (từ Discord)', color: CLR.info, timestamp: new Date().toISOString(), fields: [
    { name: '🔑 Mã thiết bị', value: G.code(f.visitor_id) }, { name: 'Bởi', value: adminName(it), inline: true } ] });
  return reply('', { embeds: [{ title: '↩ Đã hủy bắt nhập lại tên', color: CLR.info, timestamp: new Date().toISOString(),
    description: 'Người dùng này sẽ **không** bị yêu cầu nhập lại tên nữa.',
    fields: [{ name: '🔑 Mã thiết bị', value: G.code(f.visitor_id) }, { name: '👤 Tên', value: f.visitor_name || '(chưa có tên)', inline: true }], footer: { text: adminFooter(it) } }] });
}


/* ========== THIẾT BỊ: ban / gỡ ban / giải phóng tên ========== */
const ESC_LIKE = q => String(q).replace(/[\\%,()*]/g, m => '\\' + m);
const shortId = v => String(v || '—');   // giữ nguyên mã đầy đủ để bấm copy
const gctx = () => G.makeCtx({ headers: {} });

// Tìm thiết bị theo mã (tiền tố) hoặc theo tên. Trả mảng thiết bị khác nhau, mới nhất trước.
async function findDevices(q) {
  q = String(q || '').trim();
  const out = new Map();
  const add = (vid, name, ip, at, fp) => { if (vid && !out.has(vid)) out.set(vid, { vid: vid, name: name || '', ip: ip || '', at: at || '', fp: fp || '' }); };
  if (/^[0-9a-f-]{4,64}$/i.test(q)) {   // mã máy (tiền tố) — tìm song song ở devices / access_logs / name_owners
    const pre = encodeURIComponent(q.toLowerCase()) + '*';
    const [d, l, o] = await Promise.all([
      sbGet('devices?select=vid,fp,visitor_name,last_ip,last_at&vid=ilike.' + pre + '&order=last_at.desc&limit=10').catch(() => []),
      sbGet('access_logs?select=visitor_id,visitor_name,ip,created_at&visitor_id=ilike.' + pre + '&order=created_at.desc&limit=30').catch(() => []),
      sbGet('name_owners?select=vid,visitor_name&vid=ilike.' + pre + '&limit=10').catch(() => [])
    ]);
    d.forEach(r => add(r.vid, r.visitor_name, r.last_ip, r.last_at, r.fp));
    l.forEach(r => add(r.visitor_id, r.visitor_name, r.ip, r.created_at));
    o.forEach(r => add(r.vid, r.visitor_name));
    if (out.size) return Array.from(out.values());
  }
  if (stripCls(q).length >= 2) {   // theo tên: bỏ dấu / hoa thường, lọc ở Node (ilike của DB không bỏ dấu được)
    const [devs, owners] = await Promise.all([
      sbGet('devices?select=vid,fp,visitor_name,last_ip,last_at&order=last_at.desc&limit=1000').catch(() => []),
      sbGet('name_owners?select=vid,visitor_name,name_key,cands&order=created_at.desc&limit=1000').catch(() => [])
    ]);
    const by = new Map(devs.map(d => [d.vid, d]));
    matchOwners(owners, q).forEach(o => { const d = by.get(o.vid) || {}; add(o.vid, o.visitor_name, d.last_ip, d.last_at, d.fp); });
    pickByName(devs, d => [d.visitor_name], q).forEach(d => add(d.vid, d.visitor_name, d.last_ip, d.last_at, d.fp));
    if (!out.size) {
      const logs = await sbGet('access_logs?select=visitor_id,visitor_name,ip,created_at&visitor_name=neq.&order=created_at.desc&limit=1000').catch(() => []);
      pickByName(logs, l => [l.visitor_name], q).forEach(l => add(l.visitor_id, l.visitor_name, l.ip, l.created_at));
    }
  }
  return Array.from(out.values());
}
function listDevices(arr) {
  return arr.slice(0, 8).map(d => '• ' + G.code(d.vid) + ' · ' + (d.name || '(chưa có tên)') + ' · `' + (d.ip || '—') + '`').join('\n');
}

async function cmdBanDevice(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a);
  const opts = it.data.options || [];
  const target = String((opts.find(o => o.name === 'vid') || {}).value || '').trim();
  const reason = cut(String((opts.find(o => o.name === 'reason') || {}).value || '').trim(), 300) || 'Bạn đã vi phạm quy định của trang.';
  const dur = parseDuration(String((opts.find(o => o.name === 'time') || {}).value || '').trim());
  if (!target) return eph('', { embeds: [errEmbed('❌ Thiếu mã thiết bị', 'Nhập mã thiết bị (8 ký tự đầu cũng được) hoặc tên người dùng.')] });
  if (dur.invalid) return eph('', { embeds: [errEmbed('❌ Thời gian không hợp lệ', 'Ví dụ hợp lệ: `30m`, `1h`, `3d`, `1w`, `forever`.')] });
  const found = await findDevices(target);
  if (!found.length) return eph('', { embeds: [errEmbed('❌ Không tìm thấy thiết bị', 'Không có thiết bị nào khớp `' + target + '` trong log.')] });
  if (found.length > 1) return eph('', { embeds: [warnEmbed('⚠️ Có ' + found.length + ' thiết bị khớp — chưa ban ai cả', 'Chạy lại lệnh với **mã thiết bị** cho đúng máy cần ban:\n' + listDevices(found))] });
  const d = found[0];
  if ((await G.whiteInfo(gctx(), '', d.vid, '')).device) return eph('', { embeds: [errEmbed('⛔ Thiết bị trong whitelist', 'Mã `' + d.vid + '` nằm trong whitelist nên không thể ban. Dùng `' + C('unwhitelist') + '` trước nếu muốn ban.')] });
  const expires = calcExpires(dur);
  let fp = '';
  try { fp = await G.banDevice(gctx(), { vid: d.vid, reason: reason, name: d.name, expires: expires, via: 'admin' }); }
  catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message + '\nĐã chạy `supabase_device.sql` chưa?')] }); }
  const by = (it.member && it.member.user && it.member.user.username) || 'admin';
  const now = new Date().toISOString();
  notifyAdmin({ title: '🔒 Ban thiết bị (từ Discord)', color: CLR.danger, timestamp: now, fields: [
    { name: 'Mã thiết bị', value: '`' + d.vid + '`', inline: true }, { name: 'Tên', value: d.name || '—', inline: true },
    { name: 'Hết hạn', value: expires ? fmtVN(expires) : 'vĩnh viễn', inline: true }, { name: 'Bởi', value: by, inline: true },
    { name: 'Lý do', value: reason.slice(0, 1000) } ] });
  return reply('', { embeds: [{
    title: '🔒 Đã ban thiết bị', color: CLR.danger, timestamp: now,
    description: 'Chỉ khóa theo **mã máy** (không ban IP). Máy này bị chặn **dù đổi mạng / đổi IP**. Nếu người này xóa sạch dữ liệu để lấy mã mới thì mã mới KHÔNG bị chặn tự động — bot sẽ báo "nghi né ban" (nếu trùng đời máy) để bạn ban mã mới; tên đã ghim là điểm neo chính.' + (fp ? '' : '\n⚠️ Chưa có dấu vân tay của máy này nên bot không cảnh báo được khi họ đổi mã.'),
    fields: [
      { name: '🔑 Mã thiết bị', value: '`' + d.vid + '`', inline: true },
      { name: '👤 Tên', value: d.name || '(chưa có tên)', inline: true },
      { name: '🌐 IP gần nhất', value: '`' + (d.ip || '—') + '`', inline: true },
      { name: '⏱ Hết hạn', value: expires ? fmtVN(expires) : '**Vĩnh viễn**', inline: true },
      { name: '📝 Lý do', value: reason.slice(0, 1000) }
    ],
    footer: { text: adminFooter(it) }
  }] });
}

async function cmdUnbanDevice(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a);
  const target = optVal(it, 'vid');
  if (!target) return eph('', { embeds: [errEmbed('❌ Thiếu mã thiết bị', 'Nhập mã thiết bị (8 ký tự đầu cũng được) hoặc tên người dùng.')] });
  let rows = [];
  try {
    const act = '&or=' + encodeURIComponent('(expires_at.is.null,expires_at.gt.' + new Date().toISOString() + ')');
    const all = await sbGet('blocked_devices?select=*&order=created_at.desc&limit=1000' + act);
    if (/^[0-9a-f-]{4,64}$/i.test(target)) rows = all.filter(r => String(r.vid).toLowerCase().indexOf(target.toLowerCase()) === 0);
    if (!rows.length) rows = pickByName(all, r => [r.visitor_name], target);
  } catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message)] }); }
  if (!rows.length) return eph('', { embeds: [{ title: 'ℹ️ Không có gì để gỡ', color: CLR.muted, description: 'Không có thiết bị nào đang bị ban khớp `' + target + '`.' }] });
  if (rows.length > 1) return eph('', { embeds: [warnEmbed('⚠️ Có ' + rows.length + ' thiết bị bị ban khớp — chưa gỡ ai', 'Chạy lại với **mã thiết bị** (bấm vào ô để copy):\n' + rows.slice(0, 8).map(r => '• ' + G.code(r.vid) + ' · ' + (r.visitor_name || '—')).join('\n'))] });
  const r = rows[0];
  try { await G.unbanDevice(gctx(), r.vid); } catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message)] }); }
  notifyAdmin({ title: '🔓 Gỡ ban thiết bị (từ Discord)', color: CLR.ok, timestamp: new Date().toISOString(), fields: [
    { name: '🔑 Mã thiết bị', value: G.code(r.vid) }, { name: 'Tên', value: r.visitor_name || '—', inline: true }, { name: 'Bởi', value: adminName(it), inline: true } ] });
  return reply('', { embeds: [{ title: '🔓 Đã gỡ ban thiết bị', color: CLR.ok, timestamp: new Date().toISOString(),
    description: 'Chỉ gỡ ban theo mã máy. Nếu IP của máy này cũng bị ban riêng (' + C('ban') + ') thì dùng ' + C('unban') + '.',
    fields: [{ name: '🔑 Mã thiết bị', value: G.code(r.vid) }, { name: '👤 Tên', value: r.visitor_name || '(chưa có tên)', inline: true }],
    footer: { text: adminFooter(it) } }] });
}

// Giải phóng tên đang bị 1 thiết bị giữ (người đó đổi máy / lỡ bị người khác chiếm tên) để nhập lại được
async function cmdFreeName(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a);
  const target = optVal(it, 'target'), toRaw = optVal(it, 'to');
  if (target.length < 2) return eph('', { embeds: [errEmbed('❌ Thiếu thông tin', 'Nhập mã thiết bị (8 ký tự đầu) hoặc tên đang bị giữ (có dấu hay không đều được).')] });
  let found = { rows: [], via: '' };
  try { found = await findOwners(target); }
  catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message + '\nĐã chạy `supabase_migration_pin_device.sql` chưa?')] }); }
  const rows = found.rows, newDev = found.via === 'device' ? found.dev : null;   // newDev: target là MÁY MỚI vừa bị từ chối (mã hiện trên web / thông báo admin)
  if (found.ambiguous) return eph('', { embeds: [warnEmbed('⚠️ Có ' + found.ambiguous.length + ' máy khớp `' + target + '` — chưa làm gì', 'Nhập mã dài hơn (bấm vào ô để copy):\n' + found.ambiguous.slice(0, 8).map(v => '• ' + G.code(v)).join('\n'))] });
  if (!rows.length) return eph('', { embeds: [{ title: 'ℹ️ Không có tên nào bị giữ khớp', color: CLR.muted,
    description: newDev
      ? 'Máy ' + G.code(newDev.vid) + ' là máy **chưa giữ tên nào**, và bot không thấy tên nó vừa xin đang bị máy khác giữ.\nHãy nhập **tên người cần nhả** (VD: `Quốc`) hoặc **mã máy CŨ** đang giữ tên — thêm `to:` = ' + G.code(newDev.vid) + ' nếu muốn chuyển thẳng tên sang máy này.'
      : 'Không thấy máy / tên nào khớp `' + target + '` trong bảng giữ tên.\nThử: **tên** người đó (có dấu hay không đều được, VD `Quốc`; trùng tên thì kèm đuôi ngày, VD `Bảo 21/6`), xem hết ghim bằng ' + C('ten') + ', hoặc **mã máy** (≥ 8 ký tự đầu, bấm copy từ `' + C('log') + '` / thông báo admin). Gõ vào ô `target` sẽ có gợi ý.' }] });
  if (rows.length > 1) return eph('', { embeds: [warnEmbed('⚠️ Khớp ' + rows.length + ' thiết bị — chưa nhả tên nào',
    (newDev ? 'Máy mới ' + G.code(newDev.vid) + ' đang bị **' + rows.length + ' máy** chặn tên. ' : '') + 'Chạy lại ' + C('freename') + ' với **mã máy CŨ** (bấm vào ô để copy)' + (newDev ? ' + `to:` = mã máy mới ở trên' : '') + ':\n' + rows.slice(0, 8).map(r => '• ' + G.code(r.vid) + ' · **' + (r.visitor_name || '—') + '** · ' + personOf(r)).join('\n') + (rows.length > 8 ? '\n… và ' + (rows.length - 8) + ' mục nữa' : ''))] });
  const o = rows[0];

  let dest = null;
  if (!toRaw && newDev) dest = { vid: newDev.vid, name: newDev.name };   // admin dán mã máy MỚI (đúng như web hướng dẫn) → chuyển thẳng tên sang máy đó
  if (toRaw) {   // F4: chuyển thẳng tên sang máy mới (không có khoảng hở cho người khác chiếm)
    const t = toRaw.toLowerCase();
    if (!/^[0-9a-f-]{8,64}$/.test(t)) return eph('', { embeds: [errEmbed('❌ `to` không hợp lệ', 'Nhập mã máy MỚI (ít nhất 8 ký tự 0-9 a-f, bấm copy từ thông báo trên web).')] });
    let f = [];
    try { f = (await findDevices(t)).filter(d => d.vid.toLowerCase().indexOf(t) === 0); }
    catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message)] }); }
    if (!f.length) return eph('', { embeds: [errEmbed('❌ Không thấy máy mới', 'Chưa có thiết bị nào có mã bắt đầu bằng `' + t + '`. Máy mới phải mở trang ít nhất 1 lần.')] });
    if (f.length > 1) return eph('', { embeds: [warnEmbed('⚠️ Có ' + f.length + ' máy đích khớp — chưa làm gì', 'Nhập dài hơn:\n' + listDevices(f))] });
    dest = f[0];
    if (dest.vid === o.vid) return eph('', { embeds: [errEmbed('❌ Máy đích trùng máy đang giữ tên', 'Máy mới phải khác máy đang giữ tên.')] });
  }

  const c = gctx(), now = new Date().toISOString(), by = adminName(it);
  let prev = null;
  try {
    if (dest) {
      try { prev = (await sbGet('name_owners?select=visitor_name&vid=eq.' + encodeURIComponent(dest.vid) + '&limit=1'))[0] || null; } catch (e) {}
      await sbUpsert('name_owners', 'vid', { vid: dest.vid, name_key: o.name_key, visitor_name: o.visitor_name, cands: o.cands || '', created_at: now, via: 'admin' });   // ghi cho máy mới TRƯỚC
      try { await sbDelete('name_released', 'vid=eq.' + encodeURIComponent(dest.vid) + '&name_key=eq.' + encodeURIComponent(o.name_key)); } catch (e) {}
      try { await sbDelete('rename_flags', 'visitor_id=eq.' + encodeURIComponent(dest.vid)); } catch (e) {}
      // máy mới từng bị từ chối tên này → xóa dấu để nhập lại không dính "đã bị từ chối"
      for (const k of [o.name_key, found.tryKey]) if (k) { try { await sbDelete('name_rejects', 'vid=eq.' + encodeURIComponent(dest.vid) + '&name_key=eq.' + encodeURIComponent(k)); } catch (e) {} }
    }
    await G.releaseOwner(c, o);   // dấu "đã nhả" + xóa ghim + xóa name_rejects của tên + bắt máy cũ nhập lại tên. KHÔNG đụng tới ban.
  } catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message)] }); }

  const status = [dest ? '✅ Đã **chuyển** tên sang máy mới' : '✅ Đã **nhả** tên (ai hợp lệ cũng nhập được)', '🔒 Máy cũ không ghim lại đúng tên này được nữa', '✏️ Máy cũ (nếu còn mở trang) bị hỏi lại tên', '🛡 Ban không bị đụng tới'].join('\n');
  const fields = [
    { name: '🪪 Tên', value: o.visitor_name || o.name_key || '—', inline: true },
    { name: '👥 Người trong danh sách lớp', value: personOf(o), inline: true },
    { name: '🔑 Mã máy cũ', value: G.code(o.vid) }
  ];
  if (dest) fields.push({ name: '🔑 Mã máy mới (nhận tên)', value: G.code(dest.vid) + (prev && prev.visitor_name ? '\n⚠️ Máy này đang giữ tên "' + prev.visitor_name + '" — đã được thay bằng tên trên.' : '') });
  fields.push({ name: '📌 Trạng thái', value: status });
  notifyAdmin({ title: G.CONFIG.prefix + (dest ? '🪪 Chuyển tên sang máy mới (từ Discord)' : '🪪 Giải phóng tên (từ Discord)'), color: CLR.info, timestamp: now,
    fields: fields.filter(f => f.name !== '📌 Trạng thái').concat([{ name: 'Bởi', value: by, inline: true }]) });
  return reply('', { embeds: [{ title: dest ? '🪪 Đã chuyển tên sang máy mới' : '🪪 Đã giải phóng tên', color: CLR.ok, timestamp: now,
    description: dest ? (newDev && !toRaw ? 'Bạn nhập mã **máy mới** (máy vừa bị báo "tên đã có người dùng") nên bot chuyển thẳng tên sang máy đó. Người dùng chỉ cần nhập lại đúng tên trên máy mới. ' : '') + 'Máy mới giữ tên ngay lập tức, không có khoảng hở.' : 'Người dùng đổi máy có thể nhập lại tên trên máy mới. Muốn không có khoảng hở, chạy lại với `to:` = mã máy mới.',
    fields: fields, footer: { text: adminFooter(it) } }] });
}


/* ========== WHITELIST: ip / tên / mã máy (lưu trong bảng whitelist, gộp với api/bypass.js) ==========
   ip, mã máy : không bị ban + bỏ qua kiểm tra tên (kể cả khi đổi mạng / bật lại mạng)
   tên        : chỉ bỏ qua kiểm tra tên (không có trong danh sách lớp / trùng tên vẫn vào được) */
const BYP = require('./bypass');
const strictIp = v => /^(\d{1,3}\.){3}\d{1,3}$/.test(v) ? v.split('.').every(n => +n <= 255) : (v.indexOf(':') >= 0 && /^[0-9a-fA-F:.]{3,45}$/.test(v));
// Nhận cả tên option có tiền tố q (bản đăng ký lệnh cũ của quizgame đặt nhầm qquery / qip / qvid / qconfirm) lẫn tên đúng
const optVal = (it, n) => { const os = (it.data && it.data.options) || []; const o = os.find(x => x.name === n) || os.find(x => x.name === 'q' + n); return String((o || {}).value || '').trim(); };
const adminName = it => (it.member && it.member.user && it.member.user.username) || 'admin';

async function resolveWhiteVid(raw) {
  raw = String(raw || '').trim().toLowerCase();
  if (!/^[0-9a-f-]{8,64}$/.test(raw)) return { error: 'Mã máy phải là các ký tự 0-9 a-f (ít nhất 8 ký tự đầu), không phải tên.' };
  const found = (await findDevices(raw)).filter(d => d.vid.toLowerCase().indexOf(raw) === 0);
  if (found.length > 1) return { error: 'Có ' + found.length + ' thiết bị khớp, hãy nhập dài hơn:\n' + listDevices(found) };
  return { vid: found.length ? found[0].vid : raw, known: found.length > 0, name: found.length ? found[0].name : '' };
}

async function cmdWhitelist(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a);
  const ip = optVal(it, 'ip'), ten = optVal(it, 'ten'), vidRaw = optVal(it, 'vid'), note = cut(optVal(it, 'note'), 120);
  const c = gctx();
  if (!ip && !ten && !vidRaw) {   // không nhập gì → xem danh sách
    let rows = [];
    try { rows = await sbGet('whitelist?select=*&order=created_at.desc&limit=200'); } catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message + '\nĐã chạy `supabase_device.sql` (bảng `whitelist`) chưa?')] }); }
    const by = k => rows.filter(r => r.kind === k);
    const fl = BYP.getBypassLists();
    return reply('', { embeds: [{ title: '🛡️ Whitelist', color: CLR.info, timestamp: new Date().toISOString(),
      description: 'Thêm: `' + C('whitelist') + ' ip:… ten:… vid:…` (nhập 1, 2 hoặc cả 3) · Xóa: `' + C('unwhitelist') + ' …`',
      fields: [
        { name: '🌐 IP · ' + by('ip').length, value: joinLines(by('ip').map(r => '`' + r.value + '`' + (r.note ? ' · ' + r.note : '')), 1000) },
        { name: '🔑 Mã máy · ' + by('vid').length, value: joinLines(by('vid').map(r => '`' + r.value + '`' + (r.label ? ' · ' + r.label : '') + (r.note ? ' · ' + r.note : '')), 1000) },
        { name: '👤 Tên · ' + by('name').length, value: joinLines(by('name').map(r => (r.label || r.value) + (r.note ? ' · ' + r.note : '')), 1000) },
        { name: '📄 Trong file api/bypass.js + biến môi trường (chỉ sửa được bằng cách sửa file)', value: joinLines(fl.ips.map(x => '🌐 `' + x + '`').concat(fl.vids.map(x => '🔑 `' + x + '`')), 1000) }
      ] }] });
  }
  if (ip && !strictIp(ip)) return eph('', { embeds: [errEmbed('❌ IP không hợp lệ', 'IP bạn nhập không đúng định dạng (VD: `14.191.233.54`).')] });
  let dv = null;
  if (vidRaw) { dv = await resolveWhiteVid(vidRaw); if (dv.error) return eph('', { embeds: [errEmbed('❌ Mã máy không hợp lệ', dv.error)] }); }
  const slug = ten ? G.nameSlug(ten) : '';
  if (ten && slug.length < 2) return eph('', { embeds: [errEmbed('❌ Tên không hợp lệ', 'Nhập tên đầy đủ hơn.')] });
  const now = new Date().toISOString(), by = adminName(it);
  const done = [], extra = [];
  try {
    if (ip) {
      await sbUpsert('whitelist', 'kind,value', { kind: 'ip', value: ip, label: '', note: note, added_by: by, created_at: now });
      try { await sbDelete('blocked_ips', 'ip=eq.' + encodeURIComponent(ip)); extra.push('Đã gỡ ban IP `' + ip + '` (nếu có).'); } catch (e) {}
      done.push({ name: '🌐 IP', value: G.code(ip), inline: false });
    }
    if (dv) {
      await sbUpsert('whitelist', 'kind,value', { kind: 'vid', value: dv.vid, label: dv.name || '', note: note, added_by: by, created_at: now });
      try { await G.unbanDevice(c, dv.vid); extra.push('Đã gỡ ban thiết bị `' + dv.vid + '` (nếu có).'); } catch (e) {}
      try { await sbDelete('rename_flags', 'visitor_id=eq.' + encodeURIComponent(dv.vid)); } catch (e) {}
      done.push({ name: '🔑 Mã máy' + (dv.known ? '' : ' (chưa thấy trong log, lưu đúng như nhập)'), value: G.code(dv.vid), inline: false });
    }
    if (ten) {
      await sbUpsert('whitelist', 'kind,value', { kind: 'name', value: slug, label: ten, note: note, added_by: by, created_at: now });
      done.push({ name: '👤 Tên', value: cut(ten, 100), inline: false });
    }
  } catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message + '\nĐã chạy `supabase_device.sql` (bảng `whitelist`) chưa?')] }); }
  try { await G.loadWhitelist(c, true); } catch (e) {}
  const what = [];
  if (ip || dv) what.push('không bị ban + bỏ qua kiểm tra tên');
  if (ten) what.push('tên được bỏ qua kiểm tra danh sách lớp / trùng tên');
  notifyAdmin({ title: G.CONFIG.prefix + '🛡️ Thêm whitelist (từ Discord)', color: CLR.ok, timestamp: now, fields: done.concat([{ name: 'Bởi', value: by, inline: true }]) });
  return reply('', { embeds: [{ title: '🛡️ Đã thêm vào whitelist', color: CLR.ok, timestamp: now,
    description: 'Hiệu lực: ' + what.join(' · ') + (extra.length ? '\n' + extra.join('\n') : ''),
    fields: done, footer: { text: adminFooter(it) } }] });
}

async function cmdUnwhitelist(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a);
  const ip = optVal(it, 'ip'), ten = optVal(it, 'ten'), vidRaw = optVal(it, 'vid');
  if (!ip && !ten && !vidRaw) return eph('', { embeds: [errEmbed('❌ Thiếu thông tin', 'Nhập ít nhất một trong: `ip`, `ten`, `vid`.')] });
  const fl = BYP.getBypassLists();
  const inFile = [];
  const gone = [], missing = [];
  try {
    if (ip) {
      if (fl.ips.indexOf(ip) >= 0) inFile.push(ip);
      const hit = await sbGet('whitelist?select=value&kind=eq.ip&value=eq.' + encodeURIComponent(ip) + '&limit=1');
      if (hit.length) { await sbDelete('whitelist', 'kind=eq.ip&value=eq.' + encodeURIComponent(ip)); gone.push({ name: '🌐 IP', value: G.code(ip) }); } else missing.push(ip);
    }
    if (vidRaw) {
      const raw = vidRaw.toLowerCase();
      if (!/^[0-9a-f-]{4,64}$/.test(raw)) return eph('', { embeds: [errEmbed('❌ Mã máy không hợp lệ', 'Chỉ gồm 0-9 a-f.')] });
      if (fl.vids.some(x => raw.indexOf(x) === 0 || x.indexOf(raw) === 0)) inFile.push(raw);
      const rows = await sbGet('whitelist?select=value&kind=eq.vid&value=ilike.' + encodeURIComponent(raw) + '*&limit=10');
      if (rows.length > 1) return eph('', { embeds: [warnEmbed('⚠️ Khớp ' + rows.length + ' mã máy — chưa gỡ ai', rows.map(r => '• `' + r.value + '`').join('\n'))] });
      if (rows.length) { await sbDelete('whitelist', 'kind=eq.vid&value=eq.' + encodeURIComponent(rows[0].value)); gone.push({ name: '🔑 Mã máy', value: G.code(rows[0].value) }); } else missing.push(raw);
    }
    if (ten) {
      const slug = G.nameSlug(ten);
      const hit = await sbGet('whitelist?select=value&kind=eq.name&value=eq.' + encodeURIComponent(slug) + '&limit=1');
      if (hit.length) { await sbDelete('whitelist', 'kind=eq.name&value=eq.' + encodeURIComponent(slug)); gone.push({ name: '👤 Tên', value: cut(ten, 100) }); } else missing.push(ten);
    }
  } catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message)] }); }
  try { await G.loadWhitelist(gctx(), true); } catch (e) {}
  const now = new Date().toISOString();
  if (gone.length) notifyAdmin({ title: G.CONFIG.prefix + '🛡️ Gỡ whitelist (từ Discord)', color: CLR.warn, timestamp: now, fields: gone.map(f => Object.assign({ inline: false }, f)).concat([{ name: 'Bởi', value: adminName(it), inline: true }]) });
  const notes = [];
  if (missing.length) notes.push('Không có trong whitelist: ' + missing.map(x => '`' + x + '`').join(', '));
  if (inFile.length) notes.push('⚠️ ' + inFile.map(x => '`' + x + '`').join(', ') + ' còn nằm trong `api/bypass.js` / biến môi trường nên VẪN được miễn — phải sửa file đó.');
  return reply('', { embeds: [{ title: gone.length ? '🛡️ Đã gỡ khỏi whitelist' : 'ℹ️ Không có gì để gỡ', color: gone.length ? CLR.warn : CLR.muted, timestamp: now,
    description: notes.join('\n') || null, fields: gone, footer: { text: adminFooter(it) } }] });
}

async function cmdExportDeferred(it) {
  const a = checkAdmin(it); if (!a.ok) return { replyData: denyMsg(a) };
  const appId = env('DISCORD_APP_ID') || it.application_id || '';
  if (!appId) return { replyData: eph('', { embeds: [errEmbed('⚠️ Thiếu cấu hình', 'Chưa set biến môi trường `DISCORD_APP_ID`.')] }) };
  const uploadP = (async () => {
    try {
      const rows = await sbGet('access_logs?select=*&order=created_at.desc&limit=2000');
      const txt = rows.map((e, i) => (
        '#' + (i + 1) + '\n' +
        'Tên       : ' + (e.visitor_name || '(chưa có tên)') + '\n' +
        'Màn       : ' + e.subject + '\n' +
        'Thời gian : ' + fmtVN(e.created_at) + '\n' +
        'Thiết bị  : ' + (devLabel(e) || (e.device + ' · ' + e.os)) + '\n' +
        'Model     : ' + (e.device_model || '—') + '\n' +
        'Mã thiết bị: ' + (e.visitor_id || '—') + '\n' +
        'IP        : ' + e.ip + '\n' +
        '----------------------------------------\n'
      )).join('\n');
      const boundary = '----ZLSBOUNDARY' + Date.now();
      const filename = 'log_' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.txt';
      const payload = JSON.stringify({ content: '📁 Log export (' + rows.length + ' lượt)', attachments: [{ id: 0, filename: filename }] });
      const body = Buffer.concat([
        Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="payload_json"\r\n\r\n' + payload + '\r\n'),
        Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="files[0]"; filename="' + filename + '"\r\nContent-Type: text/plain\r\n\r\n'),
        Buffer.from(txt, 'utf8'),
        Buffer.from('\r\n--' + boundary + '--\r\n')
      ]);
      const url = 'https://discord.com/api/v10/webhooks/' + appId + '/' + it.token;
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'multipart/form-data; boundary=' + boundary }, body: body });
      if (!r.ok) {
        const errTxt = await r.text().catch(() => '');
        await fetch(url, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ embeds: [errEmbed('⚠️ Upload lỗi ' + r.status, errTxt.slice(0, 300))], flags: 64 })
        }).catch(() => {});
      }
    } catch (e) {
      try {
        await fetch('https://discord.com/api/v10/webhooks/' + appId + '/' + it.token, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ embeds: [errEmbed('⚠️ Lỗi', (e && e.message) || 'unknown')], flags: 64 })
        });
      } catch (e2) {}
    }
  })();
  return { replyData: { type: 5 }, uploadP: uploadP };
}

async function cmdXoa(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a);
  const c = optVal(it, 'confirm').toLowerCase();
  if (c !== 'yes') return eph('', { embeds: [{
    title: '❎ Đã hủy',
    color: CLR.muted,
    description: 'Bạn đã chọn **No**. Log vẫn an toàn.'
  }] });
  try { await sbDelete('access_logs', 'id=not.is.null'); }
  catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message)] }); }

  notifyAdmin({
    title: '🗑 Đã xóa toàn bộ log (từ Discord)',
    color: CLR.danger, timestamp: new Date().toISOString(),
    fields: [{ name: 'Bởi', value: (it.member && it.member.user && it.member.user.username) || 'admin' }]
  });

  return reply('', { embeds: [{
    title: '🗑 Đã xóa toàn bộ log',
    color: CLR.danger,
    timestamp: new Date().toISOString(),
    description: 'Tất cả nhật ký truy cập đã bị xóa vĩnh viễn.\n🪪 Tên đã ghim **không** bị giải phóng (xóa log ≠ nhả tên). Muốn nhả tên dùng ' + C('freename') + '.',
    footer: { text: adminFooter(it) }
  }] });
}

async function cmdWhoami(it) {
  const a = checkAdmin(it);
  return eph('', { embeds: [{
    title: '👤 Thông tin Discord của bạn',
    color: a.ok ? CLR.ok : CLR.danger,
    fields: [
      { name: '🆔 Discord ID', value: '`' + a.uid + '`' },
      { name: '🔑 Quyền admin', value: a.ok ? '✅ Có quyền admin' : '⛔ Chưa có quyền admin' }
    ],
    description: a.needSetup ? '💡 Bot chưa được set `DISCORD_ADMIN_IDS`. Hãy thêm ID của bạn vào biến môi trường này.' : null
  }] });
}

async function cmdHelp() {
  return reply('', { embeds: [{
    title: G.CONFIG.helpTitle,
    color: CLR.info,
    description:
      '**📊 Quản lý log**\n' +
      '╰ `' + C('log') + '` — Xem log (phân trang)\n' +
      '╰ `' + C('timkiem') + ' query` — Tìm kiếm (gõ để xem gợi ý)\n' +
      '╰ `' + C('export') + '` — Xuất toàn bộ log ra file .txt\n' +
      '╰ `' + C('xoa') + '` — Xóa toàn bộ log (cần confirm) · **không** nhả tên đã ghim\n' +
      '╰ `' + C('thongke') + ' [khoang]` — Thống kê lượt truy cập: `1w` (7 ngày, mặc định) · `1m` · `1y` · `all`\n' +
      '╰ `' + C('online') + '` — Ai đang mở web NGAY LÚC NÀY (số người + tên + màn đang mở)\n\n' +
      '**🚫 Ban / Gỡ ban**\n' +
      '╰ `' + C('ban') + ' ip [reason] [time]` — Ban IP (`30m`, `1h`, `3d`, `1w`, `forever`). ⚠️ IP wifi/4G dùng chung nhiều người, ưu tiên ban máy\n' +
      '╰ `' + C('unban') + ' ip` — Gỡ ban IP\n' +
      '╰ `' + C('bans') + '` — Xem danh sách IP + thiết bị đang bị ban (IP cũ không còn hiệu lực được ghi rõ)\n' +
      '╰ `' + C('bandevice') + ' vid [reason] [time]` — Ban THIẾT BỊ: chỉ khóa mã máy, KHÔNG ban IP (đổi mạng vẫn bị chặn). `vid` = 8 ký tự đầu mã máy hoặc tên\n' +
      '╰ `' + C('unbandevice') + ' vid` — Gỡ ban thiết bị\n\n' +
      '**🛡️ Whitelist**\n' +
      '╰ `' + C('whitelist') + ' [ip] [ten] [vid]` — Nhập 1, 2 hoặc cả 3: không bị ban + bỏ qua kiểm tra tên (không nhập gì = xem danh sách)\n' +
      '╰ `' + C('unwhitelist') + ' [ip] [ten] [vid]` — Gỡ khỏi whitelist\n\n' +
      '**✏️ Tên / đổi tên**\n' +
      '╰ `' + C('rename') + ' vid [oldname]` — Bắt nhập lại tên (mã máy hoặc tên; khớp nhiều máy thì bot liệt kê, không bắt bừa)\n' +
      '╰ `' + C('unrename') + ' vid` — Hủy bắt nhập lại tên\n' +
      '╰ `' + C('ten') + ' [ten] [tatca]` — Xem MỌI ghim tên theo từng người trong danh sách lớp (kể cả ghim mồ côi / lệch danh sách)\n' +
      '╰ `' + C('freename') + ' target [to]` — Nhả tên đang bị 1 máy giữ (target = mã máy hoặc tên, có gợi ý). Thêm `to` = mã máy MỚI để chuyển tên thẳng sang máy đó\n' +
      '╰ `' + C('thietbi') + ' xem|capma|them|doi|xoa|reset|khoa|dongbo` — **OP** quản lý liên kết 3 thiết bị / 1 tên, mã 6 số & đồng bộ 2 web\n\n' +
      '**🎵 Nhạc toàn web (OP)**\n' +
      '╰ `' + C('themnhac') + ' url [ten] [loi]` — Gắn & phát ngay bài nhạc cho cả lớp\n' +
      '╰ `' + C('changenhac') + ' [url] [id] [ten] [loi]` — Đổi sang bài mới / phát lại bài cũ (`id`) / sửa tên & lời bài đang phát\n' +
      '╰ `' + C('tatnhac') + '` — Gỡ ngay bài nhạc OP đang gắn\n' +
      '╰ `' + C('nhac') + ' phat|doi|lichsu|phatlai|dung|xem` — Bộ quản lý nhạc đầy đủ\n\n' +
      '**⚔️ Thi đấu (gộp 1 lệnh)**\n' +
      '╰ `' + C('trandau') + ' status|tran|chitiet|rank|ketqua` — xem trận (ai cũng dùng được)\n' +
      '╰ `' + C('trandau') + ' log|timkiem|thongke|huy|ketthuc|xoa|opjoin|sync|broadcast` — **OP** quản trị trận\n\n' +
      '**📣 Thông báo trên web (OP)**\n' +
      '╰ `' + C('thongbao') + ' tao|ds|dung|xoa` — tạo / xem / dừng / xóa thông báo hiện cho người dùng web (thay cho tab Thông báo)\n\n' +
      '**⚙️ Hệ thống & Tiện ích OP**\n' +
      '╰ `' + C('status') + '` — Trạng thái trực tiếp: Online, Nhạc đang phát, Thông báo ghim, Ban & Đổi tên\n' +
      '╰ `' + C('userinfo') + ' target` — Tra cứu hồ sơ tổng hợp của học sinh / mã thiết bị\n' +
      '╰ `' + C('dondep') + ' [loai]` — Dọn ban hết hạn / thông báo quá hạn / nhật ký >30 ngày\n' +
      '╰ `' + C('whoami') + '` — Xem ID Discord của bạn\n' +
      '╰ `' + C('help') + '` — Hiện bảng này',
    footer: { text: G.CONFIG.helpFooter }
  }] });
}

/* ========== /thongke [khoang] — 1w (mặc định) · 1m · 1y · all ==========
   Đếm chính xác với khoảng lớn: ưu tiên hàm SQL zls_stats (supabase_stats.sql: đếm dòng + distinct visitor_id + top subject ngay trong DB).
   Chưa chạy SQL → đường lui: phân trang access_logs (tối đa STATS_MAX_PAGES × 1000 dòng) và đánh dấu "≥" khi bị cắt. */
const RANGES = {
  '1w': { days: 7, label: '7 ngày qua', short: '7 ngày' },
  '1m': { days: 30, label: '30 ngày qua', short: '1 tháng' },
  '1y': { days: 365, label: '365 ngày qua', short: '1 năm' },
  all: { days: 0, label: 'Toàn bộ thời gian', short: 'tất cả' }
};
const STATS_MAX_PAGES = 10;
const subjKey = s => String(s || '—').replace(/^Quizgame\s*·\s*/, '');
async function statsFor(sinceIso) {
  try {   // 1) RPC
    const { u, h } = sb();
    const r = await fetch(u + 'rpc/zls_stats', { method: 'POST', headers: h, body: JSON.stringify({ p_since: sinceIso || null, p_top: 200 }) });
    if (r.ok) { const j = await r.json(); if (j && typeof j.people === 'number') return { via: 'rpc', people: j.people, rows: j.total, top: (j.top || []).map(x => [x.subject, x.n]) }; }
  } catch (e) {}
  // 2) đường lui: phân trang
  const people = new Set(), scr = {}; let rows = 0, truncated = false;
  const q = 'access_logs?select=visitor_id,subject&order=created_at.desc,id.desc' + (sinceIso ? '&created_at=gte.' + encodeURIComponent(sinceIso) : '');
  for (let p = 0; p < STATS_MAX_PAGES; p++) {
    const part = await sbGet(q + '&limit=1000&offset=' + (p * 1000));
    part.forEach(r => { if (r.visitor_id) people.add(r.visitor_id); const k = String(r.subject || '—'); scr[k] = (scr[k] || 0) + 1; });
    rows += part.length;
    if (part.length < 1000) break;
    if (p === STATS_MAX_PAGES - 1) truncated = true;
  }
  return { via: 'pages', people: people.size, rows: rows, truncated: truncated, top: Object.entries(scr).sort((x, y) => y[1] - x[1]) };
}
async function buildThongKe(it) {
  const rk = String(optVal(it, 'khoang') || '1w').toLowerCase(), R = RANGES[rk] || RANGES['1w'];
  const since = h => new Date(Date.now() - h * 3600 * 1000).toISOString();
  const sinceIso = R.days ? since(24 * R.days) : '';
  const [total, d1, inRange, st] = await Promise.all([
    sbHeadCount('access_logs?select=id'),
    sbHeadCount('access_logs?select=id&created_at=gte.' + encodeURIComponent(since(24))),
    R.days ? sbHeadCount('access_logs?select=id&created_at=gte.' + encodeURIComponent(sinceIso)) : Promise.resolve(null),
    statsFor(sinceIso)
  ]);
  const merged = {}; st.top.forEach(e => { const k = subjKey(e[0]); merged[k] = (merged[k] || 0) + e[1]; });
  const top = Object.entries(merged).sort((x, y) => y[1] - x[1]).slice(0, 6).map(e => '╰ ' + e[0] + ': **' + e[1] + '**').join('\n') || '_chưa có_';
  const fields = [{ name: 'Tổng lượt', value: String(total), inline: true }, { name: '24 giờ qua', value: String(d1), inline: true }];
  if (R.days) fields.push({ name: R.label, value: String(inRange), inline: true });
  fields.push({ name: 'Người dùng khác nhau (' + R.short + ')', value: (st.truncated ? '≥ ' : '') + String(st.people), inline: true });
  fields.push({ name: 'Màn' + ' mở nhiều nhất (' + R.short + ')', value: top + (st.truncated ? '\n_⚠️ Dữ liệu quá lớn: mới đọc ' + (STATS_MAX_PAGES * 1000) + ' dòng gần nhất — số người / top là ≥. Chạy `supabase_stats.sql` để đếm đủ._' : '') });
  const e = infoEmbed('📈 Thống kê Quizgame', null, fields);
  e.footer = { text: R.label + (st.via === 'rpc' ? ' · đếm bằng SQL' : ' · đếm bằng phân trang (chưa chạy supabase_stats.sql)') };
  return reply('', { embeds: [e] });
}
async function cmdThongKe(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a, 'lệnh');
  const rk = String(optVal(it, 'khoang') || '1w').toLowerCase();
  if (rk === '1w' || !RANGES[rk]) return await buildThongKe(it);   // mặc định: trả lời trực tiếp như cũ
  // khoảng lớn có thể > 3 giây → trả "đang xử lý" ngay (type 5) rồi sửa tin gốc khi xong
  const appId = env('DISCORD_APP_ID') || it.application_id || '';
  if (!appId) return await buildThongKe(it);
  const url = 'https://discord.com/api/v10/webhooks/' + appId + '/' + it.token + '/messages/@original';
  const uploadP = (async () => {
    let d;
    try { d = (await buildThongKe(it)).data; } catch (e) { d = { embeds: [errEmbed('⚠️ Lỗi thống kê', (e && e.message) || 'unknown')] }; }
    d = Object.assign({}, d); delete d.flags;
    for (let i = 0; i < 2; i++) { try { const r = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }); if (r.ok) return; } catch (e) {} }
  })();
  return { replyData: { type: 5 }, uploadP: uploadP };
}

/* ========== /online — ai đang mở web NGAY LÚC NÀY ==========
   Định nghĩa: máy có devices.last_at trong ONLINE_WINDOW_MS (mặc định 45s). Web hỏi /api/status ~12 giây/lần và status.js ghi last_at (tối đa 20s/lần) nên last_at luôn mới khi đang mở trang.
   Đếm theo MÃ MÁY (không theo IP). Máy đang bị ban (thiết bị / IP admin) không tính. Tab ẩn thì web dừng hỏi → rớt khỏi danh sách sau ~45s. */
const agoTxt = iso => { const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000)); return s < 90 ? s + ' giây trước' : s < 5400 ? Math.round(s / 60) + ' phút trước' : s < 129600 ? Math.round(s / 3600) + ' giờ trước' : Math.round(s / 86400) + ' ngày trước'; };
const inList = arr => 'in.(' + arr.map(encodeURIComponent).join(',') + ')';
async function cmdOnline(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a);
  const win = G.ONLINE_WINDOW_MS(), now = new Date().toISOString(), cutoff = new Date(Date.now() - win).toISOString();
  let devs;
  try { devs = await sbGet('devices?select=vid,visitor_name,last_ip,last_at&last_at=gte.' + encodeURIComponent(cutoff) + '&order=last_at.desc&limit=1000'); }
  catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message + '\nĐã chạy `supabase_device.sql` (bảng `devices`) chưa?')] }); }
  const act = '&or=' + encodeURIComponent('(expires_at.is.null,expires_at.gt.' + now + ')');
  const [bd, bi] = await Promise.all([
    sbGet('blocked_devices?select=vid&limit=1000' + act).catch(() => []),
    sbGet('blocked_ips?select=ip,via&limit=1000' + act).catch(() => [])
  ]);
  const banV = new Set(bd.map(x => x.vid)), banIp = new Set(bi.filter(x => x.via === 'admin').map(x => x.ip));
  const live = devs.filter(d => !banV.has(d.vid) && !(d.last_ip && banIp.has(d.last_ip)));
  const banned = devs.length - live.length;
  const vids = live.map(d => d.vid);
  let subj = new Map(), owners = new Map();
  if (vids.length) {
    const [lg, ow] = await Promise.all([
      sbGet('access_logs?select=visitor_id,subject&visitor_id=' + inList(vids) + '&order=created_at.desc&limit=1000').catch(() => []),
      sbGet('name_owners?select=vid,visitor_name&vid=' + inList(vids) + '&limit=1000').catch(() => [])
    ]);
    lg.forEach(r => { if (!subj.has(r.visitor_id)) subj.set(r.visitor_id, subjKey(r.subject)); });
    ow.forEach(r => owners.set(r.vid, r.visitor_name));
  }
  const rows = live.map(d => ({ vid: d.vid, name: d.visitor_name || owners.get(d.vid) || '', scr: subj.get(d.vid) || '', at: d.last_at }));
  const named = rows.filter(r => r.name), unnamed = rows.length - named.length;
  const MAXL = 20, lines = rows.slice(0, MAXL).map(r => '🟢 **' + (r.name || '(chưa có tên)') + '**' + (r.scr ? ' · ' + r.scr : '') + ' · `' + String(r.vid).slice(0, 8) + '` · ' + agoTxt(r.at));
  const desc = (rows.length ? lines.join('\n') + (rows.length > MAXL ? '\n… và ' + (rows.length - MAXL) + ' người nữa' : '') : '_Không có ai đang mở trang._');
  const fields = [{ name: '❔ Máy chưa có tên', value: String(unnamed), inline: true }];
  if (banned) fields.push({ name: '🚫 Đang bị ban (không tính)', value: String(banned), inline: true });
  return reply('', { embeds: [{ title: '🟢 Đang online: ' + rows.length + ' người', color: rows.length ? CLR.ok : CLR.muted, timestamp: now,
    description: desc.slice(0, 4000), fields: fields,
    footer: { text: 'Đếm theo mã máy · hoạt động trong ' + Math.round(win / 1000) + ' giây gần nhất · ' + fmtVN(now) } }] });
}

/* ========== /ten — XEM MỌI GHIM TÊN theo từng người trong danh sách lớp (kể cả ghim mồ côi) ========== */
const sameSet = (x, y) => x.length === y.length && x.every(v => y.indexOf(v) >= 0);
async function cmdTen(it) {
  const a = checkAdmin(it); if (!a.ok) return denyMsg(a);
  const filt = optVal(it, 'ten'), all = /^(1|true|yes|co|có)$/i.test(optVal(it, 'tatca')) || ((it.data.options || []).find(o => o.name === 'tatca' || o.name === 'qtatca') || {}).value === true;
  let owners;
  try { owners = await sbGet('name_owners?select=*&order=created_at.asc&limit=1000'); } catch (e) { return eph('', { embeds: [errEmbed('⚠️ Lỗi database', e.message)] }); }
  const vids = owners.map(o => o.vid);
  let devs = null, nlog = new Map();
  if (vids.length) {
    devs = await sbGet('devices?select=vid,visitor_name,last_at&vid=' + inList(vids) + '&limit=1000').catch(() => null);
    await Promise.all(vids.slice(0, 120).map(v => sbHeadCount('access_logs?select=id&visitor_id=eq.' + encodeURIComponent(v)).then(n => nlog.set(v, n)).catch(() => {})));
  }
  const dmap = new Map((devs || []).map(d => [d.vid, d]));
  const now = Date.now();
  const diag = o => {
    const ids = String(o.cands || '').split(';').filter(Boolean), priv = /^b:/.test(String(o.name_key || '')) || o.via === 'bypass' || o.via === 'admin', f = [];
    const d = dmap.get(o.vid);
    if (devs && !d) f.push('🕳 không có thiết bị');
    if (nlog.has(o.vid) && nlog.get(o.vid) === 0) f.push('📭 không có log');
    if (!priv) {
      const cur = G.analyzeName(o.visitor_name || '');
      if (!cur.ok && cur.code === 'needtag') f.push('🏷 ghim cũ chưa có đuôi ngày (admin hỏi là Bảo nào rồi /freename hoặc /rename)');
      else if (ids.some(x => !G.ROSTER_BY_ID.has(x))) f.push('👻 chứa người đã xóa khỏi danh sách');
      else if (cur.ok && !sameSet(ids, cur.cands)) f.push('⚠️ cands lệch danh sách');
      else if (!cur.ok) f.push('❌ tên không còn hợp lệ');
    }
    if (d && d.last_at && now - new Date(d.last_at).getTime() > 30 * 864e5) f.push('💤 >30 ngày không thấy');
    return { ids: ids, priv: priv, flags: f, dev: d, n: nlog.has(o.vid) ? nlog.get(o.vid) : null };
  };
  const D = owners.map(o => ({ o: o, g: diag(o) }));
  const pinLine = x => '🔒 ' + G.code(x.o.vid) + ' "' + String(x.o.visitor_name || x.o.name_key || '—').slice(0, 40) + '" · ' + (x.o.via || 'tự ghim') + ' · ghim ' + fmtVN(x.o.created_at).split(',')[0].split(' ').pop() +
    ' · thấy ' + (x.g.dev && x.g.dev.last_at ? agoTxt(x.g.dev.last_at) : '—') + ' · ' + (x.g.n == null ? '?' : x.g.n) + ' log' + (x.g.flags.length ? '\n   ' + x.g.flags.join(' · ') : '');
  const pinLists = G.L.collapseOwnersForAssign(owners);
  const roster = G.ROSTER.filter(r => !filt || pickByName([r], rr => [rr.norm + (rr.tag ? ' ' + rr.tag : ''), rr.full], filt).length);
  const per = roster.map(r => {
    const sole = D.filter(x => x.g.ids.length === 1 && x.g.ids[0] === r.id), shared = D.filter(x => x.g.ids.length > 1 && x.g.ids.indexOf(r.id) >= 0);
    const free = G.canAssign([[r.id]].concat(pinLists));   // máy mới gõ ĐÚNG tên người này có vào được không
    return { r: r, sole: sole, shared: shared, free: free };
  });
  const stuck = per.filter(p => !p.sole.length && !p.free);
  const bad = D.filter(x => x.g.flags.length);
  const detail = !!(all || filt);
  const out = [];
  const fields = [{ name: '📌 Tổng quan', value: 'Ghim: **' + owners.length + '** · người đã có chủ riêng: **' + per.filter(p => p.sole.length).length + '/' + roster.length + '**' + (filt ? ' (đang lọc)' : '') + ' · ghim bất thường: **' + bad.length + '**' + (stuck.length ? ' · 🔴 hết chỗ không có chủ riêng: **' + stuck.length + '**' : '') }];
  if (bad.length) fields.push({ name: '⚠️ Ghim bất thường (' + bad.length + ') — nhả bằng ' + C('freename') + ' target:<mã máy>', value: joinLines(bad.map(x => pinLine(x) + '\n   ↳ ' +(x.g.ids.length ? x.g.ids.slice(0, 3).map(G.rosterLabel).join(' / ') : '(không thuộc danh sách lớp)')), 1000) });
  if (stuck.length) fields.push({ name: '🔴 Người sẽ bị báo "đã có người dùng" dù KHÔNG có máy nào giữ riêng', value: joinLines(stuck.map(p => '• ' + p.r.label + ' ← bị các ghim chung chiếm: ' + (p.shared.map(x => G.code(x.o.vid) + ' "' + (x.o.visitor_name || '') + '"').join(', ') || '—')), 1000) });
  const shared = D.filter(x => x.g.ids.length > 1);
  if (detail && shared.length) fields.push({ name: '👥 Ghim chung nhiều người (VD gõ "Anh") · ' + shared.length, value: joinLines(shared.map(x => pinLine(x) + '\n   ↳ ' + x.g.ids.slice(0, 4).map(G.rosterLabel).join(' / ') + (x.g.ids.length > 4 ? ' …' : '')), 1000) });
  if (detail) {
    const lines = per.map(p => (p.sole.length ? (p.sole.length > G.L.defaultMaxDevices() ? '🔴' : (p.sole.length > 1 ? '🔗' : '🔒')) : p.free ? '⬜' : '🔴') + ' **' + p.r.label + '**' + (p.sole.length > 1 ? ' _(' + p.sole.length + '/' + G.L.defaultMaxDevices() + ' máy)_' : '') + (p.sole.length ? '\n' + p.sole.map(x => '   ' + pinLine(x)).join('\n') : (p.shared.length ? ' — chỉ có ghim chung' : ' — trống')));
    let chunk = [], len = 0; const chunks = [];
    lines.forEach(l => { if (len + l.length + 1 > 1000) { chunks.push(chunk); chunk = []; len = 0; } chunk.push(l); len += l.length + 1; });
    if (chunk.length) chunks.push(chunk);
    chunks.slice(0, 5).forEach((c, i) => fields.push({ name: i ? '… tiếp' : '👤 Từng người (' + roster.length + ')', value: c.join('\n') }));
    if (chunks.length > 5) fields.push({ name: '…', value: 'Còn ' + (chunks.length - 5) + ' nhóm nữa — dùng `ten:` để lọc theo tên.' });
  } else fields.push({ name: 'ℹ️ Xem chi tiết', value: 'Thêm `tatca:true` để liệt kê từng người, hoặc `ten:<tên>` (VD `Bảo 21/6`) để xem riêng một người.' });
  const todo = G.ROSTER.filter(r => r.todo);
  if (todo.length) fields.push({ name: '📝 Danh sách lớp còn việc dở (guard.js)', value: todo.map(r => '• ' + r.label + ' — ' + r.todo).join('\n') });
  return reply('', { embeds: [{ title: '🪪 Ghim tên theo từng người', color: CLR.info, timestamp: new Date().toISOString(), fields: fields.slice(0, 25), footer: { text: (G.CONFIG.footer || 'ZLS Admin') + ' • ' + C('freename') + ' để nhả (kể cả ghim mồ côi)' } }] });
}

/* ========== XỬ LÝ LỆNH ========== */
async function handleCommand(it) {
  const raw = (it.data && it.data.name) || '';
  const n = baseCmd(raw);   // bot quizgame chỉ nhận lệnh bắt đầu bằng q
  try {
    switch (n) {
      case 'log': return await cmdLog(it);
      case 'timkiem': return await cmdSearch(it);
      case 'bans': return await cmdBans(it);
      case 'status': return await cmdStatus(it);
      case 'ban': return await cmdBan(it);
      case 'unban': return await cmdUnban(it);
      case 'rename': return await cmdRename(it);
      case 'unrename': return await cmdUnrename(it);
      case 'bandevice': return await cmdBanDevice(it);
      case 'unbandevice': return await cmdUnbanDevice(it);
      case 'whitelist': return await cmdWhitelist(it);
      case 'unwhitelist': return await cmdUnwhitelist(it);
      case 'freename': return await cmdFreeName(it);
      case 'xoa': return await cmdXoa(it);
      case 'whoami': return await cmdWhoami(it);
      case 'help': return await cmdHelp();
      case 'export': return await cmdExportDeferred(it);
      case 'thongke': return await cmdThongKe(it);
      case 'online': return await cmdOnline(it);
      case 'ten': return await cmdTen(it);
      case 'trandau': return await Duel.cmd(it);
      case 'thongbao': return await Ann.cmd(it);
      case 'nhac': return await Mus.cmd(it);
      case 'themnhac': return await Mus.themnhac(it);
      case 'changenhac': return await Mus.changenhac(it);
      case 'tatnhac': return await Mus.tatnhac(it);
      case 'userinfo': return await OpEx.cmdUserInfo(it);
      case 'dondep': return await OpEx.cmdDonDep(it);
      case 'thietbi': return await Lnk.cmd(it);
      default: return eph('', { embeds: [errEmbed('❓ Lệnh không xác định', 'Lệnh `' + raw + '` không tồn tại. Gõ `' + C('help') + '` để xem danh sách lệnh.')] });
    }
  } catch (e) {
    return eph('', { embeds: [errEmbed('⚠️ Có lỗi xảy ra', (e && e.message) || 'unknown')] });
  }
}

async function handleComponent(body) {
  const c = parseCid(body.data && body.data.custom_id);
  if (c.cmd === 'dr') { try { return (await Duel.component(body, c)) || eph('', { embeds: [errEmbed('⚙️ Thiếu cấu hình', 'Bot chưa cấu hình Database.')] }); } catch (e) { return eph('', { embeds: [errEmbed('⚠️ Có lỗi xảy ra', (e && e.message) || 'unknown')] }); } }   // phân trang BXH: công khai
  if (c.cmd === 'tb') { try { return await Lnk.component(body); } catch (e) { return eph('', { embeds: [errEmbed('⚠️ Có lỗi xảy ra', (e && e.message) || 'unknown')] }); } }
  const a = checkAdmin(body); if (!a.ok) return denyMsg(a, 'nút');
  try {
    let data;
    if (c.cmd === 'lg') data = await buildPageLog(c.page, c.total);
    else if (c.cmd === 'tk') {
      const q = decodeQ(c.enc);
      if (!q) return eph('', { embeds: [errEmbed('❓ Lỗi từ khóa', 'Từ khóa tìm kiếm không hợp lệ, hãy chạy lại `' + C('timkiem') + '`.')] });
      data = await buildPageSearch(c.page, q, c.total);
    } else return eph('', { embeds: [errEmbed('❓ Nút không xác định', 'Nút này không có chức năng.')] });
    return { type: 7, data: { content: data.content || '', embeds: data.embeds || [], components: data.components || [] } };
  } catch (e) {
    return eph('', { embeds: [errEmbed('⚠️ Có lỗi xảy ra', (e && e.message || 'unknown') + '\nHãy bấm lại nút để thử lần nữa.')] });
  }
}

// Lệnh chậm (> ~2,2s) → trả "đang xử lý" (type 5) trước hạn 3s của Discord rồi sửa tin gốc khi xong
async function finishDeferred(body, resp) {
  const appId = env('DISCORD_APP_ID') || body.application_id || '';
  if (!appId || !body.token) return;
  const d = Object.assign({}, (resp && resp.data) || {}); delete d.flags;
  const url = 'https://discord.com/api/v10/webhooks/' + appId + '/' + body.token + '/messages/@original';
  for (let i = 0; i < 2; i++) {
    try { const r = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }); if (r.ok) return; } catch (e) {}
  }
}

async function handler(req, res) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).end(); }
  const raw = await readRaw(req);
  const sig = req.headers['x-signature-ed25519'];
  const ts = req.headers['x-signature-timestamp'];
  if (!verify(raw, sig, ts)) return res.status(401).send('invalid signature');
  let body;
  try { body = JSON.parse(raw); } catch (e) { return res.status(400).end(); }

  if (body.type === 1) return res.status(200).json({ type: 1 });
  if (body.type === 4) return res.status(200).json(await withTimeout(cmdAutocomplete(body), 2500, { type: 8, data: { choices: [] } }));

  if (body.type === 2) {
    const LATE = {}; let tm;
    const work = handleCommand(body);
    const first = await Promise.race([work, new Promise(r => { tm = setTimeout(() => r(LATE), 2200); })]).finally(() => clearTimeout(tm));
    if (first === LATE) {
      res.status(200).json({ type: 5, data: { flags: 64 } });
      const resp = await work;
      if (resp && resp.uploadP) { try { await resp.uploadP; } catch (e) {} } else await finishDeferred(body, resp);
    } else if (first && first.uploadP) {
      res.status(200).json(first.replyData || { type: 5 });
      try { await first.uploadP; } catch (e) {}
    } else {
      res.status(200).json(first);   // trả lời NGAY — không chờ webhook thông báo admin
    }
    await G.flush(8000);             // webhook chạy nền (đã có waitUntil trong guard); chờ ở đây phòng khi runtime không hỗ trợ
    return;
  }

  if (body.type === 3) {
    const resp = await withTimeout(handleComponent(body), 2500, eph('', { embeds: [warnEmbed('⏳ Máy chủ phản hồi chậm', 'Vui lòng bấm lại nút giúp mình nhé.')] }));
    return res.status(200).json(resp);
  }

  return res.status(400).end();
}

/* ========== /qtrandau — QUẢN LÝ & THEO DÕI TRẬN THI ĐẤU (lõi dùng chung với Web: api/_lib/duelcore.js) ========== */
const Duel = require('./_lib/duelcmd')({ reply, eph, errEmbed, infoEmbed, okEmbed, warnEmbed, checkAdmin, denyMsg, pagiRow, pagiInfo, C });

/* ========== /qthongbao — TẠO / XEM / DỪNG / XÓA THÔNG BÁO TRÊN WEB (lõi dùng chung với Web: api/_lib/announce.js) ========== */
const Ann = require('./_lib/ancmd')({ reply, eph, errEmbed, infoEmbed, okEmbed, warnEmbed, checkAdmin, denyMsg });
const Mus = require('./_lib/music').forDiscord({ reply, eph, errEmbed, infoEmbed, okEmbed, warnEmbed, checkAdmin, denyMsg });
const Lnk = require('./_lib/link').forDiscord(G, { reply, eph, errEmbed, infoEmbed, okEmbed, warnEmbed, checkAdmin, denyMsg, C });
const OpEx = require('./_lib/opextra').forDiscord({ reply, eph, errEmbed, infoEmbed, okEmbed, warnEmbed, checkAdmin, denyMsg, C });

module.exports = handler;   // KHÔNG bọc withFlush: Discord yêu cầu phản hồi < 3s, webhook admin chạy nền
module.exports.config = { api: { bodyParser: false } };