require('./_lib/env');
// Quản lý ban (cần header x-log-pass, giống /api/logs)
//  GET                                  -> { bans:[còn hiệu lực], flags:[chờ nhập lại tên] }
//  POST {ip, reason, amount, unit, forever, visitor_name}   -> ban / sửa ban IP (ghi via='admin'; hàng cũ không phải 'admin' bị bỏ qua) (unit: second|minute|hour|day|week|month|year)
//  POST {action:'rename', visitor_id, visitor_name}         -> bắt nhập lại tên ở lần vào sau
//  POST {action:'bandevice', vid, reason, amount, unit, forever, visitor_name}  -> ban THIẾT BỊ (không phụ thuộc IP)
//  POST {ip, vid, ...}  -> ban IP; nếu có vid thì ban luôn thiết bị đó
//  DELETE ?ip=...  -> gỡ ban IP      DELETE ?vid=... -> hủy "bắt nhập lại tên"      DELETE ?dvid=... -> gỡ ban thiết bị
const crypto = require('crypto');
const G = require('./_lib/guard');
const sha = (v) => crypto.createHash('sha256').update(String(v || '')).digest();
const passOk = (given, real) => crypto.timingSafeEqual(sha(given), sha(real));
const validIp = (ip) => /^[0-9a-fA-F:.]{3,64}$/.test(ip || '');
const cut = (v, n) => String(v == null ? '' : v).slice(0, n);
const fmtVN = (iso) => { try { return new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }); } catch (e) { return iso; } };

module.exports = G.withFlush(async (req, res) => {
  const { SUPABASE_URL, SUPABASE_SERVICE_KEY, LOG_PASS, DISCORD_ADMIN_WEBHOOK } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !LOG_PASS) return res.status(500).json({ error: 'missing env' });
  res.setHeader('Cache-Control', 'no-store');
  if (!passOk(req.headers['x-log-pass'], LOG_PASS)) return res.status(401).json({ error: 'unauthorized' });

  const base = SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/';
  const h = { apikey: SUPABASE_SERVICE_KEY, Authorization: 'Bearer ' + SUPABASE_SERVICE_KEY, 'Content-Type': 'application/json' };
  const me = (req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.headers['x-real-ip'] || '';
  const q = req.query || {};
  const upsert = (table, key, row) => fetch(base + table + '?on_conflict=' + key, {
    method: 'POST', headers: Object.assign({ Prefer: 'resolution=merge-duplicates,return=minimal' }, h), body: JSON.stringify(row)
  });
  const notifyAdmin = (embed) => G.webhook(embed);   // gửi xong mới trả lời (withFlush) + tự gửi lại khi 429

  try {
    if (req.method === 'GET') {
      if (q.op === 'links') {
        const out = await G.L.buildAccountsOverview(G, G.makeCtx(req), cut(q.q, 80));
        return res.status(200).json(out);
      }
      const or = encodeURIComponent('(expires_at.is.null,expires_at.gt.' + new Date().toISOString() + ')');
      const [a, b, d] = await Promise.all([
        fetch(base + 'blocked_ips?select=*&order=created_at.desc&or=' + or, { headers: h }),
        fetch(base + 'rename_flags?select=*&order=created_at.desc', { headers: h }),
        fetch(base + 'blocked_devices?select=*&order=created_at.desc&or=' + or, { headers: h }).catch(() => null)
      ]);
      if (!a.ok || !b.ok) return res.status(502).json({ error: 'db ' + (a.ok ? b.status : a.status) });
      let devices = []; try { if (d && d.ok) devices = await d.json(); } catch (e) {}
      // Hàng blocked_ips không phải via='admin' (bản cũ tự ban IP) KHÔNG còn hiệu lực → gắn cờ legacy để UI hiển thị rõ
      const bans = (await a.json()).map(x => Object.assign({}, x, { legacy: x.via !== 'admin' }));
      return res.status(200).json({ bans: bans, flags: await b.json(), devices: devices });
    }
    if (req.method === 'POST') {
      let b = req.body;
      if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
      b = b || {};
      const now = new Date().toISOString();
      if (b.action === 'op_rotate_code') {
        const r = await G.L.opRotateCode(G, G.makeCtx(req), cut(b.person_id, 80), 'OP Web');
        return res.status(r.ok ? 200 : 400).json(r);
      }
      if (b.action === 'op_set_lock') {
        const r = await G.L.opSetLock(G, G.makeCtx(req), cut(b.person_id, 80), !!b.locked, 'OP Web');
        return res.status(r.ok ? 200 : 400).json(r);
      }
      if (b.action === 'op_add_device') {
        const r = await G.L.opAddDevice(G, G.makeCtx(req), { personId: cut(b.person_id, 80), targetVid: cut(b.vid, 80), replaceVid: cut(b.replace_vid, 80), byAdmin: 'OP Web' });
        return res.status(r.ok ? 200 : 400).json(r);
      }
      if (b.action === 'op_remove_device') {
        const r = await G.L.opRemoveDevice(G, G.makeCtx(req), cut(b.vid, 80), 'OP Web');
        return res.status(r.ok ? 200 : 400).json(r);
      }
      if (b.action === 'op_reset_person') {
        const r = await G.L.opResetPerson(G, G.makeCtx(req), cut(b.person_id, 80), 'OP Web');
        return res.status(r.ok ? 200 : 400).json(r);
      }
      if (b.action === 'rename') {
        const vid = cut(b.visitor_id, 64);
        if (!vid) return res.status(400).json({ error: 'thiếu mã thiết bị' });
        const r = await upsert('rename_flags', 'visitor_id', { visitor_id: vid, visitor_name: cut(b.visitor_name, 60), created_at: now });
        if (r.ok) {
          notifyAdmin({
            title: '✏️ Bắt nhập lại tên (từ web)',
            color: 0xf5a623,
            fields: [
              { name: 'Tên cũ', value: cut(b.visitor_name, 60) || '—', inline: true },
              { name: '🔑 Mã thiết bị', value: G.code(vid) }
            ],
            timestamp: now
          });
        }
        return r.ok ? res.status(204).end() : res.status(502).json({ error: 'db ' + r.status });
      }
      const calcExpires = () => {
        if (b.forever) return { expires: null };
        const n = parseInt(b.amount, 10), u = b.unit;
        if (!(n > 0 && n <= 999) || ['second', 'minute', 'hour', 'day', 'week', 'month', 'year'].indexOf(u) < 0) return { error: 'Thời gian ban không hợp lệ' };
        const d = new Date();
        if (u === 'second') d.setTime(d.getTime() + n * 1000);
        else if (u === 'minute') d.setTime(d.getTime() + n * 60000);
        else if (u === 'hour') d.setUTCHours(d.getUTCHours() + n);
        else if (u === 'day') d.setUTCDate(d.getUTCDate() + n);
        else if (u === 'week') d.setUTCDate(d.getUTCDate() + 7 * n);
        else if (u === 'month') d.setUTCMonth(d.getUTCMonth() + n);
        else d.setUTCFullYear(d.getUTCFullYear() + n);
        return { expires: d.toISOString() };
      };
      const banDev = async (vid, reason, name, expires) => {
        const c = G.makeCtx(req);
        if ((await G.whiteInfo(c, '', vid, '')).device) return { error: 'Thiết bị này nằm trong whitelist, không ban được' };
        const fp = await G.banDevice(c, { vid: vid, reason: reason, name: name, expires: expires, via: 'admin' });
        notifyAdmin({
          title: '🔒 Ban thiết bị (từ web)', color: 0xd33,
          fields: [
            { name: 'Hết hạn', value: expires ? fmtVN(expires) : 'vĩnh viễn', inline: true },
            { name: 'Người bị ban', value: name || '—', inline: true },
            { name: '🔑 Mã thiết bị', value: G.code(vid) },
            { name: 'Lý do', value: String(reason).slice(0, 1000) }
          ],
          timestamp: new Date().toISOString()
        });
        return { ok: true, fp: fp };
      };
      if (b.action === 'bandevice') {
        const vid = G.cleanId(b.vid);
        if (!vid) return res.status(400).json({ error: 'thiếu mã thiết bị' });
        const ex = calcExpires(); if (ex.error) return res.status(400).json({ error: ex.error });
        try {
          const o = await banDev(vid, cut(b.reason, 300) || 'Bạn đã vi phạm quy định của trang.', cut(b.visitor_name, 60), ex.expires);
          if (o.error) return res.status(400).json({ error: o.error });
        } catch (e) { return res.status(502).json({ error: 'db (đã chạy supabase_device.sql chưa?)' }); }
        return res.status(204).end();
      }
      const ip = cut(b.ip, 64);
      if (!validIp(ip)) return res.status(400).json({ error: 'IP không hợp lệ' });
      if (ip === me) return res.status(400).json({ error: 'Không thể ban IP của chính bạn (sẽ tự khóa mình)' });
      if ((await G.whiteInfo(G.makeCtx(req), ip, '', '')).device) return res.status(400).json({ error: 'IP này nằm trong whitelist, không ban được (gỡ whitelist trước)' });
      let expires = null;
      if (!b.forever) {
        const n = parseInt(b.amount, 10), u = b.unit;
        if (!(n > 0 && n <= 999) || ['second', 'minute', 'hour', 'day', 'week', 'month', 'year'].indexOf(u) < 0) return res.status(400).json({ error: 'Thời gian ban không hợp lệ' });
        const d = new Date();
        if (u === 'second') d.setTime(d.getTime() + n * 1000);
        else if (u === 'minute') d.setTime(d.getTime() + n * 60000);
        else if (u === 'hour') d.setUTCHours(d.getUTCHours() + n);
        else if (u === 'day') d.setUTCDate(d.getUTCDate() + n);
        else if (u === 'week') d.setUTCDate(d.getUTCDate() + 7 * n);
        else if (u === 'month') d.setUTCMonth(d.getUTCMonth() + n);
        else d.setUTCFullYear(d.getUTCFullYear() + n);
        expires = d.toISOString();
      }
      const reason = cut(b.reason, 300) || 'Bạn đã vi phạm quy định của trang.';
      const r = await upsert('blocked_ips', 'ip', {
        ip, reason,
        visitor_name: cut(b.visitor_name, 60), expires_at: expires, created_at: now, via: 'admin'   // chỉ hàng via='admin' mới có hiệu lực
      });
      if (r.ok) {
        notifyAdmin({
          title: '🚫 Ban IP (từ web)',
          color: 0xd33,
          fields: [
            { name: 'IP', value: '`' + ip + '`', inline: true },
            { name: 'Hết hạn', value: expires ? fmtVN(expires) : 'vĩnh viễn', inline: true },
            { name: 'Người bị ban', value: cut(b.visitor_name, 60) || '—' },
            { name: 'Lý do', value: reason.slice(0, 1000) },
            { name: '⚠️ Lưu ý', value: 'IP wifi / 4G dùng chung nhiều người. Ưu tiên ban THIẾT BỊ (🔒 Ban máy / ' + '/' + G.CONFIG.cmd + 'bandevice).' }
          ],
          timestamp: now
        });
      }
      if (r.ok && G.cleanId(b.vid) && b.device !== false) {
        try { await banDev(G.cleanId(b.vid), reason, cut(b.visitor_name, 60), expires); } catch (e) { /* chưa chạy supabase_device.sql → vẫn ban IP bình thường */ }
      }
      return r.ok ? res.status(204).end() : res.status(502).json({ error: 'db ' + r.status });
    }
    if (req.method === 'DELETE') {
      const dvid = G.cleanId(q.dvid);
      if (dvid) {
        try { await G.unbanDevice(G.makeCtx(req), dvid); } catch (e) { return res.status(502).json({ error: 'db' }); }
        notifyAdmin({ title: '🔓 Gỡ ban thiết bị (từ web)', color: 0x2a9d5c, fields: [{ name: '🔑 Mã thiết bị', value: G.code(dvid) }], timestamp: new Date().toISOString() });
        return res.status(204).end();
      }
      const ip = cut(q.ip, 64), vid = cut(q.vid, 64);
      const url = ip ? base + 'blocked_ips?ip=eq.' + encodeURIComponent(ip) : vid ? base + 'rename_flags?visitor_id=eq.' + encodeURIComponent(vid) : '';
      if (!url) return res.status(400).json({ error: 'thiếu ip hoặc vid' });
      const r = await fetch(url, { method: 'DELETE', headers: h });
      if (r.ok) {
        if (ip) notifyAdmin({
          title: '✅ Gỡ ban IP (từ web)',
          color: 0x2a9d5c,
          fields: [{ name: 'IP', value: '`' + ip + '`' }],
          timestamp: new Date().toISOString()
        });
        else notifyAdmin({
          title: '↩ Hủy bắt nhập lại tên (từ web)',
          color: 0x8b7dff,
          fields: [{ name: '🔑 Mã thiết bị', value: G.code(vid) }],
          timestamp: new Date().toISOString()
        });
      }
      return r.ok ? res.status(204).end() : res.status(502).json({ error: 'db ' + r.status });
    }
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).end();
  } catch (e) {
    return res.status(502).json({ error: 'db unreachable' });
  }
});
