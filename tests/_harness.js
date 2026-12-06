const ROOT = require('path').resolve(process.argv[2] || '.');
process.env.NAME_BYPASS_IPS = '27.79.122.89'; process.env.SUPABASE_URL = 'http://sb.test'; process.env.SUPABASE_SERVICE_KEY = 'k';
process.env.DISCORD_ADMIN_WEBHOOK = ''; process.env.DISCORD_LOG_WEBHOOK = ''; process.env.DEVICE_SECRET = process.env.DEVICE_SECRET || 'test-secret';
const T = {}; const tbl = n => (T[n] = T[n] || []);
const cond = (row, col, e) => { const v = row[col]; const i = e.indexOf('.'), op = e.slice(0, i), val = e.slice(i + 1);
  if (op === 'eq') return String(v) === val; if (op === 'neq') return String(v) !== val;
  if (op === 'ilike') return new RegExp('^' + val.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i').test(String(v == null ? '' : v));
  if (op === 'is') return val === 'null' ? v == null : v != null; if (op === 'lt') return v != null && new Date(v) < new Date(val); if (op === 'lte') return v != null && new Date(v) <= new Date(val); if (op === 'gte') return v != null && new Date(v) >= new Date(val); if (op === 'not') return !cond(row, col, val); if (op === 'gt') return v != null && new Date(v) > new Date(val); if (op === 'in') return val.replace(/^\(|\)$/g,'').split(',').includes(String(v)); return false; };
const orMatch = (row, s) => s.replace(/^\(|\)$/g, '').split(',').some(p => { const j = p.indexOf('.'); return cond(row, p.slice(0, j), p.slice(j + 1)); });
global.fetch = async (url, o = {}) => { const u = new URL(url); const table = u.pathname.split('/').pop(); const rows = tbl(table); const q = u.searchParams;
  const filt = r => { for (const [k, v] of q) { if (['select', 'limit', 'order', 'on_conflict', 'offset'].includes(k)) continue; if (k === 'or') { if (!orMatch(r, v)) return false; } else if (!cond(r, k, v)) return false; } return true; };
  const m = (o.method || 'GET').toUpperCase(); const res = (s, b) => ({ ok: s < 300, status: s, json: async () => b, text: async () => JSON.stringify(b), headers: { get: () => '0/0' } });
  if (m === 'GET' || m === 'HEAD') { let r = rows.filter(filt); const lim = +q.get('limit'), off = +q.get('offset') || 0; if (lim) r = r.slice(off, off + lim); else if (off) r = r.slice(off); return res(200, JSON.parse(JSON.stringify(r))); }
  if (m === 'POST') { const b = JSON.parse(o.body); const keys = (q.get('on_conflict') || '').split(',').filter(Boolean);
    if (keys.length) { const ex = rows.find(r => keys.every(k => r[k] === b[k])); if (ex) Object.assign(ex, b); else rows.push(b); } else rows.push(b); return res(201, []); }
  if (m === 'DELETE') { T[table] = rows.filter(r => !filt(r)); return res(204, []); }
  if (m === 'PATCH') { const hit = rows.filter(filt); hit.forEach(r => Object.assign(r, JSON.parse(o.body))); const rep = /return=representation/.test(String((o.headers || {}).Prefer || '')); return res(rep ? 200 : 204, rep ? JSON.parse(JSON.stringify(hit)) : []); } return res(405, {}); };

class Browser {   // "trình duyệt" giả: giữ cookie, có thể xóa dữ liệu
  constructor(fp) { this.fp = fp; this.jar = ''; this.vid = ''; this.name = ''; }
  clearData() { this.jar = ''; this.vid = ''; this.name = ''; }
  async call(file, method, ip, { body, query, headers } = {}) {
    const h = require(ROOT + '/api/' + file);
    const req = { method, headers: Object.assign({ 'x-forwarded-for': ip, 'x-forwarded-proto': 'https', cookie: this.jar }, headers || {}), body: body ? JSON.stringify(body) : undefined, query: query || {}, socket: {} };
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
module.exports = { Browser, reset, T, tbl, ROOT };
