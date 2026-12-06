#!/usr/bin/env node
// Chuyển file bộ đề .json THƯỜNG → file đã niêm phong (chỉ Quizgame mới mở được).
//   node scripts/convert-json.js <file.json | thư mục> [thư mục xuất]      (mặc định xuất ra ./sealed)
//   node scripts/convert-json.js --check <file.json>                         (xem file có đúng định dạng + bao nhiêu câu)
// File đã niêm phong sẵn thì bỏ qua. Nội dung câu hỏi KHÔNG bị thay đổi (có kiểm tra mở ngược ra phải giống hệt).
const fs = require('fs'), path = require('path'), assert = require('assert');
const QMF = require(path.join(__dirname, '..', 'qm-format.js'));
const args = process.argv.slice(2);
const check = args[0] === '--check'; if (check) args.shift();
if (!args.length) { console.error('Cách dùng: node scripts/convert-json.js <file.json | thư mục> [thư mục xuất]'); process.exit(1); }
const src = args[0], outDir = args[1] || 'sealed';
const files = fs.statSync(src).isDirectory() ? fs.readdirSync(src).filter(f => /\.json$/i.test(f)).map(f => path.join(src, f)) : [src];
if (!check) fs.mkdirSync(outDir, { recursive: true });
(async () => {
  let bad = 0;
  for (const f of files) {
    try {
      const text = fs.readFileSync(f, 'utf8').replace(/^﻿/, '');
      const d = JSON.parse(text);
      if (QMF.isSealed(d)) { const o = await QMF.unseal(d); console.log('•', path.basename(f), '— đã niêm phong sẵn,', (o.questions || o).length, 'câu'); continue; }
      const qs = Array.isArray(d) ? d : d.questions;
      if (!Array.isArray(qs) || !qs.length) throw new Error('không có mảng "questions"');
      if (check) { console.log('•', path.basename(f), '—', qs.length, 'câu, tên:', d.name || '(không có)'); continue; }
      const env = await QMF.seal(d);
      assert.deepStrictEqual(await QMF.unseal(env), d, 'mở ngược ra khác nội dung gốc');   // kiểm tra từng chữ
      const out = path.join(outDir, path.basename(f));
      fs.writeFileSync(out, JSON.stringify(env));
      console.log('✔', path.basename(f), '→', out, '·', qs.length, 'câu ·', Math.round(fs.statSync(out).size / 1024) + ' KB');
    } catch (e) { bad++; console.error('✗', f, '—', e.message); }
  }
  process.exit(bad ? 1 : 0);
})();
