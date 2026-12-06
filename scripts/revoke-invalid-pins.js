// scripts/revoke-invalid-pins.js — QUÉT các tên đã ghim theo luật CŨ (lỏng) mà theo luật mới là KHÔNG hợp lệ (vd. "Thuc11a1").
//   Mặc định chỉ LIỆT KÊ (không sửa gì).  Thêm --apply để: xóa ghim đó (nhả chỗ trong danh sách lớp) + bắt máy đó nhập lại tên.
//   Không đụng tới ghim do whitelist / admin (via = bypass | admin, hoặc khóa bắt đầu bằng "b:").
//   Chạy:  SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SERVICE_KEY=xxxx node scripts/revoke-invalid-pins.js [--apply]
'use strict';
const G = require('../api/_lib/guard');
(async () => {
  const apply = process.argv.includes('--apply');
  const c = G.makeCtx({ headers: {} });
  if (!c) { console.error('Thiếu SUPABASE_URL / SUPABASE_SERVICE_KEY'); process.exit(1); }
  const rows = await G.sget(c, 'name_owners?select=*&limit=5000');
  const bad = rows.filter(r => {
    const priv = /^b:/.test(String(r.name_key || '')) || r.via === 'bypass' || r.via === 'admin';
    const a = G.analyzeName(r.visitor_name || '');
    return !priv && !a.ok && a.code !== 'needtag';   // 'needtag' = ghim "Bảo" cũ chưa có đuôi ngày: KHÔNG thu hồi (dùng scripts/migrate-roster.js)
  });
  console.log('Tổng ghim: ' + rows.length + ' · không còn hợp lệ: ' + bad.length + (apply ? '  (ĐANG XÓA)' : '  (chỉ liệt kê — thêm --apply để xóa)'));
  for (const r of bad) {
    console.log(' - ' + JSON.stringify(r.visitor_name) + '  mã máy ' + r.vid);
    if (!apply) continue;
    await G.sdel(c, 'name_owners', 'vid=eq.' + encodeURIComponent(r.vid));
    try { await G.supsert(c, 'rename_flags', 'visitor_id', { visitor_id: r.vid, visitor_name: r.visitor_name || '', created_at: c.nowIso }); } catch (e) { console.error('   không bật được cờ nhập lại:', e.message); }
  }
  console.log(apply ? 'Xong.' : 'Chưa sửa gì.');
})().catch(e => { console.error(e); process.exit(1); });
