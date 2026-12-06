// node tests/duel.test.js .   — test API thi đấu bằng mock Supabase (harness dùng chung với accept.js)
const path = require('path');
const { Browser, reset, T: tbl0, tbl } = require('./_harness.js');
process.env.LOG_PASS = 'pw'; process.env.DUEL_SWEEP_MS = '0';   // tắt throttle dọn nền để test được
const FP = ['a', 'b', 'c', 'd', 'e'].map(x => x.repeat(32));
const out = []; const t = (n, ok, info) => out.push((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '   <- ' + info));
const duel = (br, ip, method, o) => br.call('duel.js', method, ip, o);
const post = (br, ip, body) => duel(br, ip, 'POST', { body: Object.assign({ vid: br._vid(), fp: br.fp }, body) });
const get = (br, ip, query) => duel(br, ip, 'GET', { query: Object.assign({ vid: br._vid(), fp: br.fp }, query) });
const adm = (method, query) => new Browser(FP[4]).call('duel.js', method, '6.6.6.6', { query, headers: { 'x-log-pass': 'pw' } });
const QS = Array.from({ length: 5 }, (_, i) => ({ id: 'q' + i, type: 'mcq', question: 'Câu ' + i, options: ['a', 'b', 'c', 'd'], answer: 0 }));
async function player(i, name) { const d = new Browser(FP[i]); await d.status('1.1.1.' + i); const r = await d.check('1.1.1.' + i, name); if (!r.body.ok) throw new Error('name ' + name + JSON.stringify(r.body)); d.name = name; return d; }
const rooms = () => tbl('duel_rooms'), plist = id => tbl('duel_players').filter(p => p.room === id);
(async () => {
  const e0 = console.error; console.error = console.warn = () => {};
  const A = await player(0, 'Huy 11a1'), B = await player(1, 'Quốc 11a1'), C = await player(2, 'Phan Thục Linh 11a1');
  // D1
  const X = new Browser(FP[3]); await X.status('9.9.9.9'); const rx = await post(X, '9.9.9.9', { action: 'create', mode: 'duel', questions: QS });
  t('D1 chưa có tên ghim → 400 noname', rx.code === 400 && rx.body.error === 'noname', JSON.stringify(rx));
  // D2
  const cr = await post(A, '1.1.1.0', { action: 'create', mode: 'duel', same_file: true, questions: QS, settings: { count: 4, timePerQ: 10 } });
  t('D2a tạo phòng duel', cr.code === 200 && /^[A-Z0-9]{6}$/.test(cr.body.room) && plist(cr.body.room).length === 1, JSON.stringify(cr));
  const room = cr.body.room;
  const lst = await get(B, '1.1.1.1', { action: 'list', mode: 'duel' }); t('D2b phòng hiện trong danh sách chờ', lst.body.rooms.length === 1 && lst.body.rooms[0].id === room && lst.body.rooms[0].host_name === 'Huy 11a1', JSON.stringify(lst.body));
  const qk0 = await post(B, '1.1.1.1', { action: 'quick', mode: 'duel', same_file: true, settings: { count: 4 } });
  t('D2c ghép nhanh KHÔNG cần gửi bộ câu hỏi khi có phòng sẵn', qk0.body.joined === true && qk0.body.room.id === room && qk0.body.me && qk0.body.players.length === 2, JSON.stringify(qk0.body).slice(0, 200));
  const full = await post(C, '1.1.1.2', { action: 'join', room });
  t('D2d phòng đầy (2 người) từ chối người thứ 3', full.code === 409 && full.body.error === 'full', JSON.stringify(full));
  const qkn = await post(C, '1.1.1.2', { action: 'quick', mode: 'duel', same_file: true, settings: { count: 4 } });
  t('D2e ghép nhanh không có phòng + chưa gửi đề → need questions', qkn.body.need === 'questions', JSON.stringify(qkn.body));
  // D3
  const s1 = await post(B, '1.1.1.1', { action: 'start', room }); t('D3a không phải chủ → 403', s1.code === 403, JSON.stringify(s1));
  const s2 = await post(A, '1.1.1.0', { action: 'start', room });
  t('D3b chủ phòng bắt đầu', s2.code === 200 && s2.body.room.status === 'playing', JSON.stringify(s2.body).slice(0, 150));
  const pr = await get(A, '1.1.1.0', { room, q: '1' });
  t('D3c playing, giờ bắt đầu ở tương lai, có bộ câu hỏi', pr.body.room.status === 'playing' && T0(pr.body.room.started_at) > Date.now() && pr.body.room.questions.length === 4, JSON.stringify(pr.body.room).slice(0, 150));
  function T0(s) { return new Date(s).getTime(); }
  tbl('duel_rooms').find(r => r.id === room).started_at = new Date(Date.now() - 5000).toISOString();
  // D4
  await post(A, '1.1.1.0', { action: 'progress', room, idx: 3, score: 3, streak: 3 });
  await post(A, '1.1.1.0', { action: 'progress', room, idx: 1, score: 0 });
  const pa = plist(room).find(p => p.name === 'Huy 11a1');
  t('D4a idx/score không giảm', pa.idx === 3 && pa.score === 3, JSON.stringify(pa));
  await post(B, '1.1.1.1', { action: 'progress', room, idx: 2, score: 99 });
  t('D4b score bị kẹp ≤ idx', plist(room).find(p => p.name === 'Quốc 11a1').score === 2, '');
  // D5
  const f1 = await post(A, '1.1.1.0', { action: 'finish', room, idx: 4, score: 4, elapsed: 30 });
  t('D5a 1 người xong chưa chốt', f1.body.room.status === 'playing', JSON.stringify(f1.body.room.status));
  const f2 = await post(B, '1.1.1.1', { action: 'finish', room, idx: 4, score: 2, elapsed: 25 });
  t('D5b cả 2 xong → done, A (4đ) hạng 1', f2.body.room.status === 'done' && f2.body.room.result[0].name === 'Huy 11a1' && f2.body.room.result[0].rank === 1 && f2.body.room.result[1].rank === 2, JSON.stringify(f2.body.room.result));
  // D5c: snapshot chốt trận — có streak/idx, và tiến độ gửi muộn KHÔNG làm đổi Official Rank
  const snap0 = JSON.stringify(f2.body.room.result);
  await post(B, '1.1.1.1', { action: 'progress', room, idx: 4, score: 99, streak: 9 }); await post(A, '1.1.1.0', { action: 'finish', room, idx: 4, score: 0, elapsed: 1 });
  const g5 = await get(A, '1.1.1.0', { room });
  t('D5c kết quả đã chốt là snapshot bất biến (tiến độ/finish gửi muộn không đổi hạng) + có streak', g5.body.room.status === 'done' && JSON.stringify(g5.body.room.result) === snap0 && g5.body.room.result.every(r => typeof r.streak === 'number' && typeof r.idx === 'number'), JSON.stringify(g5.body.room.result));
  // D6 mời theo tên
  reset(); const A2 = await player(0, 'Huy 11a1'), B2 = await player(1, 'Quốc 11a1'), C2 = await player(2, 'Phan Thục Linh 11a1');
  const inv = await post(A2, '1.1.1.0', { action: 'create', mode: 'duel', same_file: true, questions: QS, settings: { count: 5 }, invite: 'Quốc 11a1' });
  const iv = id => id.body.invites.map(x => x.id);
  t('D6a lời mời chỉ hiện cho người được mời', iv(await get(B2, '1.1.1.1', { action: 'invites' })).includes(inv.body.room) && iv(await get(C2, '1.1.1.2', { action: 'invites' })).length === 0, '');
  t('D6b người lạ không vào được phòng riêng', (await post(C2, '1.1.1.2', { action: 'join', room: inv.body.room })).code === 403, '');
  t('D6c người được mời vào được', (await post(B2, '1.1.1.1', { action: 'join', room: inv.body.room })).body.joined === true, '');
  t('D6d phòng mời không lọt danh sách / ghép nhanh', (await get(C2, '1.1.1.2', { action: 'list' })).body.rooms.length === 0, '');
  // D7 rời giữa trận
  await post(A2, '1.1.1.0', { action: 'start', room: inv.body.room });
  rooms()[0].started_at = new Date(Date.now() - 5000).toISOString();
  await post(A2, '1.1.1.0', { action: 'progress', room: inv.body.room, idx: 3, score: 3 });
  const lv = await post(A2, '1.1.1.0', { action: 'leave', room: inv.body.room });
  const g1 = await get(B2, '1.1.1.1', { room: inv.body.room }); const fin = await post(B2, '1.1.1.1', { action: 'finish', room: inv.body.room, idx: 5, score: 1, elapsed: 40 });
  t('D7 đối thủ rời giữa trận → trận chốt, người còn lại hạng 1 (bỏ cuộc xếp cuối)', lv.code === 200 && g1.body.room.status === 'playing' && fin.body.room.status === 'done' && fin.body.room.result[0].name === 'Quốc 11a1' && fin.body.room.result[1].forfeit === true, JSON.stringify(fin.body.room.result));
  // D8 file khác nhau
  reset(); const A3 = await player(0, 'Huy 11a1'), B3 = await player(1, 'Quốc 11a1');
  const df = await post(A3, '1.1.1.0', { action: 'create', mode: 'duel', same_file: false, total: 10, file_name: 'Sử', settings: { count: 5, timePerQ: 15 } });
  await post(B3, '1.1.1.1', { action: 'join', room: df.body.room });
  const n1 = await post(A3, '1.1.1.0', { action: 'start', room: df.body.room });
  t('D8a file khác nhau: chưa sẵn sàng → 409', n1.code === 409 && n1.body.error === 'notready', JSON.stringify(n1));
  const few = await post(B3, '1.1.1.1', { action: 'ready', room: df.body.room, total: 3, file_name: 'Ít' });
  t('D8a2 file ít câu hơn phòng yêu cầu → 400 toofew', few.code === 400 && few.body.error === 'toofew', JSON.stringify(few));
  await post(B3, '1.1.1.1', { action: 'ready', room: df.body.room, total: 8, file_name: 'Địa' });
  const n2 = await post(A3, '1.1.1.0', { action: 'start', room: df.body.room });
  t('D8b sẵn sàng hết → bắt đầu', n2.code === 200 && n2.body.room.status === 'playing', JSON.stringify(n2));
  // D9 admin
  const live = await adm('GET', { action: 'live' });
  t('D9a admin live thấy phòng đang chơi + tiến độ', live.code === 200 && live.body.rooms.some(r => r.id === df.body.room && r.players.length === 2), JSON.stringify(live.body).slice(0, 200));
  rooms().find(r => r.id === df.body.room).started_at = new Date(Date.now() - 5000).toISOString();
  await post(A3, '1.1.1.0', { action: 'finish', room: df.body.room, idx: 5, score: 5, elapsed: 20 }); await post(B3, '1.1.1.1', { action: 'finish', room: df.body.room, idx: 5, score: 4, elapsed: 18 });
  const his = await adm('GET', { action: 'history' });
  t('D9b admin history có trận đã xong', his.code === 200 && his.body.rooms.length === 1 && his.body.rooms[0].result[0].rank === 1, JSON.stringify(his.body).slice(0, 200));
  const bad = await new Browser(FP[4]).call('duel.js', 'GET', '6.6.6.6', { query: { action: 'live' }, headers: { 'x-log-pass': 'sai' } });
  t('D9c sai mật khẩu → 401', bad.code === 401, JSON.stringify(bad));
  const del = await adm('DELETE', { id: df.body.room });
  // CẬP NHẬT THEO YÊU CẦU MỚI (Soft Delete): trước đây xóa cứng; nay trận biến mất khỏi lịch sử nhưng dữ liệu + Event Log được giữ (D9d2 kiểm tra thêm).
  const his2 = await adm('GET', { action: 'history' });
  t('D9d admin xóa 1 trận khỏi lịch sử (soft delete: 204, lịch sử không còn hiện, dữ liệu trận vẫn được giữ)', del.code === 204 && his2.body.rooms.length === 0 && tbl('duel_rooms').length === 1 && !!tbl('duel_rooms')[0].deleted_at && tbl('duel_players').length > 0, JSON.stringify([del.code, tbl('duel_rooms').length]));
  // D10 phòng ma + chuyển chủ phòng + vào phòng khác khi đang chờ
  reset(); const A4 = await player(0, 'Huy 11a1'), B4 = await player(1, 'Quốc 11a1'), C4 = await player(2, 'Phan Thục Linh 11a1');
  const g = await post(A4, '1.1.1.0', { action: 'create', mode: 'four', same_file: true, questions: QS, settings: { count: 3 } });
  await post(B4, '1.1.1.1', { action: 'join', room: g.body.room });
  await post(A4, '1.1.1.0', { action: 'leave', room: g.body.room });
  const rr = rooms().find(r => r.id === g.body.room);
  t('D10a chủ rời phòng chờ → chuyển chủ cho người còn lại', rr.host_name === 'Quốc 11a1' && rr.status === 'waiting', JSON.stringify(rr.host_name));
  await post(B4, '1.1.1.1', { action: 'leave', room: g.body.room });
  t('D10b phòng trống → hủy', rooms().find(r => r.id === g.body.room).status === 'cancelled', '');
  const g2 = await post(A4, '1.1.1.0', { action: 'create', mode: 'duel', same_file: true, questions: QS, settings: { count: 3 } });
  const g3 = await post(A4, '1.1.1.0', { action: 'create', mode: 'duel', same_file: true, questions: QS, settings: { count: 3 } });
  t('D10c tạo phòng mới khi đang chờ phòng cũ → phòng cũ tự đóng', g3.code === 200 && rooms().find(r => r.id === g2.body.room).status === 'cancelled', JSON.stringify(g3));
  plist(g3.body.room).forEach(p => p.updated_at = new Date(Date.now() - 200000).toISOString()); rooms().find(r => r.id === g3.body.room).created_at = new Date(Date.now() - 200000).toISOString();
  t('D10d phòng ma (chủ im lặng) bị ẩn khỏi danh sách', (await get(B4, '1.1.1.1', { action: 'list' })).body.rooms.length === 0, '');
  // D11 đấu 4 người + bỏ cuộc do mất kết nối + tùy chỉnh sức chứa
  reset(); const P = [await player(0, 'Huy 11a1'), await player(1, 'Quốc 11a1'), await player(2, 'Phan Thục Linh 11a1')];
  const f = await post(P[0], '1.1.1.0', { action: 'create', mode: 'four', same_file: true, questions: QS, settings: { count: 5 } });
  await post(P[1], '1.1.1.1', { action: 'join', room: f.body.room }); await post(P[2], '1.1.1.2', { action: 'join', room: f.body.room });
  t('D11a đấu 4 người có sức chứa 4', rooms()[0].capacity === 4 && plist(f.body.room).length === 3, '');
  await post(P[0], '1.1.1.0', { action: 'start', room: f.body.room }); rooms()[0].started_at = new Date(Date.now() - 100000).toISOString();
  plist(f.body.room).forEach(p => p.updated_at = new Date(Date.now() - 100000).toISOString());
  await post(P[0], '1.1.1.0', { action: 'finish', room: f.body.room, idx: 5, score: 5, elapsed: 50 });
  const g4 = await get(P[1], '1.1.1.1', { room: f.body.room });
  t('D11b người mất kết nối >60s bị coi bỏ cuộc → trận tự chốt', g4.body.room.status === 'done' && g4.body.room.result[0].name === 'Huy 11a1' && g4.body.room.result.slice(1).every(r => r.forfeit), JSON.stringify(g4.body.room.status));
  const cu = await post(P[0], '1.1.1.0', { action: 'create', mode: 'custom', same_file: true, capacity: 6, public: false, questions: QS, settings: { count: 2, timePerQ: 8, shuffleOpt: true } });
  const cr6 = rooms().find(r => r.id === cu.body.room);
  t('D11c đấu tùy chỉnh: sức chứa 6, phòng riêng, lưu tùy chọn xáo', cr6.capacity === 6 && cr6.public === false && cr6.settings.shuffleOpt === true && cr6.settings.timePerQ === 8, JSON.stringify(cr6.settings));
  t('D11d không thách đấu chính mình', (await post(P[1], '1.1.1.1', { action: 'create', mode: 'duel', same_file: true, questions: QS, invite: 'quoc 11a1' })).body.error === 'self', '');
  // D12 đang chơi dở không tạo phòng khác
  const f5 = await post(P[1], '1.1.1.1', { action: 'create', mode: 'duel', same_file: true, questions: QS, settings: { count: 2 } });
  await post(P[2], '1.1.1.2', { action: 'join', room: f5.body.room }); await post(P[1], '1.1.1.1', { action: 'start', room: f5.body.room });
  const blk = await post(P[2], '1.1.1.2', { action: 'create', mode: 'duel', same_file: true, questions: QS });
  t('D12 đang trong trận chưa xong → không tạo / vào phòng khác (409 inroom)', blk.code === 409 && blk.body.error === 'inroom', JSON.stringify(blk));
  const ac = await get(P[2], '1.1.1.2', { action: 'me' });
  t('D12b action=me trả về phòng đang chơi (để vào lại khi F5)', ac.body.active && ac.body.active.id === f5.body.room && ac.body.active.status === 'playing', JSON.stringify(ac.body));
  const big = await post(P[0], '1.1.1.0', { action: 'create', mode: 'duel', same_file: true, questions: [{ id: 'x', type: 'mcq', question: 'x'.repeat(2.7 * 1024 * 1024), options: ['a', 'b'], answer: 0 }] });
  t('D13 bộ đề quá nặng → 413', big.code === 413, JSON.stringify(big.body).slice(0, 80));
  // D14: chủ phòng biến mất → phòng chờ tự đóng (dọn nền, không cần ai mở phòng); phòng hủy cũ bị xóa hẳn
  try {
    const H = C; await H.status('1.1.1.2'); await H.check('1.1.1.2', 'Trương Diễm Linh 11a1');
    const g = await post(H, '1.1.1.2', { action: 'create', mode: 'duel', same_file: true, questions: QS, settings: { count: 3, timePerQ: 10 } });
    if (!g.body.room) throw new Error(JSON.stringify(g)); const rid = g.body.room, ago = ms => new Date(Date.now() - ms).toISOString(), st = () => (rooms().find(r => r.id === rid) || {}).status;
    plist(rid).forEach(p => p.updated_at = ago(100000)); rooms().find(r => r.id === rid).created_at = ago(150000);
    await adm('GET', { action: 'live' });
    t('D14a chủ phòng im 100s → phòng chưa đóng (còn kịp quay lại)', st() === 'waiting', st());
    plist(rid).forEach(p => p.updated_at = ago(200000)); rooms().find(r => r.id === rid).created_at = ago(300000);
    await adm('GET', { action: 'live' });
    t('D14b chủ phòng im >3 phút → dọn nền tự đóng phòng', st() === 'cancelled', st());
    rooms().find(r => r.id === rid).ended_at = ago(400000);
    await adm('GET', { action: 'live' });
    t('D14c phòng đã hủy >5 phút → xóa hẳn khỏi DB cùng người chơi', st() === undefined && plist(rid).length === 0, st());
  } catch (e) { t('D14 lỗi', false, e && e.stack); }
  // D20 — XÓA THÀNH TÍCH: người chơi chỉ xóa được của mình; OP xóa được của người khác
  {
    reset(); const Z = await player(0, 'Huy 11a1');
    const zc = await post(Z, '1.1.1.0', { action: 'create', mode: 'duel', same_file: true, questions: QS, settings: { count: 4, timePerQ: 10 } });
    const room = zc.body.room; if (!room) throw new Error('D20 setup: ' + JSON.stringify(zc));
    const zv = plist(room)[0].vid;   // vid do SERVER xác định
    tbl('duel_players').push({ id: room + ':other', room, vid: 'other-vid-0001', name: 'Quốc 11a1', left_room: false, finished: true });
    const hid = n => plist(room).find(p => p.name === n).hidden_at, A = { _vid: () => 'other-vid-0001' }, B = Z;
    const g0 = await get(B, '1.1.1.0', { action: 'ach' }); t('D20a ban đầu chưa có thành tích bị ẩn', g0.code === 200 && g0.body.hidden.length === 0, JSON.stringify(g0.body));
    const d1 = await post(B, '1.1.1.0', { action: 'ach_del', room, name: 'Quốc 11a1', vid: 'other-vid-0001' });
    t('D20b B xóa thành tích → chỉ ẩn của B (không đụng A dù gửi tên/vid người khác)', d1.code === 200 && !!hid('Huy 11a1') && !hid('Quốc 11a1'), JSON.stringify(d1.body));
    const g1 = await get(B, '1.1.1.0', { action: 'ach' }); t('D20c B thấy trận bị ẩn', g1.body.hidden.includes(room), JSON.stringify(g1.body));
    const noAuth = await new Browser(FP[2]).call('duel.js', 'POST', '1.1.1.2', { body: { action: 'op_ach_delete', room, name: 'Quốc 11a1' } });
    t('D20d người thường không gọi được op_ach_delete (401)', noAuth.code === 401 && !hid('Quốc 11a1'), JSON.stringify(noAuth.body));
    const op = await new Browser(FP[4]).call('duel.js', 'POST', '6.6.6.6', { body: { action: 'op_ach_delete', room, name: 'Quốc 11a1' }, headers: { 'x-log-pass': 'pw' } });
    t('D20e OP xóa thành tích của A', op.code === 200 && op.body.count === 1 && !!hid('Quốc 11a1'), JSON.stringify(op.body));
    const bad = await new Browser(FP[4]).call('duel.js', 'POST', '6.6.6.6', { body: { action: 'op_ach_delete' }, headers: { 'x-log-pass': 'pw' } });
    t('D20f OP thiếu trận/tên → 400', bad.code === 400, JSON.stringify(bad.body));
    t('D20g OP xóa theo tên ở mọi trận', (await new Browser(FP[4]).call('duel.js', 'POST', '6.6.6.6', { body: { action: 'op_ach_delete', name: 'Huy 11a1' }, headers: { 'x-log-pass': 'pw' } })).body.count === 0 && !!hid('Huy 11a1'), 'x');
    t('D20h xóa mềm: trận vẫn còn, Event Log có op_ach_delete', !!rooms().find(r => r.id === room) && tbl('duel_events').some(e => e.action === 'op_ach_delete'), 'thiếu');
  }
  // ===== D21: phòng tới 10000 người, thời gian mỗi câu 5–10000s =====
  {
    const Z = new Browser('f'.repeat(32)); await Z.status('2.2.2.2'); const zr = await Z.check('2.2.2.2', 'Mai Anh 11a1'); Z.name = 'Mai Anh 11a1';
    const mk = async (cap, tp) => { const x = await post(Z, "2.2.2.2", { action: "create", mode: "custom", same_file: true, capacity: cap, questions: QS, settings: { count: 2, timePerQ: tp } }); if (!x.body.room) console.log("MK", JSON.stringify(x).slice(0,200)); return rooms().find(r => r.id === x.body.room); };
    const r1 = await mk(10000, 10000); t('D21a tạo phòng custom capacity 10000 → nhận 10000 + timePerQ 10000', zr.body.ok && r1 && r1.capacity === 10000 && r1.settings.timePerQ === 10000, JSON.stringify(r1 && [r1.capacity, r1.settings]));
    const r2 = await mk(99999, 20000); t('D21b capacity 99999 → kẹp 10000; timePerQ 20000 → giữ nguyên (không giới hạn)', r2 && r2.capacity === 10000 && r2.settings.timePerQ === 20000, JSON.stringify(r2 && [r2.capacity, r2.settings]));
    const r3 = await mk(4, 1); t('D21c timePerQ 1 → kẹp 5', r3 && r3.settings.timePerQ === 5, JSON.stringify(r3 && r3.settings));
    const g21 = await get(Z, '2.2.2.2', { room: r2.id }); t('D21d server báo maxcap = 10000', g21.body.room.maxcap === 10000, '');
    // D22: phòng đông (260 người) — poll chỉ gửi Top + chính mình, kết quả chỉ lưu Top 200 nhưng ai cũng thấy hạng của mình
    const crypto = require('crypto'), pid = (room, vid) => crypto.createHash('sha256').update(room + ':' + vid).digest('hex').slice(0, 10);
    const big = await mk(10000, 30), BR = big.id, nowI = new Date().toISOString();
    for (let i = 0; i < 259; i++) tbl('duel_players').push({ id: BR + ':fv' + i, room: BR, vid: 'fv' + i, name: 'Bot' + String(i).padStart(3, '0'), total: 2, idx: i % 3, score: i % 3, streak: 0, ready: true, finished: false, left_room: false, joined_at: nowI, updated_at: nowI });
    big.status = 'playing'; big.started_at = new Date(Date.now() - 5000).toISOString();
    const sv = b => String(b.jar.split('=')[1] || '').split('_')[0];   // mã máy THẬT do server cấp
    const zpid = pid(BR, sv(Z));
    const gp = await get(Z, '2.2.2.2', { room: BR, pid: zpid });
    t('D22a phòng 260 người: poll chỉ gửi Top ~50 + người xem, kèm players_n & me_rank', gp.code === 200 && gp.body.players.length <= 60 && gp.body.players_n === 260 && gp.body.me_rank >= 1 && gp.body.players.some(x => x.pid === zpid), JSON.stringify([gp.code, gp.body.players && gp.body.players.length, gp.body.players_n, gp.body.me_rank]));
    t('D22b phòng nhỏ giữ nguyên: không có players_n', (await get(Z, '2.2.2.2', { room: r1.id })).body.players_n === undefined, '');
    tbl('duel_players').filter(x => x.room === BR).forEach((x, i) => { x.finished = true; x.idx = 2; x.score = i % 3; x.elapsed = 10 + i; x.updated_at = new Date().toISOString(); });
    await new Promise(r => setTimeout(r, 2700));   // cache danh sách người chơi của phòng đông sống 2,5s
    const lastBot = 'Bot257'; /* hạng thấp nhất → ngoài Top 200 */ const lb = tbl('duel_players').find(x => x.room === BR && x.name === lastBot);
    const gd = await get(Z, '2.2.2.2', { room: BR, pid: pid(BR, lb.vid) });
    const res = gd.body.room.result || [];
    t('D22c trận xong: result lưu Top 200 (n = 260) + hàng của chính người xem', gd.body.room.status === 'done' && res.length === 201 && res[0].n === 260 && res[200].pid === pid(BR, lb.vid), JSON.stringify([gd.body.room.status, res.length, res[0] && res[0].n]));
    const gd2 = await get(Z, '2.2.2.2', { room: BR }); t('D22d người xem không có pid: chỉ Top 200', (gd2.body.room.result || []).length === 200, '');
    { const rr = rooms().find(r => r.id === BR); t('D22e DB chỉ lưu 200 dòng kết quả (không phình)', Array.isArray(rr.result) && rr.result.length === 200, rr.status); }
    // D23: giảm tải phòng đông — giãn nhịp theo sức chứa, tìm người trên toàn phòng, phân trang không nhân đôi
    const Core = require(path.resolve(process.argv[2] || '.') + '/api/_lib/duelcore.js');
    t('D23a scaleOf theo sức chứa: 4→1, 200→1, 500→2, 2000→3, 10000→5', [4, 200, 500, 2000, 10000].map(c => Core.scaleOf({ capacity: c })).join() === '1,1,2,3,5', [4, 200, 500, 2000, 10000].map(c => Core.scaleOf({ capacity: c })).join());
    t('D23b server báo scale cho client (phòng 10000 → 5, phòng 4 → 1)', gd.body.room.scale === 5 && (await get(Z, '2.2.2.2', { room: r3.id })).body.room.scale === 1, JSON.stringify([gd.body.room.scale]));
    { const now = Date.now(), idle = { vid: 'x', name: 'N', score: 1, total: 2, idx: 1, finished: false, left_room: false, updated_at: new Date(now - 70000).toISOString() };
      t('D23c ngưỡng mất kết nối nhân theo scale: im 70s → phòng nhỏ bị coi bỏ cuộc, phòng 1000 người thì chưa', Core.ranking({ id: 'S', capacity: 4 }, [idle], now)[0].forfeit === true && Core.ranking({ id: 'L', capacity: 1000 }, [idle], now)[0].forfeit === false, 'x'); }
    const fnd = await get(Z, '2.2.2.2', { room: BR, find: 'BOT257' });
    t('D23d tìm "BOT257" (không phân biệt hoa thường) trong phòng 260 người → có hạng thật, cả người ngoài Top 200', fnd.code === 200 && Array.isArray(fnd.body.found) && fnd.body.found.length === 1 && fnd.body.found[0].name === 'Bot257' && fnd.body.found[0].rank === res[200].rank, JSON.stringify(fnd.body.found));
    t('D23e tìm quá ngắn (1 ký tự) → không trả found', (await get(Z, '2.2.2.2', { room: BR, find: 'b' })).body.found === undefined, '');
    { const rf = global.fetch; let calls = 0; global.fetch = async () => { calls++; return { ok: true, status: 200, json: async () => Array.from({ length: 1000 }, (_, i) => ({ id: 'p' + i })) }; };
      let got; try { got = await Core.sgetAll({ base: 'http://x/', H: {} }, 'duel_players?select=id'); } finally { global.fetch = rf; }
      t('D23f server bỏ qua header Range (trả lại trang đầu) → dừng, KHÔNG nhân đôi dữ liệu', got.length === 1000 && calls === 2, JSON.stringify([got.length, calls])); }
  }
  console.error = e0; console.log(out.join('\n')); process.exit(out.some(x => x.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(2); });
