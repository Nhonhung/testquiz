// node tests/discord.test.js .   — test lệnh /qtrandau qua đường Discord thật (chữ ký Ed25519 + handler), dùng chung lõi với Web
const crypto = require('crypto');
const { Browser, reset, tbl } = require('./_harness.js');
const kp = crypto.generateKeyPairSync('ed25519'); const rawPub = kp.publicKey.export({ type: 'spki', format: 'der' }).slice(-32).toString('hex');
process.env.DISCORD_PUBLIC_KEY = rawPub; process.env.DISCORD_ADMIN_IDS = '111,222'; process.env.DISCORD_DUEL_DELETE_IDS = '222'; process.env.LOG_PASS = 'pw'; process.env.DUEL_SWEEP_MS = '0';
process.env.DISCORD_DUEL_WEBHOOK = 'https://discord.test/api/webhooks/1/tok'; process.env.DUEL_DISCORD_MIN_MS = '0'; process.env.DISCORD_BROADCAST_WEBHOOKS = 'https://discord.test/api/webhooks/2/bc';
const DC = { calls: [], msgs: {}, n: 0 }; const realFetch = global.fetch;
global.fetch = async (url, o = {}) => { if (!String(url).startsWith('https://discord.test')) return realFetch(url, o); const m = (o.method || 'GET').toUpperCase(); const body = o.body ? JSON.parse(o.body) : null; DC.calls.push({ m, url: String(url), body });
  const res = (s, b) => ({ ok: s < 300, status: s, json: async () => b, text: async () => '' });
  if (m === 'POST') { const id = 'M' + (++DC.n); DC.msgs[id] = body; return res(200, { id, channel_id: 'CH' }); }
  const id = String(url).split('/messages/')[1].split('?')[0]; if (!DC.msgs[id]) return res(404, {}); DC.msgs[id] = body; return res(200, { id, channel_id: 'CH' }); };
const FP = ['a', 'b', 'c', 'd', 'e'].map(x => x.repeat(32));
const out = []; const t = (n, ok, info) => out.push((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '   <- ' + info));
const QS = Array.from({ length: 5 }, (_, i) => ({ id: 'q' + i, type: 'mcq', question: 'Câu ' + i, options: ['a', 'b', 'c', 'd'], answer: 0 }));
const dpost = (br, ip, body) => br.call('duel.js', 'POST', ip, { body: Object.assign({ vid: br._vid(), fp: br.fp }, body) });
async function player(i, name) { const d = new Browser(FP[i % 5]); await d.status('1.1.1.' + i); const r = await d.check('1.1.1.' + i, name); if (!r.body.ok) throw new Error('name'); return d; }
const handler = require('../api/discord.js');
async function send(body, signed = true, uid = '111') {
  body.member = body.member || { user: { id: uid, username: 'op' + uid } }; const raw = JSON.stringify(body), ts = String(Math.floor(Date.now() / 1000));
  const sig = signed ? crypto.sign(null, Buffer.from(ts + raw), kp.privateKey).toString('hex') : 'ab'.repeat(32);
  let out; const res = { _h: {}, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { out = { code: this.code || 200, body: b }; return this; }, end() { out = out || { code: this.code }; return this; }, send(b) { out = { code: this.code || 200, body: b }; return this; } };
  await handler({ method: 'POST', headers: { 'x-signature-ed25519': sig, 'x-signature-timestamp': ts }, body: raw }, res); return out;
}
const cmd = (sub, opts, uid) => send({ type: 2, application_id: 'APP', token: 'tok', data: { name: 'qtrandau', options: [{ type: 1, name: sub, options: Object.entries(opts || {}).map(([name, value]) => ({ name, value, type: 3 })) }] } }, true, uid);
const text = r => JSON.stringify(r.body && r.body.data || r.body);
const evs = (room, a) => tbl('duel_events').filter(e => (!room || e.room_id === room) && (!a || e.action === a));
const rooms = () => tbl('duel_rooms');
(async () => {
  console.error = console.warn = () => {}; const wait = ms => new Promise(r => setTimeout(r, ms));
  reset(); const ps = []; for (let i = 0; i < 3; i++) ps.push(await player(i, ['Huy 11a1', 'Quốc 11a1', 'Phan Thục Linh 11a1'][i]));
  const cr = await dpost(ps[0], '1.1.1.0', { action: 'create', mode: 'duel', same_file: true, questions: QS, settings: { count: 4 } }); const id = cr.body.room;
  await dpost(ps[1], '1.1.1.1', { action: 'join', room: id });
  t('D0 chữ ký sai → 401', (await send({ type: 2, data: { name: 'qtrandau' } }, false)).code === 401, '');
  const s1 = await cmd('status', {}, '999'); t('D1 /qtrandau status: người thường dùng được, trả lời ẩn (flags 64)', s1.code === 200 && s1.body.data.flags === 64 && /tổng quan/.test(text(s1)) && /Đang chờ/.test(text(s1)), text(s1).slice(0, 150));
  const l1 = await cmd('tran', { trangthai: 'waiting' }, '999'); t('D2 tran lọc "đang chờ" hiện trận', l1.code === 200 && text(l1).includes(id), text(l1).slice(0, 200));
  const d1 = await cmd('chitiet', { match_id: id.toLowerCase() }, '999'); t('D3 chitiet (công khai) không lộ mã máy / vid', d1.code === 200 && text(d1).includes(id) && !text(d1).includes(ps[0]._vid()), text(d1).slice(0, 120));
  const bad = await cmd('chitiet', { match_id: 'ZZZZZZ' }, '999'); t('D4 mã trận không tồn tại → báo lỗi gọn', /Không tìm thấy/.test(text(bad)), text(bad).slice(0, 120));
  await dpost(ps[0], '1.1.1.0', { action: 'start', room: id }); rooms()[0].started_at = new Date(Date.now() - 20000).toISOString();
  await dpost(ps[0], '1.1.1.0', { action: 'progress', room: id, idx: 2, score: 2 });
  // --- phân quyền ---
  for (const sub of ['huy', 'ketthuc', 'xoa', 'opjoin', 'sync', 'log', 'timkiem', 'thongke', 'broadcast']) {
    const r = await cmd(sub, { match_id: id, reason: 'x', confirm: id, keyword: 'a', message: 'hi' }, '999');
    if (!/Không có quyền|Chưa cấu hình quyền/.test(text(r))) { t('P1 người thường bị chặn lệnh OP: ' + sub, false, text(r).slice(0, 100)); }
  }
  t('P1 người thường bị chặn TẤT CẢ 9 lệnh OP, trận không đổi', rooms()[0].status === 'playing' && !rooms()[0].deleted_at && tbl('duel_spectators').length === 0 && evs(null, 'broadcast').length === 0, rooms()[0].status);
  await wait(20); t('P2 lệnh bị từ chối do thiếu quyền được ghi log (discord_denied)', evs(null, 'discord_denied').length >= 1, String(evs(null, 'discord_denied').length));
  // --- OP vào phòng đầy + đang chơi ---
  const before = JSON.stringify(tbl('duel_players').map(p => [p.vid, p.score, p.idx]));
  const oj = await cmd('opjoin', { match_id: id }, '111'); await wait(20);
  t('O1 /qtrandau opjoin vào phòng ĐẦY + ĐANG CHƠI, hiện OP/SPECTATOR, không token', oj.code === 200 && /SPECTATOR/.test(text(oj)) && !/token|password|mật khẩu\s*[:=]/i.test(text(oj).replace(/Không có token \/ mật khẩu nào/, '')), text(oj).slice(0, 160));
  t('O2 OP không chiếm slot / không đổi điểm; ghi op_spectate nguồn discord, actor = Discord ID đã ký', JSON.stringify(tbl('duel_players').map(p => [p.vid, p.score, p.idx])) === before && tbl('duel_players').length === 2 && evs(id, 'op_spectate')[0].source === 'discord' && evs(id, 'op_spectate')[0].actor_id === '111', JSON.stringify(evs(id, 'op_spectate')[0]));
  // --- rank phân trang (người thường bấm nút) ---
  const rk = await cmd('rank', { match_id: id }, '999'); t('R1 rank hiện BXH hiện tại', rk.code === 200 && /Bảng xếp hạng/.test(text(rk)) && /Huy/.test(text(rk)), text(rk).slice(0, 150));
  const pg = await send({ type: 3, data: { custom_id: 'dr:n:1:3:' + id }, member: { user: { id: '999', username: 'u' } } });
  t('R2 nút phân trang BXH: người thường bấm được, trả type 7 (sửa tin)', pg.code === 200 && pg.body.type === 7 && /Bảng xếp hạng/.test(text(pg)), text(pg).slice(0, 100));
  const pg2 = await send({ type: 3, data: { custom_id: 'lg:n:1:3' }, member: { user: { id: '999', username: 'u' } } }); t('R3 nút phân trang log cũ vẫn chỉ cho admin', /Không có quyền/.test(text(pg2)), text(pg2).slice(0, 100));
  // --- hủy (Discord) = Web ---
  const hz = await cmd('huy', { match_id: id, reason: 'Từ Discord' }, '111'); await wait(40);
  t('H1 /qtrandau huy (OP) → cancelled, source=discord, actor=ID Discord, lý do', hz.code === 200 && rooms()[0].status === 'cancelled' && rooms()[0].cancel_reason === 'Từ Discord' && evs(id, 'op_cancel')[0].source === 'discord' && evs(id, 'op_cancel')[0].actor_id === '111', text(hz).slice(0, 150));
  t('H2 Discord live: embed trận chuyển CANCELLED (cùng hàm với Web)', Object.values(DC.msgs).some(m => m.embeds && /CANCELLED/.test(m.embeds[0].title)), '');
  const hz2 = await cmd('huy', { match_id: id, reason: 'lần 2' }, '222'); t('H3 OP thứ 2 hủy lại → idempotent, không ghi trùng', /Đã thực hiện trước đó/.test(text(hz2)) && evs(id, 'op_cancel').filter(e => e.result === 'ok').length === 1, text(hz2).slice(0, 100));
  // --- xóa ---
  const x0 = await cmd('xoa', { match_id: id, confirm: 'SAIMA1', reason: 'x' }, '222'); t('X1 xóa không xác nhận đúng mã → từ chối', /Chưa xác nhận/.test(text(x0)) && !rooms()[0].deleted_at, text(x0).slice(0, 100));
  const x1 = await cmd('xoa', { match_id: id, confirm: id, reason: 'dọn' }, '111'); t('X2 OP thường (không có quyền xóa riêng) không xóa được', /Không có quyền xóa/.test(text(x1)) && !rooms()[0].deleted_at, text(x1).slice(0, 100));
  const x2 = await cmd('xoa', { match_id: id, confirm: id, reason: 'dọn' }, '222'); t('X3 OP có quyền xóa → xóa mềm, giữ log; /tran không còn hiện', /Đã xóa/.test(text(x2)) && !!rooms()[0].deleted_at && evs(id, 'op_cancel').length >= 1 && !text(await cmd('tran', {}, '999')).includes(id), text(x2).slice(0, 100));
  // --- kết thúc ---
  reset(); const qs2 = []; for (let i = 0; i < 2; i++) qs2.push(await player(i, ['Huy 11a1', 'Quốc 11a1'][i]));
  const c2 = await dpost(qs2[0], '1.1.1.0', { action: 'create', mode: 'duel', same_file: true, questions: QS, settings: { count: 4 } }); await dpost(qs2[1], '1.1.1.1', { action: 'join', room: c2.body.room }); await dpost(qs2[0], '1.1.1.0', { action: 'start', room: c2.body.room });
  rooms()[0].started_at = new Date(Date.now() - 20000).toISOString(); await dpost(qs2[0], '1.1.1.0', { action: 'finish', room: c2.body.room, idx: 4, score: 4, elapsed: 20 });
  const kt = await cmd('ketthuc', { match_id: c2.body.room }, '111'); await wait(30);
  t('E1 /qtrandau ketthuc → done, người thắng đúng, finished_by', /Đã kết thúc/.test(text(kt)) && rooms()[0].status === 'done' && rooms()[0].result[0].name === 'Huy 11a1' && /111|op111/.test(rooms()[0].finished_by), text(kt).slice(0, 120));
  const kq = await cmd('ketqua', { match_id: c2.body.room }, '999'); t('E2 ketqua hiện người thắng + Top', /Huy 11a1/.test(text(kq)) && /Top 10/.test(text(kq)), text(kq).slice(0, 120));
  const lg = await cmd('log', { match_id: c2.body.room }, '111'); t('E3 log hiện lịch sử sự kiện của trận', /room_create/.test(text(lg)) && /op_finish/.test(text(lg)), text(lg).slice(0, 150));
  const ts = await cmd('thongke', {}, '111'); t('E4 thongke hoạt động', /Thống kê thi đấu/.test(text(ts)) && /Tỷ lệ hoàn thành/.test(text(ts)), text(ts).slice(0, 100));
  const tk = await cmd('timkiem', { keyword: 'Quốc' }, '111'); t('E5 timkiem theo tên người chơi', text(tk).includes(c2.body.room), text(tk).slice(0, 120));
  // --- sync + broadcast + autocomplete ---
  rooms()[0].discord_synced_at = new Date(Date.now() - 60000).toISOString(); const posts0 = DC.calls.filter(c => c.m === 'POST' && /webhooks\/1\//.test(c.url)).length; const sy = await cmd('sync', { match_id: c2.body.room }, '111'); t('S1 /qtrandau sync hoạt động (sửa message cũ, KHÔNG tạo message mới khi đã có)', /Đã đồng bộ/.test(text(sy)) && DC.calls.filter(c => c.m === 'POST' && /webhooks\/1\//.test(c.url)).length === posts0, text(sy).slice(0, 120));
  const b1 = await cmd('broadcast', { message: '@everyone Bảo trì 5 phút' }, '111'), b2 = await cmd('broadcast', { message: 'spam' }, '111'); await wait(20);
  t('B1 broadcast: gửi 1 lần, lần 2 trong 30s bị chặn chống spam, nội dung không ping @everyone', /Đã gửi broadcast/.test(text(b1)) && /Chống spam/.test(text(b2)) && DC.calls.filter(c => /webhooks\/2\//.test(c.url)).length === 1 && !/@everyone/.test(JSON.stringify(DC.calls.find(c => /webhooks\/2\//.test(c.url)).body.embeds)), text(b2).slice(0, 100));
  const ac = await send({ type: 4, data: { name: 'qtrandau', options: [{ type: 1, name: 'chitiet', options: [{ name: 'match_id', value: c2.body.room.slice(0, 2), focused: true, type: 3 }] }] } }, true, '999');
  t('A1 autocomplete match_id gợi ý trận', ac.body.data.choices.length >= 1 && ac.body.data.choices[0].value === c2.body.room, JSON.stringify(ac.body).slice(0, 120));
  const un = await cmd('abc', {}, '111'); t('U1 module lạ → báo lỗi, không crash', /không tồn tại/.test(text(un)), text(un).slice(0, 100));
  console.log(out.join('\n')); console.log('\n' + out.filter(x => x.startsWith('PASS')).length + ' PASS / ' + out.filter(x => x.startsWith('FAIL')).length + ' FAIL'); process.exit(out.some(x => x.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.log(out.join('\n')); console.log('CRASH', e && e.stack); process.exit(2); });
