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
const FP1 = 'a'.repeat(32), FP2 = 'b'.repeat(32), WL_IP = '27.79.122.89';
const out = []; const t = (name, ok, info) => out.push((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '   <- ' + info));
(async () => {
  const e0 = console.error, w0 = console.warn; console.error = console.warn = () => {};
  // T1: tên chỉ lọt nhờ whitelist IP -> đổi mạng: KHÔNG được auto ban
  reset(); { const d = new Browser(FP1); d.name = 'abc xyz 11a1';
    const a = await d.log(WL_IP), b = await d.log('1.2.3.4'), s = await d.status('1.2.3.4');
    t('T1 tên lọt nhờ whitelist IP + đổi mạng -> không bị auto ban', a.code === 204 && s.body.blocked === false && b.code !== 403, JSON.stringify([a.code, b.code, s.body])); }
  // T2: IP dính ban cũ trong blocked_ips -> máy sạch sang mạng đó KHÔNG bị ban
  reset(); tbl('blocked_ips').push({ ip: '5.5.5.5', reason: 'cũ', expires_at: null });
  { const d = new Browser(FP1); const s = await d.status('5.5.5.5'); t('T2 IP dính ban cũ không làm máy sạch bị ban', s.body.blocked === false, JSON.stringify(s.body)); }
  // T3: máy bị ban (fp F) -> máy KHÁC cùng đời (cùng fp, vid mới) vào lần đầu KHÔNG bị ban
  reset(); tbl('blocked_devices').push({ vid: 'dead0000beef', fp: FP1, reason: 'x', expires_at: null, via: 'admin' });
  { const d = new Browser(FP1); const s = await d.status('8.8.8.8'); t('T3 máy lạ cùng đời với máy bị ban không bị vạ lây', s.body.blocked === false, JSON.stringify(s.body)); }
  // T4: 2 điện thoại cùng đời, cùng wifi: máy 2 KHÔNG được dùng chung tên duy nhất "Huy"
  reset(); { const a = new Browser(FP1), b = new Browser(FP1); await a.status('7.7.7.7'); await b.status('7.7.7.7');
    const ra = await a.check('7.7.7.7', 'Huy 11a1'); a.name = 'Huy 11a1'; await a.log('7.7.7.7');
    const rb = await b.check('7.7.7.7', 'Huy 11a1');
    t('T4 máy thứ 2 cùng đời + cùng wifi không dùng chung tên duy nhất', ra.body.ok === true && rb.body.ok === false && rb.body.code === 'taken', JSON.stringify([ra.body, rb.body])); }
  // T5: tên hợp lệ đã ghim -> đổi mạng vẫn vào bình thường (đối chứng, hiện đã PASS)
  reset(); { const d = new Browser(FP1); await d.status('1.1.1.1'); const c = await d.check('1.1.1.1', 'Huy 11a1'); d.name = 'Huy 11a1'; await d.log('1.1.1.1');
    const l = await d.log('2.2.2.2'), s = await d.status('2.2.2.2'); t('T5 tên đã ghim + đổi mạng -> vẫn vào được', c.body.ok && l.code === 204 && s.body.blocked === false && !s.body.rename, JSON.stringify([l.code, s.body])); }
  // T6: nhập sai khi checkname -> ban theo MÁY (không ban IP), đổi mạng vẫn bị ban, máy khác cùng IP không bị (đối chứng, hiện đã PASS)
  reset(); { const d = new Browser(FP1), o = new Browser(FP2); await d.status('1.1.1.1'); await o.status('9.9.9.9');
    const r = await d.check('1.1.1.1', 'Hùng 11a1'), s1 = await d.status('3.3.3.3'), so = await o.status('1.1.1.1');
    t('T6 nhập sai -> ban máy, không ban IP; đổi mạng vẫn bị ban; máy khác cùng IP không bị', r.body.ok === false && s1.body.blocked === true && so.body.blocked === false && tbl('blocked_ips').length === 0, JSON.stringify([r.body.code, s1.body.blocked, so.body.blocked, tbl('blocked_ips').length])); }
  // T7 (ghi chú): bị ban rồi xóa dữ liệu (vid mới, cùng fp) -> mặc định KHÔNG chặn cứng, chỉ cảnh báo admin. Không assert cứng.
  // T8: tên cũ không hợp lệ gửi qua /api/log -> KHÔNG ban, chỉ bắt nhập lại tên (rename_flags)
  reset(); { const d = new Browser(FP1); d.name = 'lan11a1'; const l = await d.log('4.4.4.4'), s = await d.status('4.4.4.4');
    t('T8 tên cũ không hợp lệ qua /api/log -> không ban, chỉ bắt nhập lại', l.code !== 403 && s.body.blocked === false && s.body.rename === true, JSON.stringify([l.code, s.body])); }
  // ===== BỘ TEST MỚI: luật tên chặt (bắt buộc có TÊN của người trong danh sách lớp) =====
  const G = require(ROOT + '/api/_lib/guard.js');
  const sid = br => String(br.jar.split('=')[1] || '').split('_')[0];   // mã máy THẬT do server cấp (lấy từ cookie)
  // T9: đúng kịch bản bị lách: "Nam11a1" bị ban -> hết hạn ban -> "Thuc11a1" (tên đệm của 1 bạn) KHÔNG được lọt nữa
  reset(); { const d = new Browser(FP1); await d.status('113.185.106.20');
    const r1 = await d.check('113.185.106.20', 'Nam11a1');
    tbl('blocked_devices').forEach(r => r.expires_at = new Date(Date.now() - 1000).toISOString());   // giả lập đã hết hạn ban 1 phút
    const r2 = await d.check('113.185.106.20', 'Thuc11a1'); const s2 = await d.status('113.185.106.20');
    t('T9 Nam11a1 bị ban, hết hạn rồi nhập Thuc11a1 -> vẫn bị từ chối + ban bậc 2, không ghim tên', r1.body.ok === false && r2.body.ok === false && r2.body.code === 'invalid' && r2.body.level === 2 && s2.body.blocked === true && tbl('name_owners').length === 0, JSON.stringify([r1.body.code, r2.body.code, r2.body.level, s2.body.blocked, tbl('name_owners').length])); }
  // T10: họ / tên đệm đứng một mình KHÔNG hợp lệ; tên thật (có TÊN) vẫn hợp lệ
  { const bad = ['Thuc 11a1', 'Thuc11a1', 'Thi 11a1', 'Van 11a1', 'Tran 11a1', 'Hoang 11a1', 'Thị Văn 11a1', 'Nam11a1', 'Trần Văn 11a1', 'Phan Thục 11a1', 'Nguyễn Văn 11a1'];   // ("Nguyen" đứng một mình vẫn lọt vì có 2 bạn tên Nguyên — bỏ dấu thì trùng họ Nguyễn)
    const good = ['Huy 11a1', 'huy11a1', 'Thục Linh 11a1', 'Phan Thục Linh 11A1', 'Linh 11 a1', 'Nguyễn Văn Huy 11a1', 'Mai Anh 11a1', 'Kiều My 11a1', 'Quốc 11a1', 'Hùng Anh 11a1'.replace('Hùng ', '')];
    const fb = bad.filter(n => G.analyzeName(n).ok), fg = good.filter(n => !G.analyzeName(n).ok);
    t('T10 tên thiếu TÊN (họ/đệm đứng một mình) bị từ chối; tên thật vẫn hợp lệ', !fb.length && !fg.length, JSON.stringify({ lotRa: fb, biChanNham: fg })); }
  // T11: ghim CŨ do luật lỏng (vd. "Thuc11a1" của người ngoài) -> bị thu hồi khi log lại, bắt nhập lại, không ban
  reset(); { const vid = 'oldvid0001aaaaaa'; tbl('name_owners').push({ vid, name_key: 'thuc', visitor_name: 'Thuc11a1', cands: 'phan thuc linh', created_at: new Date().toISOString() });
    const d = new Browser(FP1); d.vid = vid; d.name = 'Thuc11a1'; const l = await d.log('113.185.106.20'), s = await d.status('113.185.106.20');
    t('T11 ghim cũ "Thuc11a1" bị thu hồi: log 409, ghim biến mất, bật cờ nhập lại, không ban', l.code === 409 && tbl('name_owners').length === 0 && s.body.rename === true && s.body.blocked === false, JSON.stringify([l.code, tbl('name_owners').length, s.body.rename, s.body.blocked])); }
  // T12: ghim do whitelist (via=bypass / khóa b:) KHÔNG bị thu hồi
  reset(); { const vid = 'bypassvid0001aaa'; tbl('name_owners').push({ vid, name_key: 'b:abcxyz11a1', visitor_name: 'abc xyz 11a1', cands: '', via: 'bypass', created_at: new Date().toISOString() });
    const d = new Browser(FP1); d.vid = vid; d.name = 'abc xyz 11a1'; const l = await d.log('1.2.3.4');
    t('T12 ghim do whitelist vẫn giữ nguyên', l.code === 204 && tbl('name_owners').length === 1, JSON.stringify([l.code, tbl('name_owners').length])); }
  // T13: ack trơn (không kèm tên mới) KHÔNG được xóa cờ bắt nhập lại tên
  reset(); { const d = new Browser(FP1); await d.status('4.4.4.4'); tbl('rename_flags').push({ visitor_id: sid(d), visitor_name: 'lan11a1' });
    const r = await d.call('status.js', 'POST', '4.4.4.4', { body: { vid: d._vid(), fp: FP1, ack: true } });
    t('T13 ack không kèm tên -> bị từ chối, cờ nhập lại tên còn nguyên', r.code === 400 && tbl('rename_flags').length === 1, JSON.stringify([r.code, tbl('rename_flags').length])); }
  // T14: ack kèm tên sai vẫn bị từ chối + ban theo máy; ack kèm tên đúng thì gỡ cờ
  reset(); { const a = new Browser(FP1), b = new Browser(FP2); await a.status('5.6.7.8'); await b.status('5.6.7.9');
    tbl('rename_flags').push({ visitor_id: sid(a), visitor_name: 'x' }, { visitor_id: sid(b), visitor_name: 'y' });
    const ra = await a.call('status.js', 'POST', '5.6.7.8', { body: { vid: a._vid(), fp: FP1, ack: true, new_name: 'Thuc11a1' } });
    const rb = await b.call('status.js', 'POST', '5.6.7.9', { body: { vid: b._vid(), fp: FP2, ack: true, new_name: 'Quốc 11a1' } });
    t('T14 ack tên sai -> 409 + giữ cờ; ack tên đúng -> gỡ cờ', ra.code === 409 && rb.code === 204 && tbl('rename_flags').length === 1 && tbl('rename_flags')[0].visitor_id === sid(a), JSON.stringify([ra.code, rb.code, tbl('rename_flags').length])); }
  console.error = e0; console.warn = w0; console.log(out.join('\n')); process.exit(out.some(x => x.startsWith('FAIL')) ? 1 : 0);
})();
