// node tests/announce_cmd.test.js .   — lệnh /qthongbao (tạo · ds · dung · xoa) qua đường Discord thật (chữ ký Ed25519), dùng chung lõi với Web
const crypto = require('crypto');
const { Browser, reset, tbl } = require('./_harness.js');
const kp = crypto.generateKeyPairSync('ed25519'); process.env.DISCORD_PUBLIC_KEY = kp.publicKey.export({ type: 'spki', format: 'der' }).slice(-32).toString('hex');
process.env.DISCORD_ADMIN_IDS = '111'; process.env.LOG_PASS = 'pw'; process.env.DUEL_SWEEP_MS = '0'; process.env.DISCORD_ADMIN_WEBHOOK = ''; process.env.DISCORD_DUEL_WEBHOOK = '';
const out = []; const t = (n, ok, i) => out.push((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '   <- ' + i));
const MISSING = { on: false }; const realFetch = global.fetch;
let AID = 0;   // giả lập cột identity + Prefer: return=representation của PostgREST (harness chung không có)
global.fetch = async (url, o = {}) => {
  if ((o.method || 'GET') === 'POST' && /\/announcements/.test(String(url)) && !MISSING.on) { const row = Object.assign(JSON.parse(o.body), { id: ++AID, created_at: new Date().toISOString() }); await realFetch(url, Object.assign({}, o, { body: JSON.stringify(row) })); return { ok: true, status: 201, json: async () => [row], text: async () => '', headers: { get: () => null } }; }
  if (MISSING.on && /announcements/.test(String(url))) return { ok: false, status: 404, json: async () => ({}), text: async () => '{"code":"PGRST205","message":"schema cache"}', headers: { get: () => null } }; return realFetch(url, o); };
const handler = require('../api/discord.js');
async function send(body, uid = '111') {
  body.member = { user: { id: uid, username: 'op' + uid } }; const raw = JSON.stringify(body), ts = String(Math.floor(Date.now() / 1000)), sig = crypto.sign(null, Buffer.from(ts + raw), kp.privateKey).toString('hex');
  let o; const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { o = { code: this.code || 200, body: b }; return this; }, end() { o = o || { code: this.code }; return this; }, send(b) { o = { code: this.code || 200, body: b }; return this; } };
  await handler({ method: 'POST', headers: { 'x-signature-ed25519': sig, 'x-signature-timestamp': ts }, body: raw }, res); return o;
}
const typeOf = v => typeof v === 'number' ? 4 : typeof v === 'boolean' ? 5 : 3;
const cmd = (sub, opts, uid) => send({ type: 2, application_id: 'APP', token: 'tok', data: { name: 'qthongbao', options: [{ type: 1, name: sub, options: Object.entries(opts || {}).map(([name, value]) => ({ name, value, type: typeOf(value) })) }] } }, uid);
const text = r => JSON.stringify(r.body && r.body.data || r.body); const anns = () => tbl('announcements'); const evs = a => tbl('duel_events').filter(e => e.action === a);
const FP = ['a', 'b'].map(x => x.repeat(32));
(async () => {
  console.error = console.warn = () => {}; const wait = ms => new Promise(r => setTimeout(r, ms)); reset();
  const d0 = await cmd('tao', { tieude: 'Bảo trì', noidung: 'Web bảo trì 5 phút' }, '999'); await wait(20);
  t('N1 người thường KHÔNG tạo được thông báo (bị chặn, ghi discord_denied)', /Không có quyền/.test(text(d0)) && anns().length === 0 && evs('discord_denied').length === 1, text(d0).slice(0, 120));
  const dd = await cmd('ds', {}, '999'), dx = await cmd('xoa', { id: 1 }, '999'); t('N2 người thường cũng không xem / xóa được', /Không có quyền/.test(text(dd)) && /Không có quyền/.test(text(dx)), '');
  const c1 = await cmd('tao', { tieude: 'Bảo trì', noidung: 'Web bảo trì 5 phút', kieu: 'warn', giay: 8, hethan_phut: 60, lap: 'session', icon: '🛠️', amthanh: false }); await wait(20);
  const a = anns()[0]; t('N3 OP tạo thông báo → lưu đúng trường (kiểu, 8s, hết hạn, lặp, icon, tắt âm)', /Đã phát thông báo/.test(text(c1)) && a && a.title === 'Bảo trì' && a.style === 'warn' && a.duration_ms === 8000 && a.repeat_mode === 'session' && a.icon === '🛠️' && a.sound === false && a.active === true && !!a.expires_at, JSON.stringify(a));
  t('N4 ghi Event Log announce_create (nguồn discord, actor = Discord ID đã ký)', evs('announce_create').length === 1 && evs('announce_create')[0].source === 'discord' && evs('announce_create')[0].actor_id === '111', JSON.stringify(evs('announce_create')[0]));
  const web = new Browser(FP[0]); const st = await web.status('3.3.3.3');
  t('N5 người dùng web nhận thông báo qua /api/status như tạo từ tab Web', st.body.ann && st.body.ann.length === 1 && st.body.ann[0].title === 'Bảo trì' && st.body.ann[0].style === 'warn' && !('active' in st.body.ann[0]), JSON.stringify(st.body.ann));
  const bad = await cmd('tao', {}); t('N6 tạo thiếu cả tiêu đề lẫn nội dung → báo lỗi, không tạo', /Cần tiêu đề hoặc nội dung/.test(text(bad)) && anns().length === 1, text(bad).slice(0, 100));
  const lg = await cmd('tao', { noidung: 'x'.repeat(900), tieude: 'T'.repeat(200), giay: 9999, mau: 'đỏ-không-hợp-lệ' }); const b = anns()[1];
  t('N7 dữ liệu được làm sạch: cắt độ dài, kẹp thời gian ≤120s, bỏ màu sai', b && b.body.length === 400 && b.title.length === 80 && b.duration_ms === 120000 && b.color === '', JSON.stringify([b && b.body.length, b && b.title.length, b && b.duration_ms, b && b.color]));
  const ds = await cmd('ds', {}); t('N8 /qthongbao ds liệt kê #id, trạng thái đang phát', /#1/.test(text(ds)) && /đang phát/.test(text(ds)) && /Bảo trì/.test(text(ds)), text(ds).slice(0, 200));
  const sp = await cmd('dung', { id: a.id }); await wait(20); const st2 = await new Browser(FP[1]).status('3.3.3.4');
  t('N9 dừng thông báo → active=false, web không còn nhận (cache 3s đã được xóa), ghi announce_stop', /Đã dừng/.test(text(sp)) && anns()[0].active === false && !(st2.body.ann || []).some(x => x.id === a.id) && evs('announce_stop').length === 1, JSON.stringify(st2.body.ann));
  const sp2 = await cmd('dung', { id: a.id }); t('N10 dừng lần 2 → idempotent, không ghi log trùng', /đã dừng trước đó/.test(text(sp2)) && evs('announce_stop').length === 1, text(sp2).slice(0, 100));
  const dl = await cmd('ds', { chi_dang_phat: true }); t('N11 ds chỉ đang phát → không còn thông báo đã dừng', !/Bảo trì/.test(text(dl)), text(dl).slice(0, 150));
  const xo = await cmd('xoa', { id: a.id }); await wait(20); t('N12 xóa thông báo → mất khỏi bảng, ghi announce_delete', /Đã xóa/.test(text(xo)) && !anns().some(x => x.id === a.id) && evs('announce_delete').length === 1, text(xo).slice(0, 100));
  const nf = await cmd('xoa', { id: 424242 }); t('N13 id không tồn tại → báo gọn, không crash', /Không tìm thấy/.test(text(nf)), text(nf).slice(0, 100));
  const ac = await send({ type: 4, data: { name: 'qthongbao', options: [{ type: 1, name: 'dung', options: [{ name: 'id', value: '', focused: true, type: 4 }] }] } }); t('N14 autocomplete id gợi ý thông báo cho OP', Array.isArray(ac.body.data.choices) && ac.body.data.choices.length >= 1 && /^#/.test(ac.body.data.choices[0].name), JSON.stringify(ac.body).slice(0, 120));
  const ac2 = await send({ type: 4, data: { name: 'qthongbao', options: [{ type: 1, name: 'dung', options: [{ name: 'id', value: '', focused: true, type: 4 }] }] } }, '999'); t('N15 autocomplete không lộ dữ liệu cho người thường', ac2.body.data.choices.length === 0, JSON.stringify(ac2.body).slice(0, 100));
  MISSING.on = true; const mm = await cmd('tao', { tieude: 'x' }); MISSING.on = false; t('N16 chưa chạy supabase_announcements.sql → báo hướng dẫn rõ ràng', /supabase_announcements\.sql/.test(text(mm)), text(mm).slice(0, 150));
  const un = await cmd('abc'); t('N17 module lạ → báo lỗi, không crash', /không tồn tại/.test(text(un)), text(un).slice(0, 100));
  const em = anns().concat(tbl('duel_events')); t('N18 không ghi token/secret vào log', !/token|secret/i.test(JSON.stringify(tbl('duel_events').map(e => e.meta))), '');
  console.log(out.join('\n')); console.log('\n' + out.filter(x => x.startsWith('PASS')).length + ' PASS / ' + out.filter(x => x.startsWith('FAIL')).length + ' FAIL'); process.exit(out.some(x => x.startsWith('FAIL')) ? 1 : 0);
})().catch(e => { console.log(out.join('\n')); console.log('CRASH', e && e.stack); process.exit(2); });
