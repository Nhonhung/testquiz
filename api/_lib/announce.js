// api/_lib/announce.js — Thông báo của admin: đọc danh sách đang hiệu lực (kèm cache 3 giây) + làm sạch dữ liệu.
// Dùng bởi api/status.js (gửi kèm trong lượt kiểm tra có sẵn → KHÔNG tốn thêm request) và api/announce.js (OP quản lý).
'use strict';
const COLS = 'id,title,body,icon,style,color,anim,pos,duration_ms,sound,repeat_mode,active,expires_at,created_at';
const STYLES = ['info', 'success', 'warn', 'danger', 'party', 'dark'];
const ANIMS = ['pop', 'slide', 'drop', 'zoom', 'fade'];
const POSS = ['top', 'center', 'bottom'];

let cache = { at: 0, key: '', rows: [] };
function bust() { cache.at = 0; }

async function listActive(c) {
  const now = Date.now();
  if (cache.rows && now - cache.at < 3000 && cache.key === c.base) return cache.rows;
  const nowIso = new Date(now).toISOString();
  const q = 'announcements?select=' + COLS + '&active=eq.true&or=(expires_at.is.null,expires_at.gt.' + encodeURIComponent(nowIso) + ')&order=id.desc&limit=5';
  const r = await fetch(c.base + q, { headers: c.H, cache: 'no-store' });
  if (!r.ok) throw new Error('db ' + r.status);
  const rows = (await r.json()).reverse();   // cũ → mới
  cache = { at: now, key: c.base, rows: rows.map(pub) };
  return cache.rows;
}
// chỉ gửi cho người dùng những trường cần để hiển thị
function pub(a) {
  return { id: a.id, title: a.title || '', body: a.body || '', icon: a.icon || '', style: a.style || 'info', color: a.color || '', anim: a.anim || 'pop', pos: a.pos || 'top',
    duration_ms: a.duration_ms === 0 ? 0 : (a.duration_ms || 5000), sound: a.sound !== false, repeat_mode: a.repeat_mode === 'session' ? 'session' : 'once', expires_at: a.expires_at || null, created_at: a.created_at };
}
const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);
function clean(b) {
  b = b || {};
  const color = /^#[0-9a-fA-F]{6}$/.test(String(b.color || '')) ? String(b.color) : '';
  let dur = b.duration_ms === 0 || b.duration_ms === '0' ? 0 : Math.round(Number(b.duration_ms));
  if (!Number.isFinite(dur)) dur = 5000;
  if (dur !== 0) dur = Math.max(1000, Math.min(120000, dur));
  const exp = Math.max(0, Math.min(60 * 24 * 365, Math.round(Number(b.expires_in_min) || 0)));
  return {
    title: str(b.title, 80), body: str(b.body, 400), icon: str(b.icon, 8) || '📣',
    style: STYLES.includes(b.style) ? b.style : 'info', color,
    anim: ANIMS.includes(b.anim) ? b.anim : 'pop', pos: POSS.includes(b.pos) ? b.pos : 'top',
    duration_ms: dur, sound: b.sound !== false, repeat_mode: b.repeat_mode === 'session' ? 'session' : 'once',
    expires_at: exp ? new Date(Date.now() + exp * 60000).toISOString() : null
  };
}
/* ===== Thao tác quản lý dùng CHUNG cho Web (/api/announce) và Bot Discord (/qthongbao) ===== */
async function dbFail(r) {
  const t = await r.text().catch(() => '');
  const missing = r.status === 404 || /PGRST205|42P01|does not exist|schema cache/i.test(t);
  return { ok: false, status: missing ? 503 : 502, code: missing ? 'table_missing' : 'db', message: missing ? 'Chưa tạo bảng announcements — chạy supabase_announcements.sql trong Supabase.' : 'Lỗi database (' + r.status + ').' };
}
async function create(c, b) {
  const row = clean(b);
  if (!row.title && !row.body) return { ok: false, status: 400, code: 'empty', message: 'Cần tiêu đề hoặc nội dung.' };
  row.active = true;
  const r = await fetch(c.base + 'announcements', { method: 'POST', headers: Object.assign({ Prefer: 'return=representation' }, c.H), body: JSON.stringify(row) });
  if (!r.ok) return dbFail(r);
  bust();
  const out = await r.json().catch(() => []);
  return { ok: true, ann: (Array.isArray(out) ? out[0] : out) || Object.assign({}, row) };
}
async function listAll(c, n) {
  const r = await fetch(c.base + 'announcements?select=' + COLS + '&order=id.desc&limit=' + Math.max(1, Math.min(60, n || 10)), { headers: c.H, cache: 'no-store' });
  if (!r.ok) return dbFail(r);
  return { ok: true, ann: await r.json() };
}
async function getOne(c, id) {
  const r = await fetch(c.base + 'announcements?select=' + COLS + '&id=eq.' + (parseInt(id, 10) || 0) + '&limit=1', { headers: c.H, cache: 'no-store' });
  if (!r.ok) return dbFail(r);
  const j = await r.json(); return j[0] ? { ok: true, ann: j[0] } : { ok: false, status: 404, code: 'noann', message: 'Không tìm thấy thông báo #' + id + '.' };
}
async function setActive(c, id, active) {
  const cur = await getOne(c, id); if (!cur.ok) return cur;
  if (!!cur.ann.active === !!active) return { ok: true, already: true, ann: cur.ann };
  const r = await fetch(c.base + 'announcements?id=eq.' + (parseInt(id, 10) || 0), { method: 'PATCH', headers: c.H, body: JSON.stringify({ active: !!active }) });
  if (!r.ok) return dbFail(r);
  bust(); return { ok: true, ann: Object.assign({}, cur.ann, { active: !!active }) };
}
async function remove(c, id) {
  const cur = await getOne(c, id); if (!cur.ok) return cur;
  const r = await fetch(c.base + 'announcements?id=eq.' + (parseInt(id, 10) || 0), { method: 'DELETE', headers: c.H });
  if (!r.ok) return dbFail(r);
  bust(); return { ok: true, ann: cur.ann };
}
const isLive = (a, now) => !!a.active && (!a.expires_at || new Date(a.expires_at).getTime() > (now || Date.now()));
module.exports = { COLS, STYLES, ANIMS, POSS, listActive, clean, pub, bust, create, listAll, getOne, setActive, remove, isLive };
