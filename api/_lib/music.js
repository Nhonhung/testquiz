// api/_lib/music.js — Nhạc Admin gắn (dùng CHUNG cho /api/status, /api/announce?kind=music, và Bot Discord /nhac · /qnhac)
// Thư mục bắt đầu bằng "_" nên Vercel KHÔNG tính thêm Serverless Function (giữ nguyên giới hạn gói Hobby).
'use strict';
const G = require('./guard');

let Core;
try { Core = require('./duelcore'); } catch (e) {
  Core = {
    esc: s => String(s == null ? '' : s).replace(/[*_~`|>\\]/g, m => '\\' + m).replace(/@/g, '@\u200b'),
    discordActor: it => ({ id: (it.member && it.member.user && it.member.user.id) || (it.user && it.user.id) || '', name: (it.member && it.member.user && it.member.user.username) || (it.user && it.user.username) || 'admin' }),
    logEvent: async (c, ev) => { try { G.webhook({ title: G.CONFIG.prefix + '🎵 ' + (ev.action || 'nhac'), color: 0x8b7dff, timestamp: new Date().toISOString(), fields: [{ name: 'Bởi', value: (ev.actor && ev.actor.name) || 'admin', inline: true }, { name: 'Chi tiết', value: String(ev.desc || '—').slice(0, 900) }] }); } catch (x) {} }
  };
}

const COLS = 'id,url,title,lyrics_query,created_at,by_admin';
const YT_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtu.be', 'youtube-nocookie.com', 'www.youtube-nocookie.com']);
const SP_HOSTS = new Set(['open.spotify.com']);
const SC_HOSTS = new Set(['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com', 'on.soundcloud.com']);
const SC_BAD_ROOTS = new Set(['discover', 'stream', 'search', 'you', 'upload', 'settings', 'messages', 'notifications', 'people', 'pages', 'charts', 'terms-of-use', 'imprint']);
const PROV_LABEL = { youtube: 'YouTube', spotify: 'Spotify', soundcloud: 'SoundCloud', audio: 'Audio trực tiếp' };

const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

function isPrivateHost(h) {
  h = String(h || '').toLowerCase();
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.includes(':')) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) return true;   // không nhận IP trần cho link nhạc công khai
  return !h.includes('.');
}

function parseUrl(raw) {
  let s = str(raw, 600);
  if (!s) return { ok: false, message: 'Thiếu link nhạc.' };
  const ext = s.match(/https?:\/\/[^\s"'<>]+/i);
  if (ext) s = ext[0].replace(/[),.;!?]+$/, '');
  else if (/^(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com|open\.spotify\.com|soundcloud\.com|on\.soundcloud\.com)\//i.test(s)) {
    s = 'https://' + s;
  }
  if (/^http:\/\//i.test(s)) s = 'https://' + s.slice(7);
  let u;
  try { u = new URL(s); } catch (e) { return { ok: false, message: 'Link không đúng định dạng URL (hãy dán link YouTube, Spotify, SoundCloud hoặc .mp3).' }; }
  if (u.protocol !== 'https:') return { ok: false, message: 'Chỉ cho phép link bảo mật https://.' };
  if (u.username || u.password) return { ok: false, message: 'Link không hợp lệ.' };
  const host = u.hostname.toLowerCase();
  if (isPrivateHost(host)) return { ok: false, message: 'Tên miền không được phép.' };

  // 1) YouTube
  if (YT_HOSTS.has(host)) {
    let vid = '';
    if (host === 'youtu.be' || host === 'www.youtu.be') {
      vid = (u.pathname.split('/').filter(Boolean)[0] || '');
    } else if (/^\/watch\/?$/.test(u.pathname)) {
      vid = u.searchParams.get('v') || '';
    } else {
      const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})(?:\/|$)/);
      if (m) vid = m[1];
      else if (u.searchParams.get('v')) vid = u.searchParams.get('v');
    }
    if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) return { ok: false, message: 'Link YouTube thiếu mã video hợp lệ (11 ký tự).' };
    return { ok: true, provider: 'youtube', id: vid, kind: 'video', url: 'https://www.youtube.com/watch?v=' + vid };
  }

  // 2) Spotify
  if (SP_HOSTS.has(host)) {
    const m = u.pathname.match(/^(?:\/intl-[a-z]{2,5}(?:-[a-z]{2,5})?)?\/(track|playlist|album)\/([A-Za-z0-9]{10,40})(?:\/|$)/i);
    if (!m) return { ok: false, message: 'Link Spotify cần là bài hát (track), album hoặc playlist.' };
    const kind = m[1].toLowerCase(), id = m[2];
    return { ok: true, provider: 'spotify', kind, id, url: 'https://open.spotify.com/' + kind + '/' + id };
  }

  // 3) SoundCloud
  if (SC_HOSTS.has(host)) {
    const segs = u.pathname.split('/').filter(Boolean);
    if (host === 'on.soundcloud.com') {
      if (segs.length !== 1 || !/^[A-Za-z0-9_-]{3,40}$/.test(segs[0])) return { ok: false, message: 'Link rút gọn on.soundcloud.com không hợp lệ.' };
      return { ok: true, provider: 'soundcloud', kind: 'short', id: segs[0], url: 'https://on.soundcloud.com/' + segs[0] };
    }
    if (segs.length < 2 || SC_BAD_ROOTS.has(segs[0].toLowerCase())) return { ok: false, message: 'Link SoundCloud cần trỏ tới một bài hát hoặc playlist cụ thể.' };
    const cleanPath = '/' + segs.slice(0, 4).map(x => encodeURIComponent(decodeURIComponent(x))).join('/');
    return { ok: true, provider: 'soundcloud', kind: segs[1] === 'sets' ? 'playlist' : 'track', id: segs.slice(0, 3).join('/'), url: 'https://soundcloud.com' + cleanPath };
  }

  // 4) File âm thanh trực tiếp (.mp3 / .m4a / .ogg)
  if (/\.(mp3|m4a|ogg)$/i.test(u.pathname)) {
    const last = decodeURIComponent(u.pathname.split('/').pop() || 'audio').replace(/\.(mp3|m4a|ogg)$/i, '');
    return { ok: true, provider: 'audio', kind: 'file', id: str(last, 80) || 'audio', url: u.toString() };
  }

  return { ok: false, message: 'Chỉ hỗ trợ link https từ YouTube, Spotify, SoundCloud hoặc file .mp3/.m4a/.ogg.' };
}

function fallbackTitle(p) {
  if (p.provider === 'audio') return str(p.id.replace(/[_-]+/g, ' '), 80) || 'Nhạc nền';
  if (p.provider === 'soundcloud' && p.kind !== 'short') {
    const last = p.id.split('/').pop() || '';
    return str(decodeURIComponent(last).replace(/[_-]+/g, ' '), 80) || 'SoundCloud';
  }
  return (PROV_LABEL[p.provider] || 'Nhạc') + ' · ' + p.id.slice(0, 12);
}

async function resolveMeta(c, p) {
  if (!c || !c.base || /\/\/sb\.test\b/.test(c.base) || p.provider === 'audio') return { title: '', url: p.url };
  let ep = '';
  if (p.provider === 'youtube') ep = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(p.url);
  else if (p.provider === 'spotify') ep = 'https://open.spotify.com/oembed?url=' + encodeURIComponent(p.url);
  else if (p.provider === 'soundcloud') ep = 'https://soundcloud.com/oembed?format=json&url=' + encodeURIComponent(p.url);
  if (!ep) return { title: '', url: p.url };
  const ac = typeof AbortController === 'function' ? new AbortController() : null;
  const tm = ac ? setTimeout(() => ac.abort(), 1800) : 0;
  try {
    const r = await fetch(ep, { headers: { Accept: 'application/json' }, signal: ac ? ac.signal : undefined });
    clearTimeout(tm);
    if (!r.ok) return { title: '', url: p.url };
    const j = await r.json().catch(() => null);
    if (!j || Array.isArray(j) || typeof j !== 'object') return { title: '', url: p.url };
    let title = str(j.title, 100);
    if (title && j.author_name && p.provider === 'youtube' && !title.toLowerCase().includes(String(j.author_name).toLowerCase())) {
      title = str(title + ' — ' + str(j.author_name, 40), 110);
    }
    return { title, url: p.url };
  } catch (e) { clearTimeout(tm); return { title: '', url: p.url }; }
}

let cache = { at: 0, key: '', cur: null };
function bust() { cache.at = 0; }

function pub(r) {
  if (!r || !r.id || !r.url) return null;
  return {
    id: r.id,
    url: String(r.url),
    title: String(r.title || ''),
    lyrics_query: String(r.lyrics_query || ''),
    at: r.created_at || null
  };
}

// Đọc bài nhạc đang gắn (cache 3 giây giống announce.listActive). KHÔNG BAO GIỜ ném lỗi kể cả khi chưa tạo bảng music_push.
async function current(c) {
  try {
    if (!c || !c.base) return null;
    const now = Date.now();
    if (now - cache.at < 3000 && cache.key === c.base) return cache.cur;
    const q = 'music_push?select=' + COLS + '&active=eq.true&order=id.desc&limit=1';
    const r = await fetch(c.base + q, { headers: c.H, cache: 'no-store' });
    if (!r.ok) { cache = { at: now, key: c.base, cur: null }; return null; }
    const rows = await r.json().catch(() => []);
    const cur = Array.isArray(rows) && rows[0] ? pub(rows[0]) : null;
    cache = { at: now, key: c.base, cur };
    return cur;
  } catch (e) { return null; }
}

async function dbFail(r) {
  const t = await r.text().catch(() => '');
  const missing = r.status === 404 || /PGRST205|42P01|does not exist|schema cache/i.test(t);
  return {
    ok: false, status: missing ? 503 : 502,
    code: missing ? 'table_missing' : 'db',
    message: missing ? 'Chưa tạo bảng music_push — chạy file supabase_music.sql trong Supabase (SQL Editor).' : 'Lỗi database (' + r.status + ').'
  };
}

async function pushTrack(c, opts) {
  opts = opts || {};
  const p = parseUrl(opts.url);
  if (!p.ok) return { ok: false, status: 400, code: 'bad_url', message: p.message };
  let title = str(opts.title, 110);
  const lyrics_query = str(opts.lyrics_query, 110);
  const by_admin = str(opts.by_admin, 60) || 'admin';
  if (!title) {
    const meta = await resolveMeta(c, p);
    title = meta.title || fallbackTitle(p);
  }
  const off = await fetch(c.base + 'music_push?active=eq.true', { method: 'PATCH', headers: c.H, body: JSON.stringify({ active: false }) });
  if (!off.ok) return dbFail(off);
  const row = { url: p.url, title, lyrics_query, by_admin, active: true };
  const r = await fetch(c.base + 'music_push', {
    method: 'POST',
    headers: Object.assign({ Prefer: 'return=representation' }, c.H),
    body: JSON.stringify(row)
  });
  if (!r.ok) return dbFail(r);
  const out = await r.json().catch(() => []);
  const saved = (Array.isArray(out) && out[0]) ? out[0] : Object.assign({ id: Date.now(), created_at: new Date().toISOString() }, row);
  const resPub = pub(saved);
  cache = { at: Date.now(), key: c.base, cur: resPub };
  return { ok: true, music: resPub, provider: p.provider };
}

async function clearTrack(c) {
  const chk = await fetch(c.base + 'music_push?select=' + COLS + '&active=eq.true&order=id.desc&limit=5', { headers: c.H, cache: 'no-store' });
  if (!chk.ok) return dbFail(chk);
  const activeRows = await chk.json().catch(() => []);
  if (!Array.isArray(activeRows) || !activeRows.length) {
    cache = { at: Date.now(), key: c.base, cur: null };
    return { ok: true, already: true, stopped: 0, prev: null };
  }
  const r = await fetch(c.base + 'music_push?active=eq.true', { method: 'PATCH', headers: c.H, body: JSON.stringify({ active: false }) });
  if (!r.ok) return dbFail(r);
  cache = { at: Date.now(), key: c.base, cur: null };
  return { ok: true, already: false, stopped: activeRows.length, prev: pub(activeRows[0]) };
}

async function listRecent(c, limit) {
  const n = Math.max(1, Math.min(25, parseInt(limit, 10) || 10));
  const r = await fetch(c.base + 'music_push?select=' + COLS + ',active&order=id.desc&limit=' + n, { headers: c.H, cache: 'no-store' });
  if (!r.ok) return dbFail(r);
  const rows = await r.json().catch(() => []);
  return { ok: true, rows: Array.isArray(rows) ? rows : [] };
}

async function replayById(c, id, overrides, by_admin) {
  const num = parseInt(id, 10);
  if (!(num > 0)) return { ok: false, status: 400, code: 'bad_id', message: 'Mã bài nhạc không hợp lệ.' };
  const r = await fetch(c.base + 'music_push?select=' + COLS + '&id=eq.' + num + '&limit=1', { headers: c.H, cache: 'no-store' });
  if (!r.ok) return dbFail(r);
  const rows = await r.json().catch(() => []);
  const src = Array.isArray(rows) && rows[0] ? rows[0] : null;
  if (!src) return { ok: false, status: 404, code: 'not_found', message: 'Không tìm thấy bài nhạc #' + num + ' trong lịch sử.' };
  return pushTrack(c, {
    url: src.url,
    title: (overrides && overrides.title) || src.title,
    lyrics_query: (overrides && overrides.lyrics_query != null && overrides.lyrics_query !== '') ? overrides.lyrics_query : src.lyrics_query,
    by_admin: by_admin || 'admin'
  });
}

async function updateCurrentMeta(c, opts, by_admin) {
  const chk = await fetch(c.base + 'music_push?select=' + COLS + '&active=eq.true&order=id.desc&limit=1', { headers: c.H, cache: 'no-store' });
  if (!chk.ok) return dbFail(chk);
  const rows = await chk.json().catch(() => []);
  const cur = Array.isArray(rows) && rows[0] ? rows[0] : null;
  if (!cur) return { ok: false, status: 404, code: 'no_active', message: 'Hiện chưa có bài nhạc nào đang gắn. Hãy nhập thêm `url:` hoặc `id:` để phát bài mới.' };
  return pushTrack(c, {
    url: cur.url,
    title: opts.title || cur.title,
    lyrics_query: opts.lyrics_query != null && opts.lyrics_query !== '' ? opts.lyrics_query : cur.lyrics_query,
    by_admin: by_admin || cur.by_admin || 'admin'
  });
}

/* ===== Lệnh Discord: /nhac, /themnhac, /changenhac, /tatnhac (và bản /q* cho quizgame) ===== */
async function execMusicAction(it, H, action, opt) {
  const { reply, eph, errEmbed, infoEmbed, okEmbed, checkAdmin, denyMsg } = H;
  const c = G.makeCtx({ headers: {} });
  if (!c) return eph('', { embeds: [errEmbed('⚙️ Thiếu cấu hình', 'Thiếu SUPABASE_URL / SUPABASE_SERVICE_KEY.')] });
  const a = checkAdmin(it);
  const actor = Core.discordActor(it);
  const pfx = '/' + (G.CONFIG.cmd || '');
  if (!a.ok) {
    await Core.logEvent(c, { room: '—', actor, action: 'discord_denied', desc: 'Lệnh nhạc (' + action + ') bị từ chối: không phải OP', result: 'denied', idem: 'dcdeny:' + actor.id + ':mus:' + Math.floor(Date.now() / 60000) }).catch(() => {});
    return denyMsg(a, 'lệnh');
  }
  const bad = r => eph('', { embeds: [errEmbed('⛔ Không thực hiện được', r.message || r.code || 'lỗi')] });
  const ts = iso => iso ? '<t:' + Math.floor(new Date(iso).getTime() / 1000) + ':R>' : 'vừa xong';

  try {
    if (action === 'phat' || action === 'them') {
      const r = await pushTrack(c, { url: opt.url, title: opt.ten, lyrics_query: opt.loi, by_admin: actor.name });
      if (!r.ok) return bad(r);
      const m = r.music;
      await Core.logEvent(c, { room: '—', actor, action: 'music_push', desc: 'OP gắn nhạc #' + m.id + ': ' + G.cut(m.title, 80), meta: { id: m.id, provider: r.provider, url: m.url }, idem: 'mpush:' + m.id + ':' + actor.id }).catch(() => {});
      return reply('', { flags: 64, embeds: [okEmbed('🎵 Đã gắn & phát nhạc #' + m.id, [
        { name: 'Bài hát', value: Core.esc(G.cut(m.title || '—', 110)), inline: true },
        { name: 'Nguồn', value: PROV_LABEL[r.provider] || r.provider, inline: true },
        { name: 'Tìm lời (LRCLIB)', value: Core.esc(G.cut(m.lyrics_query || '(tự động theo tên bài)', 110)), inline: true },
        { name: 'Link', value: m.url, inline: false }
      ], 'Đổi bài nhanh bằng `' + pfx + 'changenhac` hoặc gỡ bằng `' + pfx + 'tatnhac`.')] });
    }
    if (action === 'change' || action === 'doi') {
      let r;
      if (opt.url) {
        r = await pushTrack(c, { url: opt.url, title: opt.ten, lyrics_query: opt.loi, by_admin: actor.name });
      } else if (opt.id) {
        r = await replayById(c, opt.id, { title: opt.ten, lyrics_query: opt.loi }, actor.name);
      } else if (opt.ten || opt.loi) {
        r = await updateCurrentMeta(c, { title: opt.ten, lyrics_query: opt.loi }, actor.name);
      } else {
        return eph('', { embeds: [errEmbed('⚠️ Thiếu tham số', 'Nhập `url:` (đổi bài mới), `id:` (chọn bài cũ có gợi ý), hoặc `ten:` / `loi:` (sửa tên/lời bài đang phát).')] });
      }
      if (!r.ok) return bad(r);
      const m = r.music;
      await Core.logEvent(c, { room: '—', actor, action: 'music_change', desc: 'OP đổi nhạc sang #' + m.id + ': ' + G.cut(m.title, 80), meta: { id: m.id, url: m.url }, idem: 'mchg:' + m.id + ':' + actor.id }).catch(() => {});
      return reply('', { flags: 64, embeds: [okEmbed('🔄 Đã đổi nhạc đang phát (#' + m.id + ')', [
        { name: 'Bài hát mới', value: Core.esc(G.cut(m.title || '—', 110)), inline: true },
        { name: 'Nguồn', value: PROV_LABEL[r.provider] || r.provider || 'Nhạc', inline: true },
        { name: 'Lời nhạc', value: Core.esc(G.cut(m.lyrics_query || '(tự động)', 110)), inline: true },
        { name: 'Link', value: m.url, inline: false }
      ], 'Toàn bộ người đang mở web sẽ tự động chuyển sang bài này trong vài giây.')] });
    }
    if (action === 'phatlai') {
      const r = await replayById(c, opt.id, { title: opt.ten, lyrics_query: opt.loi }, actor.name);
      if (!r.ok) return bad(r);
      const m = r.music;
      await Core.logEvent(c, { room: '—', actor, action: 'music_replay', desc: 'OP phát lại nhạc #' + m.id + ': ' + G.cut(m.title, 80), meta: { id: m.id }, idem: 'mrep:' + m.id + ':' + actor.id }).catch(() => {});
      return reply('', { flags: 64, embeds: [okEmbed('🔁 Đã phát lại bài nhạc #' + m.id, [
        { name: 'Bài hát', value: Core.esc(G.cut(m.title || '—', 110)), inline: true },
        { name: 'Link', value: m.url, inline: false }
      ])] });
    }
    if (action === 'dung') {
      const r = await clearTrack(c);
      if (!r.ok) return bad(r);
      if (!r.already && r.prev) {
        await Core.logEvent(c, { room: '—', actor, action: 'music_stop', desc: 'OP gỡ nhạc #' + r.prev.id + ': ' + G.cut(r.prev.title, 80), meta: { id: r.prev.id }, idem: 'mstop:' + r.prev.id + ':' + Math.floor(Date.now() / 5000) }).catch(() => {});
      }
      return reply('', { flags: 64, embeds: [okEmbed(r.already ? 'ℹ️ Hiện không có bài nhạc nào đang gắn' : '⏹ Đã gỡ nhạc gắn #' + (r.prev ? r.prev.id : ''), r.prev ? [{ name: 'Bài vừa gỡ', value: Core.esc(G.cut(r.prev.title, 100)) }] : [])] });
    }
    if (action === 'xem' || action === 'status') {
      bust();
      const chk = await fetch(c.base + 'music_push?select=' + COLS + '&active=eq.true&order=id.desc&limit=1', { headers: c.H, cache: 'no-store' });
      if (!chk.ok) return bad(await dbFail(chk));
      const rows = await chk.json().catch(() => []);
      const cur = Array.isArray(rows) && rows[0] ? rows[0] : null;
      if (!cur) return reply('', { flags: 64, embeds: [infoEmbed('🎵 Trạng thái nhạc trên web', '_Hiện không có bài nhạc nào đang gắn._\nDùng `' + pfx + 'themnhac url:...` để phát nhạc cho cả lớp.')] });
      const p = parseUrl(cur.url);
      return reply('', { flags: 64, embeds: [infoEmbed('🎵 Nhạc đang gắn (#' + cur.id + ')', [
        '🎶 **' + Core.esc(G.cut(cur.title || '—', 110)) + '**',
        '🔗 ' + cur.url,
        '📡 Nguồn: **' + (PROV_LABEL[p.provider] || 'Khác') + '** · Bởi: `' + Core.esc(cur.by_admin || 'admin') + '` · Lúc: ' + ts(cur.created_at),
        cur.lyrics_query ? '📝 Từ khóa lời nhạc: `' + Core.esc(cur.lyrics_query) + '`' : '📝 Lời nhạc: _tự tìm theo tên bài_'
      ].join('\n'))] });
    }
    if (action === 'lichsu') {
      const r = await listRecent(c, 10);
      if (!r.ok) return bad(r);
      if (!r.rows.length) return reply('', { flags: 64, embeds: [infoEmbed('🕘 Lịch sử nhạc OP', '_Chưa có bài nhạc nào từng được gắn._')] });
      const desc = r.rows.map(x => (x.active ? '🟢 ' : '▫️ ') + '`#' + x.id + '` **' + Core.esc(G.cut(x.title || '—', 65)) + '** · ' + ts(x.created_at) + '\n╰ <' + x.url + '>').join('\n\n').slice(0, 3800);
      return reply('', { flags: 64, embeds: [infoEmbed('🕘 10 bài nhạc OP gắn gần nhất', desc + '\n\n💡 Đổi nhanh lại bài cũ bằng `' + pfx + 'changenhac id:<số>`')] });
    }
  } catch (e) {
    return eph('', { embeds: [errEmbed('⚠️ Có lỗi xảy ra', (e && e.message) || 'unknown')] });
  }
  return eph('', { embeds: [errEmbed('❓ Module không tồn tại', 'Dùng `' + pfx + 'nhac phat | doi | lichsu | phatlai | dung | xem`.')] });
}

async function cmd(it, H) {
  const o0 = ((it.data && it.data.options) || [])[0];
  const sub = o0 && o0.type === 1 ? o0.name : '';
  const opt = o0 && o0.type === 1 ? Object.fromEntries((o0.options || []).map(x => [x.name, x.value])) : {};
  return execMusicAction(it, H, sub, opt);
}

function flatOpts(it) {
  return Object.fromEntries(((it.data && it.data.options) || []).filter(x => x.type !== 1).map(x => [x.name, x.value]));
}

async function autocomplete(it, H) {
  const none = { type: 8, data: { choices: [] } };
  const c = G.makeCtx({ headers: {} });
  if (!c || (H && H.checkAdmin && !H.checkAdmin(it).ok)) return none;
  const r = await listRecent(c, 25);
  if (!r.ok) return none;
  const rawOpts = (it.data && it.data.options) || [];
  const subOpts = (rawOpts[0] && rawOpts[0].type === 1) ? (rawOpts[0].options || []) : rawOpts;
  const foc = subOpts.find(x => x.focused) || {};
  const q = String(foc.value || '').toLowerCase();
  const choices = r.rows
    .filter(x => !q || String(x.id).startsWith(q) || String(x.title || '').toLowerCase().includes(q))
    .slice(0, 25)
    .map(x => ({ name: ((x.active ? '🟢 ' : '') + '#' + x.id + ' · ' + (x.title || x.url)).slice(0, 100), value: x.id }));
  return { type: 8, data: { choices } };
}

function forDiscord(H) {
  return {
    cmd: it => cmd(it, H),
    themnhac: it => execMusicAction(it, H, 'them', flatOpts(it)),
    changenhac: it => execMusicAction(it, H, 'change', flatOpts(it)),
    tatnhac: it => execMusicAction(it, H, 'dung', {}),
    autocomplete: it => autocomplete(it, H)
  };
}

module.exports = { COLS, PROV_LABEL, parseUrl, bust, current, listRecent, pushTrack, clearTrack, cmd, autocomplete, forDiscord };
