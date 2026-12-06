const ROOT = require('path').resolve(process.argv[2] || '.');
process.env.NAME_BYPASS_IPS = '27.79.122.89'; process.env.SUPABASE_URL = 'http://sb.test'; process.env.SUPABASE_SERVICE_KEY = 'k';
process.env.DISCORD_ADMIN_WEBHOOK = ''; process.env.DISCORD_LOG_WEBHOOK = ''; process.env.DEVICE_SECRET = process.env.DEVICE_SECRET || 'test-secret';
const T = {}; const tbl = n => (T[n] = T[n] || []);
const cond = (row, col, e) => { const v = row[col]; const i = e.indexOf('.'), op = e.slice(0, i), val = e.slice(i + 1);
  if (op === 'eq') return String(v) === val; if (op === 'neq') return String(v) !== val;
  if (op === 'ilike') return new RegExp('^' + val.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i').test(String(v == null ? '' : v));
  if (op === 'is') return val === 'null' ? v == null : v != null; if (op === 'gt') return v != null && new Date(v) > new Date(val); if (op === 'gte') return v != null && new Date(v) >= new Date(val); if (op === 'lt') return v != null && new Date(v) < new Date(val);
  if (op === 'in') return val.replace(/^\(|\)$/g, '').split(',').map(decodeURIComponent).indexOf(String(v)) >= 0; return false; };
const orMatch = (row, s) => s.replace(/^\(|\)$/g, '').split(',').some(p => { const j = p.indexOf('.'); return cond(row, p.slice(0, j), p.slice(j + 1)); });
global.fetch = async (url, o = {}) => { const u = new URL(url); const table = u.pathname.split('/').pop(); const rows = tbl(table); const q = u.searchParams;
  const filt = r => { for (const [k, v] of q) { if (['select', 'limit', 'order', 'on_conflict', 'offset'].includes(k)) continue; if (k === 'or') { if (!orMatch(r, v)) return false; } else if (!cond(r, k, v)) return false; } return true; };
  const m = (o.method || 'GET').toUpperCase(); const res = (s, b) => ({ ok: s < 300, status: s, json: async () => b, text: async () => JSON.stringify(b), headers: { get: () => '0/0' } });
  global.RPC_CALLS = global.RPC_CALLS || 0;
  if (table === 'zls_stats') { global.RPC_CALLS++; if (!global.RPC_ON) return res(404, { message: 'PGRST202' }); const b = JSON.parse(o.body), al = tbl('access_logs').filter(r => !b.p_since || new Date(r.created_at) >= new Date(b.p_since)); const sc = {}; al.forEach(r => { sc[r.subject || '—'] = (sc[r.subject || '—'] || 0) + 1; }); return res(200, { total: al.length, people: new Set(al.map(r => r.visitor_id).filter(Boolean)).size, top: Object.entries(sc).sort((x, y) => y[1] - x[1]).map(e => ({ subject: e[0], n: e[1] })) }); }
  if (m === 'HEAD') { const n = rows.filter(filt).length; const rr = res(200, []); rr.headers = { get: () => '0-0/' + n }; return rr; }
  if (m === 'GET') { let r = rows.filter(filt); const off = +q.get('offset') || 0; if (off) r = r.slice(off); const lim = +q.get('limit'); if (lim) r = r.slice(0, lim); return res(200, JSON.parse(JSON.stringify(r))); }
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
  const FP3 = 'c'.repeat(32), FP4 = 'd'.repeat(32), FP5 = 'e'.repeat(32);
  const ago = ms => new Date(Date.now() - ms).toISOString();
  const raw = b => String(b.jar.split('=')[1] || b._vid()).split('_')[0];   // mã máy chuẩn của server (cookie, bỏ chữ ký)
  const fresh = async (fp, ip) => { const b = new Browser(fp); await b.status(ip || '1.1.1.1'); return b; };
  const ctx = () => G.makeCtx({ headers: {} });
  const lastPatch = () => { const c = discordCalls.filter(x => /messages\/@original$/.test(x.url) && x.method === 'PATCH'); return c[c.length - 1]; };

  /* ================= N — DANH SÁCH LỚP: Anh · Bảo (đuôi ngày) ================= */
  t('N1a danh sách lớp: không còn Nguyễn Việt Anh, đúng 3 người tên Anh, 44 người',
    !G.NAME_LIST.some(x => /Việt Anh/.test(typeof x === 'string' ? x : x.full)) && G.ROSTER.filter(r => r.toks[r.toks.length - 1] === 'anh').length === 3 && G.ROSTER.length === 44, G.ROSTER.length);
  t('N1b "Việt Anh 11a1" / "Nguyễn Việt Anh 11a1" → sai danh sách', ['Việt Anh 11a1', 'Nguyễn Việt Anh 11a1'].every(n => { const a = G.analyzeName(n); return !a.ok && a.code === 'notinlist'; }));
  reset(); { const rs = []; for (const [fp, n] of [[FP1, 'Lê Hữu Minh Anh 11a1'], [FP2, 'mai anh nguyen thi 11A1'], [FP3, 'Nịnh Hoàng Anh11a1']]) { const b = await fresh(fp); rs.push((await b.check('1.1.1.1', n)).body.ok); }
    const b4 = await fresh(FP4); const r4 = await b4.check('1.1.1.1', 'Lê Hữu Minh Anh 11a1'), r5 = await b4.check('1.1.1.1', 'Anh 11a1');
    t('N1c 3 người Anh gõ họ tên đầy đủ đều vào được; máy thứ 4 gõ lại tên đã có → taken; chỉ gõ "Anh" → hiện bảng chọn (không ban)', rs.join() === 'true,true,true' && r4.body.code === 'taken' && r5.body.code === 'choose' && !tbl('blocked_devices').length, JSON.stringify([rs, r4.body.code, r5.body.code])); }
  reset(); { const b = await fresh(FP1), b2 = await fresh(FP2, '2.2.2.2'); const r = await b.check('1.1.1.1', 'anh 11a1'), r2 = await b2.check('2.2.2.2', 'Linh 11a1'), r3 = await b2.check('2.2.2.2', 'Bảo 11a1');
    t('C1 gõ tên trùng nhiều người → code "choose" kèm ĐÚNG danh sách họ tên đầy đủ (Anh=3, Linh=2, Bảo=2 kèm ngày/tháng); không ban, không ghim, không name_rejects',
      r.body.code === 'choose' && (r.body.options || []).map(o => o.label).join('|') === 'Lê Hữu Minh Anh|Nguyễn Thị Mai Anh|Nịnh Hoàng Anh' && (r2.body.options || []).length === 2 && (r3.body.options || []).map(o => o.label).join('|') === 'Phạm Văn Bảo · 21/6|Phạm Văn Bảo · 1/9' && !tbl('blocked_devices').length && !tbl('name_owners').length && !tbl('name_rejects').length, JSON.stringify([r.body, r3.body]).slice(0, 400));
    const pick = r3.body.options[1].name, rp = await b2.check('2.2.2.2', pick);
    t('C2 bấm một lựa chọn (tên gửi lại = "Phạm Văn Bảo 1/9 11a1") → được nhận và ghim đúng người', rp.body.ok === true && tbl('name_owners').length === 1 && tbl('name_owners')[0].cands === 'pham van bao #1/9', JSON.stringify([rp.body, tbl('name_owners')]));
    const lg = new Browser(FP3); lg.name = 'Anh 11a1'; const pl = await lg.log('3.3.3.3');
    t('C3 ghi log thụ động với tên "Anh 11a1" cũ → 409 choose kèm options, không ban', pl.code === 409 && pl.body.code === 'choose' && (pl.body.options || []).length === 3 && !tbl('blocked_devices').length, JSON.stringify(pl.body)); }
  { const bad = G.ROSTER.filter(r => { const a = G.analyzeName(r.full + (r.tag ? ' ' + r.tag : '') + ' 11a1'); return !(a.ok && a.cands.length === 1 && a.cands[0] === r.id); }).map(r => r.full);
    t('C4 MỌI người trong lớp (44) gõ họ tên đầy đủ (+ đuôi nếu có) đều trỏ đúng 1 người, không cần chọn', !bad.length, bad.join()); }
  { const dup = G.ROSTER.filter(r => G.ROSTER.filter(x => x.id === r.id).length > 1); t('C5 id người trong lớp không trùng nhau (2 Phạm Văn Bảo có id khác nhau)', !dup.length && G.ROSTER_BY_ID.has('pham van bao #21/6') && G.ROSTER_BY_ID.has('pham van bao #1/9')); }

  const OKS = [['Bảo 21/6 11a1', 'bao #21/6'], ['bao 21-6 11a1', 'bao #21/6'], ['Bao 21/06 11a1', 'bao #21/6'], ['BẢO 21.6 11A1', 'bao #21/6'], ['bao 1/9 11a1', 'bao #1/9'], ['Bảo 01/09 11a1', 'bao #1/9'], ['bao21/611a1', 'bao #21/6'], ['bao1/911a1', 'bao #1/9'], ['1/9 bao 11a1', 'bao #1/9'], ['Bảo 11a1 21/6', 'bao #21/6'], ['bao 21 / 6 11 a1', 'bao #21/6'], ['Phạm Văn Bảo 21/6 11a1', 'bao pham van #21/6']];
  { const bad = OKS.filter(([n, k]) => { const a = G.analyzeName(n); return !(a.ok && a.key === k); }).map(x => x[0]);
    t('N2a các cách gõ đuôi ngày hợp lệ (dấu / - . , số 0 đầu, dính liền, đảo thứ tự) đều nhận đúng người', !bad.length, bad.join(' | ')); }
  { const BAD = [['Bảo 19 11a1', 'digits'], ['Bảo 5/5 11a1', 'notinlist'], ['Bảo 31/12 11a1', 'notinlist'], ['Anh 21/6 11a1', 'notinlist'], ['Huy 1/9 11a1', 'notinlist'], ['Bảo 21/6 1/9 11a1', 'baddate'], ['Bảo 11a1 21', 'digits'], ['Bảo 21/6', 'noclass'], ['Bảo 32/13 11a1', 'digits'], ['Phạm Văn Bảo 5/5 11a1', 'notinlist']];
    const bad = BAD.filter(([n, c]) => { const a = G.analyzeName(n); return a.ok || a.code !== c; }).map(x => x[0] + '→' + JSON.stringify(G.analyzeName(x[0])));
    t('N2b đuôi sai / thừa / không thuộc người nào / "19" ≠ 1/9 → sai danh sách (đúng mã lỗi)', !bad.length, bad.join(' | ')); }
  { const a = G.analyzeName('Bảo 11a1'), b = G.analyzeName('bao11a1');
    t('N2c "Bảo 11a1" (thiếu đuôi) → needtag + hướng dẫn đúng câu chốt', a.code === 'needtag' && b.code === 'needtag' && a.message === 'Có 2 bạn tên Bảo, hãy thêm ngày: Bảo 21/6 11a1 hoặc Bảo 1/9 11a1', JSON.stringify(a)); }
  t('N2d "Phạm Văn Bảo 11a1" (2 bạn trùng hẳn họ tên) → needtag kèm 2 lựa chọn', (a => a.code === 'needtag' && a.options.length === 2)(G.analyzeName('Phạm Văn Bảo 11a1')));
  t('N2e người KHÔNG có đuôi không nhận đuôi ngày; "Huy 11a1" vẫn như cũ', G.analyzeName('Huy 11a1').ok && G.analyzeName('Huy 11a1').key === 'huy' && G.analyzeName('Nguyễn Văn Huy 11a1').key === 'huy nguyen van');
  t('N2f (lỗi cũ đã sửa) "Nguyễn Trọng Nguyên 11a1" gõ họ tên đầy đủ: trước đây bị coi là "lặp từ" → ban; nay hợp lệ', (a => a.ok && a.cands.join() === 'nguyen trong nguyen')(G.analyzeName('Nguyễn Trọng Nguyên 11a1')) && G.analyzeName('Huy Huy 11a1').code === 'dupword');
  t('N2g "Thuc"/"Nguyen" đứng một mình vẫn bị chặn như cũ (không có tên cuối) — Nguyen là TÊN của Nguyễn Trọng Nguyên nên vẫn hợp lệ, "Thi 11a1" không', !G.analyzeName('Thuc 11a1').ok && !G.analyzeName('Thi 11a1').ok && !G.analyzeName('Van 11a1').ok);

  reset(); { const a = await fresh(FP1), b = await fresh(FP2), c3 = await fresh(FP3), d = await fresh(FP4);
    const ra = await a.check('1.1.1.1', 'Bảo 21/6 11a1'), rb = await b.check('1.1.1.1', 'bao 21-6 11a1'), rc = await c3.check('1.1.1.1', 'Bảo 1/9 11a1'), rd = await d.check('1.1.1.1', 'Bao 01/09 11a1');
    t('N3 hai máy cùng Bảo 21/6 → máy thứ 2 taken; Bảo 21/6 + Bảo 1/9 ở 2 máy khác nhau → đều vào được; máy thứ 2 của 1/9 → taken',
      ra.body.ok === true && rb.body.code === 'taken' && rc.body.ok === true && rd.body.code === 'taken' && tbl('name_owners').length === 2 && tbl('blocked_devices').length === 0, JSON.stringify([ra.body.ok, rb.body.code, rc.body.ok, rd.body.code]));
    t('N3b ghim lưu khóa có đuôi + id người đúng', tbl('name_owners').some(o => o.name_key === 'bao #21/6' && o.cands === 'pham van bao #21/6') && tbl('name_owners').some(o => o.name_key === 'bao #1/9' && o.cands === 'pham van bao #1/9')); }

  reset(); { const a = await fresh(FP1), p = await fresh(FP2);
    const r = await a.check('1.1.1.1', 'Bảo 11a1'); a.name = 'Bảo 11a1'; const pl = await p.log('2.2.2.2', 'Bảo 11a1');
    t('N4 gõ "Bảo 11a1" thiếu đuôi: từ chối + hướng dẫn, KHÔNG ban, KHÔNG name_rejects, KHÔNG name_violations (cả checkname lẫn ghi log thụ động)',
      r.body.ok === false && r.body.code === 'needtag' && /Bảo 21\/6 11a1 hoặc Bảo 1\/9 11a1/.test(r.body.message) && pl.code === 409 && pl.body.code === 'needtag' && !tbl('blocked_devices').length && !tbl('name_rejects').length && !tbl('name_violations').length && !tbl('name_owners').length, JSON.stringify([r.body, pl.code, pl.body]));
    const r2 = await a.check('1.1.1.1', 'Bảo 21/6 11a1'), r3 = await a.check('1.1.1.1', 'Bảo 11a1');
    t('N4b sau khi gõ thiếu đuôi vẫn nhập lại đúng được (không bị "repeat")', r2.body.ok === true && r3.body.code === 'pinned' || r2.body.ok === true, JSON.stringify([r2.body, r3.body])); }
  reset(); { const r = await (await fresh(FP1)).check('1.1.1.1', 'Bảo 5/5 11a1'); const r2 = await (await fresh(FP2)).check('1.1.1.1', 'Anh 21/6 11a1');
    t('N4c đuôi ngày không thuộc ai (Bảo 5/5, Anh 21/6) → vẫn là sai danh sách → auto-ban như luật cũ', r.body.code === 'invalid' && r2.body.code === 'invalid' && tbl('blocked_devices').length === 2, JSON.stringify([r.body.code, r2.body.code])); }
  reset(); own(V('a1'), 'Bảo 11a1', 'bao', 'pham van bao');
  { const v = await G.judgeName(ctx(), { vid: V('a1'), fp: '', ip: '1.1.1.1', name: 'Bảo 11a1' }, { ban: false });
    t('N5 ghim "Bảo 11a1" CŨ (chưa có đuôi) không bị thu hồi ngầm — vẫn vào được cho tới khi admin quyết (migrate-roster)', v.ok === true && v.legacy === true && tbl('name_owners').length === 1, JSON.stringify(v)); }

  reset(); own(V('a1'), 'Bảo 21/6 11a1', 'bao #21/6', 'pham van bao #21/6'); own(V('b2'), 'Bảo 1/9 11a1', 'bao #1/9', 'pham van bao #1/9');
  { const r = await cmd('freename', { target: 'Bảo 21/06' }); await G.flush(300);
    t('N6 /freename target:"Bảo 21/06" nhả ĐÚNG người có đuôi 21/6 (chuẩn hóa số 0), không đụng Bảo 1/9', tbl('name_owners').length === 1 && tbl('name_owners')[0].vid === V('b2') && txt(r).indexOf('Phạm Văn Bảo') > 0, txt(r).slice(0, 250)); }

  reset(); own(V('a1'), 'Bảo 21/6 11a1', 'bao #21/6', 'pham van bao #21/6'); own(V('b2'), 'Bảo 1/9 11a1', 'bao #1/9', 'pham van bao #1/9');
  { const r = await cmd('freename', { target: 'Bảo' }); t('N6c "Bảo" khớp 2 máy → "chưa nhả tên nào", hiện đủ 2 người kèm đuôi', tbl('name_owners').length === 2 && /chưa nhả tên nào/.test(txt(r)) && /21\/6/.test(txt(r)) && /1\/9/.test(txt(r)), txt(r).slice(0, 300)); }

  /* ================= H — LỖI "tên không ai dùng mà báo đã có người dùng" ================= */
  // H1: ghim mồ côi (không có thiết bị, không có log)
  reset(); own(V('a1'), 'Huy 11a1', 'huy', 'nguyen van huy');
  { const nb = await fresh(FP2, '2.2.2.2'); const r = await nb.check('2.2.2.2', 'Huy 11a1');
    const rt = await cmd('ten', {}); const st = txt(rt);
    t('H1a [TÁI HIỆN] ghim mồ côi (không devices, không log) vẫn chặn chủ thật: "taken"', r.body.code === 'taken', JSON.stringify(r.body));
    t('H1b /ten THẤY ghim mồ côi và gắn cờ "không có thiết bị" + "không có log"', st.indexOf('không có thiết bị') > 0 && st.indexOf('không có log') > 0 && st.indexOf(V('a1')) > 0, st.slice(0, 400));
    const rf = await cmd('freename', { target: 'Huy' }); await G.flush(300);
    const r2 = await nb.check('2.2.2.2', 'Huy 11a1');
    t('H1c /freename theo TÊN nhả được cả ghim mồ côi → chủ thật vào được', tbl('name_owners').every(o => o.vid !== V('a1')) && r2.body.ok === true, JSON.stringify([txt(rf).slice(0, 120), r2.body])); }
  // H1d: xóa log (/xoa, DELETE /api/logs) để lại ghim — theo thiết kế v3.1 (xóa log ≠ nhả tên)
  reset(); { const a = await fresh(FP1); await a.check('1.1.1.1', 'Quốc 11a1'); a.name = 'Quốc 11a1'; await a.log('1.1.1.1');
    await cmd('xoa', { confirm: 'yes' }); delete T.access_logs; /* mock không hiểu id=not.is.null: mô phỏng xóa sạch log */ const nb = await fresh(FP2, '2.2.2.2'); const r = await nb.check('2.2.2.2', 'Quốc 11a1');
    const rt = txt(await cmd('ten', { ten: 'Quốc' }));
    t('H1d [TÁI HIỆN] xóa toàn bộ log vẫn để lại ghim → người khác gõ Quốc bị "taken" dù log trống; /ten ghi rõ "không có log"', r.body.code === 'taken' && tbl('access_logs').length === 0 && rt.indexOf('không có log') > 0, JSON.stringify([r.body.code, rt.slice(0, 200)])); }
  // H1e: máy MỚI chỉ ghi log thụ động (chưa gọi status) → admin dán mã máy mới vào /freename
  reset(); own(V('a1'), 'Quốc 11a1', 'quoc', 'doan hoai quoc');
  { const nb = new Browser(FP2); nb.name = 'Quốc 11a1'; const pl = await nb.log('2.2.2.2');
    const nid = raw(nb); const rf = await cmd('freename', { target: nid }); await G.flush(300);
    t('H1e máy mới bị "taken" khi ghi log thụ động (chưa từng gọi status): admin dán mã máy mới vào /freename → bot vẫn tìm ra máy đang giữ và chuyển tên',
      pl.code === 409 && pl.body.code === 'taken' && tbl('name_owners').length === 1 && tbl('name_owners')[0].vid === nid, JSON.stringify([pl.code, txt(rf).slice(0, 250), tbl('name_owners').map(o => o.vid)])); }
  // H2: "ghim chung" (gõ "Anh") chiếm hết chỗ của cả nhóm
  reset(); { const bs = []; const AN = 'le huu minh anh;nguyen thi mai anh;ninh hoang anh'; for (const fp of [FP1, FP2, FP3]) { const b = await fresh(fp); own(raw(b), 'Anh 11a1', 'anh', AN); bs.push(b); }   // ghim chung CŨ (trước khi có bảng chọn)
    const real = await fresh(FP4, '4.4.4.4'); const r = await real.check('4.4.4.4', 'Lê Hữu Minh Anh 11a1');
    const rt = txt(await cmd('ten', {})), rf = txt(await cmd('freename', { target: 'Lê Hữu Minh Anh' }));
    t('H2a [TÁI HIỆN] 3 máy gõ "Anh 11a1" chiếm cả 3 chỗ → người thật gõ họ tên đầy đủ "Lê Hữu Minh Anh" bị "taken" dù không máy nào giữ riêng tên đó', r.body.code === 'taken' && tbl('name_owners').length === 3, JSON.stringify(r.body));
    t('H2b /ten chỉ ra người bị "hết chỗ" + máy ghim chung đang chiếm; /freename khớp 3 máy → liệt kê, không nhả bừa', rt.indexOf('hết chỗ') > 0 || rt.indexOf('KHÔNG có máy nào giữ riêng') > 0, rt.slice(0, 500));
    t('H2c /freename theo tên đầy đủ khớp 3 ghim chung → liệt kê (không xóa)', /chưa nhả tên nào/.test(rf) && tbl('name_owners').length === 3, rf.slice(0, 200));
    await cmd('freename', { target: raw(bs[0]) }); await G.flush(300);
    const r2 = await real.check('4.4.4.4', 'Lê Hữu Minh Anh 11a1');
    t('H2d nhả 1 ghim chung (theo mã máy) → người thật vào được', r2.body.ok === true, JSON.stringify(r2.body)); }
  // H3: giành tên trước
  reset(); { const s = await fresh(FP1); await s.check('1.1.1.1', 'Quốc 11a1'); const real = await fresh(FP2, '2.2.2.2'); const r = await real.check('2.2.2.2', 'Quốc 11a1');
    const rf = await cmd('freename', { target: raw(real) }); await G.flush(300); const r2 = await real.check('2.2.2.2', 'Quốc 11a1');
    t('H3 giành tên: chủ thật taken → admin dán mã máy chủ thật vào /freename → chuyển tên, chủ thật vào được, máy giành tên hết giữ', r.body.code === 'taken' && r2.body.ok === true && tbl('name_owners').length === 1 && tbl('name_owners')[0].vid === raw(real), JSON.stringify([r.body.code, r2.body, txt(rf).slice(0, 160)])); }
  // H4: dấu sót
  reset(); own(V('a1'), 'Huy 11a1', 'huy', 'nguyen van huy');
  { const real = await fresh(FP2, '2.2.2.2'); const rid = raw(real);
    const r = await real.check('2.2.2.2', 'Nguyễn Văn Huy 11a1');   // taken → name_rejects (khóa KHÁC khóa của ghim)
    const rej0 = tbl('name_rejects').map(x => x.name_key);
    await cmd('freename', { target: V('a1').slice(0, 8) }); await G.flush(300);
    const r2 = await real.check('2.2.2.2', 'Nguyễn Văn Huy 11a1');
    t('H4a [KIỂM TRA] dấu sót name_rejects (khóa khác) KHÔNG chặn chủ thật sau khi nhả (giả thuyết SAI); name_rejects theo cùng người đã được dọn', r.body.code === 'taken' && rej0.length === 1 && rej0[0] !== 'huy' && r2.body.ok === true && !tbl('name_rejects').length, JSON.stringify([rej0, r2.body, tbl('name_rejects')]));
    t('H4b không còn name_released / rename_flags chặn chủ thật (chỉ máy cũ bị hỏi lại tên)', !tbl('name_released').some(x => x.vid === rid) && !tbl('rename_flags').some(x => x.visitor_id === rid)); }
  // H5: đua ghim
  reset(); { const a = await fresh(FP1), b = await fresh(FP2, '2.2.2.2'); const [ra, rb] = await Promise.all([a.check('1.1.1.1', 'Huy 11a1'), b.check('2.2.2.2', 'Huy 11a1')]);
    t('H5 [KIỂM TRA] 2 máy cùng gõ 1 tên cùng lúc → đúng 1 máy giữ tên, không máy nào "thua nhầm" cả hai (giả thuyết lostRace SAI trong mô phỏng 1 tiến trình)', [ra.body.ok, rb.body.ok].filter(Boolean).length === 1 && tbl('name_owners').length === 1, JSON.stringify([ra.body.code, rb.body.code, tbl('name_owners').length])); }
  // H6: tự lành (mặc định TẮT)
  reset(); own(V('a1'), 'Huy 11a1', 'huy', 'nguyen van huy', { created_at: ago(10 * 864e5) });
  { const nb = await fresh(FP2, '2.2.2.2'); const r = await nb.check('2.2.2.2', 'Huy 11a1');
    t('H6a PIN_AUTOHEAL_DAYS mặc định TẮT: ghim mồ côi cũ 10 ngày vẫn chiếm chỗ', r.body.code === 'taken' && tbl('name_owners').length === 1, JSON.stringify(r.body)); }
  reset(); process.env.PIN_AUTOHEAL_DAYS = '7'; own(V('a1'), 'Huy 11a1', 'huy', 'nguyen van huy', { created_at: ago(10 * 864e5) });
  { const nb = await fresh(FP2, '2.2.2.2'); const r = await nb.check('2.2.2.2', 'Huy 11a1'); await G.flush(300);
    t('H6b bật PIN_AUTOHEAL_DAYS=7: ghim mồ côi > 7 ngày (không log, không hoạt động) bị dọn → chủ thật vào được + báo admin', r.body.ok === true && tbl('name_owners').length === 1 && tbl('name_owners')[0].vid === raw(nb), JSON.stringify(r.body)); }
  for (const [nm, extra, add] of [['H6c ghim còn MỚI (3 ngày)', { created_at: ago(3 * 864e5) }, null], ['H6d ghim do admin', { created_at: ago(10 * 864e5), via: 'admin' }, null], ['H6e ghim có log', { created_at: ago(10 * 864e5) }, () => tbl('access_logs').push({ id: 1, visitor_id: V('a1'), visitor_name: 'Huy 11a1', subject: 's', created_at: ago(9 * 864e5) })], ['H6f máy còn hoạt động 1 ngày trước', { created_at: ago(10 * 864e5) }, () => tbl('devices').push({ vid: V('a1'), last_at: ago(864e5) })]]) {
    reset(); own(V('a1'), 'Huy 11a1', 'huy', 'nguyen van huy', extra); if (add) add();
    const nb = await fresh(FP2, '2.2.2.2'); const r = await nb.check('2.2.2.2', 'Huy 11a1');
    t(nm + ' → KHÔNG bị dọn (vẫn taken)', r.body.code === 'taken' && tbl('name_owners').some(o => o.vid === V('a1')), JSON.stringify(r.body)); }
  delete process.env.PIN_AUTOHEAL_DAYS;

  /* ================= M — script migrate-roster ================= */
  reset(); own(V('a1'), 'Anh 11a1', 'anh', 'le huu minh anh;nguyen thi mai anh;nguyen viet anh;ninh hoang anh');
  own(V('b2'), 'Bảo 11a1', 'bao', 'pham van bao'); own(V('c3'), 'Nguyễn Việt Anh 11a1', 'anh nguyen viet', 'nguyen viet anh');
  own(V('d4'), 'Nguyễn Văn Huy 11a1', 'huy nguyen van', 'nguyen van huy'); own(V('e5'), 'Tên lạ', 'b:tenla', '', { via: 'bypass' });
  { const logs = []; const cl = console.log; console.log = (...a) => logs.push(a.join(' '));
    const runMig = async (apply) => { const sv = process.argv.slice(); if (apply) process.argv.push('--apply'); delete require.cache[require.resolve(ROOT + '/scripts/migrate-roster.js')]; require(ROOT + '/scripts/migrate-roster.js'); await new Promise(r => setTimeout(r, 150)); process.argv = sv; };
    await runMig(false); const dry = logs.join('\n'); const before = JSON.stringify(tbl('name_owners')); logs.length = 0;
    console.log = cl;
    t('M1 xem thử: phân loại đúng (1 tự sửa được "Anh", 2 mơ hồ: Bảo cũ + người đã xóa), KHÔNG ghi gì', /tự sửa được: 1/.test(dry) && /mơ hồ: 2/.test(dry) && /Bảo.*CŨ|ghim "Bảo" CŨ/.test(dry) && /đã bị XÓA khỏi danh sách/.test(dry) && JSON.stringify(tbl('name_owners')) === before, dry.slice(0, 600));
    console.log = (...a) => logs.push(a.join(' ')); await runMig(true); console.log = cl;
    const fixed = tbl('name_owners').find(o => o.vid === V('a1'));
    t('M2 --apply: ghim "Anh" được cập nhật còn 3 người; 2 ca mơ hồ + whitelist để nguyên (không xóa ghim nào)', fixed.cands.split(';').length === 3 && fixed.cands.indexOf('nguyen viet anh') < 0 && tbl('name_owners').length === 5 && tbl('name_owners').find(o => o.vid === V('b2')).cands === 'pham van bao', JSON.stringify(fixed)); }

  /* ================= S — THỐNG KÊ theo khoảng ================= */
  reset(); global.RPC_ON = false;
  { const seed = (n, days, mk) => { const base = tbl('access_logs').length; for (let i = 0; i < n; i++) tbl('access_logs').push({ id: base + i + 1, visitor_id: mk.v(i), subject: mk.s(i), created_at: ago(Math.floor(Math.random() * days * 864e5) + 1000) }); };
    seed(10, 6, { v: i => 'u' + (i % 4), s: i => i < 6 ? 'Toán' : 'Lý' });          // trong 7 ngày: 4 người, Toán 6 · Lý 4
    tbl('access_logs').push({ id: 99, visitor_id: 'old1', subject: 'Hóa', created_at: ago(20 * 864e5) }, { id: 100, visitor_id: 'old2', subject: 'Hóa', created_at: ago(400 * 864e5) });
    const r = await cmd('thongke', {}); const s = txt(r);
    t('S1 mặc định (1w) trả lời TRỰC TIẾP như cũ: giữ nhãn "7 ngày", 4 người, Toán 6 · Lý 4, tổng 12, không có Hóa', r.body.type === 4 && /Người dùng khác nhau \(7 ngày\)","value":"4"/.test(s) && /Toán: \*\*6\*\*/.test(s) && /Lý: \*\*4\*\*/.test(s) && !/Hóa/.test(s) && /Tổng lượt","value":"12"/.test(s) && /7 ngày qua","value":"10"/.test(s), s.slice(0, 500));
    const r1 = await cmd('thongke', { khoang: '1w' }); t('S1b khoang=1w giống hệt mặc định', JSON.stringify(r1.body.data.embeds[0].fields) === JSON.stringify(r.body.data.embeds[0].fields));
    discordCalls.length = 0; const rm = await cmd('thongke', { khoang: '1m' }); const pm = lastPatch(); const sm = JSON.stringify(pm && pm.body);
    t('S2 1m: trả "đang xử lý" (type 5) rồi SỬA tin gốc; có Hóa (20 ngày), 5+... người, nhãn "30 ngày qua"/"1 tháng"', rm.body.type === 5 && !!pm && /30 ngày qua","value":"11"/.test(sm) && /\(1 tháng\)","value":"5"/.test(sm) && /Hóa: \*\*1\*\*/.test(sm), sm.slice(0, 500));
    discordCalls.length = 0; await cmd('thongke', { khoang: 'all' }); const sa = JSON.stringify((lastPatch() || {}).body);
    t('S3 all: gồm cả dòng 400 ngày trước (6 người, Hóa 2), không có ô "x ngày qua" thừa', /\(tất cả\)","value":"6"/.test(sa) && /Hóa: \*\*2\*\*/.test(sa) && !/Toàn bộ thời gian","value"/.test(sa), sa.slice(0, 500));
    discordCalls.length = 0; await cmd('thongke', { khoang: '1y' }); const sy = JSON.stringify((lastPatch() || {}).body);
    t('S4 1y: loại dòng 400 ngày (5 người), vẫn có Hóa 1', /\(1 năm\)","value":"5"/.test(sy) && /Hóa: \*\*1\*\*/.test(sy), sy.slice(0, 400)); }
  // dữ liệu LỚN > 1000 dòng
  reset(); { const N = 2500; for (let i = 0; i < N; i++) tbl('access_logs').push({ id: i + 1, visitor_id: 'v' + (i % 137), subject: i % 5 === 0 ? 'Toán' : 'S' + (i % 7), created_at: ago(Math.floor(Math.random() * 25 * 864e5) + 1000) });
    const exactPeople = 137, exactToan = Math.ceil(N / 5);
    for (const rpc of [false, true]) { global.RPC_ON = rpc; discordCalls.length = 0; await cmd('thongke', { khoang: '1m' }); const s = JSON.stringify((lastPatch() || {}).body);
      t('S5' + (rpc ? 'b' : 'a') + ' 1m với ' + N + ' dòng (> 1000) ' + (rpc ? 'bằng RPC zls_stats' : 'bằng phân trang (chưa chạy SQL)') + ': đếm ĐÚNG ' + exactPeople + ' người, Toán ' + exactToan + ' (code cũ cắt ở 1000 dòng)',
        new RegExp('\\(1 tháng\\)","value":"' + exactPeople + '"').test(s) && new RegExp('Toán: \\*\\*' + exactToan + '\\*\\*').test(s) && s.indexOf('≥') < 0 && s.indexOf(rpc ? 'đếm bằng SQL' : 'phân trang') > 0, s.slice(0, 500)); } }
  reset(); { const N = 12500; for (let i = 0; i < N; i++) tbl('access_logs').push({ id: i + 1, visitor_id: 'v' + (i % 300), subject: 'S' + (i % 3), created_at: ago(Math.floor(Math.random() * 300 * 864e5) + 1000) });
    global.RPC_ON = false; discordCalls.length = 0; await cmd('thongke', { khoang: 'all' }); const s = JSON.stringify((lastPatch() || {}).body);
    t('S6a all với 12.500 dòng, CHƯA chạy SQL: đếm phân trang có trần 10.000 dòng → đánh dấu "≥" + nhắc chạy supabase_stats.sql (không báo sai im lặng)', s.indexOf('≥') > 0 && s.indexOf('supabase_stats.sql') > 0, s.slice(0, 500));
    global.RPC_ON = true; discordCalls.length = 0; await cmd('thongke', { khoang: 'all' }); const s2 = JSON.stringify((lastPatch() || {}).body);
    t('S6b all với 12.500 dòng + RPC: đếm đủ 300 người, không "≥"', /\(tất cả\)","value":"300"/.test(s2) && s2.indexOf('≥') < 0, s2.slice(0, 400)); }
  { const h = txt(await cmd('help', {})); t('S7 /help có nhắc khoang (1w·1m·1y·all), online, ten', /1m/.test(h) && /1y/.test(h) && new RegExp(PFX + 'online').test(h) && new RegExp(PFX + 'ten').test(h), h.slice(0, 200)); }
  global.RPC_ON = false;
  { const n = await bot({ type: 2, data: { name: PFX + 'thongke', options: [{ name: 'khoang', type: 3, value: '1m' }] }, member: { user: { id: 'stranger', username: 'x' } } }); t('S8 người không phải admin không xem được thống kê', /Không có quyền/.test(JSON.stringify(n.body)), JSON.stringify(n.body).slice(0, 100)); }

  /* ================= O — /online ================= */
  reset(); { const sj = n => (PFX ? 'Quizgame · ' : '') + n;
    tbl('devices').push({ vid: V('a1'), visitor_name: 'An 11a1', last_ip: '1.1.1.1', last_at: ago(10e3) }, { vid: V('b2'), visitor_name: 'Bình 11a1', last_ip: '1.1.1.2', last_at: ago(5 * 60e3) },
      { vid: V('c3'), visitor_name: 'Cường 11a1', last_ip: '1.1.1.3', last_at: ago(3e3) }, { vid: V('d4'), visitor_name: '', last_ip: '1.1.1.4', last_at: ago(2e3) }, { vid: V('e5'), visitor_name: 'Em 11a1', last_ip: '9.9.9.9', last_at: ago(2e3) });
    tbl('blocked_devices').push({ vid: V('c3'), expires_at: null, via: 'admin' }); tbl('blocked_ips').push({ ip: '9.9.9.9', expires_at: null, via: 'admin' });
    tbl('access_logs').push({ id: 1, visitor_id: V('a1'), subject: sj('Toán'), created_at: ago(60e3) }, { id: 2, visitor_id: V('a1'), subject: sj('Lý'), created_at: ago(5 * 60e3) });
    const r = await cmd('online', {}); const s = txt(r);
    t('O1 máy poll 10 giây trước = online; 5 phút trước = offline; máy bị ban (thiết bị / IP admin) = không tính → đúng 2 người (An + 1 máy chưa tên)', /Đang online: 2 người/.test(s) && s.indexOf('An 11a1') > 0 && s.indexOf('Bình') < 0 && s.indexOf('Cường') < 0 && s.indexOf('Em 11a1') < 0, s.slice(0, 500));
    t('O1b hiện màn đang mở (log mới nhất của máy) + số máy chưa tên + máy bị ban không tính', /Toán/.test(s) && !/Lý/.test(s) && /Máy chưa có tên","value":"1"/.test(s) && /bị ban \(không tính\)","value":"2"/.test(s), s.slice(0, 700)); }
  reset(); { for (let i = 0; i < 25; i++) tbl('devices').push({ vid: ('f' + String(i).padStart(2, '0')).repeat(12).slice(0, 36), visitor_name: 'Bạn' + i, last_ip: '8.8.8.' + i, last_at: ago(i * 1000) });
    const s = txt(await cmd('online', {})); t('O2 25 người online → danh sách cắt 20 + "… và 5 người nữa", tiêu đề vẫn đếm đủ 25', /Đang online: 25 người/.test(s) && /và 5 người nữa/.test(s), s.slice(0, 200)); }
  reset(); { const s = txt(await cmd('online', {})); t('O3 không ai online → báo 0 rõ ràng', /Đang online: 0 người/.test(s) && /Không có ai đang mở trang/.test(s)); }
  reset(); { const dvs = tbl('devices'); const b = await fresh(FP1, '1.1.1.1'); const vid = raw(b); const d0 = tbl('devices').find(x => x.vid === vid);
    t('O4a lần poll đầu tạo dòng devices (last_at ≈ bây giờ)', d0 && Date.now() - new Date(d0.last_at) < 5000);
    const before = d0.last_at; d0.last_at = ago(5000); const keep = d0.last_at; await b.status('1.1.1.1');
    t('O4b poll lần 2 sau 5 giây: KHÔNG ghi lại (giảm tải DB — cửa sổ ghi 20 giây)', tbl('devices').find(x => x.vid === vid).last_at === keep);
    d0.last_at = ago(25000); await b.status('1.1.1.1'); const after = tbl('devices').find(x => x.vid === vid).last_at;
    t('O4c poll sau 25 giây: last_at được cập nhật → /online thấy', Date.now() - new Date(after) < 5000 && /Đang online: 1 người/.test(txt(await cmd('online', {}))), after);
    d0.last_at = ago(11 * 60e3); await b.status('1.1.1.1'); t('O4d (so với bản cũ ghi 10 phút/lần: máy poll 5 phút trước vẫn "chưa cập nhật")', Date.now() - new Date(tbl('devices').find(x => x.vid === vid).last_at) < 5000); }
  reset(); { const b = await fresh(FP1, '1.1.1.1'); const vid = raw(b); tbl('blocked_devices').push({ vid: vid, expires_at: null, via: 'admin', reason: 'x' });
    tbl('devices').find(x => x.vid === vid).last_at = ago(2000); const st = await b.status('1.1.1.1');
    t('O5 máy đang bị ban: /api/status không ghi last_at và /online không tính', st.body.blocked === true && /Đang online: 0 người/.test(txt(await cmd('online', {}))), JSON.stringify(st.body)); }
  reset(); process.env.ONLINE_WINDOW_MS = '120000'; tbl('devices').push({ vid: V('a1'), visitor_name: 'An 11a1', last_ip: '1.1.1.1', last_at: ago(100e3) });
  { t('O6 ngưỡng online chỉnh được bằng ONLINE_WINDOW_MS (100s trước + cửa sổ 120s = online)', /Đang online: 1 người/.test(txt(await cmd('online', {})))); } delete process.env.ONLINE_WINDOW_MS;

  /* ================= T — /ten ================= */
  reset(); { const a = await fresh(FP1); await a.check('1.1.1.1', 'Bảo 21/6 11a1'); a.name = 'Bảo 21/6 11a1'; await a.log('1.1.1.1'); const b = await fresh(FP2); await b.check('1.1.1.1', 'Huy 11a1');
    const s = txt(await cmd('ten', {})), s2 = txt(await cmd('ten', { ten: 'Bảo 21/6', tatca: 'true' })), s3 = txt(await cmd('ten', { tatca: 'true' }));
    t('T1 /ten: tổng quan đúng (2 ghim, 2 người có chủ) ', /Ghim: \*\*2\*\*/.test(s), s.slice(0, 500));
    t('T2 /ten ten:"Bảo 21/6" chỉ liệt kê Phạm Văn Bảo; tatca liệt kê đủ 44 người', s2.indexOf('Phạm Văn Bảo') > 0 && s2.indexOf('Lê Thiện Ân') < 0 && s3.indexOf('Lê Thiện Ân') > 0 && s3.indexOf('Vũ Thành Vinh') > 0, s2.slice(0, 300)); }
  reset(); own(V('a1'), 'Anh 11a1', 'anh', 'le huu minh anh;nguyen thi mai anh;nguyen viet anh;ninh hoang anh', {}); own(V('b2'), 'Bảo 11a1', 'bao', 'pham van bao');
  { const s = txt(await cmd('ten', {})); t('T3 /ten gắn cờ: ghim chứa người đã xóa khỏi danh sách (Việt Anh) + ghim "Bảo" cũ chưa có đuôi', s.indexOf('đã xóa khỏi danh sách') > 0 && s.indexOf('chưa có đuôi ngày') > 0, s.slice(0, 600)); }


  /* ================= A — /thongbao (gitdc, giống /qthongbao) ================= */
  reset(); { const sub = (name, opts, uid) => bot({ type: 2, member: { user: { id: uid || 'admin1', username: 'adm' } }, data: { name: PFX + 'thongbao', options: [{ type: 1, name, options: Object.entries(opts || {}).map(([k, v]) => ({ name: k, type: typeof v === 'number' ? 4 : 3, value: v })) }] } });
    const r = await sub('tao', { tieude: 'Bảo trì', noidung: 'Web nghỉ 5 phút', kieu: 'warn', giay: 10 });
    t('A1 /thongbao tao: tạo thông báo (đúng tiêu đề, kiểu, 10 giây) và báo OP', /Đã phát thông báo/.test(txt(r)) && tbl('announcements').length === 1 && tbl('announcements')[0].title === 'Bảo trì' && tbl('announcements')[0].style === 'warn' && tbl('announcements')[0].active === true, txt(r).slice(0, 300));
    tbl('announcements')[0].id = 7; const ds = txt(await sub('ds', {}));
    t('A2 /thongbao ds: liệt kê #7 đang phát', /#7/.test(ds) && /Bảo trì/.test(ds) && /đang phát/.test(ds), ds.slice(0, 300));
    const dn = txt(await sub('dung', { id: 7 })); t('A3 /thongbao dung: dừng (active=false), vẫn giữ trong lịch sử', /Đã dừng/.test(dn) && tbl('announcements')[0].active === false, dn.slice(0, 200));
    const xo = txt(await sub('xoa', { id: 7 })); t('A4 /thongbao xoa: xóa hẳn', /Đã xóa/.test(xo) && tbl('announcements').length === 0, xo.slice(0, 200));
    const dn2 = txt(await sub('tao', { tieude: 'x' }, 'stranger')); t('A5 người không phải admin không tạo được thông báo', /Không có quyền/.test(dn2) && tbl('announcements').length === 0, dn2.slice(0, 200));
    const st = await (await fresh(FP1)).status('1.1.1.1'); await sub('tao', { tieude: 'Chào', noidung: 'cả lớp' }); const st2 = await (await fresh(FP2, '2.2.2.2')).status('2.2.2.2');
    t('A6 thông báo vừa tạo tới người dùng web qua /api/status (ann)', Array.isArray(st2.body.ann) && st2.body.ann.some(a => a.title === 'Chào'), JSON.stringify(st2.body.ann).slice(0, 200)); }

  console.error = e0; console.warn = w0;
  console.log(out.join('\n'));
  const f = out.filter(x => x.startsWith('FAIL')).length; console.log('\nv4: ' + (out.length - f) + ' PASS / ' + f + ' FAIL');
  process.exit(f ? 1 : 0);
})();
