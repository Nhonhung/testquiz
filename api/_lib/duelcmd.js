// QUIZGAME — LỆNH DISCORD /qtrandau <module> (gộp mọi chức năng theo dõi / quản trị trận vào 1 lệnh để đỡ spam lệnh)
// Dùng CHUNG lõi api/_lib/duelcore.js với Web → Web và Discord cho cùng kết quả, cùng Event Log, cùng Embed trạng thái.
// Quyền (kiểm tra Ở SERVER bằng Discord User ID đã được Discord ký, KHÔNG tin dữ liệu người dùng nhập):
//   • status · tran · chitiet · rank · ketqua      → mọi người (trả lời ẩn, chỉ thông tin công khai)
//   • log · timkiem · thongke · huy · ketthuc · opjoin · sync · broadcast → DISCORD_ADMIN_IDS
//   • xoa (xóa mềm)                                → DISCORD_DUEL_DELETE_IDS (nếu để trống thì dùng DISCORD_ADMIN_IDS)
const G = require('./guard');
const Core = require('./duelcore');
const cut = G.cut;
const PAGE = 10;

module.exports = function (H) {
  const { reply, eph, errEmbed, infoEmbed, okEmbed, warnEmbed, checkAdmin, denyMsg, pagiRow, pagiInfo, C } = H;
  const CMD = '/' + (G.CONFIG.cmd || '') + 'trandau';
  const ctx = () => G.makeCtx({ headers: {} });
  const ids = k => String(process.env[k] || '').split(',').map(x => x.trim()).filter(Boolean);
  const uidOf = it => ((it.member && it.member.user) || it.user || {}).id || '';
  const T = Core.T, vn = Core.STATUS_VN;
  const ts = iso => iso ? '<t:' + Math.floor(T(iso) / 1000) + ':T>' : '—';
  const stIcon = { waiting: '🟡', playing: '🟢', done: '🏁', cancelled: '🔴', expired: '⌛', failed: '⚠️', deleted: '🗑️' };
  const roomLine = r => (stIcon[r.view] || '•') + ' `' + r.id + '` · ' + (Core.MODE_VN[r.mode] || r.mode) + ' · **' + (vn[r.view] || r.view) + '** · ' + r.counts.total + '/' + r.capacity + ' · ' + Core.nm(r.host_name, 18) + (r.winner ? ' · 🏆 ' + Core.nm(r.winner, 18) : '');
  const sub = it => { const o = ((it.data && it.data.options) || [])[0]; return o && o.type === 1 ? { name: o.name, opt: Object.fromEntries((o.options || []).map(x => [x.name, x.value])) } : { name: '', opt: {} }; };

  async function deny(c, it, name, why) {   // ghi nhận lệnh bị từ chối do thiếu quyền
    const a = Core.discordActor(it);
    await Core.logEvent(c, { room: '—', actor: a, action: 'discord_denied', desc: 'Lệnh /trandau ' + name + ' bị từ chối: ' + why, result: 'denied', idem: 'dcdeny:' + a.id + ':' + name + ':' + Math.floor(Date.now() / 60000) }).catch(() => {});
  }
  const needAdmin = async (c, it, name) => { const a = checkAdmin(it); if (a.ok) return null; await deny(c, it, name, 'không phải OP'); return denyMsg(a, 'lệnh'); };
  const fromRes = (r, okTitle, extra) => r.ok
    ? reply('', { embeds: [okEmbed(r.already ? 'ℹ️ Đã thực hiện trước đó' : okTitle, extra || [])], flags: 64 })
    : eph('', { embeds: [errEmbed('⛔ Không thực hiện được', r.message || r.code || 'lỗi')] });

  /* ---------------- xem thông tin ---------------- */
  async function cStatus(c) {
    const t0 = Date.now();
    const rooms = await G.sget(c, 'duel_rooms?select=id,status,end_reason,created_at,ended_at,discord_dirty&deleted_at=is.null&order=created_at.desc&limit=500');
    const ping = Date.now() - t0, day = Date.now() - 864e5;
    const n = { waiting: 0, playing: 0, done: 0, cancelled: 0 }; let dirty = 0;
    rooms.forEach(r => { if (r.discord_dirty) dirty++; if (r.status === 'waiting' || r.status === 'playing') n[r.status]++; else if (T(r.ended_at || r.created_at) > day) n[r.status]++; });
    const active = rooms.filter(r => r.status === 'waiting' || r.status === 'playing').map(r => r.id);
    const pl = active.length ? await Core.sgetAll(c, 'duel_players?select=room&left_room=eq.false&room=in.(' + active.join(',') + ')&order=id.asc', 60).catch(() => []) : [];
    const al = await G.sget(c, 'duel_events?select=created_at,description,room_id&action=eq.alert&created_at=gte.' + encodeURIComponent(new Date(Date.now() - 864e5).toISOString()) + '&order=created_at.desc&limit=3').catch(() => []);
    return reply('', { flags: 64, embeds: [infoEmbed('🎮 Quizgame — tổng quan hệ thống', null, [
      { name: '🤖 Bot', value: '🟢 Online', inline: true }, { name: '🌐 API', value: '🟢 OK', inline: true }, { name: '🗄️ Database', value: '🟢 ' + ping + 'ms', inline: true },
      { name: '🟡 Đang chờ', value: String(n.waiting), inline: true }, { name: '🟢 Đang chơi', value: String(n.playing), inline: true }, { name: '👥 Người chơi hoạt động', value: String(pl.length), inline: true },
      { name: '🏁 Hoàn thành (24h)', value: String(n.done), inline: true }, { name: '🔴 Đã hủy (24h)', value: String(n.cancelled), inline: true },
      { name: '🚨 Cảnh báo (24h)', value: al.length ? al.map(a => '<t:' + Math.floor(T(a.created_at) / 1000) + ':R> ' + Core.esc(cut(a.description, 60))).join('\n') : '🟢 Không có', inline: false },
      { name: '📡 Live status', value: process.env.DISCORD_DUEL_WEBHOOK ? (dirty ? '🟠 ' + dirty + ' trận chờ đồng bộ' : '🟢 Đã đồng bộ') : '⚪ Chưa cấu hình DISCORD_DUEL_WEBHOOK', inline: true }
    ])] });
  }
  async function cTran(c, o) {
    const r = await Core.listRooms(c, { status: o.trangthai, limit: 10, mode: o.chedo });
    return reply('', { flags: 64, embeds: [infoEmbed('📋 Danh sách trận' + (o.trangthai ? ' — ' + (vn[o.trangthai] || o.trangthai) : ''), r.rooms.map(roomLine).join('\n') || '_Không có trận nào._' + '', null)] });
  }
  async function cChiTiet(c, o) {
    const d = await Core.detail(c, o.match_id); if (!d.ok) return eph('', { embeds: [errEmbed('❓ Không tìm thấy', d.message)] });
    const r = d.room, pl = d.players.slice(0, 12).map(p => (p.host ? '👑' : '•') + ' ' + Core.nm(p.name, 18) + ' — ' + ({ playing: '🏃', finished: '🏁', waiting: '⏳', ready: '✅', offline: '📴', left: '🚪' }[p.state] || '') + ' ' + p.score + '/' + (p.total || '?') + ' · ' + p.progress + '%' + (p.rank ? ' · #' + p.rank : '')).join('\n');
    return reply('', { flags: 64, embeds: [infoEmbed('🔎 Trận ' + r.id, null, [
      { name: 'Trạng thái', value: (stIcon[r.view] || '') + ' ' + (vn[r.view] || r.view), inline: true }, { name: 'Chế độ', value: Core.MODE_VN[r.mode] || r.mode, inline: true }, { name: 'Chủ phòng', value: Core.nm(r.host_name), inline: true },
      { name: 'Người chơi', value: r.counts.total + '/' + r.capacity + ' · xong ' + r.counts.finished + ' · đang chơi ' + r.counts.playing + ' · chờ ' + r.counts.waiting + ' · rời ' + r.counts.left, inline: false },
      { name: 'Tạo / Bắt đầu / Kết thúc', value: ts(r.created_at) + ' / ' + ts(r.started_at) + ' / ' + ts(r.ended_at), inline: false },
      { name: 'Cấu hình', value: (r.settings.count || '?') + ' câu · ' + Core.fmtSec(r.settings.timePerQ || 20) + '/câu', inline: true }, { name: 'Người thắng', value: r.winner ? Core.nm(r.winner) : '—', inline: true }, { name: 'OP đang xem', value: String(d.spectators.length), inline: true },
      { name: '👥 Người chơi' + (d.players.length > 12 ? ' (12 đầu — xem đủ: ' + CMD + ' rank)' : ''), value: pl || '_chưa có_', inline: false }
    ])] });
  }
  async function rankPage(c, id, page) {
    const d = await Core.detail(c, id); if (!d.ok) return { err: d.message };
    const rows = (Array.isArray(d.room.result) && d.room.view === 'done' ? d.room.result : d.players.filter(p => !p.left).sort((a, b) => (a.rank || 99) - (b.rank || 99)).map(p => ({ rank: p.rank, name: p.name, score: p.score, total: p.total, elapsed: p.elapsed, finished: p.state === 'finished', forfeit: false })));
    const total = Math.max(1, Math.ceil(rows.length / PAGE)); page = Math.min(Math.max(0, page), total - 1);
    const body = Core.topLines(rows.slice(page * PAGE, page * PAGE + PAGE), PAGE).split('\n').map((l, i) => l.replace(/^(🥇|🥈|🥉|\d+\.)/, '**' + (page * PAGE + i + 1) + '.**')).join('\n');
    return { data: { content: '', embeds: [infoEmbed('🏆 Bảng xếp hạng — trận ' + d.room.id + ' (' + (vn[d.room.view] || d.room.view) + ')', body + '\n\n' + pagiInfo(page, total) + ' · ' + rows.length + ' người')], components: total > 1 ? pagiRow('dr', page, total, id) : [] } };
  }
  async function cRank(c, o) { const r = await rankPage(c, o.match_id, 0); return r.err ? eph('', { embeds: [errEmbed('❓ Không tìm thấy', r.err)] }) : reply('', Object.assign({ flags: 64 }, r.data)); }
  async function cKetQua(c, o) {
    const d = await Core.detail(c, o.match_id); if (!d.ok) return eph('', { embeds: [errEmbed('❓ Không tìm thấy', d.message)] });
    if (d.room.view !== 'done') return eph('', { embeds: [warnEmbed('⏳ Trận chưa có kết quả', 'Trận **' + d.room.id + '** đang ở trạng thái **' + (vn[d.room.view] || d.room.view) + '**. Dùng `' + CMD + ' rank` để xem xếp hạng hiện tại.')] });
    return reply('', { flags: 64, embeds: [okEmbed('🏁 Kết quả trận ' + d.room.id, [{ name: 'Người thắng', value: d.room.winner ? Core.nm(d.room.winner) : '— (không có người hoàn thành hợp lệ)', inline: true }, { name: 'Thời gian', value: Core.fmtDur(d.room.duration), inline: true }, { name: 'Kết thúc bởi', value: d.room.finished_by ? Core.nm(d.room.finished_by) : 'tự động', inline: true }, { name: '🏆 Top 10', value: Core.topLines(d.room.result || [], 10), inline: false }])] });
  }

  /* ---------------- quản trị ---------------- */
  async function cLog(c, o) {
    const r = await Core.listEvents(c, { room: o.match_id, limit: 15, max: 15 });
    const lines = r.events.map(e => '`' + new Date(e.created_at).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) + '` ' + (e.result === 'ok' ? '' : '⚠️') + '**' + e.action + '** · ' + Core.nm(e.actor_name, 16) + (e.description ? ' — ' + Core.esc(cut(e.description, 70)) : ''));
    return reply('', { flags: 64, embeds: [infoEmbed('📜 Lịch sử sự kiện — ' + (o.match_id ? Core.roomIdOf(o.match_id) : 'mới nhất'), lines.join('\n').slice(0, 3900) || '_chưa có sự kiện_' + (r.more ? '\n…còn nữa, xem đầy đủ trên trang Log.' : ''))] });
  }
  async function cTimKiem(c, o) { const r = await Core.listRooms(c, { q: o.keyword, limit: 10 }); return reply('', { flags: 64, embeds: [infoEmbed('🔍 Tìm “' + Core.esc(cut(o.keyword, 40)) + '”', r.rooms.map(roomLine).join('\n') || '_Không tìm thấy._')] }); }
  async function cThongKe(c) {
    const s = await Core.stats(c);
    return reply('', { flags: 64, embeds: [infoEmbed('📈 Thống kê thi đấu (30 ngày)', null, [
      { name: 'Tổng trận', value: String(s.total), inline: true }, { name: 'Hoàn thành', value: String(s.by.done), inline: true }, { name: 'Đã hủy', value: String(s.by.cancelled), inline: true }, { name: 'Hết hạn', value: String(s.by.expired), inline: true },
      { name: 'Tổng lượt chơi', value: String(s.plays), inline: true }, { name: 'Người chơi', value: String(s.active_players), inline: true },
      { name: 'Tỷ lệ hoàn thành', value: s.completion_rate == null ? '—' : s.completion_rate + '%', inline: true }, { name: 'Thời gian TB', value: s.avg_duration == null ? '—' : Core.fmtDur(s.avg_duration), inline: true }, { name: 'Trận đông nhất', value: s.busiest ? '`' + s.busiest.room + '` · ' + s.busiest.players + ' người' : '—', inline: true },
      { name: 'Chơi nhiều nhất', value: s.top_players.map((p, i) => (i + 1) + '. ' + Core.nm(p.name, 18) + ' (' + p.rooms + ')').join('\n') || '—', inline: false },
      { name: 'Theo ngày', value: s.per_day.map(d => d.day.slice(5) + ': **' + d.rooms + '**').join(' · ') || '—', inline: false }
    ])] });
  }
  async function cHuy(c, it, o) { return fromRes(await Core.opCancel(c, o.match_id, Core.discordActor(it), o.reason), '✅ Đã hủy trận', [{ name: 'Mã trận', value: '`' + Core.roomIdOf(o.match_id) + '`', inline: true }, { name: 'Lý do', value: Core.esc(cut(o.reason, 100)), inline: true }]); }
  async function cKetThuc(c, it, o) { return fromRes(await Core.opFinish(c, o.match_id, Core.discordActor(it)), '✅ Đã kết thúc trận', [{ name: 'Mã trận', value: '`' + Core.roomIdOf(o.match_id) + '`', inline: true }]); }
  async function cXoa(c, it, o) {
    const a = Core.discordActor(it), list = ids('DISCORD_DUEL_DELETE_IDS'), pool = list.length ? list : ids('DISCORD_ADMIN_IDS');
    if (!pool.includes(a.id)) { await deny(c, it, 'xoa', 'thiếu quyền xóa'); return eph('', { embeds: [errEmbed('⛔ Không có quyền xóa', 'Xóa trận cần quyền riêng (`DISCORD_DUEL_DELETE_IDS`).')] }); }
    if (Core.roomIdOf(o.confirm) !== Core.roomIdOf(o.match_id)) return eph('', { embeds: [errEmbed('⚠️ Chưa xác nhận', 'Nhập lại **đúng mã trận** `' + Core.roomIdOf(o.match_id) + '` vào ô `confirm` để xác nhận xóa.')] });
    return fromRes(await Core.opDelete(c, o.match_id, a, o.reason), '🗑️ Đã xóa (mềm) trận — lịch sử & log vẫn được giữ', [{ name: 'Mã trận', value: '`' + Core.roomIdOf(o.match_id) + '`', inline: true }]);
  }
  async function cOpJoin(c, it, o) {
    const a = Core.discordActor(it), j = await Core.opJoin(c, o.match_id, a); if (!j.ok) return eph('', { embeds: [errEmbed('⛔ Không vào được', j.message)] });
    const d = await Core.detail(c, o.match_id);
    return reply('', { flags: 64, embeds: [okEmbed('👁️ OP/SPECTATOR — trận ' + d.room.id, [
      { name: 'Trạng thái', value: vn[d.room.view] || d.room.view, inline: true }, { name: 'Người chơi', value: d.room.counts.total + '/' + d.room.capacity + ' (OP **không** chiếm slot)', inline: true },
      { name: '🏆 Top 5', value: Core.topLines(d.players.filter(p => !p.left).sort((x, y) => (x.rank || 99) - (y.rank || 99)), 5), inline: false },
      { name: 'Theo dõi trực tiếp', value: 'Mở trang Log (mật khẩu OP) → tab ⚔️ Thi đấu → **Chi tiết** trận `' + d.room.id + '` (hoặc nút 👁 Vào xem).', inline: false }
    ], 'Đã ghi log tham gia. Không có token / mật khẩu nào được gửi trong tin này.')] });
  }
  async function cSync(c, it, o) { return fromRes(await Core.opSync(c, o.match_id, Core.discordActor(it)), '🔄 Đã đồng bộ Discord'); }
  async function cBroadcast(c, it, o) {
    const hooks = (ids('DISCORD_BROADCAST_WEBHOOKS').length ? ids('DISCORD_BROADCAST_WEBHOOKS') : ids('DISCORD_DUEL_WEBHOOK')).slice(0, 5);
    if (!hooks.length) return eph('', { embeds: [errEmbed('⚙️ Chưa cấu hình', 'Đặt `DISCORD_BROADCAST_WEBHOOKS` (nhiều URL, ngăn cách bằng dấu phẩy) hoặc `DISCORD_DUEL_WEBHOOK`.')] });
    const a = Core.discordActor(it), msg = cut(o.message, 500).trim(); if (!msg) return eph('', { embeds: [errEmbed('⚠️ Thiếu nội dung', 'Nhập `message`.')] });
    const fresh = await Core.logEvent(c, { room: '—', actor: a, action: 'broadcast', desc: 'OP broadcast: ' + cut(msg, 150), meta: { channels: hooks.length }, idem: 'broadcast:' + Math.floor(Date.now() / 30000) });   // chống spam: 1 broadcast / 30 giây (toàn hệ thống)
    if (!fresh) return eph('', { embeds: [warnEmbed('⏳ Chống spam', 'Vừa có một broadcast, đợi ~30 giây rồi gửi lại.')] });
    hooks.forEach(h => G.postHook(h, { username: 'Quizgame', embeds: [{ title: '📢 Thông báo từ OP', description: Core.esc(msg), color: 0xf5a623, timestamp: new Date().toISOString(), footer: { text: '👤 ' + Core.nm(a.name, 30) } }] }));
    return fromRes({ ok: true }, '📢 Đã gửi broadcast', [{ name: 'Kênh', value: String(hooks.length), inline: true }]);
  }

  async function cmd(it) {
    const c = ctx(); if (!c) return eph('', { embeds: [errEmbed('⚙️ Thiếu cấu hình', 'Thiếu SUPABASE_URL / SUPABASE_SERVICE_KEY.')] });
    const s = sub(it), o = s.opt, PUBLIC = ['status', 'tran', 'chitiet', 'rank', 'ketqua'], ADMIN = ['log', 'timkiem', 'thongke', 'huy', 'ketthuc', 'opjoin', 'sync', 'broadcast', 'xoa'];
    if (ADMIN.includes(s.name)) { const d = await needAdmin(c, it, s.name); if (d) return d; }
    if (!PUBLIC.concat(ADMIN).includes(s.name)) return eph('', { embeds: [errEmbed('❓ Module không tồn tại', 'Dùng `' + CMD + ' <module>`: ' + PUBLIC.concat(ADMIN).join(' · '))] });
    if (['chitiet', 'rank', 'ketqua', 'huy', 'ketthuc', 'xoa', 'opjoin', 'sync'].includes(s.name) && !Core.roomIdOf(o.match_id)) return eph('', { embeds: [errEmbed('⚠️ Thiếu mã trận', 'Nhập `match_id` (6 ký tự).')] });
    if (s.name === 'status') return cStatus(c);   if (s.name === 'tran') return cTran(c, o);   if (s.name === 'chitiet') return cChiTiet(c, o);
    if (s.name === 'rank') return cRank(c, o);    if (s.name === 'ketqua') return cKetQua(c, o); if (s.name === 'log') return cLog(c, o);
    if (s.name === 'timkiem') return cTimKiem(c, o); if (s.name === 'thongke') return cThongKe(c);
    if (s.name === 'huy') return cHuy(c, it, o);  if (s.name === 'ketthuc') return cKetThuc(c, it, o); if (s.name === 'xoa') return cXoa(c, it, o);
    if (s.name === 'opjoin') return cOpJoin(c, it, o); if (s.name === 'sync') return cSync(c, it, o); return cBroadcast(c, it, o);
  }
  async function component(body, cid) {   // nút phân trang /rank (công khai như lệnh rank)
    const c = ctx(); if (!c) return null;
    const r = await rankPage(c, cid.enc, cid.page); if (r.err) return eph('', { embeds: [errEmbed('❓ Không tìm thấy', r.err)] });
    return { type: 7, data: r.data };
  }
  async function autocomplete(it) {
    const c = ctx(); if (!c) return { type: 8, data: { choices: [] } };
    const o = (it.data.options || [])[0], f = ((o && o.options) || []).find(x => x.focused);
    if (!f || f.name !== 'match_id') return { type: 8, data: { choices: [] } };
    const r = await Core.listRooms(c, { q: String(f.value || '').slice(0, 20), limit: 25 });
    return { type: 8, data: { choices: r.rooms.map(x => ({ name: (x.id + ' · ' + (vn[x.view] || x.view) + ' · ' + x.counts.total + ' người · ' + (x.host_name || '')).slice(0, 100), value: x.id })) } };
  }
  return { cmd, component, autocomplete };
};
