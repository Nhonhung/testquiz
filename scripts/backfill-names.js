// Chạy 1 LẦN trên máy bạn sau khi chạy supabase_device.sql — đưa các tên ĐÃ DÙNG TRƯỚC ĐÂY vào bảng "giữ tên"
// để người vào sau không chiếm được tên của người đã dùng. Ai vào trước (theo log) thì giữ tên.
//   SUPABASE_URL=... SUPABASE_SERVICE_KEY=... node scripts/backfill-names.js          (chỉ xem thử)
//   SUPABASE_URL=... SUPABASE_SERVICE_KEY=... node scripts/backfill-names.js --apply  (ghi thật)
const G = require('../api/_lib/guard');
(async () => {
  const c = G.makeCtx({ headers: {} });
  if (!c) { console.error('❌ Cần SUPABASE_URL và SUPABASE_SERVICE_KEY'); process.exit(1); }
  const apply = process.argv.includes('--apply');
  const logs = await G.sget(c, 'access_logs?select=visitor_id,visitor_name,created_at&visitor_name=neq.&order=created_at.asc&limit=20000');
  const last = new Map(), first = new Map();
  logs.forEach(r => { if (!r.visitor_id) return; last.set(r.visitor_id, r.visitor_name); if (!first.has(r.visitor_id)) first.set(r.visitor_id, r.created_at); });
  const taken = []; const rows = []; let bad = 0, clash = 0; const badList = [], clashList = [];
  const order = Array.from(last.keys()).sort((a, b) => String(first.get(a)).localeCompare(String(first.get(b))));
  for (const vid of order) {
    const name = last.get(vid), a = G.analyzeName(name);
    if (G.isBypass('', vid)) continue;
    if (!a.ok) { bad++; badList.push({ name: name, vid: vid }); console.log('  ✗ sai danh sách, bỏ qua:', JSON.stringify(name), vid.slice(0, 8)); continue; }
    if (!G.canAssign(taken.concat([a.cands]))) { clash++; clashList.push({ name: name, vid: vid }); console.log('  ⚠ trùng tên (người vào sau), bỏ qua:', JSON.stringify(name), vid.slice(0, 8)); continue; }
    taken.push(a.cands);
    rows.push({ vid: vid, name_key: a.key, visitor_name: name, cands: a.cands.join(';'), created_at: first.get(vid) });
  }
  console.log('\n→ Sẽ giữ tên cho', rows.length, 'thiết bị · sai danh sách:', bad, '· trùng tên:', clash);
  // Những máy này KHÔNG được ghim tên: lần vào tới server bắt họ nhập lại tên (không ban). Liệt kê để biết trước ai sẽ bị hỏi lại.
  const printList = (title, arr) => { if (!arr.length) return; console.log('\n' + title + ' (' + arr.length + '):'); arr.forEach(x => console.log('  • ' + G.code(x.vid) + '  ' + JSON.stringify(x.name))); };
  printList('🔁 Máy sẽ bị HỎI LẠI TÊN vì tên cũ không có trong danh sách lớp', badList);
  printList('🔁 Máy sẽ bị HỎI LẠI TÊN vì tên đã thuộc máy khác vào trước', clashList);
  if (!apply) return console.log('\n(Chỉ xem thử. Thêm --apply để ghi thật.)');
  for (const r of rows) await G.supsert(c, 'name_owners', 'vid', r);
  console.log('✅ Đã ghi', rows.length, 'dòng vào name_owners.');
})().catch(e => { console.error('❌', e.message); process.exit(1); });
