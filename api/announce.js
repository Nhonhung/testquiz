require('./_lib/env');
// /api/announce — quản lý THÔNG BÁO (chỉ OP: header x-log-pass = LOG_PASS)
//   GET    ?all=1        → { ann: [...] } toàn bộ lịch sử (mới nhất trước)
//   POST   {title, body, icon, style, color, anim, pos, duration_ms, sound, repeat_mode, expires_in_min}  → tạo + phát cho mọi người
//   PATCH  ?id=N {active:false}  → dừng ngay
//   DELETE ?id=N                → xóa
// Người dùng KHÔNG gọi file này: thông báo đang hiệu lực được gửi kèm trong /api/status (không tốn thêm request).
// Chưa chạy supabase_announcements.sql → trả { table_missing: true } để tab Thông báo hiện hướng dẫn.
const crypto = require('crypto');
const A = require('./_lib/announce');
const M = require('./_lib/music');

function passOk(given, real) {
  const a = crypto.createHash('sha256').update(String(given || '')).digest();
  const b = crypto.createHash('sha256').update(String(real || '')).digest();
  return crypto.timingSafeEqual(a, b);
}

module.exports = async (req, res) => {
  const { SUPABASE_URL, SUPABASE_SERVICE_KEY, LOG_PASS } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !LOG_PASS) return res.status(500).json({ error: 'missing env' });
  res.setHeader('Cache-Control', 'no-store');
  if (!passOk(req.headers['x-log-pass'], LOG_PASS)) return res.status(401).json({ error: 'unauthorized' });

  const base = SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/announcements';
  const H = { apikey: SUPABASE_SERVICE_KEY, Authorization: 'Bearer ' + SUPABASE_SERVICE_KEY, 'Content-Type': 'application/json' };
  const q = req.query || {};
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } } b = b || {};

  const fail = async (r) => {
    const t = await r.text().catch(() => '');
    const missing = r.status === 404 || /PGRST205|42P01|does not exist|schema cache/i.test(t);
    return res.status(missing ? 503 : 502).json({ error: missing ? 'Chưa tạo bảng announcements' : 'db ' + r.status, table_missing: missing });
  };

  try {
    if (q.kind === 'music' || b.kind === 'music') {
      const c = { base: SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/', H };
      if (req.method === 'GET') {
        M.bust();
        return res.status(200).json({ ok: true, music: await M.current(c) });
      }
      if (req.method === 'DELETE' || (req.method === 'POST' && (b.action === 'stop' || b.active === false))) {
        const r = await M.clearTrack(c);
        if (!r.ok) return res.status(r.status || 502).json({ error: r.message, table_missing: r.code === 'table_missing' });
        return res.status(200).json({ ok: true, music: null, stopped: r.stopped, prev: r.prev });
      }
      if (req.method === 'POST') {
        const r = await M.pushTrack(c, { url: b.url, title: b.title, lyrics_query: b.lyrics_query, by_admin: 'web-admin' });
        if (!r.ok) return res.status(r.status || 400).json({ error: r.message, code: r.code, table_missing: r.code === 'table_missing' });
        return res.status(201).json({ ok: true, music: r.music });
      }
      res.setHeader('Allow', 'GET, POST, DELETE');
      return res.status(405).end();
    }
    if (req.method === 'GET') {
      const r = await fetch(base + '?select=' + A.COLS + '&order=id.desc&limit=60', { headers: H });
      if (!r.ok) return fail(r);
      return res.status(200).json({ ann: await r.json() });
    }
    if (req.method === 'POST') {
      const row = A.clean(b);
      if (!row.title && !row.body) return res.status(400).json({ error: 'Cần tiêu đề hoặc nội dung' });
      row.active = true;
      const r = await fetch(base, { method: 'POST', headers: Object.assign({ Prefer: 'return=representation' }, H), body: JSON.stringify(row) });
      if (!r.ok) return fail(r);
      A.bust();
      const out = await r.json().catch(() => []);
      return res.status(201).json({ ok: true, ann: out[0] || null });
    }
    const id = parseInt(q.id, 10);
    if (req.method === 'PATCH') {
      if (!id) return res.status(400).json({ error: 'thiếu id' });
      const r = await fetch(base + '?id=eq.' + id, { method: 'PATCH', headers: H, body: JSON.stringify({ active: b.active !== false }) });
      if (!r.ok) return fail(r);
      A.bust(); return res.status(204).end();
    }
    if (req.method === 'DELETE') {
      if (!id) return res.status(400).json({ error: 'thiếu id' });
      const r = await fetch(base + '?id=eq.' + id, { method: 'DELETE', headers: H });
      if (!r.ok) return fail(r);
      A.bust(); return res.status(204).end();
    }
    res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
    return res.status(405).end();
  } catch (e) {
    return res.status(502).json({ error: 'db unreachable' });
  }
};
