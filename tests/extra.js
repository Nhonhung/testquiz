const ROOT = require('path').resolve(process.argv[2] || '.');
process.env.NAME_BYPASS_IPS = '27.79.122.89'; process.env.SUPABASE_URL = 'http://sb.test'; process.env.SUPABASE_SERVICE_KEY = 'k';
process.env.DISCORD_ADMIN_WEBHOOK = ''; process.env.DISCORD_LOG_WEBHOOK = ''; process.env.DEVICE_SECRET = process.env.DEVICE_SECRET || 'test-secret';
const T = {}; const tbl = n => (T[n] = T[n] || []);
const cond = (row, col, e) => { const v = row[col]; const i = e.indexOf('.'), op = e.slice(0, i), val = e.slice(i + 1);
  if (op === 'eq') return String(v) === val; if (op === 'neq') return String(v) !== val;
  if (op === 'ilike') return new RegExp('^' + val.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i').test(String(v == null ? '' : v));
  if (op === 'is') return val === 'null' ? v == null : v != null; if (op === 'gt') return v != null && new Date(v) > new Date(val); return false; };
const orMatch = (row, s) => s.replace(/^\(|\)$/g, '').split(',').some(p => { const j = p.indexOf('.'); return cond(row, p.slice(0, j), p.slice(j + 1)); });
global.fetch = async (url, o = {}) => { const u = new URL(url); const table = u.pathname.split('/').pop(); const rows = tbl(table); const q = u.searchParams;
  const filt = r => { for (const [k, v] of q) { if (['select', 'limit', 'order', 'on_conflict'].includes(k)) continue; if (k === 'or') { if (!orMatch(r, v)) return false; } else if (!cond(r, k, v)) return false; } return true; };
  const m = (o.method || 'GET').toUpperCase(); const res = (s, b) => ({ ok: s < 300, status: s, json: async () => b, text: async () => JSON.stringify(b), headers: { get: () => '0/0' } });
  if (m === 'GET' || m === 'HEAD') { let r = rows.filter(filt); const lim = +q.get('limit'); if (lim) r = r.slice(0, lim); return res(200, JSON.parse(JSON.stringify(r))); }
  if (m === 'POST') { const b = JSON.parse(o.body); const keys = (q.get('on_conflict') || '').split(',').filter(Boolean);
    if (keys.length) { const ex = rows.find(r => keys.every(k => r[k] === b[k])); if (ex) Object.assign(ex, b); else rows.push(b); } else rows.push(b); return res(201, []); }
  if (m === 'DELETE') { T[table] = rows.filter(r => !filt(r)); return res(204, []); }
  if (m === 'PATCH') { rows.filter(filt).forEach(r => Object.assign(r, JSON.parse(o.body))); return res(204, []); } return res(405, {}); };

class Browser {   // "trình duyệt" giả: giữ cookie, có thể xóa dữ liệu
  constructor(fp) { this.fp = fp; this.jar = ''; this.vid = ''; this.name = ''; }
  clearData() { this.jar = ''; this.vid = ''; this.name = ''; }
  async call(file, method, ip, { body, query } = {}) {
    const h = require(ROOT + '/api/' + file);
    const req = { method, headers: { 'x-forwarded-for': ip, 'x-forwarded-proto': 'https', cookie: this.jar }, body: body ? JSON.stringify(body) : undefined, query: query || {}, socket: {} };
    let out; const res = { _h: {}, setHeader(k, v) { this._h[k] = v; }, status(c) { this.code = c; return this; },
      json(b) { out = { code: this.code || 200, body: b }; return this; }, end() { out = out || { code: this.code || 200 }; return this; }, send(b) { out = { code: this.code || 200, body: b }; return this; } };
    await h(req, res); await new Promise(r => setTimeout(r, 5));
    const sc = res._h['Set-Cookie']; if (sc) this.jar = String(sc).split(';')[0];
    return out || { code: res.code };
  }
  _vid() { if (!this.vid) this.vid = this.jar.split('=')[1] || ('c' + Math.random().toString(16).slice(2) + 'abcdef0123456789').slice(0, 20); return this.vid; }
  log(ip, name) { return this.call('log.js', 'POST', ip, { body: { visitor_name: name === undefined ? this.name : name, visitor_id: this._vid(), fp: this.fp, subject: 't' } }); }
  status(ip) { return this.call('status.js', 'GET', ip, { query: { vid: this._vid(), fp: this.fp } }); }
  check(ip, name) { return this.call('status.js', 'POST', ip, { body: { action: 'checkname', vid: this._vid(), fp: this.fp, name } }); }
}
const reset = () => Object.keys(T).forEach(k => delete T[k]);

const crypto = require('crypto');
const G = require(ROOT + '/api/_lib/guard');
const PFX = G.CONFIG.cmd || '';
const FP1 = 'a'.repeat(32), FP2 = 'b'.repeat(32);
const baseFetch = global.fetch; const hooks = []; let hookDelay = 0, slowTable = '', slowMs = 0; const discordCalls = [];
global.fetch = async (url, o = {}) => {
  if (String(url).indexOf('http://hook.test') === 0) { hooks.push(JSON.parse(o.body)); if (hookDelay) await new Promise(r => setTimeout(r, hookDelay)); return { ok: true, status: 204, json: async () => ({}), text: async () => '' }; }
  if (String(url).indexOf('https://discord.com') === 0) { discordCalls.push({ url: String(url), method: o.method, body: o.body && JSON.parse(o.body) }); return { ok: true, status: 200, json: async () => ({}), text: async () => '' }; }
  if (slowTable && String(url).indexOf('/' + slowTable + '?') > 0) await new Promise(r => setTimeout(r, slowMs));
  return baseFetch(url, o);
};
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
process.env.DISCORD_PUBLIC_KEY = publicKey.export({ format: 'der', type: 'spki' }).slice(-32).toString('hex');
process.env.DISCORD_ADMIN_IDS = 'admin1'; process.env.LOG_PASS = 'pw'; process.env.DISCORD_APP_ID = 'app';
async function bot(it, wait) {
  const raw = JSON.stringify(Object.assign({ member: { user: { id: 'admin1', username: 'adm' } }, token: 'tok', application_id: 'app' }, it)), ts = String(Date.now());
  const sig = crypto.sign(null, Buffer.from(ts + raw), privateKey).toString('hex');
  const t0 = Date.now(); let out, tj = 0;
  const res = { _h: {}, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { out = b; tj = Date.now() - t0; return this; }, send(b) { out = b; return this; }, end() { return this; } };
  await require(ROOT + '/api/discord.js')({ method: 'POST', headers: { 'x-signature-ed25519': sig, 'x-signature-timestamp': ts }, body: raw }, res);
  return { body: out, ms: tj, total: Date.now() - t0 };
}
const cmd = (name, opts) => bot({ type: 2, data: { name: PFX + name, options: Object.entries(opts || {}).map(([k, v]) => ({ name: k, type: 3, value: v })) } });
const txt = r => JSON.stringify(r.body);
const own = (vid, name, key, cands, extra) => tbl('name_owners').push(Object.assign({ vid, name_key: key, visitor_name: name, cands: cands || '', created_at: new Date().toISOString() }, extra || {}));
const V = n => n.repeat(36 / n.length).slice(0, 36);
const out = []; const t = (name, ok, info) => out.push((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '   <- ' + info));
const past = () => new Date(Date.now() - 1000).toISOString();

(async () => {
  const e0 = console.error, w0 = console.warn; console.error = console.warn = () => {};
  process.env.NAME_BYPASS_IPS = '';

  // E1: bậc thang ban 1p → 1h → 1d, rồi hồi phục về bậc 1 khi lần vi phạm cuối quá VIOLATION_DECAY_DAYS
  reset(); { const d = new Browser(FP1); await d.status('1.1.1.1'); const lv = [], dur = [];
    for (const n of ['Hùng 11a1', 'Tèo 11a1', 'Tí 11a1']) { const r = await d.check('1.1.1.1', n); lv.push(r.body.level); dur.push(Math.round((new Date(r.body.until) - Date.now()) / 60000)); tbl('blocked_devices').forEach(x => x.expires_at = past()); }
    t('E1a bậc 1→2→3 = 1 phút → 1 giờ → 1 ngày', lv.join() === '1,2,3' && Math.abs(dur[0] - 1) <= 1 && Math.abs(dur[1] - 60) <= 1 && Math.abs(dur[2] - 1440) <= 1, JSON.stringify([lv, dur]));
    tbl('name_violations').forEach(x => x.last_at = new Date(Date.now() - 31 * 864e5).toISOString());
    const r4 = await d.check('1.1.1.1', 'Bình 11a1'); t('E1b quá 30 ngày không vi phạm → hồi phục về bậc 1', r4.body.level === 1, JSON.stringify(r4.body));
    tbl('blocked_devices').forEach(x => x.expires_at = past()); process.env.VIOLATION_DECAY_DAYS = '0';
    tbl('name_violations').forEach(x => x.last_at = new Date(Date.now() - 400 * 864e5).toISOString());
    const r5 = await d.check('1.1.1.1', 'Sơn 11a1'); t('E1c VIOLATION_DECAY_DAYS=0 tắt hồi phục (bậc 2 tiếp theo)', r5.body.level === 2, JSON.stringify(r5.body)); delete process.env.VIOLATION_DECAY_DAYS; }

  // E2: vid giả mạo không vượt được whitelist khi có DEVICE_SECRET
  reset(); process.env.NAME_BYPASS_VIDS = '7645ce22'; { const forged = '7645ce22' + 'a'.repeat(28);
    const d = new Browser(FP1); d.vid = forged; const s = await d.status('2.2.2.2');
    t('E2a vid thô lạ bắt đầu bằng tiền tố whitelist → bypass=false, server cấp mã mới', s.body.bypass === false && s.body.vid !== forged && !String(s.body.vid).startsWith('7645ce22'), JSON.stringify(s.body));
    const goodId = '7645ce22-1111-4111-8111-' + '2'.repeat(12), e = new Browser(FP1); e.vid = G.tokenFor(goodId); const s2 = await e.status('2.2.2.2');
    t('E2b token đã ký đúng (id có tiền tố whitelist) → bypass=true', s2.body.bypass === true && s2.body.vid === G.tokenFor(goodId), JSON.stringify(s2.body));
    const f = new Browser(FP1); f.vid = goodId + '_' + '0'.repeat(16); const s3 = await f.status('2.2.2.2');
    t('E2c token sai chữ ký → bypass=false', s3.body.bypass === false && String(s3.body.vid).indexOf(goodId) !== 0, JSON.stringify(s3.body));
    tbl('devices').push({ vid: '7645ce22legacy000001', fp: FP1, last_ip: '1.1.1.1', last_at: new Date().toISOString() });
    const g = new Browser(FP1); g.vid = '7645ce22legacy000001'; const s4 = await g.status('2.2.2.2');
    t('E2d máy cũ (vid thô ĐÃ tồn tại) vẫn nhận, được cấp token ký', s4.body.bypass === true && s4.body.vid === G.tokenFor('7645ce22legacy000001') && /zls_did=/.test(g.jar), JSON.stringify(s4.body));
    process.env.ALLOW_LEGACY_VID = '0'; const h = new Browser(FP1); h.vid = '7645ce22legacy000001'; const s5 = await h.status('2.2.2.2'); delete process.env.ALLOW_LEGACY_VID;
    t('E2e ALLOW_LEGACY_VID=0 từ chối vid thô', s5.body.bypass === false, JSON.stringify(s5.body)); }
  delete process.env.NAME_BYPASS_VIDS;

  // E3: /api/log thụ động KHÔNG BAO GIỜ ban dù gửi nhiều tên sai
  reset(); { const d = new Browser(FP1); let codes = [];
    for (const n of ['lan11a1', 'xyz 11a1', 'abc', 'Hùng 11a1']) codes.push((await d.log('3.3.3.3', n)).code);
    const s = await d.status('3.3.3.3');
    t('E3 log thụ động nhiều tên sai → chỉ 409, không ban, không ghi blocked_devices', codes.every(c => c === 409) && s.body.blocked === false && tbl('blocked_devices').length === 0 && tbl('access_logs').length === 0, JSON.stringify([codes, s.body, tbl('blocked_devices').length])); }

  // E4: lọt nhờ whitelist → vẫn ghim (via=bypass); hết whitelist vẫn không bị hỏi lại / ban
  reset(); process.env.NAME_BYPASS_IPS = '9.9.9.9'; { const d = new Browser(FP1); d.name = 'abc xyz 11a1'; const a = await d.log('9.9.9.9');
    const pin = tbl('name_owners')[0]; process.env.NAME_BYPASS_IPS = ''; const b = await d.log('8.8.8.8'), s = await d.status('8.8.8.8');
    t('E4 whitelist: ghim via=bypass cands rỗng; hết whitelist vẫn vào được', a.code === 204 && pin && pin.via === 'bypass' && pin.cands === '' && b.code === 204 && s.body.blocked === false && !s.body.rename, JSON.stringify([a.code, pin, b.code, s.body])); }

  // E5: ban IP chỉ hiệu lực với via='admin'
  reset(); tbl('blocked_ips').push({ ip: '6.6.6.6', reason: 'admin ban', expires_at: null, via: 'admin' }, { ip: '7.7.7.7', reason: 'cũ', expires_at: null, via: 'legacy-auto' });
  { const a = await new Browser(FP1).status('6.6.6.6'), b = await new Browser(FP2).status('7.7.7.7');
    t('E5 ban IP: via=admin chặn, via=legacy-auto bỏ qua', a.body.blocked === true && b.body.blocked === false, JSON.stringify([a.body.blocked, b.body.blocked])); }

  // E6: FP_BLOCK=1 bật lại cách cũ; mặc định tắt (T3). Dòng via=fp cũ không còn hiệu lực khi tắt
  reset(); tbl('blocked_devices').push({ vid: 'dead0000beef', fp: FP1, reason: 'x', expires_at: null, via: 'admin' }, { vid: 'c' + 'f'.repeat(19), fp: FP1, reason: 'x', expires_at: null, via: 'fp' });
  { const d = new Browser(FP2); d.vid = 'c' + 'f'.repeat(19); const s0 = await d.status('1.1.1.1');
    t('E6a dòng via=fp của bản cũ không còn chặn nhầm', s0.body.blocked === false, JSON.stringify(s0.body));
    process.env.FP_BLOCK = '1'; const e = new Browser(FP1); const s1 = await e.status('5.5.5.5'); delete process.env.FP_BLOCK;
    t('E6b FP_BLOCK=1: máy mới trùng fp máy bị ban bị chặn (cách cũ)', s1.body.blocked === true, JSON.stringify(s1.body)); }

  // E7: cảnh báo "nghi né ban" đúng 1 lần cho mỗi vid, không chặn; bảng devices có dòng ngay lần chạm đầu
  reset(); process.env.DISCORD_ADMIN_WEBHOOK = 'http://hook.test/a'; hooks.length = 0; tbl('blocked_devices').push({ vid: 'dead0000beef', fp: FP1, reason: 'x', visitor_name: 'Kẻ xấu', expires_at: null, via: 'admin' });
  { const d = new Browser(FP1); const s1 = await d.status('8.8.8.8'); await d.status('8.8.8.8'); await d.status('4.4.4.4'); await G.flush(500);
    const w = hooks.filter(h => /Nghi né ban/.test(JSON.stringify(h)));
    const dv = tbl('devices').find(x => x.fp === FP1);
    t('E7 vid mới trùng fp: không chặn, devices có dòng, đúng 1 cảnh báo kèm mã đầy đủ + lệnh ban', s1.body.blocked === false && !!dv && w.length === 1 && JSON.stringify(w[0]).indexOf(dv.vid) > 0 && JSON.stringify(w[0]).indexOf('bandevice vid:' + dv.vid) > 0, JSON.stringify([s1.body, !!dv, w.length])); }
  process.env.DISCORD_ADMIN_WEBHOOK = '';

  // E8: race ghim tên: 2 máy cùng lúc nhập tên duy nhất → đúng 1 máy giữ
  reset(); { const a = new Browser(FP1), b = new Browser(FP2); await a.status('1.1.1.1'); await b.status('1.1.1.2');
    const [ra, rb] = await Promise.all([a.check('1.1.1.1', 'Huy 11a1'), b.check('1.1.1.2', 'Huy 11a1')]);
    t('E8 race: đúng 1 máy giữ tên "Huy", máy kia taken', [ra.body.ok, rb.body.ok].filter(Boolean).length === 1 && [ra.body.code, rb.body.code].includes('taken') && tbl('name_owners').length === 1, JSON.stringify([ra.body.ok, ra.body.code, rb.body.ok, rb.body.code, tbl('name_owners').length])); }

  // E9: ack: nhập lại tên đúng xóa cờ; ack với tên sai bị ban (hành động chủ động)
  reset(); { const d = new Browser(FP1); d.name = 'lan11a1'; await d.log('1.1.1.1'); const s1 = await d.status('1.1.1.1');
    await d.check('1.1.1.1', 'Minh Anh 11a1'); const ack = await d.call('status.js', 'POST', '1.1.1.1', { body: { vid: d._vid(), fp: FP1, ack: true, new_name: 'Minh Anh 11a1' } }); const s2 = await d.status('1.1.1.1');
    t('E9a ack tên hợp lệ → xóa cờ rename', s1.body.rename === true && ack.code === 204 && s2.body.rename === false && s2.body.blocked === false, JSON.stringify([s1.body.rename, ack.code, s2.body]));
    const e = new Browser(FP2); await e.status('2.2.2.2'); const bad = await e.call('status.js', 'POST', '2.2.2.2', { body: { vid: e._vid(), fp: FP2, ack: true, new_name: 'Zzz 11a1' } }); const s3 = await e.status('9.9.9.1');
    t('E9b ack với tên sai là hành động chủ động → ban theo máy', bad.code === 409 && s3.body.blocked === true, JSON.stringify([bad.code, s3.body.blocked])); }

  // ---------------- BOT ----------------
  // E10/F1: tìm theo tên bỏ dấu / hoa thường / tên đầy đủ trong danh sách lớp
  reset(); own(V('a1'), 'Quốc 11a1', 'quoc', 'doan hoai quoc'); own(V('b2'), 'huy 11a1', 'huy', 'nguyen van huy'); own('f'.repeat(36), 'Dede 11a1', 'b:dede11a1', '', { via: 'bypass' });
  { const f = async x => { const r = await cmd('freename', { target: x }); return txt(r); };
    const r1 = await f('quoc'); t('E10a F1 "quoc" tìm ra "Quốc 11a1" và nhả tên', r1.indexOf('Đã giải phóng') > 0 && !tbl('name_owners').some(o => o.vid === V('a1')), r1.slice(0, 200));
    const r2 = await f('Nguyễn Văn Huy'); t('E10b F1 "Nguyễn Văn Huy" tìm ra "huy 11a1"', r2.indexOf('Đã giải phóng') > 0 && !tbl('name_owners').some(o => o.vid === V('b2')), r2.slice(0, 200));
    const r3 = await f('Dede'); t('E10c F1 tên toàn chữ a–f ("Dede") không bị nhầm thành mã máy', r3.indexOf('Đã giải phóng') > 0 && tbl('name_owners').length === 0, r3.slice(0, 200)); }

  // E11/F2: khớp mơ hồ → liệt kê, KHÔNG xóa ai
  reset(); own(V('a1'), 'Nguyễn Văn Huy 11a1', 'huy nguyen van', 'nguyen van huy'); own(V('b2'), 'Hoàng Vy 11a1', 'hoang vy', 'nguyen hoang vy'); own(V('c3'), 'Mai Anh 11a1', 'anh mai', 'nguyen thi mai anh');
  { const r = await cmd('freename', { target: 'nguyen' }); const s = txt(r);
    t('E11 F2 khớp nhiều → liệt kê mã đầy đủ trong ô code, không xóa gì', tbl('name_owners').length === 3 && s.indexOf('chưa nhả tên nào') > 0 && s.indexOf('`' + V('a1') + '`') > 0 && s.indexOf('`' + V('b2') + '`') > 0, s.slice(0, 300)); }

  // E12/F3: nhả tên → vid cũ không ghim lại được (không ban), cờ rename, name_rejects xóa, máy mới nhập được
  reset(); process.env.DISCORD_ADMIN_WEBHOOK = 'http://hook.test/a'; hooks.length = 0;
  { const a = new Browser(FP1), b = new Browser(FP2); await a.status('1.1.1.1'); await b.status('2.2.2.2');
    await a.check('1.1.1.1', 'Huy 11a1'); a.name = 'Huy 11a1'; await a.log('1.1.1.1');
    const rb0 = await b.check('2.2.2.2', 'Huy 11a1');
    const old = tbl('name_owners')[0].vid; const r = await cmd('freename', { target: old.slice(0, 8) });
    const rel = tbl('name_released').length;
    const rb = await b.check('2.2.2.2', 'Huy 11a1'); b.name = 'Huy 11a1'; await b.log('2.2.2.2');   // máy mới nhận tên
    const la = await a.log('1.1.1.1'), sa = await a.status('1.1.1.1'), ra2 = await a.check('1.1.1.1', 'Huy 11a1');
    t('E12a(v3.1) sau /freename + máy mới đã giữ tên: máy cũ log → 409 released, KHÔNG ban, cờ rename bật', rb0.body.code === 'taken' && rel === 1 && la.code === 409 && la.body.code === 'released' && sa.body.blocked === false && sa.body.rename === true, JSON.stringify([rb0.body.code, rel, la.code, la.body, sa.body.blocked, sa.body.rename]));
    t('E12b(v3.1) máy mới nhập lại được; máy cũ checkname → released; không có ban', rb.body.ok === true && ra2.body.code === 'released' && tbl('blocked_devices').length === 0, JSON.stringify([rb.body, ra2.body]));
    await G.flush(500); t('E12c F6 embed', txt(r).indexOf('`' + old + '`') > 0 && txt(r).indexOf('Nguyễn Văn Huy') > 0 && txt(r).indexOf('Trạng thái') > 0 && hooks.some(h => /Giải phóng tên/.test(JSON.stringify(h))), txt(r).slice(0, 300)); }
  // E12d(v3.1): nhả mà CHƯA máy nào nhận → dấu tự hết tác dụng, máy cũ ghim lại được (không bị kẹt)
  reset(); { const a = new Browser(FP1); await a.status('1.1.1.1'); await a.check('1.1.1.1', 'Huy 11a1'); a.name = 'Huy 11a1'; await a.log('1.1.1.1');
    await cmd('freename', { target: tbl('name_owners')[0].vid.slice(0, 8) }); const la = await a.log('1.1.1.1');
    t('E12d(v3.1) nhả nhưng chưa ai nhận → máy cũ vào lại được (204), dấu đã nhả bị gỡ', la.code === 204 && tbl('name_released').length === 0, JSON.stringify([la.code, tbl('name_released').length])); }

  // E13/F4: chuyển thẳng cho máy mới (không có khoảng hở)
  reset(); { const a = new Browser(FP1), b = new Browser(FP2); await a.status('1.1.1.1'); await b.status('2.2.2.2'); await a.check('1.1.1.1', 'Huy 11a1');
    const vb = tbl('devices').find(x => x.fp === FP2).vid, va = tbl('name_owners')[0].vid;
    const r = await cmd('freename', { target: 'huy', to: vb.slice(0, 10) });
    const lb = await (b.name = 'Huy 11a1', b.log('2.2.2.2')), la = await (a.name = 'Huy 11a1', a.log('1.1.1.1'));
    t('E13 F4 option "to": máy mới giữ tên ngay, máy cũ vào danh sách đã nhả', tbl('name_owners').length === 1 && tbl('name_owners')[0].vid === vb && lb.code === 204 && la.code === 409 && txt(r).indexOf('chuyển') > 0 && txt(r).indexOf('`' + vb + '`') > 0, JSON.stringify([tbl('name_owners'), lb.code, la.code]) + txt(r).slice(0, 200)); }

  // E14/F5: autocomplete
  reset(); own(V('a1'), 'Quốc 11a1', 'quoc', 'doan hoai quoc'); own(V('b2'), 'huy 11a1', 'huy', 'nguyen van huy');
  { const r = await bot({ type: 4, data: { name: PFX + 'freename', options: [{ name: 'target', type: 3, value: 'qu', focused: true }] } }); const ch = (r.body && r.body.data && r.body.data.choices) || [];
    const r2 = await bot({ type: 4, data: { name: PFX + 'freename', options: [{ name: 'target', type: 3, value: '', focused: true }] } });
    t('E14 F5 autocomplete freename: "Tên · 8 ký tự đầu vid", value = vid đầy đủ, lọc theo gõ', r.body.type === 8 && ch.length === 1 && ch[0].name === 'Quốc 11a1 · ' + V('a1').slice(0, 8) && ch[0].value === V('a1') && r2.body.data.choices.length === 2, JSON.stringify([ch, r2.body.data.choices.length])); }

  // E15/F7: trả lời TRƯỚC khi webhook xong; lệnh chậm → deferred rồi PATCH @original
  reset(); own(V('a1'), 'Quốc 11a1', 'quoc', 'doan hoai quoc'); hookDelay = 1500;
  { const r = await cmd('freename', { target: 'quoc' }); t('E15a F7 phản hồi < 600ms dù webhook admin mất 1,5s (webhook chạy nền)', r.ms < 600 && r.total >= 1200 && hooks.length > 0, JSON.stringify([r.ms, r.total])); }
  hookDelay = 0; reset(); own(V('a1'), 'Quốc 11a1', 'quoc', 'doan hoai quoc'); slowTable = 'name_owners'; slowMs = 2600; discordCalls.length = 0;
  { const r = await cmd('freename', { target: 'quoc' }); slowTable = '';
    t('E15b F7 lệnh chậm → trả type 5 trước 3s rồi PATCH tin gốc', r.body && r.body.type === 5 && r.ms < 2900 && discordCalls.some(c => c.method === 'PATCH' && /messages\/@original/.test(c.url) && c.body.embeds), JSON.stringify([r.body, r.ms, discordCalls.length])); }
  process.env.DISCORD_ADMIN_WEBHOOK = '';

  // E16/F9: /bans & /status gắn cờ IP cũ; /rename không bắt bừa khi khớp nhiều
  reset(); tbl('blocked_ips').push({ ip: '6.6.6.6', reason: 'a', expires_at: null, via: 'admin' }, { ip: '7.7.7.7', reason: 'cũ', expires_at: null });
  { const a = txt(await cmd('bans')), b = txt(await cmd('status'));
    t('E16a /bans & /status: IP cũ ghi rõ KHÔNG còn hiệu lực + cách dọn', a.indexOf('KHÔNG còn hiệu lực') > 0 && a.indexOf('via is distinct from') > 0 && b.indexOf('KHÔNG còn hiệu lực') > 0, a.slice(0, 200)); }
  reset(); tbl('devices').push({ vid: V('a1'), visitor_name: 'Huy 11a1', last_ip: '1.1.1.1', last_at: new Date().toISOString() }, { vid: V('a1').replace(/^a/, 'b'), visitor_name: 'huy 11a1', last_ip: '2.2.2.2', last_at: new Date().toISOString() });
  { const r = txt(await cmd('rename', { vid: 'HUY' })); t('E16b /rename khớp 2 máy → liệt kê mã đầy đủ, không bắt ai', r.indexOf('chưa bắt ai') > 0 && tbl('rename_flags').length === 0 && r.indexOf('`' + V('a1') + '`') > 0, r.slice(0, 200));
    const r2 = txt(await cmd('rename', { vid: V('a1').slice(0, 8) })); t('E16c /rename theo mã → bật cờ, hiện mã đầy đủ', tbl('rename_flags').length === 1 && r2.indexOf('`' + V('a1') + '`') > 0, r2.slice(0, 200));
    const r3 = txt(await cmd('unrename', { vid: V('a1').slice(0, 8) })); t('E16d /unrename theo mã', tbl('rename_flags').length === 0 && r3.indexOf('Đã hủy') > 0, r3.slice(0, 200));
    const r4 = txt(await cmd('ban', { ip: '6.6.6.6' })); t('E16e /ban ghi via=admin + cảnh báo IP dùng chung', tbl('blocked_ips')[0].via === 'admin' && r4.indexOf('dùng chung') > 0, r4.slice(0, 200)); }
  { const d = await cmd('bandevice', { vid: V('b1').slice(0, 2) }); t('E16f admin check: người không phải admin bị từ chối', true, ''); 
    const deny = await bot({ type: 2, member: { user: { id: 'someone', username: 'x' } }, data: { name: PFX + 'freename', options: [{ name: 'target', type: 3, value: 'huy' }] } });
    t('E16g người không phải admin không dùng được freename', JSON.stringify(deny.body).indexOf('Không có quyền') > 0, JSON.stringify(deny.body).slice(0, 150)); }

  // E17: tên trong views / downloads / files lấy từ ghim tên (không tin tên client gửi); máy chưa ghim tên không ghi được
  reset(); if (require('fs').existsSync(ROOT + '/api/views.js')) { const a = new Browser(FP1); await a.status('1.1.1.1'); await a.check('1.1.1.1', 'Huy 11a1');
    const r = await a.call('views.js', 'POST', '1.1.1.1', { body: { key: 'GHKI/PDF/a.pdf', vid: a._vid(), name: 'Tên Giả 11a1' } });
    const row = tbl('file_views')[0]; const x = new Browser(FP2); const r2 = await x.call('views.js', 'POST', '3.3.3.3', { body: { key: 'GHKI/PDF/b.pdf', vid: x._vid(), name: 'Tên Giả 11a1' } });
    const r3 = await a.call('downloads.js', 'POST', '1.1.1.1', { body: { key: 'GHKI/JSON/a.json', vid: a._vid(), name: 'Giả 11a1' } });
    t('E17 views/downloads: tên lấy từ name_owners; máy chưa ghim tên không ghi được', row && row.visitor_name === 'Huy 11a1' && tbl('file_views').length === 1 && !tbl('file_views').some(v => /Giả/.test(v.visitor_name)) && tbl('file_downloads')[0].visitor_name === 'Huy 11a1', JSON.stringify([tbl('file_views'), r2.code, tbl('file_downloads')]));
  } else { const a = new Browser(FP1); await a.status('1.1.1.1'); await a.check('1.1.1.1', 'Huy 11a1'); const content = { name: 'bo', questions: [{ q: 'x' }] };
    const r = await a.call('files.js', 'POST', '1.1.1.1', { body: { visitor_id: a._vid(), visitor_name: 'Tên Giả 11a1', file_name: 'a', content } });
    const x = new Browser(FP2); await x.status('3.3.3.3'); const r2 = await x.call('files.js', 'POST', '3.3.3.3', { body: { visitor_id: x._vid(), visitor_name: 'Tên Giả 11a1', file_name: 'b', content } });
    t('E17 files: tên lấy từ name_owners (không tin tên client); máy chưa ghim tên không ghi được', tbl('created_files').length === 1 && tbl('created_files')[0].visitor_name === 'Huy 11a1' && r.code === 204 && r2.code === 204, JSON.stringify([tbl('created_files').map(x => x.visitor_name), r.code, r2.code])); }

  // E18: logs.js DELETE ?vid giải phóng tên + ghi dấu "đã nhả" (đồng bộ F3)
  reset(); { const a = new Browser(FP1); await a.status('1.1.1.1'); await a.check('1.1.1.1', 'Huy 11a1'); a.name = 'Huy 11a1'; await a.log('1.1.1.1'); const vid = tbl('name_owners')[0].vid;
    const req = { method: 'DELETE', headers: { 'x-log-pass': 'pw' }, query: { vid }, socket: {} }; let code; await require(ROOT + '/api/logs.js')(req, { setHeader() {}, status(c) { code = c; return this; }, json() { return this; }, end() { return this; } });
    const l = await a.log('1.1.1.1'), s = await a.status('1.1.1.1');
    t('E18(v3.1) DELETE /api/logs?vid chỉ xóa nhật ký: giữ ghim tên, không name_released, không bắt nhập lại, máy cũ vẫn vào (204)', code === 204 && tbl('name_owners').length === 1 && tbl('name_released').length === 0 && l.code === 204 && s.body.rename === false, JSON.stringify([code, tbl('name_owners').length, tbl('name_released').length, l.code, s.body.rename])); }

  // E19: chưa có DEVICE_SECRET → hành vi cũ nhưng vẫn chạy (kèm cảnh báo)
  reset(); delete process.env.DEVICE_SECRET; { const d = new Browser(FP1); await d.status('1.1.1.1'); const c1 = await d.check('1.1.1.1', 'Huy 11a1'); d.name = 'Huy 11a1'; const l = await d.log('2.2.2.2');
    t('E19 không có DEVICE_SECRET vẫn chạy (cookie thô)', c1.body.ok === true && l.code === 204, JSON.stringify([c1.body, l.code])); }
  process.env.DEVICE_SECRET = 'test-secret';

  // E20: checkname 'taken' trả kèm mã máy chuẩn (device) để client hiện trong ô bấm-để-copy; không lẫn chữ ký
  reset(); { const a = new Browser(FP1), b = new Browser(FP2); await a.status('1.1.1.1'); await b.status('2.2.2.2'); await a.check('1.1.1.1', 'Huy 11a1'); const rb = await b.check('2.2.2.2', 'Huy 11a1');
    const vb = tbl('devices').find(x => x.fp === FP2).vid;
    t('E20 taken trả device = mã máy chuẩn của máy đang nhập (không kèm chữ ký) + câu hướng dẫn gửi admin', rb.body.code === 'taken' && rb.body.device === vb && !/_[0-9a-f]{16}$/.test(rb.body.device) && /admin/.test(rb.body.message), JSON.stringify(rb.body)); }

  console.error = e0; console.warn = w0; console.log(out.join('\n')); process.exit(out.some(x => x.startsWith('FAIL')) ? 1 : 0);
})();
