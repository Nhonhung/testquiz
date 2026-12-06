// QUIZGAME — LỆNH DISCORD /qthongbao <module>: tạo / xem / dừng / xóa THÔNG BÁO hiện trên web (thay cho tab "📣 Thông báo" trên trang Log).
// Dùng CHUNG lõi api/_lib/announce.js với Web (/api/announce) → cùng bảng, cùng làm sạch dữ liệu, người dùng web nhận qua /api/status như cũ.
// Quyền: CHỈ OP trong DISCORD_ADMIN_IDS (kiểm tra ở server bằng Discord User ID do Discord ký). Mọi thao tác ghi vào Event Log (admin audit).
const G = require('./guard');
const A = require('./announce');
const Core = require('./duelcore');
const cut = G.cut;

module.exports = function (H) {
  const { reply, eph, errEmbed, infoEmbed, okEmbed, warnEmbed, checkAdmin, denyMsg } = H;
  const ctx = () => G.makeCtx({ headers: {} });
  const sub = it => { const o = ((it.data && it.data.options) || [])[0]; return o && o.type === 1 ? { name: o.name, opt: Object.fromEntries((o.options || []).map(x => [x.name, x.value])) } : { name: '', opt: {} }; };
  const STY = { info: 'ℹ️ info', success: '✅ success', warn: '⚠️ warn', danger: '⛔ danger', party: '🎉 party', dark: '🌑 dark' };
  const ts = iso => iso ? '<t:' + Math.floor(new Date(iso).getTime() / 1000) + ':R>' : 'không hết hạn';
  const state = a => !a.active ? '⏹ đã dừng' : (A.isLive(a) ? '🟢 đang phát' : '⌛ hết hạn');
  const logA = (c, it, action, desc, meta, id) => Core.logEvent(c, { room: '—', actor: Core.discordActor(it), action, desc, meta, idem: action + ':' + id + ':' + Math.floor(Date.now() / 5000) + ':' + Core.discordActor(it).id }).catch(() => {});
  const bad = r => eph('', { embeds: [errEmbed('⛔ Không thực hiện được', r.message || r.code || 'lỗi')] });
  const line = a => '`#' + a.id + '` ' + (a.icon || '📣') + ' **' + Core.esc(cut(a.title || '(không tiêu đề)', 40)) + '** — ' + Core.esc(cut(a.body, 50)) + '\n╰ ' + state(a) + ' · ' + (STY[a.style] || a.style) + ' · ' + (a.duration_ms ? Math.round(a.duration_ms / 1000) + 's' : 'không tự tắt') + ' · ' + (a.expires_at ? 'hết hạn ' + ts(a.expires_at) : 'không hết hạn');

  async function cTao(c, it, o) {
    const r = await A.create(c, { title: o.tieude, body: o.noidung, icon: o.icon, style: o.kieu, color: o.mau, anim: o.hieuung, pos: o.vitri, duration_ms: o.giay != null ? o.giay * 1000 : undefined, sound: o.amthanh, repeat_mode: o.lap, expires_in_min: o.hethan_phut });
    if (!r.ok) return bad(r);
    const a = r.ann;
    await logA(c, it, 'announce_create', 'OP tạo thông báo #' + a.id + ': ' + cut(a.title || a.body, 80), { id: a.id, style: a.style, duration_ms: a.duration_ms, expires_at: a.expires_at }, a.id);
    return reply('', { flags: 64, embeds: [okEmbed('📣 Đã phát thông báo #' + a.id, [
      { name: 'Tiêu đề', value: Core.esc(cut(a.title || '—', 80)), inline: true }, { name: 'Kiểu', value: STY[a.style] || a.style, inline: true }, { name: 'Hiển thị', value: (a.duration_ms ? Math.round(a.duration_ms / 1000) + ' giây' : 'không tự tắt') + ' · ' + (a.repeat_mode === 'session' ? 'mỗi lần mở trang' : '1 lần / thiết bị'), inline: true },
      { name: 'Hết hạn', value: a.expires_at ? ts(a.expires_at) : 'không', inline: true }, { name: 'Nội dung', value: Core.esc(cut(a.body || '—', 400)), inline: false }
    ], 'Người dùng web nhận trong vài giây (kèm lần kiểm tra trạng thái kế tiếp). Dừng bằng /' + (G.CONFIG.cmd || '') + 'thongbao dung id:' + a.id)] });
  }
  async function cDs(c, it, o) {
    const r = await A.listAll(c, 10); if (!r.ok) return bad(r);
    const rows = o.chi_dang_phat ? r.ann.filter(a => A.isLive(a)) : r.ann;
    return reply('', { flags: 64, embeds: [infoEmbed('📣 Thông báo' + (o.chi_dang_phat ? ' đang phát' : ' gần đây'), rows.map(line).join('\n\n').slice(0, 3900) || '_Không có thông báo nào._')] });
  }
  async function cDung(c, it, o) {
    const r = await A.setActive(c, o.id, false); if (!r.ok) return bad(r);
    if (!r.already) await logA(c, it, 'announce_stop', 'OP dừng thông báo #' + o.id, { id: o.id }, o.id);
    return reply('', { flags: 64, embeds: [okEmbed(r.already ? 'ℹ️ Thông báo đã dừng trước đó' : '⏹ Đã dừng thông báo #' + o.id, [])] });
  }
  async function cXoa(c, it, o) {
    const r = await A.remove(c, o.id); if (!r.ok) return bad(r);
    await logA(c, it, 'announce_delete', 'OP xóa thông báo #' + o.id + ': ' + cut(r.ann.title || r.ann.body, 80), { id: o.id }, o.id);
    return reply('', { flags: 64, embeds: [okEmbed('🗑️ Đã xóa thông báo #' + o.id, [])] });
  }
  async function cmd(it) {
    const c = ctx(); if (!c) return eph('', { embeds: [errEmbed('⚙️ Thiếu cấu hình', 'Thiếu SUPABASE_URL / SUPABASE_SERVICE_KEY.')] });
    const a = checkAdmin(it);
    if (!a.ok) { await Core.logEvent(c, { room: '—', actor: Core.discordActor(it), action: 'discord_denied', desc: 'Lệnh /thongbao bị từ chối: không phải OP', result: 'denied', idem: 'dcdeny:' + Core.discordActor(it).id + ':thongbao:' + Math.floor(Date.now() / 60000) }).catch(() => {}); return denyMsg(a, 'lệnh'); }
    const s = sub(it), o = s.opt;
    try {
      if (s.name === 'tao') return await cTao(c, it, o);
      if (s.name === 'ds') return await cDs(c, it, o);
      if (s.name === 'dung' || s.name === 'xoa') { if (!(parseInt(o.id, 10) > 0)) return eph('', { embeds: [errEmbed('⚠️ Thiếu id', 'Chọn `id` thông báo (gõ để xem gợi ý).')] }); return s.name === 'dung' ? await cDung(c, it, o) : await cXoa(c, it, o); }
    } catch (e) { return eph('', { embeds: [errEmbed('⚠️ Có lỗi xảy ra', (e && e.message) || 'unknown')] }); }
    return eph('', { embeds: [errEmbed('❓ Module không tồn tại', 'Dùng `/' + (G.CONFIG.cmd || '') + 'thongbao tao | ds | dung | xoa`.')] });
  }
  async function autocomplete(it) {
    const c = ctx(), none = { type: 8, data: { choices: [] } }; if (!c || !checkAdmin(it).ok) return none;
    const r = await A.listAll(c, 25); if (!r.ok) return none;
    const q = String(((((it.data.options || [])[0] || {}).options || []).find(x => x.focused) || {}).value || '').toLowerCase();
    return { type: 8, data: { choices: r.ann.filter(a => !q || String(a.id).startsWith(q) || String(a.title || a.body).toLowerCase().includes(q)).slice(0, 25).map(a => ({ name: ('#' + a.id + ' · ' + (a.title || a.body || '') + ' · ' + state(a)).slice(0, 100), value: a.id })) } };
  }
  return { cmd, autocomplete };
};
