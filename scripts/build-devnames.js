#!/usr/bin/env node
/* scripts/build-devnames.js — dựng bảng "mã máy Android → tên thương mại" (api/_lib/devnames.json) từ danh sách thiết bị CHÍNH THỨC của Google Play.
 *
 *   Cách dùng (chạy 1 lần trên máy bạn, có mạng; chạy lại khi muốn cập nhật máy mới):
 *     node scripts/build-devnames.js                      → tải https://storage.googleapis.com/play_public/supported_devices.csv
 *     node scripts/build-devnames.js duong/dan/file.csv   → hoặc dùng file CSV đã tải sẵn
 *   Kết quả: ghi đè api/_lib/devnames.json (giữ nguyên bảng iPhone / iPad). Sau đó commit + push là xong.
 *
 *   File Google là CSV mã hóa UTF-16, cột: Retail Branding, Marketing Name, Device, Model.
 *   Mỗi dòng cho biết: hãng + tên thương mại + tên mã + MODEL (chính là giá trị Chrome trả về qua Client Hints).
 *   Chỗ nào một mã model dùng chung cho nhiều tên → chọn tên ngắn gọn nhất và ưu tiên dòng có "Marketing Name".
 */
'use strict';
const fs = require('fs'), path = require('path'), https = require('https');
const URL_CSV = 'https://storage.googleapis.com/play_public/supported_devices.csv';
const OUT = path.join(__dirname, '..', 'api', '_lib', 'devnames.json');

function get(url, hops) {
  return new Promise((ok, no) => https.get(url, r => {
    if (r.statusCode >= 300 && r.statusCode < 400 && r.headers.location && (hops || 0) < 5) return ok(get(r.headers.location, (hops || 0) + 1));
    if (r.statusCode !== 200) return no(new Error('HTTP ' + r.statusCode));
    const b = []; r.on('data', d => b.push(d)); r.on('end', () => ok(Buffer.concat(b)));
  }).on('error', no));
}
function decode(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.slice(2).toString('utf16le');   // UTF-16 LE (BOM) — định dạng của Google
  if (buf[0] === 0xfe && buf[1] === 0xff) { const s = Buffer.from(buf.slice(2)); s.swap16(); return s.toString('utf16le'); }
  return buf.toString('utf8').replace(/^\uFEFF/, '');
}
function parseCSV(t) {   // CSV có ngoặc kép, có thể có dấu phẩy / xuống dòng trong ô
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const BRAND = { samsung: 'Samsung', xiaomi: 'Xiaomi', oppo: 'OPPO', vivo: 'vivo', realme: 'realme', huawei: 'HUAWEI', honor: 'HONOR', oneplus: 'OnePlus', google: 'Google', motorola: 'Motorola', asus: 'ASUS', nokia: 'Nokia', infinix: 'Infinix', tecno: 'TECNO', itel: 'itel', lge: 'LG', lg: 'LG', sony: 'Sony', zte: 'ZTE', lenovo: 'Lenovo', poco: 'POCO' };
function pretty(brand, name) {
  name = String(name || '').trim(); if (!name) return '';
  const b = BRAND[String(brand || '').toLowerCase()] || String(brand || '').trim();
  if (!b) return name;
  return new RegExp('^' + b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(name) ? name : b + ' ' + name;   // tránh "Samsung Samsung Galaxy…"
}
(async () => {
  const src = process.argv[2];
  const buf = src ? fs.readFileSync(src) : await get(URL_CSV);
  const rows = parseCSV(decode(buf));
  const head = rows.shift().map(x => x.trim().toLowerCase());
  const iB = head.indexOf('retail branding'), iN = head.indexOf('marketing name'), iM = head.indexOf('model');
  if (iB < 0 || iN < 0 || iM < 0) throw new Error('CSV không đúng định dạng (cần cột Retail Branding / Marketing Name / Model). Cột đọc được: ' + head.join(' | '));
  const best = {};   // model(lowercase) → tên
  for (const r of rows) {
    const model = (r[iM] || '').trim(), name = pretty(r[iB], r[iN]);
    if (!model || !name || name.toLowerCase() === model.toLowerCase()) continue;
    const k = model.toLowerCase();
    if (!best[k] || name.length < best[k].length) best[k] = name;
  }
  let old = { m: {}, a: {} }; try { old = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) {}
  fs.writeFileSync(OUT, JSON.stringify({ m: best, a: old.a || {} }));
  console.log('Đã ghi ' + Object.keys(best).length + ' mã Android + ' + Object.keys(old.a || {}).length + ' mã iPhone/iPad → ' + OUT);
})().catch(e => { console.error('Lỗi:', e.message); process.exit(1); });
