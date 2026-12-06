// Chuẩn hóa biến môi trường để code cũ (SUPABASE_*) chạy được trên Neon.
//  1) Có DATABASE_URL (Neon) -> nối THẲNG Postgres (api/_lib/pgrest.js). ƯU TIÊN, bỏ qua NEON_SERVICE_KEY/NEON_URL.
//  2) Không có DATABASE_URL nhưng có NEON_URL + NEON_SERVICE_KEY -> dùng Neon Data API (REST).
const e = process.env;
const dbUrl = String(e.DATABASE_URL || e.DATABASE_URL_UNPOOLED || '').trim();
if (dbUrl) {
  try {
    if (!e.DATABASE_URL) e.DATABASE_URL = dbUrl;
    const P = require('./pgrest');
    e.SUPABASE_URL = 'https://pg.local';
    e.SUPABASE_SERVICE_KEY = 'direct-postgres';
    P.install();
  } catch (err) {
    console.error('[env] không bật được chế độ Postgres trực tiếp:', err && err.message);
  }
} else {
  if (!e.SUPABASE_URL && e.NEON_URL) e.SUPABASE_URL = e.NEON_URL;
  if (!e.SUPABASE_SERVICE_KEY && e.NEON_SERVICE_KEY) e.SUPABASE_SERVICE_KEY = e.NEON_SERVICE_KEY;
}
