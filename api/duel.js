// QUIZGAME — THI ĐẤU (duel 2 người · đấu 4 người · đấu tùy chỉnh)
//
// GET  /api/duel?action=list[&mode=]        → các phòng đang chờ (công khai, không mời riêng)            [nhẹ, không identify]
// GET  /api/duel?room=ID[&q=1]              → trạng thái phòng + người chơi (q=1 kèm bộ câu hỏi)          [nhẹ, không identify, cache 0,7s]
// GET  /api/duel?action=invites|me&vid&fp   → lời mời dành cho mình / phòng đang tham gia                  [identify]
// POST /api/duel {action:'create'|'quick'|'join'|'leave'|'ready'|'start'|'progress'|'finish', vid, fp, ...} [identify, cần tên đã ghim]
// GET ?action=ach → trận đã ẩn khỏi thành tích của mình · POST {action:'ach_del', room?} → tự xóa thành tích của mình (bỏ room = xóa hết)
// Admin (header x-log-pass):  GET ?action=live | ?action=history[&limit=]   ·   DELETE ?id=ID | ?all=1  (xóa lịch sử)
const crypto = require('crypto');
const G = require('./_lib/guard');
const Core = require('./_lib/duelcore');
const enc = encodeURIComponent;

const HARD_CAP = 10000;
const MAXCAP = Math.min(HARD_CAP, Math.max(2, parseInt(process.env.DUEL_MAX_CAP, 10) || HARD_CAP));   // sức chứa tối đa phòng tùy chỉnh (mặc định & trần cứng 10000; đặt DUEL_MAX_CAP để hạ thấp hơn)
const CAP = { duel: 2, four: 4, custom: MAXCAP };
const WAIT_MS = 15 * 60 * 1000;      // phòng chờ sống tối đa 15 phút
const HOST_ALIVE_MS = 75 * 1000;     // chủ phòng im quá 75s (client ping mỗi 20s) → phòng ma, ẩn + hủy
const HOST_GONE_MS = 3 * 60 * 1000;  // chủ phòng biến mất quá 3 phút → phòng chờ tự đóng (khoảng 75s đầu chỉ ẩn khỏi danh sách để chủ phòng còn kịp quay lại)
const PURGE_MS = 5 * 60 * 1000;      // phòng đã hủy quá 5 phút → xóa hẳn khỏi DB (không để dữ liệu ảo)
const STALE_MS = 60 * 1000;          // người chơi im quá 60s giữa trận → coi như bỏ cuộc
const ONLINE_MS = 25 * 1000;
const START_DELAY_MS = 3000;         // đếm ngược 3s trước khi bắt đầu (mọi máy cùng mốc giờ server)
const MAX_Q_BYTES = 2.5 * 1024 * 1024;

const T = s => (s ? new Date(s).getTime() : 0);
const num = (v, lo, hi, d) => { v = parseInt(v, 10); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
const keyOf = n => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');
const pidOf = (room, vid) => crypto.createHash('sha256').update(room + ':' + vid).digest('hex').slice(0, 10);
const CODE_CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => { let s = ''; for (let i = 0; i < 6; i++) s += CODE_CH[crypto.randomInt(CODE_CH.length)]; return s; };
const passOk = (a, b) => { const h = x => crypto.createHash('sha256').update(String(x || '')).digest(); return crypto.timingSafeEqual(h(a), h(b)); };

/* ---------- DB ---------- */
async function patch(c, table, qs, body) {
  const r = await fetch(c.base + table + '?' + qs, { method: 'PATCH', headers: Object.assign({ Prefer: 'return=minimal' }, c.H), body: JSON.stringify(body) });
  if (!r.ok) throw new Error('db ' + r.status);
}
async function insert(c, table, row) {
  const r = await fetch(c.base + table, { method: 'POST', headers: Object.assign({ Prefer: 'return=minimal' }, c.H), body: JSON.stringify(row) });
  if (!r.ok) throw new Error('db ' + r.status);
}
const getRoom = async (c, id) => { const r = (await G.sget(c, 'duel_rooms?select=*&id=eq.' + enc(id) + '&limit=1'))[0] || null; return r && r.deleted_at ? null : r; };   // trận đã xóa mềm = người chơi không thấy
const getRoomAndPlayers = async (c, id) => { const [r, p] = await Promise.all([getRoom(c, id), getPlayers(c, id)]); return [r, p]; };
/* Phòng đông (> BIG người): đọc danh sách người chơi (phân trang) có cache 2,5s theo phòng để hàng nghìn máy poll không dội DB.
   Phòng nhỏ (≤ BIG) KHÔNG cache → hành vi y như cũ. */
const BIG = 200, TOPN = 50, BIG_TTL = 2500;
const bigCache = new Map();
const getPlayers = async (c, id) => {
  const e = bigCache.get(id); if (e && Date.now() - e.t < BIG_TTL) return e.pl;
  const pl = await Core.getPlayers(c, id);
  if (pl.length > BIG) { if (bigCache.size > 30) bigCache.clear(); bigCache.set(id, { t: Date.now(), pl }); } else if (e) bigCache.delete(id);
  return pl;
};

/* ---------- cache GET phòng 0,7s (giảm truy vấn khi nhiều máy cùng poll) ---------- */
const gcache = new Map();
const cacheGet = (k, now) => { const e = gcache.get(k); return e && now - e.t < 700 ? e.v : null; };
const cacheSet = (k, v, now) => { if (gcache.size > 300) gcache.clear(); gcache.set(k, { t: now, v }); };

/* ---------- hiển thị ---------- */
const pubRoom = (r, withQ) => ({
  id: r.id, mode: r.mode, same_file: !!r.same_file, public: !!r.public, capacity: r.capacity, status: r.status,
  host_name: r.host_name, invite_name: r.invite_name || null, settings: r.settings || {}, created_at: r.created_at,
  started_at: r.started_at || null, ended_at: r.ended_at || null, end_reason: r.end_reason || null, cancel_reason: r.cancel_reason || null, cancelled_by: r.cancelled_by || null, result: r.result || null, maxcap: MAXCAP, scale: Core.scaleOf(r),
  questions: withQ && r.status !== 'waiting' ? (r.questions || null) : undefined
});
const pubPlayer = (p, room, now) => ({
  pid: pidOf(room.id, p.vid), name: p.name, total: p.total, idx: p.idx, score: p.score, streak: p.streak, ready: !!p.ready,
  file_name: p.file_name || '', finished: !!p.finished, elapsed: p.elapsed == null ? null : p.elapsed, left: !!p.left_room,
  online: now - T(p.updated_at) < Core.onlineMs(room), host: p.vid === room.host_vid
});
/* Phòng đông: chỉ gửi Top N + chủ phòng (+ bản thân người xem nếu biết pid) thay vì toàn bộ — payload poll không phình theo số người. */
function shapePlayers(room, list, now) {
  if (list.length <= BIG) return { players: list.map(p => pubPlayer(p, room, now)) };
  const alive = list.filter(p => !p.left_room), rk = ranking(room, alive, now), keep = {}, ranks = {};
  rk.forEach((r, i) => { ranks[r.pid] = i + 1; if (i < TOPN) keep[r.pid] = 1; });
  keep[pidOf(room.id, room.host_vid)] = 1;
  const byPid = {}; list.forEach(p => { byPid[pidOf(room.id, p.vid)] = p; });
  return { players: list.filter(p => keep[pidOf(room.id, p.vid)]).map(p => pubPlayer(p, room, now)), players_n: alive.length, ranks, byPid, rk };
}
function withMe(room, view, pid, now) {   // gắn hàng của chính người xem (không nằm trong Top) + hạng thật; bỏ các trường nội bộ
  const out = { players: view.players };
  if (view.players_n == null) return out;
  out.players_n = view.players_n;
  if (pid && view.ranks[pid]) {
    out.me_rank = view.ranks[pid];
    if (!out.players.some(x => x.pid === pid) && view.byPid[pid]) out.players = out.players.concat([pubPlayer(view.byPid[pid], room, now)]);
  }
  return out;
}
const fullRankCache = new Map();   // phòng đã xong: bảng xếp hạng đầy đủ (bất biến) — chỉ dùng để tìm hạng của từng người
async function fullRank(c, room) {
  const e = fullRankCache.get(room.id); if (e) return e;
  const pl = await getPlayers(c, room.id), rows = ranking(room, pl, T(room.ended_at) || Date.now());
  if (fullRankCache.size > 20) fullRankCache.clear(); fullRankCache.set(room.id, rows); return rows;
}
async function myResultRow(c, room, pid) {   // kết quả đã cắt Top: thêm hàng của người xem (nếu nằm ngoài Top)
  const r = room.result; if (!pid || !Array.isArray(r) || !r.length || !(r[0].n > r.length) || r.some(x => x.pid === pid)) return room;
  try { const row = (await fullRank(c, room)).find(x => x.pid === pid); if (row) return Object.assign({}, room, { result: r.concat([Object.assign({}, row, { n: r[0].n })]) }); } catch (e) {}
  return room;
}
const hostAlive = (room, pl, now, ms) => { const h = pl.find(p => p.vid === room.host_vid && !p.left_room); return !!h && now - T(h.updated_at) < (ms || HOST_ALIVE_MS); };

/* ---------- xếp hạng + chốt trận ---------- */
const ranking = Core.ranking;   // dùng chung với Bot Discord / OP (api/_lib/duelcore.js)
async function settle(c, room, players, now) {
  const age = now - T(room.created_at);
  if (room.status === 'waiting' && ((players.length && age > HOST_GONE_MS && !hostAlive(room, players, now, HOST_GONE_MS)) || (!players.length && age > HOST_ALIVE_MS) || age > WAIT_MS)) {
    const why = (players.length && age <= WAIT_MS) ? 'host_gone' : 'expired';
    const rows = await Core.patchRep(c, 'duel_rooms', 'id=eq.' + enc(room.id) + '&status=eq.waiting', { status: 'cancelled', ended_at: c.nowIso, end_reason: why, discord_dirty: true }).catch(e => { Core.noteError(c, 'db', 'Không đóng được phòng hết hạn: ' + (e && e.message), room.id); return []; });
    room.status = 'cancelled'; room.ended_at = c.nowIso; room.end_reason = why;
    if (rows.length) { await Core.logEvent(c, { room: room.id, actor: Core.sysActor, action: 'room_expired', desc: why === 'host_gone' ? 'Phòng chờ tự đóng: chủ phòng biến mất' : 'Phòng chờ tự đóng: quá thời gian', meta: { why, players: players.length }, idem: 'expire:' + room.id }); Core.scheduleSync(c, room.id, { force: true }); }
    return room;
  }
  if (room.status !== 'playing') return room;
  const st = room.settings || {};
  const stale = p => !p.finished && now - T(p.updated_at) > Core.staleMs(room) && now > T(room.started_at) + Core.staleMs(room);
  const allDone = players.length > 0 && players.every(p => p.left_room || p.finished || stale(p));
  const maxEnd = T(room.started_at) + (st.count || 10) * ((st.timePerQ || 20) + 4) * 1000 + 90 * 1000;
  if (allDone || now > maxEnd) {
    const full = ranking(room, players, now), timedOut = !allDone;
    const result = full.length > BIG ? full.slice(0, BIG).map(r => Object.assign({}, r, { n: full.length })) : full;   // phòng đông: chỉ lưu Top 200 (+ tổng số người ở trường n)
    const rows = await Core.patchRep(c, 'duel_rooms', 'id=eq.' + enc(room.id) + '&status=eq.playing', { status: 'done', result, ended_at: c.nowIso, end_reason: timedOut ? 'timeout' : 'finished', discord_dirty: true }).catch(e => { Core.noteError(c, 'result_write', 'Không ghi được kết quả trận: ' + (e && e.message), room.id); return []; });
    room.status = 'done'; room.result = result; room.ended_at = c.nowIso;
    if (rows.length) {
      const w = Core.winnerOf(full);
      await Core.logEvent(c, { room: room.id, actor: Core.sysActor, action: timedOut ? 'room_timeout' : 'room_complete', desc: (timedOut ? 'Trận quá thời gian tối đa, chốt kết quả' : 'Trận hoàn thành') + (w ? ' · thắng: ' + w : ' · không có người thắng hợp lệ'), meta: { winner: w, snapshot: result }, idem: 'complete:' + room.id });
      Core.scheduleSync(c, room.id, { force: true });
    }
  }
  return room;
}

/* ---------- dọn phòng ma: phòng chờ chủ phòng đã đi, trận treo, phòng hủy cũ ---------- */
const SWEEP_MS = process.env.DUEL_SWEEP_MS != null ? +process.env.DUEL_SWEEP_MS : 60 * 1000;
let lastSweep = 0;
async function sweep(c, now, force) {
  if (!force && now - lastSweep < SWEEP_MS) return; lastSweep = now;   // tối đa 1 lần/phút/instance; chạy ở đường không nhạy độ trễ (sảnh, admin)
  try {
    const open = await G.sget(c, 'duel_rooms?select=*&or=(status.eq.waiting,status.eq.playing)&limit=100');
    for (const r of open) {
      const pl = await getPlayers(c, r.id); const rr = await settle(c, r, pl, now);
      if (rr.status === 'playing') {
        await Core.detectStuck(c, rr, pl, now);   // trận treo: gắn cờ + cảnh báo, KHÔNG tự hủy
        for (const p of pl) if (!p.finished && !p.left_room && now - T(p.updated_at) > Core.staleMs(rr) && now > T(rr.started_at) + Core.staleMs(rr))   // mất kết nối (1 sự kiện / lần, không ghi mỗi giây)
          await Core.logEvent(c, { room: rr.id, actor: { id: p.vid, name: p.name, role: 'player', source: 'web' }, action: 'player_offline', desc: 'Mất kết nối', idem: 'off:' + rr.id + ':' + p.vid + ':' + p.updated_at });
      }
    }
    await Core.flushDirty(c, 6);   // outbox Discord: gửi lại những trận chưa đồng bộ được / embed đã cũ
    const dead = (await G.sget(c, 'duel_rooms?select=id,ended_at,created_at,end_reason,deleted_at&status=eq.cancelled&limit=200')).filter(r => r.end_reason !== 'op_cancel' && !r.deleted_at && now - T(r.ended_at || r.created_at) > PURGE_MS);   // trận do OP hủy được GIỮ LẠI làm lịch sử
    for (const r of dead) { await G.sdel(c, 'duel_players', 'room=eq.' + enc(r.id)).catch(() => {}); await G.sdel(c, 'duel_rooms', 'id=eq.' + enc(r.id)).catch(() => {}); }
  } catch (e) { console.error('[duel] sweep lỗi:', e && e.message); }
}

/* ---------- định danh ---------- */
async function identify(c, req, res, src) {
  const vid = await G.resolveVid(c, req, res, src.vid);
  const fp = G.cleanFp(src.fp);
  const [st, owner] = await Promise.all([   // chạy song song: kiểm tra ban + lấy tên đã ghim (trước đây nối tiếp)
    G.banStatus(c, vid, fp, c.ip).catch(() => ({ blocked: false })),
    G.sget(c, 'name_owners?select=visitor_name&vid=eq.' + enc(vid) + '&limit=1').then(a => a[0]).catch(() => null)
  ]);
  if (st.blocked) return { banned: true };
  let name = '';
  if (owner && owner.visitor_name) name = owner.visitor_name;
  return { vid, fp, name: G.cut(name, 60), banned: false };
}

async function myActiveRoom(c, vid, now) {
  const rows = await G.sget(c, 'duel_players?select=room&vid=eq.' + enc(vid) + '&left_room=eq.false&limit=8');
  for (const r of rows) {
    let [room, pl] = await getRoomAndPlayers(c, r.room);
    if (!room || (room.status !== 'waiting' && room.status !== 'playing')) continue;
    room = await settle(c, room, pl, now);
    if (room.status === 'waiting' || room.status === 'playing') return room;
  }
  return null;
}

async function addPlayer(c, room, me, extra, fresh) {
  const row = Object.assign({ id: room.id + ':' + me.vid, room: room.id, vid: me.vid, name: me.name, total: 0, idx: 0, score: 0, streak: 0, ready: false,
    finished: false, left_room: false, joined_at: c.nowIso, updated_at: c.nowIso }, extra || {});
  await G.supsert(c, 'duel_players', 'id', row);
  if (fresh) return row;   // phòng mới tạo, chỉ có chủ phòng → khỏi truy vấn lại
  const pl = (await getPlayers(c, room.id)).filter(p => !p.left_room);   // chống tranh chỗ: ai vào sau mà vượt sức chứa thì tự rút
  if (pl.length > room.capacity && pl.findIndex(p => p.vid === me.vid) >= room.capacity) {
    await patch(c, 'duel_players', 'id=eq.' + enc(row.id), { left_room: true }).catch(() => {});
    return false;
  }
  return row;
}

function cleanSettings(b, qlen) {
  const s = b.settings || {};
  let count = num(s.count, 1, 1000000, 10);   // không giới hạn cứng: same_file bị kẹp bằng số câu thật của file (qlen); mỗi người một file thì client kiểm theo file của host
  if (qlen) count = Math.min(count, qlen);
  return { count, timePerQ: num(s.timePerQ, 5, 1000000, 20), shuffleOpt: !!s.shuffleOpt, shuffleQ: !!s.shuffleQ, fileName: G.cut(s.fileName || b.file_name, 80) };
}
function cleanQuestions(arr, count) {
  if (!Array.isArray(arr) || !arr.length) return null;
  const qs = arr.slice(0, count);
  return JSON.stringify(qs).length > MAX_Q_BYTES ? 'toobig' : qs;
}

/* ---------- chống dò mật khẩu OP + giới hạn tần suất thao tác quản trị (trong RAM: chỉ là lớp giảm tải, quyền thật kiểm tra ở server mỗi request) ---------- */
const AUTHF = new Map(), OPR = new Map();
const authBlocked = (ip, now) => { const e = AUTHF.get(ip || '?'); return !!e && now - e.t < 60000 && e.n >= 10; };
const authFail = (ip, now) => { const k = ip || '?', e = AUTHF.get(k); if (AUTHF.size > 500) AUTHF.clear(); AUTHF.set(k, e && now - e.t < 60000 ? { t: e.t, n: e.n + 1 } : { t: now, n: 1 }); };
const opRate = (id, now) => { const e = OPR.get(id), r = e && now - e.t < 60000 ? { t: e.t, n: e.n + 1 } : { t: now, n: 1 }; if (OPR.size > 500) OPR.clear(); OPR.set(id, r); return r.n > 30; };

/* ================= HANDLER ================= */
module.exports = G.withFlush(async (req, res) => {
  const c = G.makeCtx(req);
  if (!c) return res.status(500).json({ error: 'missing env' });
  res.setHeader('Cache-Control', 'no-store');
  const q = req.query || {};
  const now = c.now.getTime();
  const hd = req.headers || {};

  try {
    /* ---------- ADMIN / OP (mật khẩu log hoặc CRON_SECRET) ---------- */
    const ADMIN_GET = ['live', 'history', 'rooms', 'detail', 'events', 'export', 'stats', 'cron'];
    const ADMIN_POST = ['op_cancel', 'op_finish', 'op_delete', 'op_sync', 'op_join', 'op_ach_delete'];
    const rawBody = req.method === 'POST' ? (typeof req.body === 'string' ? (() => { try { return JSON.parse(req.body); } catch (e) { return {}; } })() : (req.body || {})) : {};
    const isAdminPost = req.method === 'POST' && ADMIN_POST.includes(rawBody.action);
    if (ADMIN_GET.includes(q.action) || req.method === 'DELETE' || isAdminPost) {
      if (!process.env.LOG_PASS) return res.status(500).json({ error: 'missing env' });
      const cronOk = q.action === 'cron' && !!process.env.CRON_SECRET && passOk(hd.authorization, 'Bearer ' + process.env.CRON_SECRET);
      if (!cronOk && authBlocked(c.ip, now)) return res.status(429).json({ error: 'too many attempts' });   // chống dò mật khẩu
      if (!cronOk && !passOk(hd['x-log-pass'], process.env.LOG_PASS)) {
        authFail(c.ip, now); Core.noteError(c, 'auth_abuse', 'Sai mật khẩu quản trị nhiều lần (nguồn ' + Core.webActor(c, req).id + ')', null, 8);
        await Core.logEvent(c, { room: '—', actor: Core.sysActor, action: 'auth_denied', desc: 'Truy cập quản trị bị từ chối (sai mật khẩu)', result: 'denied', meta: { target: String(q.action || req.method) }, idem: 'authdeny:' + Core.webActor(c, req).id + ':' + Math.floor(now / 60000) });
        return res.status(401).json({ error: 'unauthorized' });
      }
      const actor = cronOk ? Core.sysActor : Core.webActor(c, req);
      const act = isAdminPost ? rawBody.action : q.action;
      if ((isAdminPost || req.method === 'DELETE') && opRate(actor.id, now)) return res.status(429).json({ error: 'ratelimit', message: 'Thao tác quá nhanh, thử lại sau ít giây.' });
      const done = r => res.status(r.ok ? 200 : (r.status || 400)).json(r.ok ? r : { ok: false, error: r.code, message: r.message });

      if (isAdminPost) {
        const rid = rawBody.room || rawBody.id;
        if (act === 'op_cancel') return done(await Core.opCancel(c, rid, actor, rawBody.reason));
        if (act === 'op_finish') return done(await Core.opFinish(c, rid, actor));
        if (act === 'op_delete') return done(await Core.opDelete(c, rid, actor, rawBody.reason));
        if (act === 'op_ach_delete') return done(await Core.achDelete(c, { room: rawBody.room, name: rawBody.name }, actor));
        if (act === 'op_sync') return done(await Core.opSync(c, rid, actor));
        if (act === 'op_join') { const j = await Core.opJoin(c, rid, actor); if (!j.ok) return done(j); return res.status(200).json(await Core.detail(c, rid)); }
      }
      if (req.method === 'DELETE') {   // SOFT DELETE: không mất dữ liệu trận / Event Log
        const reason = String(q.reason || 'xóa từ trang Log');
        const del204 = r => r.ok ? res.status(204).end() : done(r);   // giữ hợp đồng cũ: xóa thành công = 204
        if (q.id && q.permanent === '1') {   // XÓA VĨNH VIỄN: cơ chế riêng, cần mật khẩu cấp cao LOG_PASS_SUPER; Event Log vẫn được giữ
          if (!process.env.LOG_PASS_SUPER || !passOk(hd['x-super-pass'], process.env.LOG_PASS_SUPER)) { await Core.logEvent(c, { room: Core.roomIdOf(q.id), actor, action: 'op_purge', desc: 'Xóa vĩnh viễn bị từ chối (thiếu quyền cao)', result: 'denied', idem: 'purge_deny:' + Core.roomIdOf(q.id) + ':' + actor.id + ':' + Math.floor(now / 30000) }); return res.status(403).json({ error: 'forbidden', message: 'Cần mật khẩu quyền cao (LOG_PASS_SUPER).' }); }
          const rid = Core.roomIdOf(q.id), rm = await Core.getRoom(c, rid);
          if (!rm) return res.status(404).json({ error: 'noroom' });
          if (rm.status === 'waiting' || rm.status === 'playing') return res.status(409).json({ error: 'mustcancel', message: 'Hủy trận trước khi xóa vĩnh viễn.' });
          await G.sdel(c, 'duel_players', 'room=eq.' + enc(rid)); await G.sdel(c, 'duel_rooms', 'id=eq.' + enc(rid));
          await Core.logEvent(c, { room: rid, actor, action: 'op_purge', desc: 'OP xóa VĨNH VIỄN dữ liệu trận (Event Log được giữ): ' + reason, meta: { reason }, idem: 'op_purge:' + rid });
          return res.status(204).end();
        }
        if (q.id) return del204(await Core.opDelete(c, q.id, actor, reason));
        if (q.all === '1') {
          const rows = await G.sget(c, 'duel_rooms?select=id&deleted_at=is.null&or=(status.eq.done,status.eq.cancelled)&limit=500');
          let n = 0; for (const r of rows) { const x = await Core.opDelete(c, r.id, actor, 'xóa toàn bộ lịch sử'); if (x.ok) n++; }
          return res.status(204).end();
        }
        return res.status(400).json({ error: 'bad query' });
      }
      if (act === 'cron') { await sweep(c, now, true); return res.status(200).json({ ok: true }); }
      if (act === 'rooms') return res.status(200).json(await Core.listRooms(c, { status: q.status, q: q.q, mode: q.mode, limit: q.limit, offset: q.offset, deleted: q.deleted === 'only' ? 'only' : (q.deleted === '1' ? 'all' : '') }));
      if (act === 'stats') return res.status(200).json(await Core.stats(c));
      if (act === 'detail') {
        const d = await Core.detail(c, q.id || q.room, { deleted: true }); if (!d.ok) return done(d);
        await Core.logEvent(c, { room: d.room.id, actor, action: 'op_view', desc: 'OP xem chi tiết trận', idem: 'op_view:' + d.room.id + ':' + actor.id + ':' + Math.floor(now / 300000) });
        return res.status(200).json(d);
      }
      if (act === 'events') return res.status(200).json(await Core.listEvents(c, { room: q.room || q.id, action: q.event, actor: q.actor, source: q.source, role: q.role, result: q.result, from: q.from, to: q.to, limit: q.limit, offset: q.offset, max: 200 }));
      if (act === 'export') {   // CSV / JSON (phân quyền = đã qua kiểm tra OP ở trên)
        let out = [], off = 0;
        for (let i = 0; i < 5; i++) { const pg = await Core.listEvents(c, { room: q.room || q.id, action: q.event, actor: q.actor, source: q.source, role: q.role, from: q.from, to: q.to, limit: 1000, offset: off, max: 1000 }); out = out.concat(pg.events); if (!pg.more) break; off += 1000; }
        await Core.logEvent(c, { room: Core.roomIdOf(q.room || q.id) || '—', actor, action: 'op_export', desc: 'OP xuất log sự kiện (' + out.length + ' dòng)', idem: 'op_export:' + actor.id + ':' + Math.floor(now / 30000) });
        if (q.format === 'csv') { res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', 'attachment; filename="duel-events.csv"'); return res.status(200).send(Core.toCsv(out.map(e => Object.assign({}, e, { meta: e.meta })), ['created_at', 'room_id', 'action', 'result', 'actor_role', 'actor_name', 'actor_id', 'source', 'description', 'meta', 'id'])); }
        return res.status(200).json({ events: out, count: out.length });
      }
      if (act === 'live') {
        await sweep(c, now);
        const rooms = await G.sget(c, 'duel_rooms?select=*&deleted_at=is.null&or=(status.eq.waiting,status.eq.playing)&limit=60');
        const out = [];
        for (const r of rooms.sort((a, b) => T(b.created_at) - T(a.created_at))) {
          const pl = await getPlayers(c, r.id);
          const rr = await settle(c, r, pl, now);
          if (rr.status !== 'waiting' && rr.status !== 'playing') continue;
          const sv = shapePlayers(rr, pl, now);
          out.push(Object.assign(pubRoom(rr), { players: sv.players, players_n: sv.players_n, stuck: !!rr.stuck_flagged_at, discord: !!rr.discord_message_id }));
        }
        return res.status(200).json({ rooms: out, now });
      }
      const lim = num(q.limit, 1, 200, 80);   // history
      const rows = await G.sget(c, 'duel_rooms?select=id,mode,same_file,public,capacity,status,host_name,settings,result,created_at,started_at,ended_at,end_reason,cancel_reason,cancelled_by,finished_by&deleted_at=is.null&or=(status.eq.done,status.eq.cancelled)&limit=' + lim);
      rows.sort((a, b) => T(b.ended_at || b.created_at) - T(a.ended_at || a.created_at));
      return res.status(200).json({ rooms: rows, now });
    }

    /* ---------- GET công khai (poll nhẹ, KHÔNG identify) ---------- */
    if (req.method === 'GET' && q.action !== 'invites' && q.action !== 'me' && q.action !== 'ach' && (q.action || q.room)) {
      if (q.action === 'list') {
        const mode = CAP[q.mode] ? '&mode=eq.' + q.mode : '';
        const rows = await G.sget(c, 'duel_rooms?select=*&status=eq.waiting&public=eq.true&invite_key=is.null' + mode + '&limit=30');
        const out = [];
        for (const r of rows.sort((a, b) => T(b.created_at) - T(a.created_at))) {
          if (now - T(r.created_at) > WAIT_MS) continue;
          const all = await getPlayers(c, r.id); const pl = all.filter(p => !p.left_room);
          if (pl.length < r.capacity && hostAlive(r, all, now)) out.push(Object.assign(pubRoom(r), { players: pl.length }));
        }
        return res.status(200).json({ rooms: out, now });
      }
      const id = String(q.room || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      if (!id) return res.status(400).json({ error: 'bad query' });
      const ck = id + (q.q === '1' ? ':q' : '');
      let ent = cacheGet(ck, now);
      if (!ent) {
        let [room, pl] = await getRoomAndPlayers(c, id);
        if (!room) return res.status(404).json({ error: 'noroom' });
        room = await settle(c, room, pl, now);
        const view = shapePlayers(room, pl, now);
        ent = { body: { room: pubRoom(room, q.q === '1'), players: view.players, now }, view, room };
        cacheSet(ck, ent, now);
      }
      const out = Object.assign({}, ent.body, { now }), pid = String(q.pid || '').replace(/[^a-f0-9]/g, '').slice(0, 16);
      if (ent.view.players_n != null) Object.assign(out, withMe(ent.room, ent.view, pid, now));
      const fq = String(q.find || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim().slice(0, 40);
      if (fq.length >= 2 && ent.view.rk) {   // tìm người trong phòng đông: tìm trên TOÀN BỘ người chơi (không chỉ Top), trả tối đa 20 dòng kèm hạng thật
        const nm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
        out.found = ent.view.rk.filter(r => nm(r.name).indexOf(fq) >= 0).slice(0, 20).map(r => ({ pid: r.pid, name: r.name, score: r.score, total: r.total, idx: r.idx, streak: r.streak, elapsed: r.elapsed, finished: r.finished, forfeit: r.forfeit, rank: r.rank }));
      }   // phòng đông: Top + hàng của chính người xem + hạng thật
      if (ent.room.status === 'done' && pid) { const rr = await myResultRow(c, ent.room, pid); if (rr !== ent.room) out.room = pubRoom(rr, q.q === '1'); }
      return res.status(200).json(out);
    }

    /* ---------- cần danh tính ---------- */
    const src = req.method === 'GET' ? q : (typeof req.body === 'string' ? (() => { try { return JSON.parse(req.body); } catch (e) { return {}; } })() : (req.body || {}));
    const b = src || {};
    const me = await identify(c, req, res, b);
    if (me.banned) return res.status(403).json({ error: 'banned' });

    if (req.method === 'GET') {
      if (q.action === 'ach') return res.status(200).json({ hidden: await Core.achHidden(c, me.vid) });   // trận bị ẩn khỏi thành tích của mình (tự xóa / OP xóa)
      if (q.action === 'invites') {
        if (!me.name) return res.status(200).json({ invites: [] });
        const rows = await G.sget(c, 'duel_rooms?select=id,mode,host_name,settings,created_at,capacity,same_file&status=eq.waiting&invite_key=eq.' + enc(keyOf(me.name)) + '&limit=10');
        return res.status(200).json({ invites: rows.filter(r => now - T(r.created_at) < WAIT_MS) });
      }
      const mine = await myActiveRoom(c, me.vid, now);
      await sweep(c, now);
      return res.status(200).json({ active: mine ? { id: mine.id, mode: mine.mode, status: mine.status } : null, now, me: me.vid ? true : false, name: me.name });
    }
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST, DELETE'); return res.status(405).end(); }
    if (b.action === 'ach_del') {   // người chơi CHỈ xóa được thành tích của CHÍNH MÌNH (vid lấy từ server, không nhận vid/tên từ client)
      const x = await Core.achDelete(c, { vid: me.vid, room: b.room }, Core.playerActor(me, 'web'));
      return res.status(x.ok ? 200 : (x.status || 400)).json(x.ok ? x : { ok: false, error: x.code, message: x.message });
    }
    if (!me.name) return res.status(400).json({ error: 'noname', message: 'Cần nhập tên hợp lệ trước khi thi đấu.' });
    gcache.clear();

    const act = b.action;
    const reply = async (room, extra) => {
      const pl = await getPlayers(c, room.id);
      const sv = shapePlayers(room, pl, now), mp = pidOf(room.id, me.vid), vw = withMe(room, sv, mp, now);
      return res.status(200).json(Object.assign({ room: pubRoom(room, true), me: mp, now }, vw, extra || {}));
    };

    const pa = Core.playerActor(me, 'web');
    const ev = (room, action, desc, meta, idem) => Core.logEvent(c, { room, actor: pa, action, desc, meta, idem });   // Event Log (idempotent)

    /* ----- rời phòng cũ (đang chờ) khi vào phòng khác; đang chơi dở thì chặn ----- */
    async function freeMe(exceptId) {
      const act0 = await myActiveRoom(c, me.vid, now);
      if (!act0 || act0.id === exceptId) return null;
      if (act0.status === 'playing') return act0;
      await leaveRoom(act0);
      return null;
    }
    async function leaveRoom(room) {
      const id = room.id + ':' + me.vid;
      await ev(room.id, 'player_leave', 'Rời phòng', { status: room.status }, 'leave:' + room.id + ':' + me.vid + ':' + Math.floor(now / 5000));
      if (room.status === 'waiting') {
        await G.sdel(c, 'duel_players', 'id=eq.' + enc(id)).catch(() => {});
        const rest = (await getPlayers(c, room.id)).filter(p => !p.left_room);
        if (!rest.length) { await patch(c, 'duel_rooms', 'id=eq.' + enc(room.id), { status: 'cancelled', ended_at: c.nowIso }); room.status = 'cancelled'; }
        else if (room.host_vid === me.vid) { const h = rest[0]; await patch(c, 'duel_rooms', 'id=eq.' + enc(room.id), { host_vid: h.vid, host_name: h.name, host_key: keyOf(h.name) }); room.host_vid = h.vid; room.host_name = h.name; }
      } else {
        await patch(c, 'duel_players', 'id=eq.' + enc(id), { left_room: true, updated_at: c.nowIso }).catch(() => {});
        const pl = await getPlayers(c, room.id);
        await settle(c, room, pl, now + 1);
      }
      Core.scheduleSync(c, room.id, { force: room.status !== 'waiting' && room.status !== 'playing' });
    }

    if (act === 'create' || act === 'quick') {
      const mode = CAP[b.mode] ? b.mode : 'duel';
      const sameFile = b.same_file !== false;
      const inRoom = await freeMe(null);
      if (inRoom) return res.status(409).json({ error: 'inroom', room: inRoom.id, message: 'Bạn đang trong một trận chưa kết thúc.' });

      if (act === 'quick') {   // ghép nhanh: tìm phòng chờ hợp → vào; chưa có thì tạo mới (same_file cần bộ câu hỏi)
        const rows = await G.sget(c, 'duel_rooms?select=*&status=eq.waiting&public=eq.true&invite_key=is.null&mode=eq.' + mode + '&same_file=eq.' + sameFile + '&limit=20');
        for (const r of rows.sort((a, b2) => T(a.created_at) - T(b2.created_at))) {
          if (r.host_vid === me.vid || now - T(r.created_at) > WAIT_MS) continue;
          const all = await getPlayers(c, r.id);
          if (!hostAlive(r, all, now) || all.filter(p => !p.left_room).length >= r.capacity) continue;
          const ok = await addPlayer(c, r, me, sameFile ? { total: (r.settings || {}).count || 0, ready: true } : { total: num(b.total, 0, 1000000, 0), ready: num(b.total, 0, 1000000, 0) >= ((r.settings || {}).count || 1), file_name: G.cut(b.file_name, 80) });
          if (ok) { await ev(r.id, 'player_join', 'Tham gia phòng (ghép nhanh)', { via: 'quick' }, 'join:' + r.id + ':' + me.vid + ':' + Math.floor(now / 5000)); Core.scheduleSync(c, r.id); return reply(r, { joined: true, created: false }); }
        }
        if (sameFile && !Array.isArray(b.questions)) return res.status(200).json({ need: 'questions' });
      }
      let qs = null, settings;
      if (sameFile) {
        if (!Array.isArray(b.questions) || !b.questions.length) return res.status(400).json({ error: 'noquestions', message: 'Thiếu bộ câu hỏi.' });
        settings = cleanSettings(b, b.questions.length);
        qs = cleanQuestions(b.questions, settings.count);
        if (qs === 'toobig') return res.status(413).json({ error: 'toobig', message: 'Bộ đề quá nặng (nhiều ảnh). Hãy chọn bộ ít ảnh hơn hoặc dùng chế độ “mỗi người một file”.' });
        settings.count = qs.length;
      } else settings = cleanSettings(b, 0);
      const inv = G.cut(b.invite, 60);
      const room = {
        id: newCode(), mode, same_file: sameFile, public: act === 'quick' ? true : b.public !== false && !inv, capacity: mode === 'custom' ? num(b.capacity, 2, MAXCAP, 2) : CAP[mode],
        status: 'waiting', host_vid: me.vid, host_name: me.name, host_key: keyOf(me.name), invite_key: inv ? keyOf(inv) : null, invite_name: inv || null,
        settings, questions: qs, created_at: c.nowIso
      };
      if (inv && keyOf(inv) === keyOf(me.name)) return res.status(400).json({ error: 'self', message: 'Không thể thách đấu chính mình.' });
      await insert(c, 'duel_rooms', room);
      await ev(room.id, 'room_create', 'Tạo trận (' + mode + ', ' + room.capacity + ' chỗ)', { mode, capacity: room.capacity, same_file: sameFile, public: room.public, count: settings.count, timePerQ: settings.timePerQ }, 'create:' + room.id);
      Core.scheduleSync(c, room.id);
      const total = sameFile ? settings.count : num(b.total, 0, 1000000, 0);
      const prow = await addPlayer(c, room, me, { total, ready: sameFile || total >= settings.count, file_name: sameFile ? settings.fileName : G.cut(b.file_name, 80) }, true);
      // snap: ảnh chụp phòng ngay lúc tạo → client vào phòng chờ luôn, khỏi gọi thêm GET (room vẫn là mã phòng để tương thích)
      return res.status(200).json({ room: room.id, joined: false, created: true, me: pidOf(room.id, me.vid), snap: { room: pubRoom(room), players: [pubPlayer(prow, room, now)] }, now });
    }

    const id = String(b.room || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    if (!id) return res.status(400).json({ error: 'bad query' });
    let [room, players] = await getRoomAndPlayers(c, id);
    if (!room) return res.status(404).json({ error: 'noroom', message: 'Không tìm thấy phòng.' });
    room = await settle(c, room, players, now);
    const mineRow = players.find(p => p.vid === me.vid && !p.left_room);

    if (act === 'join') {
      if (mineRow) return reply(room, { joined: true });
      if (room.status !== 'waiting') return res.status(409).json({ error: 'started', message: room.status === 'playing' ? 'Trận đã bắt đầu.' : 'Phòng đã đóng.' });
      if (room.invite_key && room.invite_key !== keyOf(me.name) && room.host_vid !== me.vid) return res.status(403).json({ error: 'private', message: 'Đây là phòng riêng, bạn không được mời.' });
      if (players.filter(p => !p.left_room).length >= room.capacity) return res.status(409).json({ error: 'full', message: 'Phòng đã đủ người.' });
      const inRoom = await freeMe(room.id);
      if (inRoom) return res.status(409).json({ error: 'inroom', room: inRoom.id, message: 'Bạn đang trong một trận chưa kết thúc.' });
      const st = room.settings || {};
      const ok = await addPlayer(c, room, me, room.same_file ? { total: st.count || 0, ready: true } : { total: 0, ready: false });
      if (!ok) return res.status(409).json({ error: 'full', message: 'Phòng đã đủ người.' });
      await ev(room.id, 'player_join', 'Tham gia phòng', { players: players.filter(p => !p.left_room).length + 1 }, 'join:' + room.id + ':' + me.vid + ':' + Math.floor(now / 5000));
      Core.scheduleSync(c, room.id);
      return reply(room, { joined: true });
    }
    if (act === 'decline') {
      if (room.status === 'waiting' && room.invite_key && room.invite_key === keyOf(me.name)) {
        await patch(c, 'duel_rooms', 'id=eq.' + enc(room.id) + '&status=eq.waiting', { status: 'cancelled', ended_at: c.nowIso, end_reason: 'declined', cancel_reason: me.name + ' đã từ chối lời thách đấu', discord_dirty: true }).catch(() => {});
        room.status = 'cancelled'; room.ended_at = c.nowIso; room.end_reason = 'declined';
        await ev(room.id, 'player_leave', 'Từ chối lời thách đấu', {}, 'decline:' + room.id + ':' + me.vid);
        Core.scheduleSync(c, room.id, { force: true });
      }
      return res.status(200).json({ ok: true });
    }
    if (!mineRow) return res.status(403).json({ error: 'notin', message: 'Bạn không ở trong phòng này.' });

    if (act === 'leave') { await leaveRoom(room); return res.status(200).json({ ok: true, status: room.status }); }

    if (act === 'ready') {   // (file khác nhau) báo đã chọn file
      if (room.status !== 'waiting') return res.status(409).json({ error: 'started' });
      const total = num(b.total, 0, 1000000, 0), need = (room.settings || {}).count || 1;
      if (b.ready !== false && total < need) return res.status(400).json({ error: 'toofew', message: 'File này chỉ có ' + total + ' câu, phòng cần ít nhất ' + need + ' câu.' });
      await patch(c, 'duel_players', 'id=eq.' + enc(room.id + ':' + me.vid), { total, ready: b.ready !== false, file_name: G.cut(b.file_name, 80), updated_at: c.nowIso });
      return reply(room);
    }

    if (act === 'start') {
      if (room.host_vid !== me.vid) return res.status(403).json({ error: 'nothost', message: 'Chỉ chủ phòng mới bắt đầu được.' });
      if (room.status !== 'waiting') return res.status(409).json({ error: 'started' });
      const alive = players.filter(p => !p.left_room);
      if (alive.length < 2) return res.status(409).json({ error: 'needmore', message: 'Cần ít nhất 2 người.' });
      if (!room.same_file && alive.some(p => !p.ready)) return res.status(409).json({ error: 'notready', message: 'Còn người chưa chọn file / chưa sẵn sàng.' });
      const sc0 = Core.scaleOf(room), startAt = new Date(now + START_DELAY_MS + (sc0 > 1 ? 1000 * sc0 : 0)).toISOString();   // phòng đông: máy poll chậm hơn → đếm ngược dài hơn để ai cũng kịp thấy
      await patch(c, 'duel_rooms', 'id=eq.' + enc(room.id) + '&status=eq.waiting', { status: 'playing', started_at: startAt });
      room.status = 'playing'; room.started_at = startAt;
      await ev(room.id, 'room_start', 'Bắt đầu trận (' + alive.length + ' người)', { players: alive.length }, 'start:' + room.id);
      Core.scheduleSync(c, room.id, { force: true });
      const left = players.filter(p => p.left_room);
      const [out] = await Promise.all([   // trả lời + dọn người đã rời chạy song song (trước đây xóa lần lượt rồi mới đọc lại người chơi)
        Promise.resolve(res.status(200).json(Object.assign({ room: pubRoom(room, true), me: pidOf(room.id, me.vid), now }, withMe(room, shapePlayers(room, players.filter(p => !p.left_room), now), pidOf(room.id, me.vid), now)))),
        Promise.all(left.map(p => G.sdel(c, 'duel_players', 'id=eq.' + enc(p.id)).catch(() => {})))
      ]);
      return out;
    }

    if (act === 'progress' || act === 'finish') {
      if (room.status !== 'playing' && room.status !== 'done') return res.status(409).json({ error: 'notplaying' });
      if (room.status === 'playing') {
        if (now - T(mineRow.updated_at) > Core.staleMs(room)) await ev(room.id, 'player_reconnect', 'Kết nối lại', {}, 'rec:' + room.id + ':' + me.vid + ':' + mineRow.updated_at);
        const total = mineRow.total || (room.settings || {}).count || 0;
        const idx = Math.min(total, Math.max(mineRow.idx || 0, num(b.idx, 0, 1000000, mineRow.idx || 0)));
        const score = Math.min(idx, Math.max(mineRow.score || 0, num(b.score, 0, 1000000, mineRow.score || 0)));
        const upd = { idx, score, streak: num(b.streak, 0, 1000000, 0), updated_at: c.nowIso };
        if (act === 'finish') { upd.finished = true; upd.finished_at = c.nowIso; upd.idx = total || idx; upd.score = Math.min(upd.idx, Math.max(score, mineRow.score || 0)); upd.elapsed = num(b.elapsed, 0, 1100000, Math.max(0, Math.round((now - T(room.started_at)) / 1000))); }
        await patch(c, 'duel_players', 'id=eq.' + enc(room.id + ':' + me.vid), upd);
        if (act === 'finish') await ev(room.id, 'player_finish', 'Hoàn thành bài: ' + upd.score + '/' + upd.idx, { score: upd.score, total: upd.idx, elapsed: upd.elapsed }, 'finish:' + room.id + ':' + me.vid);
        else if (total >= 2 && (mineRow.idx || 0) * 2 < total && idx * 2 >= total) await ev(room.id, 'player_progress', 'Đạt 50% tiến độ (' + idx + '/' + total + ' · ✓' + score + ')', { idx, score }, 'half:' + room.id + ':' + me.vid);   // chỉ ghi mốc có ý nghĩa, không ghi từng câu
        players = await getPlayers(c, id);
        room = await settle(c, room, players, now);
        if (room.status === 'playing' && (act === 'finish' || !room.discord_synced_at || now - T(room.discord_synced_at) > 10000)) Core.scheduleSync(c, room.id);   // debounce 10s + không chặn phản hồi
      }
      { const mp = pidOf(room.id, me.vid), rr = room.status === 'done' ? await myResultRow(c, room, mp) : room;
        return res.status(200).json(Object.assign({ room: pubRoom(rr), now }, withMe(room, shapePlayers(room, players, now), mp, now))); }
    }

    return res.status(400).json({ error: 'bad action' });
  } catch (e) {
    console.error('[duel] lỗi:', e && e.message);
    Core.noteError(c, 'db', 'API thi đấu trả lỗi: ' + (e && e.message));
    return res.status(503).json({ error: 'db', message: 'Máy chủ bận, thử lại sau.' });
  }
});
