// node tests/admin.test.js .   — test hệ thống quản trị trận: hủy / kết thúc / xóa mềm / OP Spectator / Event Log / Discord Live Status
const { Browser, reset, tbl } = require('./_harness.js');
process.env.LOG_PASS = 'pw'; process.env.DUEL_SWEEP_MS = '0'; process.env.DUEL_DISCORD_MIN_MS = '0';
process.env.DISCORD_DUEL_WEBHOOK = 'https://discord.test/api/webhooks/1/tok'; process.env.DISCORD_ADMIN_IDS = '111';
const FP = ['a', 'b', 'c', 'd', 'e'].map(x => x.repeat(32));
const out = []; const t = (n, ok, info) => out.push((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '   <- ' + info));
// Discord giả: ghi nhận mọi POST/PATCH tới webhook, mô phỏng 404 (message bị xóa) / 429 / mất kết nối
const DC = { calls: [], msgs: {}, n: 0, mode: 'ok' };
const realFetch = global.fetch;
global.fetch = async (url, o = {}) => {
  if (!String(url).startsWith('https://discord.test')) return realFetch(url, o);
  const m = (o.method || 'GET').toUpperCase(); const body = o.body ? JSON.parse(o.body) : null; DC.calls.push({ m, url: String(url), body });
  const res = (s, b, h) => ({ ok: s < 300, status: s, json: async () => b, text: async () => JSON.stringify(b), headers: { get: k => (h || {})[k] } });
  if (DC.mode === 'down') throw new Error('network down');
  if (DC.mode === '429' && DC.n++ < 99) return res(429, { retry_after: 0.01 });
  if (m === 'POST') { const id = 'M' + (++DC.n + 1000); DC.msgs[id] = body; return res(200, { id, channel_id: 'CH1' }); }
  if (m === 'PATCH') { const id = String(url).split('/messages/')[1].split('?')[0]; if (!DC.msgs[id]) return res(404, { message: 'Unknown Message' }); DC.msgs[id] = body; return res(200, { id, channel_id: 'CH1' }); }
  return res(405, {});
};
const duel = (br, ip, method, o) => br.call('duel.js', method, ip, o);
const post = (br, ip, body) => duel(br, ip, 'POST', { body: Object.assign({ vid: br._vid(), fp: br.fp }, body) });
const op = (method, query, body, pass) => new Browser(FP[4]).call('duel.js', method, '6.6.6.6', { query, body, headers: { 'x-log-pass': pass === undefined ? 'pw' : pass } });
const QS = Array.from({ length: 5 }, (_, i) => ({ id: 'q' + i, type: 'mcq', question: 'Câu ' + i, options: ['a', 'b', 'c', 'd'], answer: 0 }));
async function player(i, name) { const d = new Browser(FP[i % 5]); await d.status('1.1.1.' + i); const r = await d.check('1.1.1.' + i, name); if (!r.body.ok) throw new Error('name ' + name + JSON.stringify(r.body)); d.name = name; return d; }
const rooms = () => tbl('duel_rooms'), evs = (room, action) => tbl('duel_events').filter(e => (!room || e.room_id === room) && (!action || e.action === action));
const lastMsg = () => { const k = Object.keys(DC.msgs); return DC.msgs[k[k.length - 1]]; };
const embField = (e, n) => ((e.embeds[0].fields.find(f => f.name.indexOf(n) >= 0) || {}).value);
async function mk(names, cap) {
  reset(); DC.calls = []; DC.msgs = {}; DC.n = 0; DC.mode = 'ok';
  const ps = []; for (let i = 0; i < names.length; i++) ps.push(await player(i, names[i]));
  const cr = await post(ps[0], '1.1.1.0', { action: 'create', mode: cap > 2 ? 'custom' : 'duel', capacity: cap, same_file: true, questions: QS, settings: { count: 4, timePerQ: 10 } });
  for (let i = 1; i < ps.length; i++) await post(ps[i], '1.1.1.' + i, { action: 'join', room: cr.body.room });
  return { ps, id: cr.body.room };
}
(async () => {
  console.error = console.warn = () => {};
  const wait = ms => new Promise(r => setTimeout(r, ms));
  // ===== A. Event Log + Discord tạo message khi tạo trận =====
  let { ps, id } = await mk(['Huy 11a1', 'Quốc 11a1'], 2); await wait(30);
  t('A1 tạo trận ghi Event room_create + player_join', evs(id, 'room_create').length === 1 && evs(id, 'player_join').length === 1, JSON.stringify(tbl('duel_events').map(e => e.action)));
  t('A2 Event có Event ID, actor, source, idem_key, không chứa secret', tbl('duel_events').every(e => e.id && e.actor_id && e.source && e.idem_key && !/token|secret|pass/i.test(JSON.stringify(e.meta))), '');
  t('A3 Discord: tạo ĐÚNG 1 message NEW MATCH, lưu channel + message id', DC.calls.filter(c => c.m === 'POST').length === 1 && /NEW MATCH/.test(DC.calls[0].body.embeds[0].title) && !!rooms()[0].discord_message_id && rooms()[0].discord_channel_id === 'CH1', JSON.stringify(DC.calls.map(c => c.m)));
  t('A4 Discord: người vào sau → EDIT message cũ, không gửi message mới', DC.calls.filter(c => c.m === 'POST').length === 1 && DC.calls.some(c => c.m === 'PATCH') && embField({ embeds: [lastMsg().embeds[0]] }, 'Người chơi') === '2/2', JSON.stringify(lastMsg().embeds[0].fields.map(f => f.value)));
  // ===== B. Bắt đầu → LIVE + Top 5 =====
  await post(ps[0], '1.1.1.0', { action: 'start', room: id }); await wait(30);
  rooms()[0].started_at = new Date(Date.now() - 20000).toISOString();
  await post(ps[0], '1.1.1.0', { action: 'progress', room: id, idx: 3, score: 3, streak: 3 }); await wait(30);
  t('B1 bắt đầu trận → embed LIVE MATCH + Top 5', /LIVE MATCH/.test(lastMsg().embeds[0].title) && /Top 5/.test(JSON.stringify(lastMsg().embeds[0].fields)), JSON.stringify(lastMsg().embeds[0].title));
  t('B2 Event room_start ghi đúng 1 lần', evs(id, 'room_start').length === 1, '');
  // ===== C. Hủy trận (Web) =====
  const bad = await op('POST', {}, { action: 'op_cancel', room: id }, 'sai'); t('C0 sai mật khẩu OP → 401 + ghi auth_denied', bad.code === 401 && evs('—', 'auth_denied').length === 1, JSON.stringify(bad));
  const c1 = await op('POST', {}, { action: 'op_cancel', room: id, reason: 'Test hủy' }); await wait(30);
  t('C1 OP hủy trận → 200, status=cancelled, lý do + người hủy', c1.code === 200 && rooms()[0].status === 'cancelled' && rooms()[0].cancel_reason === 'Test hủy' && /OP web/.test(rooms()[0].cancelled_by), JSON.stringify([c1.code, rooms()[0].status]));
  t('C2 trận hủy KHÔNG có người thắng (result=null)', rooms()[0].result == null, JSON.stringify(rooms()[0].result));
  const c2 = await op('POST', {}, { action: 'op_cancel', room: id, reason: 'lần 2' });
  t('C3 retry hủy lần 2 → idempotent (200 already), không ghi op_cancel trùng', c2.code === 200 && c2.body.already === true && evs(id, 'op_cancel').filter(e => e.result === 'ok').length === 1, JSON.stringify(c2.body));
  const pg = await post(ps[1], '1.1.1.1', { action: 'progress', room: id, idx: 4, score: 4 });
  t('C4 sau khi hủy, người chơi bị kick khỏi trận: gửi tiến độ bị chặn (403 notin / 409)', (pg.code === 403 || pg.code === 409) && rooms()[0].status === 'cancelled', JSON.stringify(pg));
  t('C5 Discord: embed chuyển sang MATCH CANCELLED (+ người hủy, lý do)', /CANCELLED/.test(lastMsg().embeds[0].title) && /Test hủy/.test(JSON.stringify(lastMsg().embeds[0].fields)), JSON.stringify(lastMsg().embeds[0].title));
  t('C6 hủy trận KHÔNG mất log (Event Log vẫn đủ)', evs(id).length >= 5, String(evs(id).length));
  // ===== D. Race: 2 OP cùng hủy =====
  ({ ps, id } = await mk(['Huy 11a1', 'Quốc 11a1'], 2));
  const [r1, r2] = await Promise.all([op('POST', {}, { action: 'op_cancel', room: id, reason: 'A' }), op('POST', {}, { action: 'op_cancel', room: id, reason: 'B' })]);
  t('D1 2 OP cùng hủy → đúng 1 sự kiện op_cancel ok', evs(id, 'op_cancel').filter(e => e.result === 'ok').length === 1 && r1.code === 200 && r2.code === 200, JSON.stringify([r1.code, r2.code, evs(id, 'op_cancel').length]));
  // ===== E. Kết thúc trận =====
  ({ ps, id } = await mk(['Huy 11a1', 'Quốc 11a1'], 2));
  const f0 = await op('POST', {}, { action: 'op_finish', room: id }); t('E0 kết thúc trận đang CHỜ bị từ chối (409) — không nhầm với hủy', f0.code === 409 && rooms()[0].status === 'waiting', JSON.stringify(f0));
  await post(ps[0], '1.1.1.0', { action: 'start', room: id }); rooms()[0].started_at = new Date(Date.now() - 20000).toISOString();
  await post(ps[0], '1.1.1.0', { action: 'finish', room: id, idx: 4, score: 4, elapsed: 30 });
  await post(ps[1], '1.1.1.1', { action: 'progress', room: id, idx: 2, score: 1 });
  const f1 = await op('POST', {}, { action: 'op_finish', room: id }); await wait(30);
  t('E1 OP kết thúc trận → done, người thắng = người đã hoàn thành, snapshot lưu', f1.code === 200 && rooms()[0].status === 'done' && f1.body.winner === 'Huy 11a1' && Array.isArray(rooms()[0].result) && rooms()[0].finished_by, JSON.stringify(f1.body));
  t('E2 Event op_finish có snapshot + Discord MATCH COMPLETED', evs(id, 'op_finish').length === 1 && Array.isArray(evs(id, 'op_finish')[0].meta.snapshot) && /COMPLETED/.test(lastMsg().embeds[0].title), JSON.stringify(lastMsg().embeds[0].title));
  const pf = await post(ps[1], '1.1.1.1', { action: 'finish', room: id, idx: 4, score: 4, elapsed: 10 });
  t('E3 sau kết thúc, gửi kết quả không đổi được điểm', JSON.stringify(rooms()[0].result.find(r => r.name === 'Quốc 11a1').score) === '1', JSON.stringify(rooms()[0].result));
  const f2 = await op('POST', {}, { action: 'op_finish', room: id }); t('E4 retry kết thúc → idempotent, không ghi trùng', f2.body.already === true && evs(id, 'op_finish').length === 1, JSON.stringify(f2.body));
  // ===== F. Xóa mềm =====
  const dl0 = await op('POST', {}, { action: 'op_delete', room: (await mk(['Huy 11a1', 'Quốc 11a1'], 2)).id, reason: 'x' });
  t('F0 không xóa được trận đang chờ / chơi (409 mustcancel)', dl0.code === 409 && dl0.body.error === 'mustcancel' && rooms().length === 1 && !rooms()[0].deleted_at, JSON.stringify(dl0));
  ({ ps, id } = await mk(['Huy 11a1', 'Quốc 11a1'], 2));
  await op('POST', {}, { action: 'op_cancel', room: id, reason: 'dọn' });
  const dl = await op('POST', {}, { action: 'op_delete', room: id, reason: 'dọn dẹp' }); await wait(30);
  t('F1 xóa trận đã hủy → soft delete (còn row, có deleted_at/by/lý do)', dl.code === 200 && !!rooms()[0].deleted_at && /OP web/.test(rooms()[0].deleted_by) && rooms()[0].delete_reason === 'dọn dẹp', JSON.stringify(dl));
  t('F2 xóa trận KHÔNG xóa Event Log + audit op_delete', evs(id, 'op_delete').length === 1 && evs(id, 'op_cancel').length === 1 && evs(id, 'room_create').length === 1, '');
  const lv = await op('GET', { action: 'rooms' }); t('F3 danh sách mặc định không hiện trận đã xóa; ?deleted=only thì hiện', lv.body.rooms.length === 0 && (await op('GET', { action: 'rooms', deleted: 'only' })).body.rooms.length === 1, JSON.stringify(lv.body.rooms.length));
  const pj = await post(ps[1], '1.1.1.1', { action: 'join', room: id }); t('F4 người chơi không thấy / không vào được trận đã xóa (404)', pj.code === 404, JSON.stringify(pj));
  const pu = await op('DELETE', { id, permanent: '1' }); t('F5 xóa vĩnh viễn cần quyền cao riêng (403 khi thiếu LOG_PASS_SUPER)', pu.code === 403 && rooms().length === 1, JSON.stringify(pu));
  process.env.LOG_PASS_SUPER = 'sup'; const pu2 = await new Browser(FP[4]).call('duel.js', 'DELETE', '6.6.6.6', { query: { id, permanent: '1' }, headers: { 'x-log-pass': 'pw', 'x-super-pass': 'sup' } });
  t('F6 có quyền cao → xóa vĩnh viễn dữ liệu trận nhưng Event Log vẫn còn', pu2.code === 204 && rooms().length === 0 && evs(id, 'op_purge').filter(e => e.result === 'ok').length === 1 && evs(id, 'op_purge').filter(e => e.result === 'denied').length === 1 && evs(id, 'op_cancel').length === 1, JSON.stringify([pu2.code, rooms().length]));
  // ===== G. OP Spectator vào phòng đầy / đang chơi, không chiếm slot =====
  ({ ps, id } = await mk(['Huy 11a1', 'Quốc 11a1'], 2));
  await post(ps[0], '1.1.1.0', { action: 'start', room: id }); rooms()[0].started_at = new Date(Date.now() - 20000).toISOString();
  await post(ps[0], '1.1.1.0', { action: 'progress', room: id, idx: 2, score: 2 });
  const before = JSON.stringify(tbl('duel_players').map(p => [p.vid, p.score, p.idx, p.left_room]));
  const oj = await op('POST', {}, { action: 'op_join', room: id }); await wait(30);
  t('G1 OP vào phòng ĐẦY + ĐANG CHƠI thành công, nhãn OP/SPECTATOR', oj.code === 200 && oj.body.spectators.length === 1 && oj.body.spectators[0].tag === 'OP/SPECTATOR', JSON.stringify(oj.body.spectators));
  t('G2 OP không chiếm slot, không đổi điểm/hạng/người chơi', JSON.stringify(tbl('duel_players').map(p => [p.vid, p.score, p.idx, p.left_room])) === before && tbl('duel_players').length === 2 && oj.body.players.length === 2, '');
  t('G3 OP join ghi Event op_spectate; retry không ghi trùng', (await op('POST', {}, { action: 'op_join', room: id })).code === 200 && evs(id, 'op_spectate').length === 1, String(evs(id, 'op_spectate').length));
  await post(ps[1], '1.1.1.1', { action: 'finish', room: id, idx: 4, score: 3, elapsed: 20 }); await post(ps[0], '1.1.1.0', { action: 'finish', room: id, idx: 4, score: 4, elapsed: 25 });
  t('G4 OP không ảnh hưởng điều kiện kết thúc: 2 người xong → trận done', rooms()[0].status === 'done' && rooms()[0].result.length === 2, rooms()[0].status);
  const nopl = await new Browser(FP[3]).call('duel.js', 'POST', '9.9.9.9', { body: { action: 'op_join', room: id, vid: 'x'.repeat(12) } });
  t('G5 người thường (không có mật khẩu OP) không giả OP được (401)', nopl.code === 401, JSON.stringify(nopl));
  // ===== H. Detail + Events + filter + export =====
  const dt = await op('GET', { action: 'detail', id }); t('H1 chi tiết trận: người chơi có điểm/tiến độ/hạng, ghi op_view', dt.code === 200 && dt.body.players.every(p => 'score' in p && 'progress' in p && p.rank) && evs(id, 'op_view').length === 1, JSON.stringify(dt.body).slice(0, 160));
  const ev = await op('GET', { action: 'events', room: id, limit: 3 }); t('H2 events phân trang (more=true) + sắp xếp mới → cũ', ev.body.events.length === 3 && ev.body.more === true, JSON.stringify(ev.body).slice(0, 120));
  const ev2 = await op('GET', { action: 'events', room: id, event: 'player_finish' }); t('H3 lọc theo loại sự kiện', ev2.body.events.length === 2 && ev2.body.events.every(e => e.action === 'player_finish'), JSON.stringify(ev2.body.events.length));
  const ev3 = await op('GET', { action: 'events', room: id, role: 'op', source: 'web' }); t('H4 lọc theo vai trò + nguồn', ev3.body.events.length >= 1 && ev3.body.events.every(e => e.actor_role === 'op' && e.source === 'web'), JSON.stringify(ev3.body.events.length));
  const ex = await op('GET', { action: 'export', room: id, format: 'csv' }); t('H5 xuất CSV (cần OP), có BOM + tiêu đề', ex.code === 200 && /^\ufeff?"?created_at/.test(String(ex.body)) , String(ex.body).slice(0, 60));
  const ex2 = await new Browser(FP[3]).call('duel.js', 'GET', '9.9.9.9', { query: { action: 'export', room: id } }); t('H6 người thường không xuất / xem log được (401)', ex2.code === 401, JSON.stringify(ex2));
  const q1 = await op('GET', { action: 'rooms', q: 'Quốc' }); t('H7 tìm theo tên người chơi', q1.body.rooms.length === 1 && q1.body.rooms[0].id === id, JSON.stringify(q1.body.rooms.length));
  const q2 = await op('GET', { action: 'rooms', q: id.slice(0, 3).toLowerCase() }); t('H8 tìm theo mã trận (không phân biệt hoa thường)', q2.body.rooms.length === 1, JSON.stringify(q2.body.rooms.length));
  const q3 = await op('GET', { action: 'rooms', status: 'done' }); const q4 = await op('GET', { action: 'rooms', status: 'cancelled' }); t('H9 lọc theo trạng thái', q3.body.rooms.length === 1 && q4.body.rooms.length === 0, '');
  const st = await op('GET', { action: 'stats' }); t('H10 thống kê: số trận, tỷ lệ hoàn thành, thời gian TB', st.code === 200 && st.body.total === 1 && st.body.by.done === 1 && st.body.completion_rate === 100, JSON.stringify(st.body).slice(0, 160));
  // ===== I. Discord resilience =====
  ({ ps, id } = await mk(['Huy 11a1', 'Quốc 11a1'], 2)); await wait(30);
  const mid0 = rooms()[0].discord_message_id; delete DC.msgs[mid0];   // OP xóa message trên Discord
  await post(ps[0], '1.1.1.0', { action: 'start', room: id }); await wait(60);
  t('I1 message bị xóa (404) → tự tạo lại message mới và lưu id mới', !!rooms()[0].discord_message_id && rooms()[0].discord_message_id !== mid0 && DC.msgs[rooms()[0].discord_message_id], rooms()[0].discord_message_id);
  DC.mode = 'down'; await op('POST', {}, { action: 'op_cancel', room: id, reason: 'Discord sập' }); await wait(60);
  t('I2 Discord mất kết nối KHÔNG làm hỏng thao tác (trận vẫn cancelled) + đánh dấu dirty (outbox)', rooms()[0].status === 'cancelled' && rooms()[0].discord_dirty === true, JSON.stringify([rooms()[0].status, rooms()[0].discord_dirty]));
  DC.mode = 'ok'; const sy = await op('GET', { action: 'cron' }, null, 'pw'); await wait(60);
  t('I3 Discord hồi phục → cron/outbox đồng bộ lại, hết dirty, embed = CANCELLED', rooms()[0].discord_dirty === false && /CANCELLED/.test(DC.msgs[rooms()[0].discord_message_id].embeds[0].title), JSON.stringify([sy.code, rooms()[0].discord_dirty]));
  rooms()[0].discord_synced_at = new Date(Date.now() - 60000).toISOString(); DC.mode = '429'; DC.n = 0; const calls0 = DC.calls.length; const sy2 = await op('POST', {}, { action: 'op_sync', room: id }); DC.mode = 'ok';
  t('I4 HTTP 429 liên tục → không crash, báo lỗi 502, có retry giới hạn (≤ 2 lần gọi)', sy2.code === 502 && DC.calls.length - calls0 <= 2, JSON.stringify([sy2.code, DC.calls.length - calls0]));
  await wait(3100); const s3 = await op('POST', {}, { action: 'op_sync', room: id }); const n1 = DC.calls.length; const s4 = await op('POST', {}, { action: 'op_sync', room: id });
  t('I5 nút Đồng bộ Discord: OK, có giới hạn tần suất (lần sát nhau → 429) và ghi op_sync', s3.code === 200 && s4.code === 429 && DC.calls.length === n1 && evs(id, 'op_sync').length >= 1, JSON.stringify([s3.code, s4.code]));
  t('I6 không có message trùng: mỗi trận chỉ 1 message đang dùng', Object.keys(DC.msgs).filter(k => DC.msgs[k]).length <= 2, JSON.stringify(Object.keys(DC.msgs)));
  // ===== J. Trận hết hạn / treo =====
  reset(); DC.msgs = {}; const A = await player(0, 'Huy 11a1'); const cr = await post(A, '1.1.1.0', { action: 'create', mode: 'duel', same_file: true, questions: QS, settings: { count: 4 } });
  rooms()[0].created_at = new Date(Date.now() - 20 * 60000).toISOString(); await op('GET', { action: 'live' }); await wait(40);
  t('J1 phòng chờ quá hạn → end_reason=expired + sự kiện room_expired + embed MATCH EXPIRED', rooms()[0].end_reason === 'expired' && evs(cr.body.room, 'room_expired').length === 1 && /EXPIRED/.test(DC.msgs[rooms()[0].discord_message_id].embeds[0].title), JSON.stringify(rooms()[0].end_reason));
  const B = await player(1, 'Quốc 11a1'); reset(); const A2 = await player(0, 'Huy 11a1'), B2 = await player(1, 'Quốc 11a1');
  const c2r = await post(A2, '1.1.1.0', { action: 'create', mode: 'duel', same_file: true, questions: QS, settings: { count: 4 } }); await post(B2, '1.1.1.1', { action: 'join', room: c2r.body.room }); await post(A2, '1.1.1.0', { action: 'start', room: c2r.body.room });
  rooms()[0].started_at = new Date(Date.now() - 10 * 60000).toISOString(); rooms()[0].settings.count = 500;   // 2 người vẫn online nhưng không ai trả lời câu nào
  await op('GET', { action: 'live' }); await wait(40);
  t('J2 trận treo: gắn cờ stuck + ghi room_stuck + KHÔNG tự hủy/tự chốt thắng', evs(c2r.body.room, 'room_stuck').length === 1 && !!rooms()[0].stuck_flagged_at && rooms()[0].status === 'playing', JSON.stringify([rooms()[0].status, evs(c2r.body.room, 'room_stuck').length]));
  await op('GET', { action: 'live' }); t('J3 cảnh báo treo chỉ ghi 1 lần (không lặp vô hạn)', evs(c2r.body.room, 'room_stuck').length === 1 && evs(c2r.body.room, 'alert').length === 1, '');
  // J4/J5: ngưỡng "treo" phải theo thời gian mỗi câu — câu 3600s thì 5 phút chưa ai trả lời là bình thường
  for (const [tpq, flagged] of [[3600, false], [20, true]]) {
    reset(); DC.msgs = {}; const a = await player(0, 'Huy 11a1'), b = await player(1, 'Quốc 11a1');
    const cr2 = await post(a, '1.1.1.0', { action: 'create', mode: 'duel', same_file: true, questions: QS, settings: { count: 4, timePerQ: tpq } }); await post(b, '1.1.1.1', { action: 'join', room: cr2.body.room }); await post(a, '1.1.1.0', { action: 'start', room: cr2.body.room });
    rooms()[0].started_at = new Date(Date.now() - 5 * 60000).toISOString(); rooms()[0].settings.count = 500;
    await op('GET', { action: 'live' }); await wait(40);
    t(tpq === 3600 ? 'J4 timePerQ=3600s, bắt đầu 5 phút trước, chưa ai trả lời → KHÔNG gắn cờ treo' : 'J5 timePerQ=20s, cùng điều kiện → vẫn gắn cờ treo', (!!rooms()[0].stuck_flagged_at) === flagged && evs(cr2.body.room, 'room_stuck').length === (flagged ? 1 : 0), JSON.stringify([tpq, rooms()[0].stuck_flagged_at, evs(cr2.body.room, 'room_stuck').length]));
  }
  // ===== K. Embed an toàn =====
  const Core = require('../api/_lib/duelcore.js');
  const longNames = Array.from({ length: 60 }, (_, i) => ({ vid: 'v' + i, name: '@everyone **' + 'x'.repeat(80) + i, score: i, total: 60, idx: 60, streak: 0, finished: true, elapsed: i, left_room: false, updated_at: new Date().toISOString(), joined_at: new Date().toISOString() }));
  const emb = Core.buildEmbed({ id: 'ABCDEF', mode: 'custom', capacity: 100, status: 'playing', host_name: 'H', started_at: new Date(Date.now() - 5000).toISOString(), created_at: new Date().toISOString(), settings: { count: 60 } }, longNames, Date.now());
  const size = emb.title.length + JSON.stringify(emb.fields).length;
  t('K1 100 người → embed chỉ Top 5, trong giới hạn Discord (field ≤1024, tổng ≤6000), không ping @everyone', emb.fields.every(f => f.value.length <= 1024) && size < 6000 && (emb.fields.find(f => /Top 5/.test(f.name)).value.match(/\n/g) || []).length === 4 && !/@everyone/.test(JSON.stringify(emb)), String(size));
  console.log(out.join('\n')); console.log('\n' + out.filter(x => x.startsWith('PASS')).length + ' PASS / ' + out.filter(x => x.startsWith('FAIL')).length + ' FAIL');
  process.exit(out.some(x => x.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.log(out.join('\n')); console.error = console.log; console.log('CRASH', e && e.stack); process.exit(2); });
