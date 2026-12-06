// node tests/board_cap.test.js .                      → sức chứa tối đa mặc định 10000 (không cần cấu hình)
// DUEL_MAX_CAP=50 node tests/board_cap.test.js .       → admin hạ trần xuống 50
// DUEL_MAX_CAP=99999 node tests/board_cap.test.js .    → vẫn bị kẹp ở trần cứng 10000
const { Browser, tbl } = require('./_harness.js');
process.env.LOG_PASS = 'pw';
const FP = 'a'.repeat(32), want = Math.min(10000, Math.max(2, parseInt(process.env.DUEL_MAX_CAP, 10) || 10000));
const QS = Array.from({ length: 5 }, (_, i) => ({ id: 'q' + i, type: 'mcq', question: 'Câu ' + i, options: ['a', 'b', 'c', 'd'], answer: 0 }));
(async () => {
  const e0 = console.error; console.error = console.warn = () => {};
  const A = new Browser(FP); await A.status('1.1.1.0'); const r = await A.check('1.1.1.0', 'Huy 11a1'); A.name = 'Huy 11a1';
  const out = [];
  const t = (n, ok, info) => out.push((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '   <- ' + info));
  const body = { vid: A._vid(), fp: FP, action: 'create', mode: 'custom', same_file: true, capacity: 99999, questions: QS, settings: { count: 2, timePerQ: 8 } };
  const cr = await A.call('duel.js', 'POST', '1.1.1.0', { body });
  const rm = tbl('duel_rooms').find(x => x.id === cr.body.room);
  t('CAP1 phòng tùy chỉnh bị kẹp về sức chứa tối đa = ' + want, cr.code === 200 && rm && rm.capacity === want, JSON.stringify(cr.body).slice(0, 160) + ' cap=' + (rm && rm.capacity));
  const g = await A.call('duel.js', 'GET', '1.1.1.0', { query: { vid: A._vid(), fp: FP, room: cr.body.room } });
  t('CAP2 server báo maxcap cho client = ' + want, g.body && g.body.room && g.body.room.maxcap === want, JSON.stringify(g.body && g.body.room).slice(0, 160));
  // CAP3: xin đúng 10000 chỗ → được min(10000, trần cấu hình)
  const c3 = await A.call('duel.js', 'POST', '1.1.1.0', { body: Object.assign({}, body, { capacity: 10000 }) });
  const r3 = tbl('duel_rooms').find(x => x.id === c3.body.room);
  t('CAP3 xin 10000 chỗ → ' + Math.min(10000, want), c3.code === 200 && r3 && r3.capacity === Math.min(10000, want), 'cap=' + (r3 && r3.capacity));
  // CAP4-6: thời gian mỗi câu kẹp 5–10000
  const tp = async v => { const x = await A.call('duel.js', 'POST', '1.1.1.0', { body: Object.assign({}, body, { capacity: 4, settings: { count: 2, timePerQ: v } }) }); const r = tbl('duel_rooms').find(y => y.id === x.body.room); return r && r.settings.timePerQ; };
  const a4 = await tp(10000), a5 = await tp(20000), a6 = await tp(1);
  t('CAP4 timePerQ 10000 lưu đúng 10000', a4 === 10000, a4); t('CAP5 timePerQ 20000 kẹp 10000', a5 === 10000, a5); t('CAP6 timePerQ 1 kẹp 5', a6 === 5, a6);
  console.error = e0; console.log(out.join('\n')); process.exit(out.some(x => x.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.log('CRASH', e); process.exit(2); });
