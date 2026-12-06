// POST /api/log — QUIZGAME: ghi 1 lượt truy cập vào Supabase RIÊNG của quizgame (không dùng chung với index)
// Mã thiết bị (visitor_id) do SERVER xác định (cookie bền + mã client) nên đổi mạng / xóa dữ liệu vẫn ra đúng máy cũ.
const G = require('./_lib/guard');
const DN = require('./_lib/devname');
const cut = G.cut;

module.exports = G.withFlush(async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).end(); }
  const c = G.makeCtx(req);
  if (!c) return res.status(500).json({ error: 'missing env' });
  const { DISCORD_LOG_WEBHOOK } = process.env;

  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};

  const ip = c.ip || 'không xác định';
  const fp = G.cleanFp(b.fp);
  const vid = await G.resolveVid(c, req, res, b.visitor_id);
  const visitorName = cut(b.visitor_name, 60);
  const nowIso = c.nowIso;

  // 1) Chặn log từ IP (ban admin chủ động) / thiết bị đang bị ban (đang hiệu lực)
  let st = null;
  try { st = await G.banStatus(c, vid, fp, ip); if (st.blocked) return res.status(204).end(); } catch (e) {}

  // 2) Tên đã lưu ở client: ghi log THỤ ĐỘNG → KHÔNG BAO GIỜ ban (chỉ POST /api/status checkname / ack mới có thể ban).
  //    Đã ghim đúng tên vào vid → vào luôn (không phụ thuộc IP / whitelist). Chưa ghim + hợp lệ + còn chỗ → ghim.
  //    Tên cũ không hợp lệ / bị người khác giữ / đã bị nhả → không ghi log theo tên đó, bắt nhập lại tên (409).
  if (visitorName) {
    const v = await G.judgeName(c, { vid, fp, ip, name: visitorName }, { ban: false });
    if (!v.ok) {
      try { await G.touchDevice(c, vid, fp, ip, '', st); } catch (e) {}   // máy bị từ chối vẫn phải có dòng devices để admin tra được mã máy này (/freename, /ten)
      let had = false;
      try { had = (await G.sget(c, 'rename_flags?select=visitor_id&visitor_id=eq.' + encodeURIComponent(vid) + '&limit=1')).length > 0; } catch (e) {}
      if (!had) {
        try { await G.supsert(c, 'rename_flags', 'visitor_id', { visitor_id: vid, visitor_name: visitorName, created_at: nowIso }); } catch (e) {}
        G.webhook({ title: G.CONFIG.prefix + '✏️ Tự động bắt nhập lại tên (tên cũ không dùng được)', color: 0xf5a623, timestamp: nowIso, fields: [
          { name: 'Tên cũ', value: visitorName || '—', inline: true }, { name: 'Lý do', value: v.code || '—', inline: true },
          { name: 'IP', value: G.code(ip), inline: true }, { name: '🔑 Mã máy', value: G.code(vid) } ] });
      }
      return res.status(409).json({ error: v.message, code: v.code, options: v.options || undefined });
    }
  }

  // 3) Ghi nhận thiết bị + ghi log
  await G.touchDevice(c, vid, fp, ip, visitorName, st);

  // Tên thiết bị do SERVER xác định (mã model Android → tên thương mại; iPhone/iPad thu hẹp theo màn hình + bản iOS thật). Lỗi thì dùng nhãn client gửi.
  let dr = null;
  try {
    dr = DN.resolve({ ua: cut(b.ua, 600), model: b.device_model, platVer: cut(b.plat_ver, 24), arch: cut(b.arch, 12), touch: parseInt(b.touch, 10) || 0,
      screen: cut(b.screen, 30), gpu: cut(b.gpu, 140), chPlat: cut(b.ch_plat, 20), device: cut(b.device, 40), os: cut(b.os, 40), pick: cut(b.device_pick, 30) });
  } catch (e) { dr = null; }

  const row = {
    subject: cut(b.subject, 80) || 'Quizgame',
    visitor_name: visitorName,
    visitor_id: vid,
    device: cut((dr && dr.device) || b.device, 40),
    device_label: cut((dr && dr.label) || b.device_label, 120),
    // iPhone/iPad: mã máy CHỈ lấy từ kết quả server (FBDV/iPhoneXX,Y hoặc nhãn "(tự chọn)"); không nhận chuỗi client tự điền (tránh giả mạo mã máy / nhãn tự chọn)
    device_model: cut(dr ? (dr.model || (/iPhone|iPad|iPod/.test(String(b.ua || '')) ? '' : b.device_model)) : b.device_model, 60),
    os: cut((dr && dr.os) || b.os, 40),
    browser: cut(b.browser, 80),
    gpu: cut(b.gpu, 140),
    cores: Math.max(0, Math.min(256, parseInt(b.cores, 10) || 0)),
    memory: Math.max(0, Math.min(1024, Number(b.memory) || 0)),
    tz: cut(b.tz, 60),
    lang: cut(b.lang, 20),
    screen: cut(b.screen, 30),
    viewport: cut(b.viewport, 20),
    referrer: cut(b.referrer, 300),
    ua: cut(b.ua, 400),
    ip: cut(ip, 64)
  };

  try {
    const r = await fetch(c.base + 'access_logs', {
      method: 'POST',
      headers: Object.assign({ Prefer: 'return=minimal' }, c.H),
      body: JSON.stringify(row)
    });
    if (!r.ok) { console.error('[log] insert access_logs lỗi', r.status, await r.text().catch(() => '')); return res.status(502).json({ error: 'db ' + r.status }); }

    // Gửi webhook Discord — được ĐỢI gửi xong (withFlush) nên không còn rơi tin; tự gửi lại khi bị giới hạn 429
    if (DISCORD_LOG_WEBHOOK) {
      const t = new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
      G.postHook(DISCORD_LOG_WEBHOOK, {
        username: 'ZLS Log',
        embeds: [{
          color: 0x2fbf8f,
          timestamp: nowIso,
          footer: { text: '🎮 Quizgame' },
          author: { name: '🟢 ' + (row.visitor_name || '(chưa có tên)') },
          description: 'mở **' + row.subject + '**',
          fields: [
            { name: 'IP', value: G.code(ip), inline: true },
            { name: 'Thiết bị', value: (row.device_label || row.device || '?').slice(0, 100), inline: true },
            { name: 'Lúc', value: t, inline: true },
            { name: '🔑 Mã máy', value: G.code(vid) }
          ]
        }]
      });
    }

    return res.status(204).end();
  } catch (e) {
    return res.status(502).json({ error: 'db unreachable' });
  }
});
