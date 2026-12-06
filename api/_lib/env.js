// Chuẩn hóa biến môi trường để code cũ (SUPABASE_*) chạy được trên Neon.
//  1) Có NEON_URL + NEON_SERVICE_KEY  -> dùng Neon Data API (REST) như cũ.
//  2) Không có service key nhưng có DATABASE_URL -> nối THẲNG Postgres của Neon (api/_lib/pgrest.js).
const e = process.env;
if (!e.SUPABASE_URL && e.NEON_URL) e.SUPABASE_URL = e.NEON_URL;
if (!e.SUPABASE_SERVICE_KEY && e.NEON_SERVICE_KEY) e.SUPABASE_SERVICE_KEY = e.NEON_SERVICE_KEY;
if (!e.SUPABASE_SERVICE_KEY && (e.DATABASE_URL || e.DATABASE_URL_UNPOOLED)) {
  try {
    const P = require('./pgrest');
    e.SUPABASE_URL = 'https://pg.local';
    e.SUPABASE_SERVICE_KEY = 'direct-postgres';
    P.install();
  } catch (err) {
    console.error('[env] không bật được chế độ Postgres trực tiếp:', err && err.message);
  }
}
