// api/_lib/opextra.js — Các module mở rộng cho Bot Discord (OP): /userinfo, /dondep & làm giàu dữ liệu cho /status
// Nằm trong _lib/ nên Vercel KHÔNG tính thêm Serverless Function.
'use strict';
const G = require('./guard');
const A = require('./announce');
const M = require('./music');
const DN = require('./devname');

const esc = s => String(s == null ? '' : s).replace(/[*_~`|>\\]/g, m => '\\' + m).replace(/@/g, '@\u200b');
const fmtVN = iso => { try { return new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }); } catch (e) { return String(iso || '—'); } };

async function sbReq(c, path, method, body) {
  const opt = { method: method || 'GET', headers: Object.assign({}, c.H), cache: 'no-store' };
  if (body !== undefined) opt.body = JSON.stringify(body);
  if (method === 'DELETE' || method === 'PATCH') opt.headers.Prefer = 'return=representation';
  const r = await fetch(c.base + path, opt);
  if (!r.ok) return { ok: false, status: r.status };
  const rows = await r.json().catch(() => []);
  return { ok: true, rows: Array.isArray(rows) ? rows : [] };
}

async function extraStatusFields(c) {
  const fields = [];
  try {
    const [mRes, aRes] = await Promise.all([
      sbReq(c, 'music_push?select=' + M.COLS + '&active=eq.true&order=id.desc&limit=1'),
      A.listAll(c, 8).catch(() => ({ ok: false, ann: [] }))
    ]);
    const curM = (mRes.ok && mRes.rows[0]) ? mRes.rows[0] : null;
    if (curM) {
      const p = M.parseUrl(curM.url);
      fields.push({
        name: '🎵 Chi tiết nhạc đang phát (#' + curM.id + ')',
        value: '🎶 **' + esc(G.cut(curM.title || '—', 90)) + '** (' + (M.PROV_LABEL[p.provider] || 'Nhạc') + ')\n' +
          '🔗 <' + curM.url + '>\n' +
          '👤 Bởi: `' + esc(curM.by_admin || 'OP') + '` · 🕐 ' + fmtVN(curM.created_at) +
          (curM.lyrics_query ? ' · 📝 Lời: `' + esc(G.cut(curM.lyrics_query, 50)) + '`' : '')
      });
    }
    const liveAnn = (aRes && aRes.ok && Array.isArray(aRes.ann)) ? aRes.ann.filter(x => A.isLive(x)) : [];
    fields.push({
      name: '📣 Thông báo web đang ghim · ' + liveAnn.length,
      value: liveAnn.length
        ? liveAnn.slice(0, 5).map(a => '• `#' + a.id + '` ' + (a.icon || '📣') + ' **' + esc(G.cut(a.title || '(không tiêu đề)', 45)) + '** — ' + esc(G.cut(a.body || '', 60))).join('\n')
        : '_Không có thông báo nào đang chạy._'
    });
  } catch (e) {}
  return fields;
}

function forDiscord(H) {
  const { reply, eph, errEmbed, infoEmbed, okEmbed, warnEmbed, checkAdmin, denyMsg, C } = H;
  const ctx = () => G.makeCtx({ headers: {} });

  async function cmdUserInfo(it) {
    const a = checkAdmin(it); if (!a.ok) return denyMsg(a, 'lệnh');
    const c = ctx(); if (!c) return eph('', { embeds: [errEmbed('⚙️ Thiếu cấu hình', 'Thiếu SUPABASE_URL / SUPABASE_SERVICE_KEY.')] });
    const q = String((((it.data && it.data.options) || []).find(o => o.name === 'target') || {}).value || '').trim();
    if (!q) return eph('', { embeds: [errEmbed('⚠️ Thiếu từ khóa', 'Nhập tên học sinh hoặc 8 ký tự đầu mã máy.')] });

    const nq = G.norm(q);
    const idLike = /^[0-9a-f-]{4,64}$/i.test(q);
    const now = new Date().toISOString();
    const or = encodeURIComponent('(expires_at.is.null,expires_at.gt.' + now + ')');

    const [ownersR, devsR, bansR, logsR] = await Promise.all([
      sbReq(c, 'name_owners?select=*&order=created_at.desc&limit=1000'),
      sbReq(c, 'devices?select=*&order=last_at.desc&limit=600'),
      sbReq(c, 'blocked_devices?select=*&or=' + or),
      sbReq(c, 'access_logs?select=visitor_id,visitor_name,ip,subject,browser,device_label,device_model,created_at&order=created_at.desc&limit=400')
    ]);

    const matchStr = s => s && G.norm(s).includes(nq);
    const matchVid = v => idLike && v && String(v).toLowerCase().startsWith(q.toLowerCase());

    const hitOwners = ownersR.rows.filter(o => matchVid(o.vid) || matchStr(o.visitor_name) || matchStr(o.name_key));
    const hitVids = new Set(hitOwners.map(o => o.vid));
    devsR.rows.forEach(d => { if (matchVid(d.vid) || matchStr(d.visitor_name)) hitVids.add(d.vid); });
    logsR.rows.forEach(l => { if (matchVid(l.visitor_id) || matchStr(l.visitor_name)) hitVids.add(l.visitor_id); });

    if (!hitVids.size) {
      return eph('', { embeds: [warnEmbed('🔍 Không tìm thấy hồ sơ', 'Không có thiết bị hay học sinh nào khớp với `' + esc(q) + '`.')] });
    }

    const vids = Array.from(hitVids).slice(0, 8);
    const devMap = new Map(devsR.rows.map(d => [d.vid, d]));
    const banMap = new Map(bansR.rows.map(b => [b.vid, b]));

    const devLines = vids.map(v => {
      const d = devMap.get(v) || {};
      const b = banMap.get(v);
      const own = ownersR.rows.find(o => o.vid === v);
      let model = d.device_label || '';
      try { model = DN.fromRow(d) || model; } catch (x) {}
      return (b ? '🔒 **[ĐANG BỊ BAN]** ' : (own ? '🟢 ' : '▫️ ')) + G.code(v) +
        ' · **' + esc(d.visitor_name || (own && own.visitor_name) || '(chưa rõ tên)') + '**\n' +
        '   ↳ 📱 ' + esc(model || 'Thiết bị') + ' · 🌐 `' + (d.last_ip || '—') + '` · 🕐 ' + (d.last_at ? fmtVN(d.last_at) : '—') +
        (b ? '\n   ↳ 🚫 Lý do ban: _' + esc(G.cut(b.reason || '—', 80)) + '_' : '');
    });

    const recentLogs = logsR.rows.filter(l => hitVids.has(l.visitor_id)).slice(0, 6);
    const logLines = recentLogs.length
      ? recentLogs.map(l => '• `' + fmtVN(l.created_at) + '` — **' + esc(G.cut(l.subject || 'Trang chủ', 45)) + '** (`' + (l.ip || '—') + '`)').join('\n')
      : '_Chưa có lịch sử truy cập gần đây._';

    return reply('', { flags: 64, embeds: [infoEmbed('🪪 Hồ sơ thiết bị & học sinh: ' + esc(G.cut(q, 50)), null, [
      { name: '📱 Thiết bị liên quan (' + hitVids.size + ')', value: devLines.join('\n').slice(0, 1020) },
      { name: '🕘 Hoạt động gần nhất', value: logLines.slice(0, 1020) },
      { name: '🛠️ Thao tác nhanh', value: 'Ban máy: `' + C('bandevice') + ' vid:<mã>` · Nhả tên: `' + C('freename') + ' target:<mã>` · Quản lý mã 6 số: `' + C('thietbi') + ' xem`' }
    ])] });
  }

  async function cmdDonDep(it) {
    const a = checkAdmin(it); if (!a.ok) return denyMsg(a, 'lệnh');
    const c = ctx(); if (!c) return eph('', { embeds: [errEmbed('⚙️ Thiếu cấu hình', 'Thiếu SUPABASE_URL / SUPABASE_SERVICE_KEY.')] });
    const loai = String((((it.data && it.data.options) || []).find(o => o.name === 'loai') || {}).value || 'expired_bans');
    const now = new Date().toISOString();

    if (loai === 'expired_bans') {
      const [r1, r2] = await Promise.all([
        sbReq(c, 'blocked_ips?expires_at=not.is.null&expires_at=lt.' + encodeURIComponent(now), 'DELETE'),
        sbReq(c, 'blocked_devices?expires_at=not.is.null&expires_at=lt.' + encodeURIComponent(now), 'DELETE')
      ]);
      const n1 = r1.ok ? r1.rows.length : 0, n2 = r2.ok ? r2.rows.length : 0;
      return reply('', { flags: 64, embeds: [okEmbed('🧹 Đã dọn các lệnh ban hết hạn', [
        { name: 'IP hết hạn đã xóa', value: '**' + n1 + '**', inline: true },
        { name: 'Thiết bị hết hạn đã xóa', value: '**' + n2 + '**', inline: true }
      ])] });
    }
    if (loai === 'expired_ann') {
      const r = await sbReq(c, 'announcements?active=eq.true&expires_at=not.is.null&expires_at=lt.' + encodeURIComponent(now), 'PATCH', { active: false });
      return reply('', { flags: 64, embeds: [okEmbed('🧹 Đã tắt thông báo quá hạn', [
        { name: 'Số thông báo đã đóng', value: '**' + (r.ok ? r.rows.length : 0) + '**' }
      ])] });
    }
    if (loai === 'old_logs_30d') {
      const cut30 = new Date(Date.now() - 30 * 86400 * 1000).toISOString();
      const r = await sbReq(c, 'access_logs?created_at=lt.' + encodeURIComponent(cut30), 'DELETE');
      return reply('', { flags: 64, embeds: [okEmbed('🧹 Đã dọn nhật ký cũ hơn 30 ngày', [
        { name: 'Số bản ghi đã dọn', value: '**' + (r.ok ? r.rows.length : 0) + '** (giữ nguyên toàn bộ liên kết tên & thiết bị)' }
      ])] });
    }
    return eph('', { embeds: [errEmbed('❓ Tuỳ chọn không hợp lệ', 'Chọn `expired_bans`, `expired_ann`, hoặc `old_logs_30d`.')] });
  }

  return { cmdUserInfo, cmdDonDep, extraStatusFields };
}

module.exports = { extraStatusFields, forDiscord };
