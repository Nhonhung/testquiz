// Máy chủ thử: phục vụ file tĩnh + /api/* (handler thật) với Supabase giả trong bộ nhớ.  node tests/dev-server.js . 8791
const http = require('http'), fs = require('fs'), path = require('path');
const H = require('./_harness.js');     // cài global.fetch giả + env (NAME_BYPASS_IPS=27.79.122.89)
process.env.LOG_PASS = 'pw';
const ROOT = path.resolve(process.argv[2] || '.'), PORT = +process.argv[3] || 8791;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const realFetch = global.fetch;
global.fetch = (u, o) => String(u).startsWith('http://sb.test') ? realFetch(u, o) : Promise.reject(new Error('offline'));   // Google Fonts... → lỗi nhanh
console.error = console.warn = () => {};
http.createServer(async (rq, rs) => {
  const u = new URL(rq.url, 'http://x'); let p = u.pathname;
  if (p.startsWith('/api/')) {
    const f = p.slice(5).replace(/[^a-zA-Z0-9_.-]/g, '').replace(/\.js$/, ''); let h;
    try { h = require(ROOT + '/api/' + f + '.js'); } catch (e) { rs.statusCode = 404; return rs.end('no api'); }
    let body = ''; for await (const c of rq) body += c;
    const ip = rq.headers['x-test-ip'] || '9.9.9.9';
    const req = { method: rq.method, headers: Object.assign({}, rq.headers, { 'x-forwarded-for': ip, 'x-forwarded-proto': 'http' }), body: body || undefined, query: Object.fromEntries(u.searchParams), socket: {} };
    const res = { code: 200, setHeader(k, v) { rs.setHeader(k, v); }, status(c) { this.code = c; return this; },
      json(b) { rs.statusCode = this.code; rs.setHeader('Content-Type', 'application/json'); rs.end(JSON.stringify(b)); return this; },
      end(b) { rs.statusCode = this.code; rs.end(b); return this; }, send(b) { rs.statusCode = this.code; rs.end(typeof b === 'string' ? b : JSON.stringify(b)); return this; } };
    try { await h(req, res); } catch (e) { rs.statusCode = 500; rs.end('err ' + e.message); }
    return;
  }
  if (p === '/') p = '/quizgame.html';
  const fp = path.join(ROOT, p); if (!fp.startsWith(ROOT) || !fs.existsSync(fp)) { rs.statusCode = 404; return rs.end('404'); }
  rs.setHeader('Content-Type', MIME[path.extname(fp)] || 'application/octet-stream'); rs.end(fs.readFileSync(fp));
}).listen(PORT, () => process.stdout.write('ready\n'));
