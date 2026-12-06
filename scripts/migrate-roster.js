// scripts/migrate-roster.js — ĐỒNG BỘ các ghim tên (bảng name_owners) với danh sách lớp MỚI (NAME_LIST trong api/_lib/guard.js).
//   Chạy ở TỪNG project Supabase (gitdc và quizgame là 2 Supabase khác nhau → chép script vào từng repo và chạy với SUPABASE_URL / SUPABASE_SERVICE_KEY của repo đó).
//   Mặc định chỉ XEM THỬ.  Thêm --apply để ghi những ca CHẮC CHẮN.
//     SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_KEY=xxxx node scripts/migrate-roster.js [--apply]
//   Phân loại mỗi ghim (không đụng ghim do whitelist/admin: via=bypass|admin hoặc khóa "b:"):
//     ✅ khớp          — cands + khóa đã đúng danh sách mới
//     🔧 tự sửa được  — tên đã gõ vẫn hợp lệ nhưng cands/khóa lệch danh sách mới (VD ghim "Anh" còn 4 người, nay còn 3) → --apply sẽ cập nhật (nếu vẫn xếp được chỗ)
//     ❓ mơ hồ         — KHÔNG đoán, admin quyết:  · ghim "Bảo" cũ (chưa có đuôi 21/6 · 1/9, không biết là Bảo nào)
//                                                  · ghim của người đã bị xóa khỏi danh sách (VD Nguyễn Việt Anh)
//                                                  · tên đã gõ không còn hợp lệ / xếp không đủ chỗ
//                                                  → xử lý bằng /freename (nhả) hoặc /rename (bắt nhập lại tên); script KHÔNG xóa ghim nào.
//   Chạy lại script này sau khi bạn điền họ tên thật + đuôi ngày của 2 bạn Bảo trong guard.js.
'use strict';
const G = require('../api/_lib/guard');
(async () => {
  const apply = process.argv.includes('--apply');
  const c = G.makeCtx({ headers: {} });
  if (!c) { console.error('❌ Cần SUPABASE_URL và SUPABASE_SERVICE_KEY'); process.exit(1); }
  const rows = (await G.sget(c, 'name_owners?select=*&order=created_at.asc&limit=5000'));
  const same = (a, b) => a.length === b.length && a.every(x => b.indexOf(x) >= 0);
  const ok = [], fix = [], amb = [], skip = [];
  const taken = [];   // danh sách cands đã giữ chỗ (theo thứ tự ghim) để kiểm tra Hall
  for (const r of rows) {
    const ids = String(r.cands || '').split(';').filter(Boolean);
    if (/^b:/.test(String(r.name_key || '')) || r.via === 'bypass' || r.via === 'admin' || !ids.length) { skip.push(r); continue; }
    const cur = G.analyzeName(r.visitor_name || '');
    const missing = ids.filter(x => !G.ROSTER_BY_ID.has(x));
    if (cur.ok && same(ids, cur.cands) && r.name_key === cur.key) { ok.push(r); taken.push(ids); continue; }
    if (cur.ok) {
      if (G.canAssign(taken.concat([cur.cands]))) { fix.push({ r: r, cur: cur }); taken.push(cur.cands); }
      else amb.push({ r: r, why: 'không còn đủ chỗ theo danh sách mới (đã có người khác giữ)' });
      continue;
    }
    if (cur.code === 'needtag') { amb.push({ r: r, why: 'ghim "Bảo" CŨ — chưa có đuôi ngày, không biết là Bảo nào (' + cur.tags.join(' / ') + ')' }); taken.push(ids); continue; }
    if (missing.length) { amb.push({ r: r, why: 'người này đã bị XÓA khỏi danh sách lớp (' + missing.join(', ') + ')' }); continue; }
    amb.push({ r: r, why: 'tên đã gõ không còn hợp lệ (' + cur.code + ')' });
  }
  const line = (r) => '  • ' + G.code(r.vid) + '  ' + JSON.stringify(r.visitor_name) + '  [' + (r.cands || '') + ']';
  console.log('Tổng ghim: ' + rows.length + ' · khớp: ' + ok.length + ' · bỏ qua (whitelist/admin): ' + skip.length + ' · 🔧 tự sửa được: ' + fix.length + ' · ❓ mơ hồ: ' + amb.length);
  if (fix.length) { console.log('\n🔧 Tự sửa được (' + fix.length + '):'); fix.forEach(x => console.log(line(x.r) + '\n      → cands mới: ' + x.cur.cands.join(';') + ' · khóa: ' + x.cur.key)); }
  if (amb.length) { console.log('\n❓ Mơ hồ — ADMIN QUYẾT, script không đụng tới (' + amb.length + '):'); amb.forEach(x => console.log(line(x.r) + '\n      ↳ ' + x.why)); console.log('\n   Gợi ý: hỏi người dùng máy đó là Bảo nào / nhả bằng /freename target:<mã máy> / bắt nhập lại bằng /rename vid:<mã máy>.'); }
  if (!apply) return console.log('\n(Chỉ xem thử. Thêm --apply để cập nhật ca 🔧.)');
  for (const x of fix) await G.supsert(c, 'name_owners', 'vid', Object.assign({}, x.r, { cands: x.cur.cands.join(';'), name_key: x.cur.key }));
  console.log('\n✅ Đã cập nhật ' + fix.length + ' ghim. Các ca ❓ để nguyên.');
})().catch(e => { console.error('❌', e.message); process.exit(1); });
