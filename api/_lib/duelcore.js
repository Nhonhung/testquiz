// QUIZGAME — LÕI QUẢN TRỊ TRẬN (dùng CHUNG cho Web /api/duel và Bot Discord /api/discord)
// Database là nguồn dữ liệu duy nhất. Web & Discord chỉ gọi các hàm dưới đây → cùng một kết quả, cùng một Event Log.
//  • Event Log chỉ-thêm (bảng duel_events) + idempotency_key (retry không ghi trùng)
//  • Hủy / kết thúc / xóa mềm bằng PATCH có ĐIỀU KIỆN trạng thái (return=representation) → nguyên tử, 2 OP cùng bấm chỉ 1 người thắng
//  • Outbox Discord: discord_dirty + discord_message_id; 1 message trạng thái / trận, sửa bằng Edit Message (webhook), debounce, 429, message bị xóa
const crypto = require('crypto');
const G = require('./guard');
const enc = encodeURIComponent;

const STALE_MS = 60 * 1000, ONLINE_MS = 25 * 1000;
const DC_MIN_MS = process.env.DUEL_DISCORD_MIN_MS ? Math.max(0, +process.env.DUEL_DISCORD_MIN_MS || 0) : 5000;   // tối thiểu giữa 2 lần sửa embed khi trận đang diễn ra
const DC_STALE_MS = 45 * 1000;      // trận đang diễn ra mà embed cũ hơn mức này → sweep tự đồng bộ lại (phát hiện message lỗi thời)
const LOCK_MS = 15 * 1000;
/* Phòng đông → giãn nhịp: client poll / gửi nhịp tim chậm lại theo `scale`, nên ngưỡng "mất kết nối" cũng nhân theo cùng hệ số (tỉ lệ 18s : 25s : 60s giữ nguyên).
   Sức chứa ≤200 → 1 (y như cũ); ≤1000 → 2; ≤3000 → 3; lớn hơn → 5. Tính từ capacity nên cả server lẫn client luôn thống nhất, không phụ thuộc số người hiện tại. */
const scaleOf = room => { const cap = (room && +room.capacity) || 0; return cap <= 200 ? 1 : cap <= 1000 ? 2 : cap <= 3000 ? 3 : 5; };
const staleMs = room => STALE_MS * scaleOf(room), onlineMs = room => ONLINE_MS * scaleOf(room);
const STUCK_MS = +process.env.DUEL_STUCK_MS > 0 ? +process.env.DUEL_STUCK_MS : 3 * 60 * 1000;

const T = s => (s ? new Date(s).getTime() : 0);
const cut = G.cut;
const pidOf = (room, vid) => crypto.createHash('sha256').update(room + ':' + vid).digest('hex').slice(0, 10);
const roomIdOf = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);

/* ---------- DB ---------- */
async function patchRep(c, table, qs, body) {   // PATCH có điều kiện, trả về các dòng ĐÃ đổi ([] = không dòng nào khớp điều kiện)
  const r = await fetch(c.base + table + '?' + qs, { method: 'PATCH', headers: Object.assign({ Prefer: 'return=representation' }, c.H), body: JSON.stringify(body) });
  if (!r.ok) throw new Error('db ' + r.status);
  const j = await r.json().catch(() => []);
  return Array.isArray(j) ? j : [];
}
async function patch(c, table, qs, body) {
  const r = await fetch(c.base + table + '?' + qs, { method: 'PATCH', headers: Object.assign({ Prefer: 'return=minimal' }, c.H), body: JSON.stringify(body) });
  if (!r.ok) throw new Error('db ' + r.status);
}
const getRoom = async (c, id) => (await G.sget(c, 'duel_rooms?select=*&id=eq.' + enc(id) + '&limit=1'))[0] || null;
/* Đọc TOÀN BỘ người chơi của phòng. PostgREST/Supabase cắt ngầm ở 1000 dòng (db-max-rows) kể cả khi ghi limit=10000 → phân trang bằng header Range.
   Nếu server bỏ qua Range (vd. môi trường test) và trả hơn 1 trang thì dùng luôn kết quả đó (không lặp vô hạn). */
const PAGE = 1000, MAX_PAGES = 12;
async function sgetAll(c, path, maxPages) {
  let all = [];
  for (let pg = 0; pg < (maxPages || MAX_PAGES); pg++) {
    const r = await fetch(c.base + path, { headers: Object.assign({ 'Range-Unit': 'items', Range: (pg * PAGE) + '-' + (pg * PAGE + PAGE - 1) }, c.H), cache: 'no-store' });
    if (!r.ok) throw new Error('db ' + r.status);
    const rows = await r.json(); if (!Array.isArray(rows)) break;
    if (rows.length > PAGE) return rows;   // server không phân trang → đã là toàn bộ
    if (pg > 0 && rows.length && all.length && rows[0].id != null && rows[0].id === all[0].id) break;   // server bỏ qua Range và trả lại trang đầu → dừng, không nhân đôi dữ liệu
    all = all.concat(rows); if (rows.length < PAGE) break;
  }
  return all;
}
const getPlayers = async (c, id) => (await sgetAll(c, 'duel_players?select=*&room=eq.' + enc(id) + '&order=joined_at.asc,id.asc')).sort((a, b) => T(a.joined_at) - T(b.joined_at));
/* Định dạng thời gian mỗi câu cho dễ đọc: 20 → "20s", 90 → "1p30s", 3600 → "1g00p" */
function fmtSec(n) {
  n = Math.max(0, Math.round(+n || 0)); if (n < 60) return n + 's';
  const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = n % 60, p2 = x => String(x).padStart(2, '0');
  if (h) return h + 'g' + p2(m) + 'p' + (s ? p2(s) + 's' : '');
  return m + 'p' + (s ? p2(s) + 's' : '');
}

/* ---------- trạng thái hiển thị (KHÔNG đổi giá trị status trong DB để tương thích) ---------- */
function viewStatus(r) {
  if (!r) return 'unknown';
  if (r.deleted_at) return 'deleted';
  if (r.status === 'cancelled') { if (r.end_reason === 'expired' || r.end_reason === 'host_gone') return 'expired'; if (r.end_reason === 'error') return 'failed'; }
  return r.status;
}
const STATUS_VN = { waiting: 'ĐANG CHỜ', playing: 'ĐANG CHƠI', done: 'HOÀN THÀNH', cancelled: 'ĐÃ HỦY', expired: 'HẾT HẠN', failed: 'LỖI', deleted: 'ĐÃ XÓA' };
const MODE_VN = { duel: 'Duel 1v1', four: 'Đấu 4 người', custom: 'Tùy chỉnh' };

/* ---------- xếp hạng (chuyển từ duel.js; duel.js dùng lại hàm này) ---------- */
function ranking(room, players, now) {
  const rows = players.map(p => {
    const forfeit = !!p.left_room || (!p.finished && now - T(p.updated_at) > staleMs(room));
    return { pid: pidOf(room.id, p.vid), name: p.name, score: p.score, total: p.total, idx: p.idx, streak: p.streak || 0, elapsed: p.finished && p.elapsed != null ? p.elapsed : null, finished: !!p.finished, forfeit };
  });
  rows.sort((a, b) => (a.forfeit - b.forfeit) || (b.score - a.score) || ((a.elapsed == null ? 1e9 : a.elapsed) - (b.elapsed == null ? 1e9 : b.elapsed)) || String(a.name).localeCompare(String(b.name)));
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}
function playerState(p, room, now) {   // trạng thái 1 người chơi cho Web / Discord
  if (p.left_room) return 'left';
  if (p.finished) return 'finished';
  if (room.status === 'waiting') return p.ready ? 'ready' : 'waiting';
  return now - T(p.updated_at) < onlineMs(room) ? 'playing' : 'offline';
}
function counts(room, players, now) {
  const c = { total: 0, finished: 0, playing: 0, waiting: 0, left: 0 };
  players.forEach(p => { const s = playerState(p, room, now); if (s === 'left') c.left++; else { c.total++; if (s === 'finished') c.finished++; else if (s === 'playing') c.playing++; else c.waiting++; } });
  return c;
}
const winnerOf = res => { const w = (res || []).find(r => r.finished && !r.forfeit); return w ? w.name : null; };   // chỉ người ĐÃ hoàn thành mới là người thắng

/* ---------- Event Log ---------- */
const SECRET_KEY = /token|secret|pass|key|auth|cookie|authorization/i;
function scrub(m, d) {
  d = d || 0; if (m == null || d > 4) return null;
  if (Array.isArray(m)) return m.slice(0, 50).map(x => scrub(x, d + 1));
  if (typeof m === 'object') { const o = {}; Object.keys(m).slice(0, 40).forEach(k => { if (!SECRET_KEY.test(k)) o[k] = scrub(m[k], d + 1); }); return o; }
  return typeof m === 'string' ? m.slice(0, 300) : m;
}
// e: {room, actor:{id,name,role,source}, action, desc, result, meta, idem}. Trả true = ghi mới, false = trùng (retry) hoặc lỗi
async function logEvent(c, e) {
  const a = e.actor || { id: 'system', name: 'system', role: 'system', source: 'system' };
  const row = {
    id: crypto.randomUUID(), room_id: cut(e.room, 16) || '—', actor_id: cut(a.id, 64), actor_name: cut(a.name, 80), actor_role: cut(a.role || 'system', 12),
    action: cut(e.action, 40), description: cut(e.desc, 300), source: cut(a.source || e.source || 'api', 12), result: cut(e.result || 'ok', 8),
    meta: scrub(e.meta) || {}, idem_key: cut(e.idem || ('ev:' + crypto.randomUUID()), 160), created_at: c.nowIso
  };
  try {
    const before = await G.sget(c, 'duel_events?select=id&idem_key=eq.' + enc(row.idem_key) + '&limit=1');
    if (before.length) return false;
    const r = await fetch(c.base + 'duel_events?on_conflict=idem_key', { method: 'POST', headers: Object.assign({ Prefer: 'resolution=ignore-duplicates,return=minimal' }, c.H), body: JSON.stringify(row) });
    if (!r.ok) { console.error('[duelcore] ghi event lỗi', r.status); return false; }
    return true;
  } catch (err) { console.error('[duelcore] ghi event lỗi:', err && err.message); return false; }
}
const playerActor = (me, source) => ({ id: me.vid, name: me.name, role: 'player', source: source || 'web' });
const webActor = (c, req) => {   // OP đăng nhập Web bằng mật khẩu log (không có danh tính riêng) → dấu vết = băm IP + ghi chú
  const hd = (req && req.headers) || {}; const ipH = crypto.createHash('sha256').update(String(c.ip || '')).digest('hex').slice(0, 8);
  return { id: 'web:' + ipH, name: 'OP web (' + ipH + ')', role: 'op', source: 'web', label: cut(hd['x-op-name'], 40) };
};
const discordActor = it => {
  const u = (it.member && it.member.user) || it.user || {};
  return { id: String(u.id || ''), name: cut(u.global_name || u.username || u.id, 60), role: 'op', source: 'discord' };
};
const sysActor = { id: 'system', name: 'system', role: 'system', source: 'system' };

/* ---------- cảnh báo admin (không lặp vô hạn: mỗi key chỉ gửi 1 lần) ---------- */
async function alertOnce(c, key, room, title, desc) {
  const fresh = await logEvent(c, { room, actor: sysActor, action: 'alert', desc: title, meta: { desc }, idem: 'alert:' + key });
  if (fresh) G.webhook({ title: G.CONFIG.prefix + '🚨 ' + title, color: 0xd33, timestamp: c.nowIso, description: cut(desc, 500), fields: room ? [{ name: 'Trận', value: G.code(room), inline: true }] : [] });
  return fresh;
}

/* ================= CẢNH BÁO HỆ THỐNG CHO OP =================
   noteError(kind): đếm lỗi trong cửa sổ 5 phút; đủ ngưỡng → gửi 1 cảnh báo tới kênh OP (DISCORD_ADMIN_WEBHOOK) + ghi Event Log 'alert',
   sau đó IM LẶNG trong thời gian cooldown (mặc định 30 phút) → không cảnh báo lặp vô hạn.
   Bộ đếm nằm trong RAM của từng instance (chỉ là lớp giảm nhiễu; cảnh báo vẫn gửi được khi DB sập vì đi thẳng qua webhook, còn Event Log ghi được lúc nào hay lúc đó). */
const ALERT_WIN = 5 * 60 * 1000;
const alertN = () => Math.max(1, parseInt(process.env.DUEL_ALERT_THRESHOLD, 10) || 5);
const alertCool = () => (process.env.DUEL_ALERT_COOLDOWN_MS !== undefined && process.env.DUEL_ALERT_COOLDOWN_MS !== '') ? Math.max(0, +process.env.DUEL_ALERT_COOLDOWN_MS || 0) : 30 * 60 * 1000;
const ERRS = new Map(), LASTA = new Map();
const KIND_VN = { db: 'API / Database lỗi liên tục', result_write: 'Lỗi ghi kết quả trận', discord: 'Discord không đồng bộ được liên tục', auth_abuse: 'Nhiều lần đăng nhập quản trị sai', op_bulk: 'Thao tác quản trị hàng loạt bất thường' };
function noteError(c, kind, detail, room, threshold) {
  try {
    const now = Date.now(), arr = (ERRS.get(kind) || []).filter(t => now - t < ALERT_WIN); arr.push(now);
    if (ERRS.size > 200) { ERRS.clear(); LASTA.clear(); }
    ERRS.set(kind, arr);
    if (arr.length < (threshold || alertN()) || now - (LASTA.get(kind) || 0) < alertCool()) return null;
    LASTA.set(kind, now); ERRS.set(kind, []);
    const title = KIND_VN[String(kind).split(':')[0]] || kind, d = cut(detail, 300) + ' (' + arr.length + ' lần trong ' + Math.round(ALERT_WIN / 60000) + ' phút)';
    const p = Promise.allSettled([
      G.webhook({ title: G.CONFIG.prefix + '🚨 ' + title, color: 0xd33, timestamp: new Date(now).toISOString(), description: d, fields: room ? [{ name: 'Trận', value: G.code(room), inline: true }] : [] }),
      logEvent(c, { room: room || '—', actor: sysActor, action: 'alert', desc: title, result: 'error', meta: { kind: String(kind).split(':')[0], count: arr.length, detail: cut(detail, 200) }, idem: 'alert:' + kind + ':' + now })
    ]);
    G.keepAlive(p); return p;
  } catch (e) { return null; }
}
const OPBULK_N = () => Math.max(2, parseInt(process.env.DUEL_ALERT_OPBULK, 10) || 8);
function noteOpAction(c, actor, what) { return noteError(c, 'op_bulk:' + (actor && actor.id), 'OP ' + cut(actor && actor.name, 40) + ' thực hiện liên tiếp nhiều thao tác “' + what + '”', null, OPBULK_N()); }
function resetAlerts() { ERRS.clear(); LASTA.clear(); }

/* ================= EMBED DISCORD ================= */
const esc = s => String(s == null ? '' : s).replace(/[*_~`|>\\]/g, m => '\\' + m).replace(/@/g, '@\u200b');
const nm = (s, n) => esc(cut(s || '—', n || 22));
const fmtDur = sec => { sec = Math.max(0, Math.round(sec || 0)); const m = Math.floor(sec / 60), s = sec % 60; return m ? m + 'p' + String(s).padStart(2, '0') + 's' : s + 's'; };
const medal = i => ['🥇', '🥈', '🥉'][i] || (i + 1) + '.';
function topLines(rows, n) {
  return rows.slice(0, n).map((r, i) => medal(i) + ' **' + nm(r.name) + '** — ' + r.score + '/' + (r.total || '?') + (r.finished && r.elapsed != null ? ' · ' + fmtDur(r.elapsed) : '') + (r.forfeit ? ' · _bỏ cuộc_' : '')).join('\n') || '_chưa có_';
}
function buildEmbed(room, players, now) {
  const vs = viewStatus(room), cnt = counts(room, players, now), cap = room.capacity || 0, st = room.settings || {};
  const T0 = { waiting: ['QUIZGAME – NEW MATCH', 0xf5a623], playing: ['QUIZGAME – LIVE MATCH', 0x2fbf8f], done: ['QUIZGAME – MATCH COMPLETED', 0x2a9d5c], cancelled: ['QUIZGAME – MATCH CANCELLED', 0xd33], expired: ['QUIZGAME – MATCH EXPIRED', 0x6b7280], failed: ['QUIZGAME – MATCH FAILED', 0xd33], deleted: ['QUIZGAME – MATCH DELETED', 0x6b7280] }[vs] || ['QUIZGAME', 0x6b7280];
  const f = (name, value, inline) => ({ name, value: String(value), inline: inline !== false });
  const fields = [f('Mã trận', '`' + room.id + '`'), f('Trạng thái', STATUS_VN[vs] || vs), f('Chế độ', (MODE_VN[room.mode] || room.mode) + (room.same_file ? '' : ' · mỗi người một file')), f('Chủ phòng', nm(room.host_name))];
  const created = Math.floor(T(room.created_at) / 1000);
  if (vs === 'waiting') { fields.push(f('Người chơi', cnt.total + '/' + cap), f('Thời gian tạo', '<t:' + created + ':R>')); }
  else if (vs === 'playing') {
    const started = T(room.started_at);
    fields.push(f('Người chơi', cnt.total + '/' + cap), f('Đã hoàn thành', cnt.finished), f('Đang thi đấu', cnt.playing), f('Đang chờ', cnt.waiting), f('Đã rời', cnt.left));
    fields.push(f('Thời gian đã diễn ra', started > now ? 'đếm ngược…' : fmtDur((now - started) / 1000)));
    fields.push(f('🏆 Top 5 trực tiếp', topLines(ranking(room, players.filter(p => !p.left_room), now), 5), false));
  } else if (vs === 'done') {
    const res = (Array.isArray(room.result) ? room.result : []).filter(r => !r.forfeit || r.finished);
    fields.push(f('Người chiến thắng', winnerOf(room.result) ? nm(winnerOf(room.result)) : '—'), f('Số người tham gia', (Array.isArray(room.result) ? room.result.length : cnt.total)), f('Thời gian thi đấu', room.started_at && room.ended_at ? fmtDur((T(room.ended_at) - T(room.started_at)) / 1000) : '—'));
    if (room.finished_by) fields.push(f('Kết thúc bởi', nm(room.finished_by)));
    fields.push(f('🏆 Top 4', topLines(res.length ? res : (room.result || []), 4), false), f('Xem đầy đủ', 'Dùng `/' + (G.CONFIG.cmd || '') + 'trandau rank match_id:' + room.id + '`', false));
  } else if (vs === 'cancelled' || vs === 'failed') {
    fields.push(f('Người hủy', nm(room.cancelled_by || 'hệ thống')), f('Lý do', esc(cut(room.cancel_reason || '—', 200)), false), f('Thời gian', room.cancelled_at || room.ended_at ? '<t:' + Math.floor(T(room.cancelled_at || room.ended_at) / 1000) + ':f>' : '—'));
  } else if (vs === 'expired') {
    fields.push(f('Lý do', room.end_reason === 'host_gone' ? 'Chủ phòng biến mất' : 'Phòng chờ quá thời gian'), f('Thời gian', room.ended_at ? '<t:' + Math.floor(T(room.ended_at) / 1000) + ':f>' : '—'));
  } else if (vs === 'deleted') {
    fields.push(f('Xóa bởi', nm(room.deleted_by)), f('Lý do', esc(cut(room.delete_reason || '—', 200)), false));
  }
  if (vs !== 'deleted') fields.push(f('Cấu hình', (st.count || '?') + ' câu · ' + fmtSec(st.timePerQ || 20) + '/câu' + (st.fileName ? ' · ' + nm(st.fileName, 40) : ''), false));
  return { title: T0[0], color: T0[1], fields, footer: { text: '🎮 Quizgame · cập nhật tự động' }, timestamp: new Date(now).toISOString() };
}
const embedHash = (vs, emb) => vs + ':' + crypto.createHash('sha1').update(JSON.stringify({ t: emb.title, f: emb.fields })).digest('hex').slice(0, 16);

/* ================= ĐỒNG BỘ DISCORD (webhook: tạo 1 message, sau đó chỉ Edit) ================= */
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function hookCall(method, url, body) {
  for (let a = 0; a < 2; a++) {
    const ac = typeof AbortController === 'function' ? new AbortController() : null, t = ac ? setTimeout(() => ac.abort(), 4500) : 0;
    try {
      const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ac ? ac.signal : undefined });
      clearTimeout(t);
      if (r.status === 429) { let w = 1200; try { const j = await r.json(); w = Math.min(3000, Math.ceil((j.retry_after || 1) * 1000) + 100); } catch (e) {} if (a === 0) { await sleep(w); continue; } return { status: 429 }; }
      const j = r.status < 300 ? await r.json().catch(() => ({})) : null;
      return { status: r.status, json: j };
    } catch (e) { clearTimeout(t); if (a === 1) return { status: 0, err: e && e.message }; await sleep(250); }
  }
  return { status: 0 };
}
// opts.force: bỏ debounce + bỏ qua so sánh hash (nút "Đồng bộ Discord"); opts.recreate: tạo message mới
async function syncRoom(c, id, opts) {
  opts = opts || {};
  const hook = String(process.env.DISCORD_DUEL_WEBHOOK || '').replace(/\/$/, '');
  if (!hook) return { skipped: 'no_webhook' };
  const nowMs = Date.now();
  const got = await patchRep(c, 'duel_rooms', 'id=eq.' + enc(id) + '&or=(discord_lock.is.null,discord_lock.lt.' + enc(new Date(nowMs).toISOString()) + ')', { discord_lock: new Date(nowMs + LOCK_MS).toISOString() });
  if (!got.length) return { skipped: 'locked' };   // instance khác đang sync cùng trận → không tạo message trùng
  const room = got[0];
  const release = extra => patch(c, 'duel_rooms', 'id=eq.' + enc(id), Object.assign({ discord_lock: null }, extra || {})).catch(() => {});
  try {
    const vs0 = viewStatus(room);
    if (room.deleted_at && !room.discord_message_id) { await release({ discord_dirty: false }); return { skipped: 'deleted' }; }
    const live = vs0 === 'waiting' || vs0 === 'playing';
    if (!opts.force && live && room.discord_synced_at && nowMs - T(room.discord_synced_at) < DC_MIN_MS) { await release({ discord_dirty: true }); return { skipped: 'debounced' }; }
    const players = await getPlayers(c, id);
    const emb = buildEmbed(room, players, nowMs), h = embedHash(vs0, emb);
    if (!opts.force && !opts.recreate && room.discord_message_id && h === room.discord_hash) { await release({ discord_dirty: false }); return { skipped: 'unchanged' }; }
    const payload = { embeds: [G.cleanEmbed ? G.cleanEmbed(emb) : emb], allowed_mentions: { parse: [] } };
    let mid = opts.recreate ? '' : room.discord_message_id, chan = room.discord_channel_id, created = false, r;
    if (mid) {
      r = await hookCall('PATCH', hook + '/messages/' + enc(mid) + '?wait=true', payload);
      if (r.status === 404) { mid = ''; }   // message đã bị xóa → tạo lại
    }
    if (!mid) { r = await hookCall('POST', hook + '?wait=true', Object.assign({ username: 'Quizgame Live' }, payload)); created = true; }
    if (!r || r.status < 200 || r.status >= 300) {
      await release({ discord_dirty: true });
      noteError(c, 'discord', 'Cập nhật Discord thất bại (HTTP ' + (r ? r.status : '?') + ')', id);
      await logEvent(c, { room: id, actor: { id: 'bot', name: 'Quizgame Bot', role: 'bot', source: 'discord' }, action: r && r.status === 429 ? 'discord_rate_limited' : 'discord_error', desc: 'Cập nhật Discord thất bại (HTTP ' + (r ? r.status : '?') + ')', result: 'error', meta: { status: r && r.status }, idem: 'dcerr:' + id + ':' + Math.floor(nowMs / 60000) });
      return { error: r ? r.status : 0 };
    }
    if (created && r.json) { mid = String(r.json.id || ''); chan = String(r.json.channel_id || chan || ''); }
    const prevVs = String(room.discord_hash || '').split(':')[0];
    await release({ discord_message_id: mid || null, discord_channel_id: chan || null, discord_synced_at: new Date(nowMs).toISOString(), discord_hash: h, discord_dirty: false });
    if (created || prevVs !== vs0) await logEvent(c, { room: id, actor: { id: 'bot', name: 'Quizgame Bot', role: 'bot', source: 'discord' }, action: created ? 'discord_message_created' : 'discord_status_updated', desc: (created ? 'Tạo message trạng thái' : 'Cập nhật trạng thái') + ' → ' + (STATUS_VN[vs0] || vs0), meta: { status: vs0, message_id: mid }, idem: 'dcup:' + id + ':' + vs0 + ':' + (created ? 'new' + mid : 'edit') });
    return { ok: true, created, status: vs0, message_id: mid };
  } catch (e) {
    await release({ discord_dirty: true });
    noteError(c, 'discord', 'Lỗi đồng bộ Discord: ' + (e && e.message), id);
    return { error: e && e.message };
  }
}
// Gọi từ đường xử lý người chơi: KHÔNG chặn phản hồi (waitUntil), Discord lỗi không làm hỏng thao tác của người chơi
function scheduleSync(c, id, opts) {
  if (!process.env.DISCORD_DUEL_WEBHOOK) return null;
  const p = syncRoom(c, id, opts).catch(e => { console.error('[duelcore] sync lỗi:', e && e.message); });
  G.keepAlive(p); return p;
}
async function flushDirty(c, max) {   // outbox: gửi lại các trận discord_dirty + trận đang diễn ra mà embed đã cũ
  if (!process.env.DISCORD_DUEL_WEBHOOK) return 0;
  max = max || 8;
  const stale = Date.now() - DC_STALE_MS;
  const dirty = await G.sget(c, 'duel_rooms?select=id&discord_dirty=eq.true&limit=' + max).catch(() => []);
  const act = await G.sget(c, 'duel_rooms?select=id,discord_synced_at&deleted_at=is.null&or=(status.eq.waiting,status.eq.playing)&limit=60').catch(() => []);
  const ids = Array.from(new Set(dirty.map(r => r.id).concat(act.filter(r => !r.discord_synced_at || T(r.discord_synced_at) < stale).map(r => r.id)))).slice(0, max);
  let n = 0; for (const id of ids) { const x = await syncRoom(c, id).catch(() => null); if (x && x.ok) n++; }
  return n;
}

/* ================= THAO TÁC OP (Web + Discord gọi CHUNG) ================= */
const fail = (status, code, message) => ({ ok: false, status, code, message });
async function loadOpRoom(c, id) {
  id = roomIdOf(id); if (!id) return { err: fail(400, 'badid', 'Mã trận không hợp lệ.') };
  const room = await getRoom(c, id);
  if (!room || room.deleted_at) return { err: fail(404, 'noroom', 'Không tìm thấy trận ' + id + '.') };
  return { room, id };
}
async function opCancel(c, id, actor, reason) {
  const L = await loadOpRoom(c, id); if (L.err) return L.err;
  reason = cut(reason, 200).trim() || '(không nêu lý do)';
  const rows = await patchRep(c, 'duel_rooms', 'id=eq.' + enc(L.id) + '&deleted_at=is.null&or=(status.eq.waiting,status.eq.playing)',
    { status: 'cancelled', end_reason: 'op_cancel', cancel_reason: reason, cancelled_by: actor.name, cancelled_at: c.nowIso, ended_at: c.nowIso, result: null, discord_dirty: true });
  if (!rows.length) {
    const cur = await getRoom(c, L.id);
    if (cur && cur.status === 'cancelled') { await logEvent(c, { room: L.id, actor, action: 'op_cancel', desc: 'Hủy trận (đã hủy trước đó)', result: 'noop', idem: 'op_cancel_noop:' + L.id + ':' + actor.id + ':' + Math.floor(Date.now() / 30000) }); return { ok: true, already: true, room: cur }; }
    await logEvent(c, { room: L.id, actor, action: 'op_cancel', desc: 'Hủy trận bị từ chối (trận ' + (cur && cur.status) + ')', result: 'denied', idem: 'op_cancel_deny:' + L.id + ':' + actor.id + ':' + Math.floor(Date.now() / 30000) });
    return fail(409, 'badstate', 'Chỉ hủy được trận đang chờ / đang chơi (hiện: ' + (cur ? STATUS_VN[viewStatus(cur)] : '?') + ').');
  }
  const pl = await getPlayers(c, L.id).catch(() => []);
  await logEvent(c, { room: L.id, actor, action: 'op_cancel', desc: 'OP hủy trận: ' + reason, meta: { reason, players: pl.filter(p => !p.left_room).length, from: L.room.status, label: actor.label }, idem: 'op_cancel:' + L.id });
  // KICK TOÀN BỘ người chơi khỏi trận: không còn ai "đang ở trong" phòng đã hủy (client thấy status=cancelled / 403 notin → tự thoát về sảnh)
  await patch(c, 'duel_players', 'room=eq.' + enc(L.id) + '&left_room=eq.false', { left_room: true, updated_at: c.nowIso }).catch(e => noteError(c, 'db', 'Không kick được người chơi khi hủy trận: ' + (e && e.message), L.id));
  noteOpAction(c, actor, 'hủy trận');
  await scheduleSync(c, L.id, { force: true });
  return { ok: true, room: rows[0] };
}
async function opFinish(c, id, actor) {
  const L = await loadOpRoom(c, id); if (L.err) return L.err;
  const now = Date.now(), room = L.room;
  if (room.status === 'done') return { ok: true, already: true, room };
  if (room.status !== 'playing') return fail(409, 'badstate', 'Chỉ kết thúc được trận đang chơi (trận đang chờ → dùng Hủy).');
  if (T(room.started_at) > now) return fail(409, 'countdown', 'Trận đang đếm ngược, chưa thể kết thúc.');
  const players = await getPlayers(c, L.id);
  if (!players.some(p => !p.left_room)) return fail(409, 'noplayers', 'Không còn người chơi hợp lệ — hãy dùng Hủy trận.');
  const result = ranking(room, players, now), winner = winnerOf(result);
  const rows = await patchRep(c, 'duel_rooms', 'id=eq.' + enc(L.id) + '&deleted_at=is.null&status=eq.playing', { status: 'done', result, ended_at: c.nowIso, end_reason: 'op_finish', finished_by: actor.name, discord_dirty: true });
  if (!rows.length) { const cur = await getRoom(c, L.id); if (cur && cur.status === 'done') return { ok: true, already: true, room: cur }; return fail(409, 'badstate', 'Trận vừa đổi trạng thái, thử lại.'); }
  await logEvent(c, { room: L.id, actor, action: 'op_finish', desc: 'OP kết thúc trận' + (winner ? ' · thắng: ' + winner : ' · chưa có người hoàn thành → không có người thắng'), meta: { winner, snapshot: result, label: actor.label }, idem: 'op_finish:' + L.id });
  await scheduleSync(c, L.id, { force: true });
  return { ok: true, room: rows[0], winner };
}
async function opDelete(c, id, actor, reason) {   // SOFT DELETE: giữ nguyên dữ liệu trận + toàn bộ Event Log
  const L = await loadOpRoom(c, id); if (L.err) return L.err;
  reason = cut(reason, 200).trim() || '(không nêu lý do)';
  const rows = await patchRep(c, 'duel_rooms', 'id=eq.' + enc(L.id) + '&deleted_at=is.null&or=(status.eq.done,status.eq.cancelled)', { deleted_at: c.nowIso, deleted_by: actor.name, delete_reason: reason, discord_dirty: true });
  if (!rows.length) {
    await logEvent(c, { room: L.id, actor, action: 'op_delete', desc: 'Xóa trận bị từ chối (trận ' + L.room.status + ')', result: 'denied', idem: 'op_delete_deny:' + L.id + ':' + actor.id + ':' + Math.floor(Date.now() / 30000) });
    return fail(409, 'mustcancel', 'Trận đang ' + (L.room.status === 'playing' ? 'chơi' : 'chờ') + ' — hãy HỦY (hoặc kết thúc) trước rồi mới xóa.');
  }
  await logEvent(c, { room: L.id, actor, action: 'op_delete', desc: 'OP xóa (mềm) trận: ' + reason, meta: { reason, status: L.room.status, label: actor.label }, idem: 'op_delete:' + L.id });
  noteOpAction(c, actor, 'xóa trận');
  await scheduleSync(c, L.id, { force: true });
  return { ok: true };
}
async function achDelete(c, o, actor) {   // Xóa MỀM thành tích: self = chỉ chính vid đó · OP = theo trận và/hoặc tên người chơi. Không đụng kết quả trận / Event Log
  o = o || {}; const room = o.room ? roomIdOf(o.room) : '', now = c.nowIso;
  let qs;
  if (o.vid) { qs = 'vid=eq.' + enc(o.vid) + (room ? '&room=eq.' + enc(room) : ''); }
  else {
    const name = cut(o.name, 60); if (!room && !name) return fail(400, 'badquery', 'Cần mã trận hoặc tên người chơi.');
    qs = (room ? 'room=eq.' + enc(room) : '') + (name ? (room ? '&' : '') + 'name=eq.' + enc(name) : '');
  }
  let rows;
  try { rows = await patchRep(c, 'duel_players', qs + '&hidden_at=is.null', { hidden_at: now, hidden_by: o.vid ? 'self' : cut(actor.name, 40) }); }
  catch (e) { return fail(502, 'db', 'Chưa có cột hidden_at — hãy chạy supabase_achievements.sql trong Supabase.'); }
  const isOp = !o.vid;
  if (isOp) {
    await logEvent(c, { room: room || '—', actor, action: 'op_ach_delete', desc: 'OP xóa thành tích' + (o.name ? ' của "' + cut(o.name, 60) + '"' : '') + (room ? ' (trận ' + room + ')' : ' (mọi trận)') + ' · ' + rows.length + ' bản ghi', meta: { name: o.name || null, count: rows.length }, idem: 'op_ach:' + (room || '*') + ':' + (o.name || '*') + ':' + actor.id + ':' + Math.floor(Date.now() / 5000) });
    noteOpAction(c, actor, 'xóa thành tích');
  }
  return { ok: true, count: rows.length, rooms: rows.map(r => r.room) };
}
async function achHidden(c, vid) {   // danh sách trận đã bị ẩn khỏi thành tích của vid (cột chưa có → rỗng)
  try { return (await G.sget(c, 'duel_players?select=room&vid=eq.' + enc(vid) + '&hidden_at=not.is.null&limit=500')).map(r => r.room); } catch (e) { return []; }
}
async function opJoin(c, id, actor) {   // Spectator: KHÔNG ghi vào duel_players → không chiếm slot / điểm / hạng / điều kiện kết thúc, phòng đầy vẫn vào được
  const L = await loadOpRoom(c, id); if (L.err) return L.err;
  if (!actor.id) return fail(400, 'noactor', 'Thiếu danh tính OP.');
  await G.supsert(c, 'duel_spectators', 'id', { id: L.id + ':' + actor.id, room: L.id, actor_id: actor.id, actor_name: actor.name, source: actor.source, joined_at: c.nowIso, last_seen: c.nowIso });
  await logEvent(c, { room: L.id, actor, action: 'op_spectate', desc: 'OP tham gia phòng (Spectator)', meta: { status: L.room.status, full: false, label: actor.label }, idem: 'op_spectate:' + L.id + ':' + actor.id + ':' + Math.floor(Date.now() / 600000) });
  return { ok: true, room: L.room };
}
async function opSync(c, id, actor) {
  const L = await loadOpRoom(c, id); if (L.err) return L.err;
  const last = T(L.room.discord_synced_at);
  if (Date.now() - last < 3000) return fail(429, 'toofast', 'Vừa đồng bộ xong, đợi vài giây rồi thử lại.');   // giới hạn tần suất
  if (!process.env.DISCORD_DUEL_WEBHOOK) return fail(503, 'nowebhook', 'Chưa cấu hình DISCORD_DUEL_WEBHOOK.');
  const r = await syncRoom(c, L.id, { force: true, recreate: false });
  await logEvent(c, { room: L.id, actor, action: 'op_sync', desc: 'OP đồng bộ Discord', result: r && r.ok ? 'ok' : 'error', meta: r || {}, idem: 'op_sync:' + L.id + ':' + actor.id + ':' + Math.floor(Date.now() / 10000) });
  return r && r.ok ? { ok: true, sync: r } : fail(502, 'syncfail', 'Đồng bộ chưa thành công (' + JSON.stringify(r || {}).slice(0, 80) + ').');
}

/* ================= TRUY VẤN (phân trang, tìm kiếm, lọc) ================= */
const LIST_COLS = 'id,mode,same_file,public,capacity,status,host_name,settings,result,created_at,started_at,ended_at,end_reason,cancel_reason,cancelled_by,finished_by,deleted_at,deleted_by,discord_message_id,discord_synced_at,stuck_flagged_at';
const listRow = (r, pls, now) => { const cnt = counts(r, pls, now); return { id: r.id, mode: r.mode, same_file: !!r.same_file, public: !!r.public, capacity: r.capacity, status: r.status, view: viewStatus(r), host_name: r.host_name, settings: r.settings || {}, created_at: r.created_at, started_at: r.started_at, ended_at: r.ended_at, end_reason: r.end_reason || null, cancel_reason: r.cancel_reason || null, cancelled_by: r.cancelled_by || null, finished_by: r.finished_by || null, deleted_at: r.deleted_at || null, winner: winnerOf(r.result), counts: cnt, duration: r.started_at ? Math.max(0, Math.round(((r.ended_at ? T(r.ended_at) : now) - T(r.started_at)) / 1000)) : 0, discord: !!r.discord_message_id, stuck: !!r.stuck_flagged_at && r.status === 'playing' }; };
async function listRooms(c, o) {
  o = o || {}; const now = Date.now(), lim = Math.min(100, Math.max(1, parseInt(o.limit, 10) || 25)), off = Math.max(0, parseInt(o.offset, 10) || 0);
  let f = '';   // bộ lọc dùng chung cho cả nhánh tìm kiếm
  if (!o.deleted) f += '&deleted_at=is.null'; else if (o.deleted === 'only') f += '&deleted_at=not.is.null';
  const s = String(o.status || '');
  if (s === 'expired') f += '&status=eq.cancelled&or=(end_reason.eq.expired,end_reason.eq.host_gone)';
  else if (s === 'failed') f += '&end_reason=eq.error';
  else if (['waiting', 'playing', 'done', 'cancelled'].includes(s)) f += '&status=eq.' + s;
  if (['duel', 'four', 'custom'].includes(o.mode)) f += '&mode=eq.' + o.mode;
  const qs = 'select=' + LIST_COLS + '&order=created_at.desc&limit=' + (lim + 1) + '&offset=' + off + f;
  const q = cut(o.q, 60).trim().replace(/[\\%,()*]/g, '');
  let rows;
  if (q) {   // tìm theo mã trận / chủ phòng / tên người chơi (gộp 2 truy vấn đơn giản rồi phân trang trong bộ nhớ)
    const base = 'select=' + LIST_COLS + '&order=created_at.desc&limit=200' + f;
    const hit = await G.sget(c, 'duel_players?select=room&name=ilike.' + enc('*' + q + '*') + '&limit=200').catch(() => []);
    const ids = Array.from(new Set(hit.map(x => x.room))).slice(0, 100);
    const parts = await Promise.all([
      G.sget(c, 'duel_rooms?' + base + '&or=(id.ilike.' + enc('*' + q + '*') + ',host_name.ilike.' + enc('*' + q + '*') + ')'),
      ids.length ? G.sget(c, 'duel_rooms?' + base + '&id=in.(' + ids.join(',') + ')') : Promise.resolve([])
    ]);
    const seen = {}; rows = parts[0].concat(parts[1]).filter(r => !seen[r.id] && (seen[r.id] = 1)).sort((a, b) => T(b.created_at) - T(a.created_at)).slice(off, off + lim + 1);
  } else rows = await G.sget(c, 'duel_rooms?' + qs);
  const more = rows.length > lim; const page = rows.slice(0, lim);
  const pls = page.length ? await sgetAll(c, 'duel_players?select=room,vid,name,finished,left_room,ready,updated_at&room=in.(' + page.map(r => r.id).join(',') + ')&order=id.asc', 60).catch(() => []) : [];   // 1 truy vấn cho cả trang → không N+1
  const by = {}; pls.forEach(p => { (by[p.room] = by[p.room] || []).push(p); });
  return { rooms: page.map(r => listRow(r, by[r.id] || [], now)), more, offset: off, limit: lim, now };
}
async function detail(c, id, o) {
  o = o || {}; id = roomIdOf(id); if (!id) return fail(400, 'badid', 'Mã trận không hợp lệ.');
  const now = Date.now(); const [room, players, specs] = await Promise.all([getRoom(c, id), getPlayers(c, id), G.sget(c, 'duel_spectators?select=actor_id,actor_name,source,joined_at,last_seen&room=eq.' + enc(id)).catch(() => [])]);
  if (!room || (room.deleted_at && !o.deleted)) return fail(404, 'noroom', 'Không tìm thấy trận ' + id + '.');
  const live = ranking(room, players.filter(p => !p.left_room), now), rankOf = {}; live.forEach(r => { rankOf[r.pid] = r.rank; });
  const base = listRow(room, players, now);
  return { ok: true, room: Object.assign(base, { host_vid_hint: undefined, result: room.result || null, delete_reason: room.delete_reason || null, finished_by: room.finished_by, discord_channel_id: room.discord_channel_id || null, discord_synced_at: room.discord_synced_at || null }),
    players_n: players.length,   // phòng đông: chỉ liệt kê 200 người đứng đầu (theo xếp hạng) để payload không phình
    players: (players.length > 200 ? players.slice().sort((a, b) => (rankOf[pidOf(room.id, a.vid)] || 1e9) - (rankOf[pidOf(room.id, b.vid)] || 1e9)).slice(0, 200) : players).map(p => ({ pid: pidOf(room.id, p.vid), vid_short: String(p.vid || '').slice(0, 8), name: p.name, state: playerState(p, room, now), joined_at: p.joined_at, score: p.score, idx: p.idx, total: p.total, progress: p.total ? Math.round(100 * Math.min(1, p.idx / p.total)) : 0, streak: p.streak || 0, finished_at: p.finished_at || null, elapsed: p.elapsed == null ? null : p.elapsed, left: !!p.left_room, rank: rankOf[pidOf(room.id, p.vid)] || null, host: p.vid === room.host_vid })),
    spectators: specs.map(s => ({ name: s.actor_name, source: s.source, joined_at: s.joined_at, last_seen: s.last_seen, tag: 'OP/SPECTATOR' })), now };
}
const EV_COLS = 'id,room_id,actor_id,actor_name,actor_role,action,description,source,result,meta,created_at';
async function listEvents(c, o) {
  o = o || {}; const lim = Math.min(o.max || 100, Math.max(1, parseInt(o.limit, 10) || 50)), off = Math.max(0, parseInt(o.offset, 10) || 0);
  let qs = 'select=' + EV_COLS + '&order=created_at.desc&limit=' + (lim + 1) + '&offset=' + off;
  const room = roomIdOf(o.room); if (room) qs += '&room_id=eq.' + enc(room);
  if (o.action) qs += '&action=eq.' + enc(cut(o.action, 40));
  if (o.actor) qs += '&or=(actor_id.eq.' + enc(cut(o.actor, 64).replace(/[,()]/g, '')) + ',actor_name.ilike.' + enc('*' + cut(o.actor, 60).replace(/[\\%,()*]/g, '') + '*') + ')';
  if (['web', 'discord', 'api', 'system'].includes(o.source)) qs += '&source=eq.' + o.source;
  if (['player', 'op', 'system', 'bot'].includes(o.role)) qs += '&actor_role=eq.' + o.role;
  if (['ok', 'denied', 'error', 'noop'].includes(o.result)) qs += '&result=eq.' + o.result;
  if (o.from && !isNaN(Date.parse(o.from))) qs += '&created_at=gte.' + enc(new Date(o.from).toISOString());
  if (o.to && !isNaN(Date.parse(o.to))) qs += '&created_at=lte.' + enc(new Date(o.to).toISOString());
  const rows = await G.sget(c, 'duel_events?' + qs);
  return { events: rows.slice(0, lim), more: rows.length > lim, offset: off, limit: lim };
}
async function stats(c) {
  const now = Date.now(), since = new Date(now - 30 * 864e5).toISOString();
  const rooms = await G.sget(c, 'duel_rooms?select=id,status,end_reason,created_at,started_at,ended_at,host_name,deleted_at&created_at=gte.' + enc(since) + '&limit=2000');
  const ids = rooms.map(r => r.id);
  const pls = ids.length ? await sgetAll(c, 'duel_players?select=room,name,finished,left_room&joined_at=gte.' + enc(since) + '&order=id.asc', 60).catch(() => []) : [];
  const al = await G.sget(c, 'duel_events?select=created_at,description,room_id,meta&action=eq.alert&created_at=gte.' + enc(new Date(now - 864e5).toISOString()) + '&order=created_at.desc&limit=5').catch(() => []);
  const by = { waiting: 0, playing: 0, done: 0, cancelled: 0, expired: 0 }, perDay = {}; let dur = 0, durN = 0;
  rooms.forEach(r => { const v = viewStatus(r); if (v in by) by[v]++; const d = new Date(T(r.created_at) + 7 * 3600e3).toISOString().slice(0, 10); perDay[d] = (perDay[d] || 0) + 1; if (r.status === 'done' && r.started_at && r.ended_at) { dur += (T(r.ended_at) - T(r.started_at)) / 1000; durN++; } });
  const perRoom = {}, perName = {}; pls.forEach(p => { perRoom[p.room] = (perRoom[p.room] || 0) + 1; const k = String(p.name || ''); if (k) perName[k] = (perName[k] || 0) + 1; });
  const big = Object.entries(perRoom).sort((a, b) => b[1] - a[1])[0];
  const top = Object.entries(perName).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const ended = by.done + by.cancelled + by.expired;
  return { window_days: 30, total: rooms.length, by, plays: pls.length, active_players: Object.keys(perName).length, busiest: big ? { room: big[0], players: big[1] } : null, top_players: top.map(x => ({ name: x[0], rooms: x[1] })), completion_rate: ended ? Math.round(100 * by.done / ended) : null, avg_duration: durN ? Math.round(dur / durN) : null, per_day: Object.entries(perDay).sort().slice(-7).map(x => ({ day: x[0], rooms: x[1] })), alerts: al.map(a => ({ at: a.created_at, title: a.description, room: a.room_id, detail: (a.meta || {}).detail || '' })), now };
}
const csvCell = v => { v = v == null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v)); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };   // chống CSV injection
const toCsv = (rows, cols) => '\ufeff' + cols.join(',') + '\r\n' + rows.map(r => cols.map(k => csvCell(r[k])).join(',')).join('\r\n');

/* ================= QUÉT NỀN (gọi từ sweep của duel.js + cron) ================= */
// Trận "treo" = có người còn kết nối nhưng KHÔNG AI trả lời được câu nào sau STUCK_MS kể từ lúc bắt đầu (trận mà mọi người im lặng đã do settle() tự chốt). Chỉ gắn cờ + cảnh báo, KHÔNG tự hủy.
const stuckMs = room => Math.max(STUCK_MS, ((room.settings || {}).timePerQ || 20) * 1000 + 60000);   // câu dài (vd. 3600s) thì chưa ai trả lời sau 3 phút là chuyện bình thường
async function detectStuck(c, room, players, now) {
  const lim = stuckMs(room);
  if (room.status !== 'playing' || room.stuck_flagged_at || !room.started_at || now < T(room.started_at) + lim) return false;
  const online = players.some(p => !p.left_room && !p.finished && now - T(p.updated_at) < onlineMs(room));
  if (!online || players.some(p => (p.idx || 0) > 0 || p.finished)) return false;
  const rows = await patchRep(c, 'duel_rooms', 'id=eq.' + enc(room.id) + '&status=eq.playing&stuck_flagged_at=is.null', { stuck_flagged_at: c.nowIso, discord_dirty: true }).catch(() => []);
  if (!rows.length) return false;
  await logEvent(c, { room: room.id, actor: sysActor, action: 'room_stuck', desc: 'Trận có người online nhưng không ai trả lời câu nào sau ' + Math.round(lim / 60000) + ' phút (cần OP kiểm tra, KHÔNG tự hủy)', result: 'ok', idem: 'stuck:' + room.id });
  await alertOnce(c, 'stuck:' + room.id, room.id, 'Trận ' + room.id + ' có dấu hiệu bị treo', 'Không ai có tiến độ sau ' + Math.round(lim / 60000) + ' phút. Dùng /' + (G.CONFIG.cmd || '') + 'trandau huy hoặc ketthuc nếu cần.');
  return true;
}

module.exports = { scaleOf, staleMs, onlineMs, noteError, noteOpAction, resetAlerts, T, pidOf, roomIdOf, viewStatus, STATUS_VN, MODE_VN, ranking, playerState, counts, winnerOf, logEvent, playerActor, webActor, discordActor, sysActor, alertOnce,
  buildEmbed, embedHash, syncRoom, scheduleSync, flushDirty, opCancel, opFinish, opDelete, achDelete, achHidden, opJoin, opSync, listRooms, detail, listEvents, stats, toCsv, detectStuck, patchRep, getRoom, getPlayers, sgetAll, fmtSec, fmtDur, esc, nm, topLines };
