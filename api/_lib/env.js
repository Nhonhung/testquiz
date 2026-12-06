// Alias: dùng NEON_URL / NEON_SERVICE_KEY nếu chưa đặt SUPABASE_URL / SUPABASE_SERVICE_KEY
if (!process.env.SUPABASE_URL && process.env.NEON_URL) process.env.SUPABASE_URL = process.env.NEON_URL;
if (!process.env.SUPABASE_SERVICE_KEY && process.env.NEON_SERVICE_KEY) process.env.SUPABASE_SERVICE_KEY = process.env.NEON_SERVICE_KEY;
