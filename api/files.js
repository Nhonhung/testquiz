require('./_lib/env');
// QUIZGAME — nhật ký FILE do người dùng tạo ra (bộ đề JSON)
//
//   POST   /api/files            (công khai — web tự gọi khi người dùng Lưu / Tải JSON; KHÔNG trả dữ liệu về)
//   GET    /api/files            (cần header x-log-pass) → danh sách (chỉ metadata, không kèm nội dung)
//   GET    /api/files?id=...     (cần header x-log-pass) → 1 file kèm nội dung đầy đủ (để Xem / Tải về)
//   DELETE /api/files?id=...     (cần header x-log-pass) → xóa 1 file khỏi nhật ký
//
// Chỉ người đã đăng nhập menu log (đúng LOG_PASS) mới xem / tải / xóa được. Người thường chỉ GỬI được, không đọc được.
// Bảng Supabase: public.created_files  (xem supabase_created_files.sql)
const crypto = require('crypto');
const G = require('./_lib/guard');

const cut = (v, n) => String(v == null ? '' : v).slice(0, n);
const validIp = (ip) => /^[0-9a-fA-F:.]{3,64}$/.test(ip || '');

const MAX_CONTENT = 6 * 1024 * 1024;   // tối đa ~6MB chữ sau khi định dạng (Vercel cũng giới hạn body ~4.5MB)
const MAX_PER_HOUR = 40;               // 1 thiết bị tối đa 40 file / giờ (chống spam)
const SOURCES = ['save', 'edit', 'export'];

function passOk(given, real) {
  const a = crypto.createHash('sha256').update(String(given || '')).digest();
  const b = crypto.createHash('sha256').update(String(real || '')).digest();
  return crypto.timingSafeEqual(a, b);
}

// Tên file an toàn: bỏ ký tự cấm, luôn kết thúc bằng .json
function safeFileName(n, fallback) {
  let s = String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, '_').trim();
  s = s.replace(/\.json$/i, '').slice(0, 110);
  if (!s) s = fallback || 'bode';
  return s + '.json';
}

module.exports = async (req, res) => {
  const { SUPABASE_URL, SUPABASE_SERVICE_KEY, LOG_PASS } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) return res.status(500).json({ error: 'missing env' });
  res.setHeader('Cache-Control', 'no-store');

  const root = SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/';
  const base = root + 'created_files';
  const h = { apikey: SUPABASE_SERVICE_KEY, Authorization: 'Bearer ' + SUPABASE_SERVICE_KEY };
  const q = req.query || {};

  try {
    /* ───────────── POST: ghi lại 1 file vừa được tạo (ai cũng gọi được, nhưng chỉ ghi, không đọc) ───────────── */
    if (req.method === 'POST') {
      let b = req.body;
      if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
      b = b || {};

      const rawVid = cut(b.visitor_id, 64);
      if (!rawVid) return res.status(400).json({ error: 'missing visitor_id' });

      const xff = (req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      const ip = xff || req.headers['x-real-ip'] || (req.socket && req.socket.remoteAddress) || 'không xác định';
      const nowIso = new Date().toISOString();

      // IP (ban admin) / thiết bị đang bị ban → không ghi (im lặng, giống /api/log). Mã thiết bị + TÊN do server xác định:
      // tên lấy từ bảng ghim tên theo vid đã xác thực (không tin tên client gửi). Máy chưa ghim tên → không ghi (neo chống spam).
      const gc = G.makeCtx(req);
      const visitorId = await G.resolveVid(gc, req, res, rawVid);
      try { if (gc && (await G.banStatus(gc, visitorId, G.cleanFp(b.fp), ip)).blocked) return res.status(204).end(); } catch (e) {}
      const ownerName = gc ? await G.nameOf(gc, visitorId) : '';
      if (!ownerName) return res.status(204).end();

      // Nội dung: object (hoặc chuỗi JSON) → phải là bộ đề hợp lệ
      let data = b.content;
      if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { data = null; } }
      const isObj = data && typeof data === 'object' && !Array.isArray(data);
      const questions = Array.isArray(data) ? data : (isObj && Array.isArray(data.questions) ? data.questions : null);
      if (!questions || !questions.length) return res.status(400).json({ error: 'invalid content' });

      const content = JSON.stringify(data, null, 2);   // cùng định dạng với nút "Tải JSON" trên web
      if (content.length > MAX_CONTENT) return res.status(413).json({ error: 'too large' });

      // Giới hạn tần suất theo thiết bị
      try {
        const since = new Date(Date.now() - 3600 * 1000).toISOString();
        const c = await fetch(base + '?visitor_id=eq.' + encodeURIComponent(visitorId) +
          '&created_at=gt.' + encodeURIComponent(since) + '&select=id&limit=' + MAX_PER_HOUR, { headers: h });
        if (c.ok) { const r = await c.json(); if (Array.isArray(r) && r.length >= MAX_PER_HOUR) return res.status(429).json({ error: 'too many' }); }
      } catch (e) {}

      const setName = cut((isObj && data.name) || b.set_name || '', 120);
      const row = {
        visitor_name: cut(ownerName, 60),
        visitor_id: visitorId,
        ip: cut(ip, 64),
        file_name: safeFileName(b.file_name || setName, 'bode'),
        set_name: setName,
        source: SOURCES.includes(b.source) ? b.source : 'save',
        question_count: questions.length,
        size_bytes: Buffer.byteLength(content, 'utf8'),
        stripped: b.stripped === true,
        content_hash: crypto.createHash('sha256').update(content).digest('hex'),
        content
      };

      // Cùng 1 thiết bị + cùng nội dung → chỉ ghi 1 lần (bấm Lưu / Tải JSON nhiều lần không bị trùng)
      const r = await fetch(base + '?on_conflict=visitor_id,content_hash', {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal' }, h),
        body: JSON.stringify(row)
      });
      if (!r.ok) {
        console.error('[files] insert created_files lỗi', r.status, await r.text().catch(() => ''));
        return res.status(502).json({ error: 'db ' + r.status });
      }
      return res.status(204).end();
    }

    /* ───────────── Từ đây trở xuống: BẮT BUỘC đăng nhập log ───────────── */
    if (!LOG_PASS) return res.status(500).json({ error: 'missing env' });
    if (!passOk(req.headers['x-log-pass'], LOG_PASS)) return res.status(401).json({ error: 'unauthorized' });

    const id = String(q.id || '').trim();
    if (id && !/^\d{1,18}$/.test(id)) return res.status(400).json({ error: 'bad id' });

    if (req.method === 'GET') {
      const url = id
        ? base + '?id=eq.' + id + '&select=*&limit=1'
        : base + '?select=id,created_at,visitor_name,visitor_id,ip,file_name,set_name,source,question_count,size_bytes,stripped' +
          '&order=created_at.desc&limit=1000';
      const r = await fetch(url, { headers: h });
      if (!r.ok) {
        const t = await r.text().catch(() => '');
        let d = t; try { const j = JSON.parse(t); d = j.message || j.hint || t; } catch (e) {}
        return res.status(502).json({ error: 'db ' + r.status, detail: String(d).slice(0, 300) });
      }
      const rows = await r.json();
      if (id) {
        if (!rows.length) return res.status(404).json({ error: 'not found' });
        return res.status(200).json({ file: rows[0] });
      }
      return res.status(200).json({ files: rows });
    }

    if (req.method === 'DELETE') {
      if (!id) return res.status(400).json({ error: 'missing id' });
      const r = await fetch(base + '?id=eq.' + id, { method: 'DELETE', headers: h });
      if (!r.ok) return res.status(502).json({ error: 'db ' + r.status });
      return res.status(204).end();
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).end();
  } catch (e) {
    return res.status(502).json({ error: 'db unreachable' });
  }
};
