require('./_lib/env');
// GET /api/logs     — đọc log (cần header x-log-pass)
// DELETE /api/logs  — xóa log (cần header x-log-pass)
//   ?id=...   → xóa 1 lượt theo id
//   ?vid=...  → xóa tất cả lượt của 1 mã thiết bị (visitor_id)
//   ?name=... → xóa tất cả lượt có visitor_name khớp chính xác
//   (không query) → xóa TẤT CẢ log
//   Xóa log KHÔNG nhả tên / không bắt nhập lại tên (xóa log ≠ đổi máy). Nhả tên: lệnh bot /freename.
const crypto = require('crypto');
const DN = require('./_lib/devname');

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

  const base = SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/access_logs';
  const h = { apikey: SUPABASE_SERVICE_KEY, Authorization: 'Bearer ' + SUPABASE_SERVICE_KEY };
  const q = req.query || {};

  try {
    if (req.method === 'GET') {
      const r = await fetch(base + '?select=*&order=created_at.desc&limit=2000', { headers: h });
      if (!r.ok) {
        const t = await r.text().catch(() => '');
        let d = t; try { const j = JSON.parse(t); d = j.message || j.hint || t; } catch (e) {}
        return res.status(502).json({ error: 'db ' + r.status, detail: String(d).slice(0, 300) });
      }
      const logs = await r.json();
      // Log CŨ cũng hiện tên máy mới (tra lại bảng model / màn hình) — chỉ đổi cách hiển thị, KHÔNG sửa dữ liệu đã lưu
      if (Array.isArray(logs)) for (const x of logs) { try { const l = DN.fromRow(x); if (l) x.device_label = l; } catch (e) {} }
      return res.status(200).json({ logs });
    }

    if (req.method === 'DELETE') {
      const id   = String(q.id   || '').trim();
      const vid  = String(q.vid  || '').trim();
      const name = String(q.name || '').trim();

      let url;
      if (id)        url = base + '?id=eq.'           + encodeURIComponent(id);
      else if (vid)  url = base + '?visitor_id=eq.'   + encodeURIComponent(vid);
      else if (name) url = base + '?visitor_name=eq.' + encodeURIComponent(name);
      else           url = base + '?id=not.is.null';

      // Xóa log CHỈ xóa nhật ký truy cập. KHÔNG đụng tới tên đã ghim / cờ nhập lại tên / ban:
      // người bị xóa log vẫn giữ nguyên tên, không bị bắt nhập lại. Muốn nhả tên thì dùng lệnh /freename.
      const r = await fetch(url, { method: 'DELETE', headers: h });
      if (!r.ok) return res.status(502).json({ error: 'db ' + r.status });
      return res.status(204).end();
    }

    res.setHeader('Allow', 'GET, DELETE');
    return res.status(405).end();
  } catch (e) {
    return res.status(502).json({ error: 'db unreachable' });
  }
};