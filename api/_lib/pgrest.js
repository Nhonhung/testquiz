'use strict';
/* pgrest.js — giả lập phần PostgREST (Supabase REST) mà code đang dùng, chạy THẲNG trên Postgres của Neon qua DATABASE_URL.
   Dùng khi không có NEON_SERVICE_KEY. Chặn global fetch tới https://pg.local/rest/v1/... rồi đổi thành SQL.
   Hỗ trợ: GET/HEAD (select, lọc eq/neq/gt/gte/lt/lte/like/ilike/is/in/not, or/and, order, limit/offset, Range),
   POST (insert, on_conflict, merge/ignore-duplicates, return=representation/minimal), PATCH, DELETE, rpc/<hàm>. */

const BASE = 'https://pg.local/rest/v1/';
let RUN = null;   // async (sql, params) => rows

function runner() {
  if (RUN) return RUN;
  const { neon } = require('@neondatabase/serverless');
  const url = process.env.DATABASE_URL || process.env.DATABASE_URL_UNPOOLED;
  const sql = neon(url);
  RUN = (t, p) => sql.query(t, p || []);
  return RUN;
}

function bad(status, message, code) { const e = new Error(message); e.http = status; e.pgcode = code || 'PGRST100'; return e; }
const ident = s => {
  s = String(s || '');
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(s)) throw bad(400, 'Tên không hợp lệ: ' + s);
  return '"' + s + '"';
};
const dec = s => { try { return decodeURIComponent(s); } catch (e) { return s; } };

function splitTop(s) {
  const out = []; let d = 0, q = false, cur = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"' && s[i - 1] !== '\\') { q = !q; cur += ch; continue; }
    if (!q) {
      if (ch === '(') d++;
      else if (ch === ')') d--;
      else if (ch === ',' && d === 0) { out.push(cur); cur = ''; continue; }
    }
    cur += ch;
  }
  if (cur !== '') out.push(cur);
  return out;
}
const unq = s => { s = s.trim(); if (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') return s.slice(1, -1).replace(/\\(["\\])/g, '$1'); return s; };

function cond(col, opval, params) {
  let neg = false;
  if (opval.indexOf('not.') === 0) { neg = true; opval = opval.slice(4); }
  const i = opval.indexOf('.');
  const op = i < 0 ? opval : opval.slice(0, i);
  const val = i < 0 ? '' : opval.slice(i + 1);
  const P = v => { params.push(v); return '$' + params.length; };
  let s;
  switch (op) {
    case 'eq': s = col + ' = ' + P(val); break;
    case 'neq': s = col + ' <> ' + P(val); break;
    case 'gt': s = col + ' > ' + P(val); break;
    case 'gte': s = col + ' >= ' + P(val); break;
    case 'lt': s = col + ' < ' + P(val); break;
    case 'lte': s = col + ' <= ' + P(val); break;
    case 'like': s = col + ' LIKE ' + P(val.replace(/\*/g, '%')); break;
    case 'ilike': s = col + ' ILIKE ' + P(val.replace(/\*/g, '%')); break;
    case 'is': {
      const v = val.toLowerCase();
      if (v === 'null') s = col + ' IS NULL';
      else if (v === 'true') s = col + ' IS TRUE';
      else if (v === 'false') s = col + ' IS FALSE';
      else if (v === 'unknown') s = col + ' IS UNKNOWN';
      else throw bad(400, 'is.' + val + ' không hỗ trợ');
      break;
    }
    case 'in': {
      const inner = val.replace(/^\(/, '').replace(/\)$/, '');
      const items = splitTop(inner).map(unq);
      s = items.length ? col + ' IN (' + items.map(P).join(',') + ')' : 'FALSE';
      break;
    }
    default: throw bad(400, 'Toán tử không hỗ trợ: ' + op);
  }
  return neg ? 'NOT (' + s + ')' : s;
}

function logic(str, joiner, params) {
  const inner = str.replace(/^\(/, '').replace(/\)$/, '');
  const parts = splitTop(inner).map(item => {
    item = item.trim();
    const m = item.match(/^(not\.)?(and|or)(\([\s\S]*\))$/);
    if (m) { const r = logic(m[3], m[2] === 'or' ? ' OR ' : ' AND ', params); return m[1] ? 'NOT ' + r : r; }
    const k = item.indexOf('.');
    if (k < 0) throw bad(400, 'Điều kiện sai: ' + item);
    return cond(ident(item.slice(0, k)), item.slice(k + 1), params);
  });
  return '(' + (parts.join(joiner) || 'TRUE') + ')';
}

const RESERVED = { select: 1, order: 1, limit: 1, offset: 1, on_conflict: 1, columns: 1 };

function parseQS(qs) {
  return String(qs || '').split('&').filter(Boolean).map(kv => {
    const i = kv.indexOf('=');
    return i < 0 ? [dec(kv), ''] : [dec(kv.slice(0, i)), dec(kv.slice(i + 1))];
  });
}
function whereOf(pairs, params) {
  const w = [];
  for (const [k, v] of pairs) {
    if (RESERVED[k]) continue;
    if (k === 'or') w.push(logic(v, ' OR ', params));
    else if (k === 'and') w.push(logic(v, ' AND ', params));
    else w.push(cond(ident(k), v, params));
  }
  return w.length ? ' WHERE ' + w.join(' AND ') : '';
}
function orderOf(pairs) {
  const o = pairs.find(p => p[0] === 'order');
  if (!o || !o[1]) return '';
  return ' ORDER BY ' + o[1].split(',').filter(Boolean).map(x => {
    const a = x.split('.');
    let s = ident(a[0]);
    if (a[1] === 'desc') s += ' DESC'; else if (a[1] === 'asc') s += ' ASC';
    const n = a.slice(1).find(z => z === 'nullsfirst' || z === 'nullslast');
    if (n) s += n === 'nullsfirst' ? ' NULLS FIRST' : ' NULLS LAST';
    return s;
  }).join(', ');
}
function selectOf(pairs) {
  const s = pairs.find(p => p[0] === 'select');
  if (!s || !s[1] || s[1] === '*') return '*';
  return s[1].split(',').map(c => {
    c = c.trim();
    if (c === '*') return '*';
    if (/[():>]/.test(c)) throw bad(400, 'select nâng cao không hỗ trợ: ' + c);
    return ident(c);
  }).join(', ');
}
const hget = (h, k) => {
  if (!h) return undefined;
  if (typeof h.get === 'function') return h.get(k) || undefined;
  const lk = k.toLowerCase();
  for (const x of Object.keys(h)) if (x.toLowerCase() === lk) return h[x];
  return undefined;
};
const jv = v => (typeof v === 'string' ? JSON.parse(v) : v);

function reply(status, body, headers) {
  const h = Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, headers || {});
  if (status === 204) return new Response(null, { status, headers: h });
  return new Response(body === undefined ? '' : (typeof body === 'string' ? body : JSON.stringify(body)), { status, headers: h });
}

async function handle(rest, init) {
  const run = runner();
  const method = String((init && init.method) || 'GET').toUpperCase();
  const qi = rest.indexOf('?');
  const path = dec(qi < 0 ? rest : rest.slice(0, qi));
  const pairs = parseQS(qi < 0 ? '' : rest.slice(qi + 1));
  const prefer = String(hget(init.headers, 'Prefer') || '');
  const wantRep = /return=representation/.test(prefer);
  const params = [];
  let sqlText = '';
  try {
    /* ---------- RPC ---------- */
    if (path.indexOf('rpc/') === 0) {
      const fn = ident(path.slice(4));
      let args = {};
      if (method === 'POST' && init.body) args = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
      else for (const [k, v] of pairs) args[k] = v;
      const names = Object.keys(args);
      const call = names.map(k => { params.push(args[k] === undefined ? null : args[k]); return ident(k) + ' => $' + params.length; }).join(', ');
      sqlText = 'SELECT to_json(' + fn + '(' + call + ')) AS j';
      const rows = await run(sqlText, params);
      return reply(200, JSON.stringify(rows[0] ? jv(rows[0].j) : null));
    }

    const tbl = ident(path);

    /* ---------- GET / HEAD ---------- */
    if (method === 'GET' || method === 'HEAD') {
      const where = whereOf(pairs, params);
      if (method === 'HEAD') {
        sqlText = 'SELECT count(*)::int AS n FROM ' + tbl + where;
        const rows = await run(sqlText, params);
        const n = rows[0] ? Number(rows[0].n) : 0;
        return reply(200, undefined, { 'Content-Range': n ? '0-' + (n - 1) + '/' + n : '*/0' });
      }
      let limit = null, offset = 0;
      const lim = pairs.find(p => p[0] === 'limit'); if (lim && /^\d+$/.test(lim[1])) limit = parseInt(lim[1], 10);
      const off = pairs.find(p => p[0] === 'offset'); if (off && /^\d+$/.test(off[1])) offset = parseInt(off[1], 10);
      const rg = String(hget(init.headers, 'Range') || '').match(/^(\d+)-(\d*)$/);
      if (rg) { offset = parseInt(rg[1], 10); if (rg[2] !== '') { const l = parseInt(rg[2], 10) - offset + 1; limit = limit == null ? l : Math.min(limit, l); } }
      sqlText = 'SELECT coalesce(json_agg(t), \'[]\'::json) AS j FROM (SELECT ' + selectOf(pairs) + ' FROM ' + tbl + where + orderOf(pairs) +
        (limit != null ? ' LIMIT ' + limit : '') + (offset ? ' OFFSET ' + offset : '') + ') t';
      const rows = await run(sqlText, params);
      const arr = jv(rows[0].j) || [];
      const hd = rg ? { 'Content-Range': arr.length ? offset + '-' + (offset + arr.length - 1) + '/*' : '*/*' } : {};
      return reply(200, JSON.stringify(arr), hd);
    }

    /* ---------- POST (insert / upsert) ---------- */
    if (method === 'POST') {
      let body = init.body; if (typeof body === 'string') body = JSON.parse(body);
      const list = Array.isArray(body) ? body : [body];
      if (!list.length) return reply(201);
      const cols = []; list.forEach(r => Object.keys(r || {}).forEach(k => { if (cols.indexOf(k) < 0) cols.push(k); }));
      const qc = cols.map(ident).join(', ');
      params.push(JSON.stringify(list));
      let stmt = 'INSERT INTO ' + tbl + ' (' + qc + ') SELECT ' + qc + ' FROM json_populate_recordset(null::' + tbl + ', $1::json)';
      const oc = (pairs.find(p => p[0] === 'on_conflict') || [])[1];
      if (/resolution=ignore-duplicates/.test(prefer)) {
        stmt += oc ? ' ON CONFLICT (' + oc.split(',').map(ident).join(', ') + ') DO NOTHING' : ' ON CONFLICT DO NOTHING';
      } else if (/resolution=merge-duplicates/.test(prefer) && oc) {
        const keys = oc.split(','); const upd = cols.filter(c => keys.indexOf(c) < 0);
        stmt += ' ON CONFLICT (' + keys.map(ident).join(', ') + ') ' + (upd.length ? 'DO UPDATE SET ' + upd.map(c => ident(c) + ' = EXCLUDED.' + ident(c)).join(', ') : 'DO NOTHING');
      }
      if (wantRep) {
        sqlText = 'WITH r AS (' + stmt + ' RETURNING *) SELECT coalesce(json_agg(r), \'[]\'::json) AS j FROM r';
        const rows = await run(sqlText, params);
        return reply(201, JSON.stringify(jv(rows[0].j) || []));
      }
      sqlText = stmt; await run(sqlText, params);
      return reply(201);
    }

    /* ---------- PATCH ---------- */
    if (method === 'PATCH') {
      let body = init.body; if (typeof body === 'string') body = JSON.parse(body);
      const cols = Object.keys(body || {});
      if (!cols.length) return wantRep ? reply(200, '[]') : reply(204);
      params.push(JSON.stringify(body));
      const where = whereOf(pairs, params);
      const qc = cols.map(ident).join(', ');
      const stmt = 'UPDATE ' + tbl + ' SET (' + qc + ') = (SELECT ' + qc + ' FROM json_populate_record(null::' + tbl + ', $1::json))' + where;
      if (wantRep) {
        sqlText = 'WITH r AS (' + stmt + ' RETURNING *) SELECT coalesce(json_agg(r), \'[]\'::json) AS j FROM r';
        const rows = await run(sqlText, params);
        return reply(200, JSON.stringify(jv(rows[0].j) || []));
      }
      sqlText = stmt; await run(sqlText, params);
      return reply(204);
    }

    /* ---------- DELETE ---------- */
    if (method === 'DELETE') {
      const where = whereOf(pairs, params);
      const stmt = 'DELETE FROM ' + tbl + where;
      if (wantRep) {
        sqlText = 'WITH r AS (' + stmt + ' RETURNING *) SELECT coalesce(json_agg(r), \'[]\'::json) AS j FROM r';
        const rows = await run(sqlText, params);
        return reply(200, JSON.stringify(jv(rows[0].j) || []));
      }
      sqlText = stmt; await run(sqlText, params);
      return reply(204);
    }
    return reply(405, { code: 'PGRST117', message: 'Method not allowed', details: null, hint: null });
  } catch (e) {
    const pg = e && e.code ? String(e.code) : '';
    let status = e && e.http ? e.http : 400;
    if (pg === '23505' || pg === '23503') status = 409;
    else if (pg === '42P01') status = 404;
    else if (pg === '42501') status = 403;
    console.error('[pgrest] ' + method + ' ' + path + ' → ' + (e && e.message) + (sqlText ? ' | ' + sqlText.slice(0, 160) : ''));
    return reply(status, { code: pg || (e && e.pgcode) || 'PGRST000', message: e && e.message || 'error', details: e && e.detail || null, hint: e && e.hint || null });
  }
}

function install(opts) {
  if (opts && opts.run) RUN = opts.run;
  if (globalThis.__pgrestInstalled) return;
  globalThis.__pgrestInstalled = true;
  const orig = globalThis.fetch;
  globalThis.fetch = function (url, init) {
    const u = typeof url === 'string' ? url : (url && url.url) || String(url);
    if (u.indexOf(BASE) === 0) return handle(u.slice(BASE.length), init || {});
    return orig.apply(this, arguments);
  };
}

module.exports = { install, BASE, handle };
