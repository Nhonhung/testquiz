// node tests/alerts.test.js .   — cảnh báo hệ thống cho OP: API/DB lỗi liên tục · lỗi ghi kết quả · Discord không đồng bộ · đăng nhập quản trị sai · thao tác hàng loạt
const { Browser, reset, tbl } = require('./_harness.js');
process.env.LOG_PASS = 'S3cretPw!'; process.env.DUEL_SWEEP_MS = '0'; process.env.DUEL_DISCORD_MIN_MS = '0';
process.env.DISCORD_DUEL_WEBHOOK = 'https://discord.test/api/webhooks/1/tok'; process.env.DISCORD_ADMIN_WEBHOOK = 'https://discord.test/api/webhooks/9/adm'; process.env.DISCORD_ADMIN_IDS = '111';
const Core = require('../api/_lib/duelcore.js');
const FP = ['a', 'b', 'c', 'd', 'e'].map(x => x.repeat(32));
const out = []; const t = (n, ok, info) => out.push((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '   <- ' + info));
const X = { hook1: 'ok', dbFailGet: false, dbFailDone: false, admin: [], hook1calls: 0 };
const realFetch = global.fetch;
global.fetch = async (url, o = {}) => {
  const u = String(url), m = (o.method || 'GET').toUpperCase(), res = (s, b) => ({ ok: s < 300, status: s, json: async () => b, text: async () => JSON.stringify(b), headers: { get: () => null } });
  if (u.startsWith('https://discord.test')) {
    if (/webhooks\/9\//.test(u)) { X.admin.push(o.body ? JSON.parse(o.body) : null); return res(200, { id: 'A' + X.admin.length, channel_id: 'ADM' }); }
    X.hook1calls++; if (X.hook1 === 'down') throw new Error('network down');
    return res(200, { id: 'M1', channel_id: 'CH' });
  }
  if (X.dbFailGet && m === 'GET' && /duel_rooms/.test(u)) return res(500, { message: 'boom' });
  if (X.dbFailDone && m === 'PATCH' && /duel_rooms/.test(u) && /"end_reason":"finished"/.test(String(o.body))) return res(500, { message: 'boom' });
  return realFetch(url, o);
};
const duel = (br, ip, method, o) => br.call('duel.js', method, ip, o);
const post = (br, ip, body) => duel(br, ip, 'POST', { body: Object.assign({ vid: br._vid(), fp: br.fp }, body) });
const op = (method, query, body, pass) => new Browser(FP[4]).call('duel.js', method, '6.6.6.6', { query, body, headers: { 'x-log-pass': pass === undefined ? process.env.LOG_PASS : pass } });
const QS = Array.from({ length: 5 }, (_, i) => ({ id: 'q' + i, type: 'mcq', question: 'Câu ' + i, options: ['a', 'b', 'c', 'd'], answer: 0 }));
async function player(i, name) { const d = new Browser(FP[i % 5]); await d.status('1.1.1.' + i); const r = await d.check('1.1.1.' + i, name); if (!r.body.ok) throw new Error('name ' + name); d.name = name; return d; }
const rooms = () => tbl('duel_rooms'), evs = a => tbl('duel_events').filter(e => e.action === a);
const wait = ms => new Promise(r => setTimeout(r, ms));
const alerts = () => X.admin.filter(b => b && b.embeds && /🚨/.test(b.embeds[0].title));
const fresh = () => { reset(); Core.resetAlerts(); X.admin = []; X.hook1 = 'ok'; X.dbFailGet = X.dbFailDone = false; X.hook1calls = 0; process.env.DUEL_ALERT_THRESHOLD = '5'; process.env.DUEL_ALERT_COOLDOWN_MS = ''; };
(async () => {
  console.error = console.warn = () => {};
  // L1: API/DB lỗi liên tục
  fresh(); X.dbFailGet = true; const rs = [];
  for (let i = 0; i < 4; i++) rs.push((await new Browser(FP[0]).call('duel.js', 'GET', '2.2.2.2', { query: { room: 'ABC123' } })).code); await wait(20);
  t('L1a 4 lỗi DB (dưới ngưỡng 5) → trả 503 nhưng CHƯA cảnh báo', rs.every(c => c === 503) && alerts().length === 0, JSON.stringify([rs, alerts().length]));
  await new Browser(FP[0]).call('duel.js', 'GET', '2.2.2.2', { query: { room: 'ABC123' } }); await wait(30);
  t('L1b lỗi thứ 5 → đúng 1 cảnh báo tới kênh OP + ghi Event Log alert', alerts().length === 1 && /API \/ Database/.test(alerts()[0].embeds[0].title) && evs('alert').length === 1, JSON.stringify([alerts().length, evs('alert').length]));
  for (let i = 0; i < 8; i++) await new Browser(FP[0]).call('duel.js', 'GET', '2.2.2.2', { query: { room: 'ABC123' } }); await wait(30);
  t('L1c lỗi tiếp tục → KHÔNG cảnh báo lặp (cooldown)', alerts().length === 1 && evs('alert').length === 1, String(alerts().length));
  // L2: lỗi ghi kết quả
  fresh(); process.env.DUEL_ALERT_THRESHOLD = '1'; const a = await player(0, 'Huy 11a1'), b = await player(1, 'Quốc 11a1');
  const cr = await post(a, '1.1.1.0', { action: 'create', mode: 'duel', same_file: true, questions: QS, settings: { count: 4, timePerQ: 10 } }); await post(b, '1.1.1.1', { action: 'join', room: cr.body.room }); await post(a, '1.1.1.0', { action: 'start', room: cr.body.room });
  rooms()[0].started_at = new Date(Date.now() - 20000).toISOString(); X.admin = []; X.dbFailDone = true;
  await post(a, '1.1.1.0', { action: 'finish', room: cr.body.room, idx: 4, score: 4, elapsed: 20 }); const fb = await post(b, '1.1.1.1', { action: 'finish', room: cr.body.room, idx: 4, score: 3, elapsed: 25 }); await wait(30);
  t('L2 lỗi ghi kết quả trận → cảnh báo “Lỗi ghi kết quả trận” kèm mã trận; người chơi vẫn nhận phản hồi (không vỡ)', alerts().some(x => /ghi kết quả/.test(x.embeds[0].title) && JSON.stringify(x.embeds[0].fields).includes(cr.body.room)) && fb.code === 200, JSON.stringify(alerts().map(x => x.embeds[0].title)) + fb.code);
  // L3: Discord không đồng bộ liên tục
  fresh(); X.hook1 = 'down'; const p = await player(0, 'Huy 11a1'); const c3 = await post(p, '1.1.1.0', { action: 'create', mode: 'duel', same_file: true, questions: QS, settings: { count: 4 } }); await wait(700);
  for (let i = 0; i < 6; i++) await op('POST', {}, { action: 'op_sync', room: c3.body.room }); await wait(40);
  t('L3 Discord sập liên tục → 1 cảnh báo “Discord không đồng bộ”, trận vẫn bình thường', alerts().filter(x => /Discord/.test(x.embeds[0].title)).length === 1 && rooms()[0].status === 'waiting', JSON.stringify(alerts().map(x => x.embeds[0].title)));
  // L4: đăng nhập quản trị sai
  fresh(); for (let i = 0; i < 8; i++) await op('GET', { action: 'stats' }, null, 'sai' + i); await wait(30);
  t('L4 8 lần sai mật khẩu quản trị → 1 cảnh báo, không chứa mật khẩu', alerts().length === 1 && /đăng nhập quản trị sai/.test(alerts()[0].embeds[0].title) && !JSON.stringify(X.admin).includes('S3cretPw') && !/sai\d/.test(JSON.stringify(X.admin)), JSON.stringify(alerts().map(x => x.embeds[0].title)));
  // L5: thao tác hàng loạt
  fresh(); process.env.DUEL_ALERT_OPBULK = '3'; const q = await player(0, 'Huy 11a1'); let ids = [];
  for (let i = 0; i < 4; i++) { const c5 = await post(q, '1.1.1.0', { action: 'create', mode: 'duel', same_file: true, questions: QS, settings: { count: 4 } }); ids.push(c5.body.room); await op('POST', {}, { action: 'op_cancel', room: c5.body.room, reason: 'bulk' }); await wait(5); }
  await wait(30);
  t('L5 OP hủy 3 trận liên tiếp → đúng 1 cảnh báo thao tác bất thường (trận thứ 4 không báo lại)', alerts().filter(x => /hàng loạt/.test(x.embeds[0].title)).length === 1 && ids.length === 4, JSON.stringify(alerts().map(x => x.embeds[0].title)));
  delete process.env.DUEL_ALERT_OPBULK;
  // L6: hiển thị
  const st = await op('GET', { action: 'stats' }); t('L6 thống kê (Web + /qtrandau status) có danh sách cảnh báo 24h', st.code === 200 && Array.isArray(st.body.alerts) && st.body.alerts.length >= 1 && !!st.body.alerts[0].title, JSON.stringify(st.body.alerts));
  // L7: cooldown hết hạn thì cảnh báo lại được
  fresh(); process.env.DUEL_ALERT_THRESHOLD = '2'; process.env.DUEL_ALERT_COOLDOWN_MS = '1'; X.dbFailGet = true;
  for (let i = 0; i < 2; i++) await new Browser(FP[0]).call('duel.js', 'GET', '2.2.2.2', { query: { room: 'ABC123' } }); await wait(10);
  for (let i = 0; i < 2; i++) await new Browser(FP[0]).call('duel.js', 'GET', '2.2.2.2', { query: { room: 'ABC123' } }); await wait(30);
  t('L7 hết cooldown + lỗi tiếp → cảnh báo lại (không bị chặn vĩnh viễn)', alerts().length === 2, String(alerts().length));
  console.log(out.join('\n')); console.log('\n' + out.filter(x => x.startsWith('PASS')).length + ' PASS / ' + out.filter(x => x.startsWith('FAIL')).length + ' FAIL'); process.exit(out.some(x => x.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.log(out.join('\n')); console.log('CRASH', e && e.stack); process.exit(2); });
