/*! zls-music.js — Trình phát nhạc đa nguồn + hàng chờ cá nhân + lời nhạc nền + Admin gắn nhạc (dùng chung cho 2 web)
 *  Hỗ trợ: YouTube · Spotify · SoundCloud · File .mp3/.m4a/.ogg (giữ nguyên fallback data-src trên thẻ <script>)
 *  Bảo mật: Chỉ nhận https:// + allowlist tên miền chính thức · Không bao giờ dùng innerHTML với dữ liệu động
 *  API: ZMusic.toggle() · play() · pause() · next() · prev() · backToPrevious() · setVolume(0..1)
 *       ZMusic.collapse(bool) · openDrawer(bool) · addTrack(url, opts) · push(musicObj) · parseUrl(url) · parseLrc(str) */
(function () {
  'use strict';
  if (window.ZMusic) return;

  var doc = document, root = doc.documentElement;
  var me = doc.currentScript || doc.querySelector('script[src*="zls-music"]');
  function attr(n, d) { var v = me && me.getAttribute(n); return v == null || v === '' ? d : v; }

  var DEF_SRC = attr('data-src', 'nhac.mp3');
  var DEF_TITLE = attr('data-title', 'Nhạc nền');
  var DEF_VOL = clamp(parseFloat(attr('data-volume', '0.4')), 0, 1, 0.4);
  var AUTO_COL = parseInt(attr('data-autocollapse', '6000'), 10) || 0;
  var KEY = 'zls_music_';
  var MAX_QUEUE = 80;

  function clamp(v, a, b, d) { if (v == null || v === '') return d; v = +v; return isFinite(v) ? Math.min(b, Math.max(a, v)) : d; }
  function cleanStr(v, n) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 120); }
  function ls(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(KEY + k);
      localStorage.setItem(KEY + k, String(v));
    } catch (e) {}
    return null;
  }
  function lsRaw(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      localStorage.setItem(k, String(v));
    } catch (e) {}
    return null;
  }
  function ssRaw(k, v) {
    try {
      if (v === undefined) return sessionStorage.getItem(k);
      sessionStorage.setItem(k, String(v));
    } catch (e) {}
    return null;
  }
  function jparse(s, d) { try { var v = JSON.parse(s); return v == null ? d : v; } catch (e) { return d; } }
  function lite() {
    return root.classList.contains('zls-lite') || !!(window.ZPerf && window.ZPerf.lite) ||
      !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function fmtSec(s) {
    s = Math.max(0, Math.floor(+s || 0));
    var m = Math.floor(s / 60), r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  /* ─────────────────── DOM an toàn (KHÔNG innerHTML dữ liệu động) ─────────────────── */
  function h(tag, cls, txt, attrs) {
    var el = doc.createElement(tag);
    if (cls) el.className = cls;
    if (txt != null && txt !== '') el.textContent = String(txt);
    if (attrs) { for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k) && attrs[k] != null) el.setAttribute(k, String(attrs[k])); }
    return el;
  }
  function svgIcon(paths, cls) {
    var ns = 'http://www.w3.org/2000/svg', s = doc.createElementNS(ns, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    if (cls) s.setAttribute('class', cls);
    for (var i = 0; i < paths.length; i++) {
      var p = doc.createElementNS(ns, 'path');
      p.setAttribute('d', paths[i]);
      s.appendChild(p);
    }
    return s;
  }
  function clearChildren(el) { while (el && el.firstChild) el.removeChild(el.firstChild); }

  /* ─────────────────── Kiểm tra & phân tích URL nghiêm ngặt ─────────────────── */
  var YT_HOSTS = { 'youtube.com': 1, 'www.youtube.com': 1, 'm.youtube.com': 1, 'music.youtube.com': 1, 'youtu.be': 1, 'www.youtu.be': 1, 'youtube-nocookie.com': 1, 'www.youtube-nocookie.com': 1 };
  var SP_HOSTS = { 'open.spotify.com': 1 };
  var SC_HOSTS = { 'soundcloud.com': 1, 'www.soundcloud.com': 1, 'm.soundcloud.com': 1, 'on.soundcloud.com': 1 };
  var SC_BAD = { discover: 1, stream: 1, search: 1, you: 1, upload: 1, settings: 1, messages: 1, notifications: 1, people: 1, pages: 1, charts: 1 };
  var PROV_NAME = { youtube: 'YouTube', spotify: 'Spotify', soundcloud: 'SoundCloud', audio: 'MP3' };

  function isPrivateHost(host) {
    host = String(host || '').toLowerCase();
    if (!host || host === 'localhost' || /\.localhost$|\.local$/.test(host) || host.indexOf(':') >= 0) return true;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return true;
    return host.indexOf('.') < 0;
  }

  function parseUrl(raw, allowDefaultRel) {
    var s = cleanStr(raw, 600);
    if (!s) return { ok: false, message: 'Hãy dán link nhạc vào ô.' };
    if (allowDefaultRel && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s) && /\.(mp3|m4a|ogg)(\?.*)?$/i.test(s)) {
      var fn0 = cleanStr(decodeURIComponent(s.split('/').pop().split('?')[0]).replace(/\.(mp3|m4a|ogg)$/i, ''), 80) || 'Nhạc nền';
      return { ok: true, provider: 'audio', kind: 'file', id: fn0, url: s };
    }
    var extracted = s.match(/https?:\/\/[^\s"'<>]+/i);
    if (extracted) s = extracted[0].replace(/[),.;!?]+$/, '');
    else if (/^(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com|open\.spotify\.com|soundcloud\.com|on\.soundcloud\.com)\//i.test(s)) {
      s = 'https://' + s;
    }
    if (/^http:\/\//i.test(s)) s = 'https://' + s.slice(7);
    var u;
    try { u = new URL(s); } catch (e) { return { ok: false, message: 'Link không hợp lệ (hãy dán link YouTube, Spotify hoặc SoundCloud).' }; }
    if (u.protocol !== 'https:') return { ok: false, message: 'Chỉ cho phép link bảo mật https://.' };
    if (u.username || u.password) return { ok: false, message: 'Link không hợp lệ.' };
    var host = u.hostname.toLowerCase();
    if (isPrivateHost(host)) return { ok: false, message: 'Tên miền không được phép.' };

    if (YT_HOSTS[host]) {
      var vid = '';
      if (host === 'youtu.be' || host === 'www.youtu.be') vid = (u.pathname.split('/').filter(Boolean)[0] || '');
      else if (/^\/watch\/?$/.test(u.pathname)) vid = u.searchParams.get('v') || '';
      else {
        var my = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})(?:\/|$)/);
        if (my) vid = my[1];
        else if (u.searchParams.get('v')) vid = u.searchParams.get('v');
      }
      if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) return { ok: false, message: 'Link YouTube thiếu mã video hợp lệ.' };
      return { ok: true, provider: 'youtube', kind: 'video', id: vid, url: 'https://www.youtube.com/watch?v=' + vid };
    }

    if (SP_HOSTS[host]) {
      var ms = u.pathname.match(/^(?:\/intl-[a-z]{2,5}(?:-[a-z]{2,5})?)?\/(track|playlist|album)\/([A-Za-z0-9]{10,40})(?:\/|$)/i);
      if (!ms) return { ok: false, message: 'Link Spotify cần là track, playlist hoặc album.' };
      var sk = ms[1].toLowerCase(), sid = ms[2];
      return { ok: true, provider: 'spotify', kind: sk, id: sid, url: 'https://open.spotify.com/' + sk + '/' + sid };
    }

    if (SC_HOSTS[host]) {
      var segs = u.pathname.split('/').filter(Boolean);
      if (host === 'on.soundcloud.com') {
        if (segs.length !== 1 || !/^[A-Za-z0-9_-]{3,40}$/.test(segs[0])) return { ok: false, message: 'Link on.soundcloud.com không hợp lệ.' };
        return { ok: true, provider: 'soundcloud', kind: 'short', id: segs[0], url: 'https://on.soundcloud.com/' + segs[0] };
      }
      if (segs.length < 2 || SC_BAD[segs[0].toLowerCase()]) return { ok: false, message: 'Link SoundCloud cần trỏ tới bài hát hoặc playlist.' };
      var cp = '/' + segs.slice(0, 4).map(function (x) { return encodeURIComponent(decodeURIComponent(x)); }).join('/');
      return { ok: true, provider: 'soundcloud', kind: segs[1] === 'sets' ? 'playlist' : 'track', id: segs.slice(0, 3).join('/'), url: 'https://soundcloud.com' + cp };
    }

    if (/\.(mp3|m4a|ogg)$/i.test(u.pathname)) {
      var fn = cleanStr(decodeURIComponent((u.pathname.split('/').pop() || 'audio')).replace(/\.(mp3|m4a|ogg)$/i, ''), 80) || 'audio';
      return { ok: true, provider: 'audio', kind: 'file', id: fn, url: u.toString() };
    }

    return { ok: false, message: 'Chỉ hỗ trợ link https từ YouTube, Spotify, SoundCloud hoặc file .mp3/.m4a/.ogg.' };
  }

  function guessTitle(p) {
    if (p.provider === 'audio') return cleanStr(p.id.replace(/[_-]+/g, ' '), 90) || DEF_TITLE;
    if (p.provider === 'soundcloud' && p.kind !== 'short') {
      var slug = p.id.split('/').pop() || '';
      var humanSlug = cleanStr(decodeURIComponent(slug).replace(/[_-]+/g, ' '), 90);
      return humanSlug ? ('SoundCloud · ' + humanSlug) : 'SoundCloud';
    }
    return (PROV_NAME[p.provider] || 'Nhạc') + ' · ' + p.id.slice(0, 11);
  }

  function isAutoPlaceholderTitle(ttl, p) {
    var s = cleanStr(ttl, 120);
    if (!s || /^https?:\/\//i.test(s) || /^(YouTube|Spotify|SoundCloud|Nhạc)\s*·/i.test(s)) return true;
    if (p && p.provider === 'soundcloud' && p.id) {
      var slug = cleanStr(decodeURIComponent((p.id.split('/').pop() || '')).replace(/[_-]+/g, ' '), 90);
      if (slug && s.toLowerCase() === slug.toLowerCase()) return true;
    }
    return false;
  }

  function sanitizeTrack(raw, allowRel) {
    if (!raw || typeof raw !== 'object') return null;
    var p = parseUrl(raw.url, allowRel);
    if (!p.ok) return null;
    var rawTtl = cleanStr(raw.title, 110);
    var userNamed = raw.userNamed === true || (!!rawTtl && raw.userNamed !== false && !isAutoPlaceholderTitle(rawTtl, p) && !raw.isDefault);
    return {
      uid: cleanStr(raw.uid, 40) || ('t_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6)),
      url: p.url,
      provider: p.provider,
      kind: p.kind,
      mediaId: p.id,
      title: rawTtl || guessTitle(p),
      userNamed: userNamed,
      lyricsQuery: cleanStr(raw.lyricsQuery || raw.lyrics_query, 110),
      thumb: cleanStr(raw.thumb, 400) || (p.provider === 'youtube' ? ('https://i.ytimg.com/vi/' + p.id + '/hqdefault.jpg') : ''),
      isDefault: !!raw.isDefault,
      isAdmin: !!raw.isAdmin,
      adminId: raw.adminId || null,
      scResolved: cleanStr(raw.scResolved, 400) || ''
    };
  }
  function cloneTrack(t) { return t ? Object.assign({}, t) : null; }

  function makeDefaultTrack() {
    return sanitizeTrack({ uid: 'default_bg', url: DEF_SRC, title: DEF_TITLE, isDefault: true }, true) ||
      { uid: 'default_bg', url: 'nhac.mp3', provider: 'audio', kind: 'file', mediaId: 'nhac', title: DEF_TITLE, lyricsQuery: '', isDefault: true, isAdmin: false, adminId: null, scResolved: '' };
  }

  /* ─────────────────── Phân tích LRC & làm sạch tên bài tìm lời ─────────────────── */
  function parseLrc(text) {
    var raw = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    var lines = raw.split('\n');
    var synced = [], plain = [];
    var tagRe = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i].trim();
      if (!ln) continue;
      if (/^\[(ti|ar|al|by|offset|length|re|ve):/i.test(ln)) continue;
      tagRe.lastIndex = 0;
      var times = [], m;
      while ((m = tagRe.exec(ln)) !== null) {
        var min = parseInt(m[1], 10), sec = parseInt(m[2], 10);
        var ms = m[3] ? parseInt((m[3] + '00').slice(0, 3), 10) : 0;
        times.push(min * 60 + sec + ms / 1000);
      }
      var body = cleanStr(ln.replace(/\[[^\]]*\]/g, ''), 220);
      if (times.length) {
        if (body) {
          for (var j = 0; j < times.length; j++) synced.push({ t: times[j], text: body });
        }
      } else if (body) {
        plain.push(body);
      }
    }
    if (synced.length >= 2) {
      synced.sort(function (a, b) { return a.t - b.t; });
      return { mode: 'synced', lines: synced };
    }
    if (plain.length) {
      return { mode: 'plain', lines: plain.map(function (t, idx) { return { t: idx * 4.2, text: t }; }) };
    }
    return { mode: 'empty', lines: [] };
  }

  /* Làm sạch thông minh tên bài (bóc tách cả bản Remix, Hoodtrap, Synthclub, Drill, Lofi, Speed Up, MV…) */
  var REMIX_NOISE_RE = /\b(remix|hoodtrap|synthclub|vinahouse|bootleg|mashup|slowed|reverb|sped\s*up|speed\s*up|nightcore|lofi|lo-fi|drill|club\s*mix|official\s*music\s*video|official\s*video|official\s*audio|lyric\s*video|lyrics\s*video|visualizer|mv|official|karaoke|vietsub|engsub|tiktok|trend|ver\.?|version|cover|live|ost|prod\.?|dj|ft\.?|feat\.?|4k|hd|full|audio|video)\b/gi;
  var BRACKET_NOISE_RE = /[\(\[【\{][^)\]】\}]*(remix|hoodtrap|synthclub|vinahouse|bootleg|mashup|slowed|reverb|sped|speed|nightcore|lofi|lo-fi|drill|trap|club|mix|official|mv|lyric|audio|video|hd|4k|vietsub|karaoke|ost|full|prod|dj|ft|feat|ver|cover|live|tiktok)[^)\]】\}]*[\)\]】\}]/gi;

  function cleanLyricsQuery(title) {
    var s = cleanStr(title, 130);
    if (!s || s === DEF_TITLE) return '';
    if (/^https?:\/\//i.test(s) || /(?:youtube\.com|youtu\.be|spotify\.com|soundcloud\.com)/i.test(s)) return '';
    if (/^(YouTube|Spotify)\s*·/i.test(s)) return '';
    s = s.replace(/^SoundCloud\s*·\s*/i, '');
    if (/^(nhạc\s*nền(\s*học\s*bài)?|nhac(\s*nen)?(\s*\d+)?|audio|music|track|mp3|default)$/i.test(s)) return '';
    s = s.replace(BRACKET_NOISE_RE, ' ');
    var parts = s.split(/(?:\s+[-–—]\s+|\s*[|•·~]\s*|\/\/)/).map(function (seg) {
      return seg.replace(REMIX_NOISE_RE, ' ').replace(/\s+/g, ' ').trim();
    }).filter(function (seg) {
      return seg.length >= 2 && !/^(x|&|by|and)$/i.test(seg);
    });
    var core = parts.length ? parts[0] : s.replace(REMIX_NOISE_RE, ' ');
    core = core.replace(/\s+/g, ' ').trim();
    if (/^(nhạc\s*nền|nhac(\s*nen)?|audio|music)$/i.test(core)) return '';
    return cleanStr(core, 90);
  }

  /* Sinh danh sách truy vấn ứng viên (Song+Artist -> Song gốc -> Artist/Song đảo ngược -> Slug URL SoundCloud) */
  function buildLyricCandidates(t) {
    if (!t) return [];
    if (cleanStr(t.lyricsQuery, 100)) return [cleanStr(t.lyricsQuery, 100)];
    var out = [], seen = {};
    function pushQ(q) {
      q = cleanStr(q, 90);
      if (!q || q.length < 2) return;
      var k = q.toLowerCase();
      if (!seen[k]) { seen[k] = 1; out.push(q); }
    }
    var raw = cleanStr(t.title, 140);
    if (raw && !/^(YouTube|Spotify)\s*·/i.test(raw) && !/^https?:\/\//i.test(raw)) {
      var noPrefix = raw.replace(/^SoundCloud\s*·\s*/i, '').replace(BRACKET_NOISE_RE, ' ');
      var rawParts = noPrefix.split(/(?:\s+[-–—]\s+|\s*[|•·~]\s*|\/\/)/).map(function (p) { return p.trim(); }).filter(Boolean);
      var cleanParts = [];
      for (var i = 0; i < rawParts.length; i++) {
        var seg = rawParts[i];
        var isRemixCredit = /\b(remix|hoodtrap|synthclub|vinahouse|bootleg|mashup|club\s*mix|dj\b|prod\.?)/i.test(seg);
        var stripped = seg.replace(REMIX_NOISE_RE, ' ').replace(/[\(\)\[\]【】\{\}]/g, ' ').replace(/\s+/g, ' ').trim();
        if (!isRemixCredit && stripped.length >= 2) cleanParts.push(stripped);
        else if (i === 0 && stripped.length >= 2) cleanParts.push(stripped);
      }
      if (cleanParts.length >= 2) {
        pushQ(cleanParts[0] + ' ' + cleanParts[1]);
        pushQ(cleanParts[0]);
        pushQ(cleanParts[1]);
      } else if (cleanParts.length === 1) {
        pushQ(cleanParts[0]);
      }
    }
    var basic = cleanLyricsQuery(t.title);
    if (basic) pushQ(basic);
    if (t.provider === 'soundcloud' && t.mediaId && t.kind !== 'short') {
      var slug = cleanStr(decodeURIComponent((t.mediaId.split('/').pop() || '')).replace(/[_-]+/g, ' '), 90);
      var cleanSlug = cleanLyricsQuery(slug);
      if (cleanSlug && cleanSlug.split(/\s+/).length >= 2) pushQ(cleanSlug);
    }
    return out.slice(0, 4);
  }

  /* Chuẩn hoá bỏ dấu tiếng Việt + giữ chữ Hán/Hàn/Nhật để kiểm chứng khớp tên bài hát 100% (CHẶN TUYỆT ĐỐI lời nhạc sai!) */
  function normMatchStr(s) {
    return String(s || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/gi, 'd')
      .toLowerCase()
      .replace(/[^a-z0-9\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]+/g, ' ')
      .replace(/\s+/g, ' ').trim();
  }
  function normTokens(s) {
    var ns = normMatchStr(s);
    return ns ? ns.split(' ').filter(Boolean) : [];
  }
  function pickVerifiedBestLrc(arr, t, candQuery, targetDur) {
    if (!Array.isArray(arr) || !arr.length) return null;
    var qToks = normTokens(candQuery);
    if (!qToks.length) return null;
    var scSlug = (t && t.provider === 'soundcloud' && t.mediaId) ? decodeURIComponent(t.mediaId.split('/').pop() || '').replace(/[_-]+/g, ' ') : '';
    var fullSrcNorm = ' ' + normMatchStr((t ? t.title : '') + ' ' + (t ? (t.lyricsQuery || '') : '') + ' ' + scSlug) + ' ';
    var manualQuery = !!(t && cleanStr(t.lyricsQuery, 100));

    var best = null, bestScore = -1;
    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      if (!it || (!it.syncedLyrics && !it.plainLyrics)) continue;
      var trToks = normTokens(it.trackName);
      var arToks = normTokens(it.artistName);
      if (!trToks.length) continue;

      /* Tính độ khớp từ giữa truy vấn & trackName trên LRCLIB */
      var hitInTrack = 0, hitInBoth = 0;
      for (var qk = 0; qk < qToks.length; qk++) {
        var w = qToks[qk];
        if (trToks.indexOf(w) >= 0) { hitInTrack++; hitInBoth++; }
        else if (arToks.indexOf(w) >= 0) { hitInBoth++; }
      }
      var revHit = 0;
      for (var tk = 0; tk < trToks.length; tk++) {
        if (fullSrcNorm.indexOf(' ' + trToks[tk] + ' ') >= 0 || qToks.indexOf(trToks[tk]) >= 0) revHit++;
      }
      var qRatio = hitInBoth / qToks.length;
      var trRatio = revHit / trToks.length;

      /* Chốt chặn chống lấy nhầm lời ngoại quốc / bài lạ khi từ khoá quá ngắn (VD: "HIZ") */
      if (!manualQuery) {
        if (qToks.length === 1 && qToks[0].length <= 4) {
          var artistMatched = arToks.length > 0 && arToks.some(function (aw) { return aw.length >= 3 && fullSrcNorm.indexOf(' ' + aw + ' ') >= 0; });
          if (trToks.length !== 1 || trToks[0] !== qToks[0] || !artistMatched) continue;
        }
        if (hitInTrack === 0) continue;
        if (qRatio < 0.58 || trRatio < 0.58) continue;
      } else if (hitInBoth === 0 && trRatio < 0.5) {
        continue;
      }

      var score = (qRatio * 55) + (trRatio * 55);
      if (it.syncedLyrics) score += 32;
      var itDur = +it.duration || 0;
      if (targetDur > 15 && itDur > 15) {
        var diff = Math.abs(itDur - targetDur);
        if (diff <= 6) score += 34;
        else if (diff <= 18) score += 18;
        else if (diff <= 35) score += 6;
      }
      if (arToks.length && arToks.some(function (aw) { return aw.length >= 3 && fullSrcNorm.indexOf(' ' + aw + ' ') >= 0; })) {
        score += 24;
      }
      if (score > bestScore) {
        bestScore = score;
        best = it;
      }
    }
    return best;
  }

  /* ─────────────────── Trạng thái trình phát ─────────────────── */
  var DEF_TRACK = makeDefaultTrack();
  var queue = (function () {
    var raw = jparse(ls('queue'), null);
    if (!Array.isArray(raw) || !raw.length) return [cloneTrack(DEF_TRACK)];
    var out = [];
    for (var i = 0; i < raw.length && out.length < MAX_QUEUE; i++) {
      var t = sanitizeTrack(raw[i], !!raw[i] && !!raw[i].isDefault);
      if (t) out.push(t);
    }
    return out.length ? out : [cloneTrack(DEF_TRACK)];
  })();

  function saveQueue() {
    var slim = queue.slice(0, MAX_QUEUE).map(function (t) {
      return { uid: t.uid, url: t.url, title: t.title, userNamed: !!t.userNamed, lyricsQuery: t.lyricsQuery || '', thumb: t.thumb || '', isDefault: !!t.isDefault };
    });
    ls('queue', JSON.stringify(slim));
  }

  var curUid = ls('cur') || (queue[0] && queue[0].uid) || '';
  var currentTrack = queue.filter(function (t) { return t.uid === curUid; })[0] || cloneTrack(queue[0]);
  var want = ls('on') !== '0';
  var vol = clamp(ls('vol'), 0, 1, DEF_VOL);
  var shuffle = ls('shuf') === '1';
  var repeat = (function () { var r = ls('rep'); return r === 'one' || r === 'off' ? r : 'all'; })();
  var storedCol = ls('col');
  var collapsed = storedCol !== '0';
  var drawerOpen = false;
  var activeTab = 'queue';   // 'queue' | 'lyrics' | 'admin'
  var showEmbedFrame = false;
  var side = ls('side') === 'r' ? 'r' : 'l';
  var yb = parseFloat(ls('yb')); if (!isFinite(yb)) yb = null;

  var isPlaying = false, autoplayBlocked = false, failedMsg = '', userTouched = false;
  var isSiteBlocked = false, resumeAfterUnblock = false;
  var curTime = 0, curDur = 0, loadSeq = 0, autoplayTimer = 0, progressTimer = 0, colTimer = 0, lastSaveT = 0;
  var historyStack = [];     // [{ track, time }]
  var previousTrack = null;  // { track, time, want } — dùng khi Admin gắn nhạc đè ngang
  var activeAdminPush = null;

  /* ─────────────────── Cấu hình Lời nhạc (Dynamic + Mods Lyric) & Liquid Glass ─────────────────── */
  var FONTS = {
    jakarta:   { label: 'Jakarta',       css: '"Plus Jakarta Sans","Be Vietnam Pro",system-ui,sans-serif' },
    sans:      { label: 'SF / Hiện đại', css: '"Inter","SF Pro Display","Be Vietnam Pro",system-ui,sans-serif' },
    space:     { label: 'Tech / Mods',   css: '"Space Grotesk","Be Vietnam Pro",system-ui,sans-serif' },
    serif:     { label: 'Cổ điển',       css: '"Playfair Display",Georgia,serif' },
    editorial: { label: 'Thơ / Chill',   css: '"Cormorant Garamond","Playfair Display",Georgia,serif' },
    rounded:   { label: 'Mềm mại',       css: '"Quicksand","Be Vietnam Pro",sans-serif' },
    script:    { label: 'Viết tay',      css: '"Dancing Script","Segoe Script",cursive' },
    mono:      { label: 'Dev Mono',      css: '"JetBrains Mono",Consolas,ui-monospace,monospace' }
  };
  var GLASS_PRESETS = {
    liquid:  'Liquid iOS',
    crystal: 'Crystal',
    frosted: 'Frosted',
    smoked:  'Smoked'
  };
  var SWATCHES = ['#c084fc', '#a855f7', '#f472b6', '#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#67e8f9', '#f8fafc'];
  var lrcCfg = (function () {
    var c = jparse(ls('lrc_cfg'), {});
    var disp = (c.display === 'island' || c.display === 'bg' || c.display === 'both' || c.display === 'off')
      ? c.display
      : (c.on === false ? 'off' : 'both');
    var defColor = (c._v2Color && /^#[0-9a-fA-F]{6}$/.test(c.color || '')) ? c.color
      : (/^#[0-9a-fA-F]{6}$/.test(c.color || '') && c.color.toLowerCase() !== '#f8fafc' ? c.color : '#c084fc');
    return {
      _v2Color: 1,
      on: disp !== 'off',
      display: disp,
      glass: GLASS_PRESETS[c.glass] ? c.glass : 'liquid',
      font: FONTS[c.font] ? c.font : 'jakarta',
      customFont: cleanStr(c.customFont || '', 60),
      size: clamp(c.size, 14, 48, 24),
      weight: ([400, 600, 700, 800].indexOf(+c.weight) >= 0) ? (+c.weight) : 700,
      color: defColor,
      opacity: clamp(c.opacity, 0.15, 1, 0.88),
      pos: (c.pos === 'top' || c.pos === 'center' || c.pos === 'bottom') ? c.pos : 'bottom'
    };
  })();
  var fontsLoaded = false;
  function activeFontCss() {
    if (lrcCfg.customFont) {
      var safe = lrcCfg.customFont.replace(/["'\\;{}]/g, '').trim();
      if (safe) return '"' + safe + '",' + (FONTS[lrcCfg.font] || FONTS.jakarta).css;
    }
    return (FONTS[lrcCfg.font] || FONTS.jakarta).css;
  }
  function ensureExtraFonts() {
    if (fontsLoaded || !doc.head) return;
    fontsLoaded = true;
    var lk = doc.createElement('link');
    lk.rel = 'stylesheet';
    lk.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,700;1,600&family=Dancing+Script:wght@700&family=JetBrains+Mono:wght@600&family=Playfair+Display:ital,wght@0,700;1,600&family=Plus+Jakarta+Sans:wght@600;700;800&family=Quicksand:wght@700&family=Space+Grotesk:wght@600;700&display=swap&subset=vietnamese';
    doc.head.appendChild(lk);
  }
  function saveLrcCfg() {
    lrcCfg.on = lrcCfg.display !== 'off';
    ls('lrc_cfg', JSON.stringify(lrcCfg));
    ensureExtraFonts();
    applyLyricsStyle();
  }

  var lrcState = { status: 'idle', mode: 'empty', lines: [], baseLines: [], lrcDur: 0, scaledForDur: 0, activeIdx: -1, lastT: 0, wasOn: false, reqId: 0, query: '' };

  function applyParsedLyrics(parsed, lrcDur, labelPrefix) {
    lrcState.mode = parsed.mode;
    lrcState.baseLines = parsed.lines.map(function (ln) { return { t: ln.t, text: ln.text }; });
    lrcState.lrcDur = +lrcDur || 0;
    lrcState.scaledForDur = 0;
    lrcState.lines = parsed.lines;
    resyncRemixTimestampsIfNeeded();
    lrcState.status = labelPrefix + (parsed.mode === 'synced' ? ' · Đồng bộ từng câu ♪' : ' · Lời tự cuộn');
    syncLyricsTick(true);
    renderDrawerLyricsInfo();
  }

  /* Tự co giãn nhịp thời gian LRC nếu người dùng đang phát bản Remix / Speed-Up ngắn/dài hơn bản gốc trên 26%! */
  function resyncRemixTimestampsIfNeeded() {
    if (lrcState.mode !== 'synced' || !lrcState.baseLines.length || !(curDur > 25) || !(lrcState.lrcDur > 25)) return;
    if (Math.abs(lrcState.scaledForDur - curDur) < 2) return;
    lrcState.scaledForDur = curDur;
    var diffRatio = Math.abs(lrcState.lrcDur - curDur) / lrcState.lrcDur;
    if (diffRatio > 0.26) {
      var ratio = curDur / lrcState.lrcDur;
      lrcState.lines = lrcState.baseLines.map(function (ln) { return { t: +(ln.t * ratio).toFixed(2), text: ln.text }; });
      lrcState.activeIdx = -1;
    } else {
      lrcState.lines = lrcState.baseLines;
    }
  }

  function lrcCacheKey(t) { return t ? (t.provider + ':' + t.mediaId) : ''; }
  function getCustomLrc(t) {
    var map = jparse(ls('lrc_custom'), {});
    return map[lrcCacheKey(t)] || '';
  }
  function setCustomLrc(t, val) {
    if (!t) return;
    var map = jparse(ls('lrc_custom'), {});
    var k = lrcCacheKey(t);
    val = String(val || '').slice(0, 16000);
    if (val.trim()) map[k] = val; else delete map[k];
    var keys = Object.keys(map);
    while (keys.length > 20) { delete map[keys.shift()]; }
    ls('lrc_custom', JSON.stringify(map));
  }
  function getCachedNetLrc(cacheId) {
    var map = jparse(ssRaw('zls_lrc_net_v5') || ls('lrc_net_v5'), {});
    return map[String(cacheId || '').toLowerCase()] || null;
  }
  function putCachedNetLrc(cacheId, rawStr, dur, matchedName) {
    var map = jparse(ssRaw('zls_lrc_net_v5') || ls('lrc_net_v5'), {});
    var k = String(cacheId || '').toLowerCase();
    map[k] = { raw: String(rawStr || '').slice(0, 14000), dur: +dur || 0, name: cleanStr(matchedName || '', 90), at: Date.now() };
    var keys = Object.keys(map);
    if (keys.length > 24) {
      keys.sort(function (a, b) { return (map[a].at || 0) - (map[b].at || 0); });
      keys.slice(0, keys.length - 24).forEach(function (x) { delete map[x]; });
    }
    var ser = JSON.stringify(map);
    ssRaw('zls_lrc_net_v5', ser);
    ls('lrc_net_v5', ser);
  }

  function loadLyricsForCurrent(forceNet) {
    var t = currentTrack;
    var rid = ++lrcState.reqId;
    lrcState.activeIdx = -1;
    clearKineticBg();
    if (!t) { lrcState.status = 'idle'; lrcState.lines = []; lrcState.baseLines = []; renderLyricsDOM(); renderDrawerLyricsInfo(); return; }

    var custom = getCustomLrc(t);
    if (custom && !forceNet) {
      var pc = parseLrc(custom);
      lrcState.mode = pc.mode; lrcState.lines = pc.lines; lrcState.baseLines = pc.lines; lrcState.lrcDur = 0;
      lrcState.status = pc.lines.length ? (pc.mode === 'synced' ? 'Lời riêng (đồng bộ LRC)' : 'Lời riêng (tự cuộn)') : 'Chưa có lời';
      syncLyricsTick(true); renderDrawerLyricsInfo();
      return;
    }

    var isDefBg = !!(t.isDefault || /archive\.org\/download\/nhac/i.test(t.url || ''));
    var candidates = isDefBg && !cleanStr(t.lyricsQuery, 100) ? [] : buildLyricCandidates(t);
    lrcState.query = candidates[0] || '';
    if (!candidates.length) {
      lrcState.mode = 'empty'; lrcState.lines = []; lrcState.baseLines = [];
      lrcState.status = isDefBg ? 'Nhạc nền không lời (có thể dán lời riêng)' : 'Đang tự lấy tên bài từ link…';
      renderLyricsDOM(); renderDrawerLyricsInfo();
      return;
    }

    var trackCacheId = lrcCacheKey(t) + '::' + (cleanStr(t.lyricsQuery, 80) || candidates[0]);
    if (!forceNet) {
      var hit = getCachedNetLrc(trackCacheId);
      if (hit && hit.raw) {
        var ph = parseLrc(hit.raw);
        applyParsedLyrics(ph, hit.dur || 0, hit.name ? ('♪ ' + hit.name) : 'LRCLIB');
        return;
      }
    }

    lrcState.status = 'Đang dò lời chuẩn cho "' + candidates[0].slice(0, 28) + '"…';
    lrcState.lines = []; lrcState.baseLines = [];
    renderLyricsDOM(); renderDrawerLyricsInfo();

    function fetchJsonTimeout(url, ms) {
      var ac = window.AbortController ? new AbortController() : null;
      var tm = ac ? setTimeout(function () { ac.abort(); }, ms || 5500) : 0;
      return fetch(url, { headers: { Accept: 'application/json' }, signal: ac ? ac.signal : undefined })
        .then(function (r) { clearTimeout(tm); return r.ok ? r.json() : []; })
        .catch(function () { clearTimeout(tm); return []; });
    }

    /* Dò tuần tự qua các truy vấn ứng viên: ưu tiên tìm chính xác theo track_name trước, sau đó mở rộng sang q= nhưng bắt buộc qua bộ lọc kiểm chứng! */
    (function tryCandidate(cIdx) {
      if (rid !== lrcState.reqId) return;
      if (cIdx >= candidates.length) {
        lrcState.mode = 'empty'; lrcState.lines = []; lrcState.baseLines = [];
        lrcState.status = 'Chưa có lời chuẩn cho "' + candidates[0].slice(0, 28) + '" (dán lời riêng nếu cần)';
        renderLyricsDOM(); renderDrawerLyricsInfo();
        return;
      }
      var cq = candidates[cIdx];
      fetchJsonTimeout('https://lrclib.net/api/search?track_name=' + encodeURIComponent(cq), 5000).then(function (arr1) {
        if (rid !== lrcState.reqId) return null;
        var verified = pickVerifiedBestLrc(arr1, t, cq, curDur);
        if (verified) return verified;
        return fetchJsonTimeout('https://lrclib.net/api/search?q=' + encodeURIComponent(cq), 5000).then(function (arr2) {
          if (rid !== lrcState.reqId) return null;
          return pickVerifiedBestLrc(arr2, t, cq, curDur);
        });
      }).then(function (best) {
        if (rid !== lrcState.reqId) return;
        if (!best) {
          tryCandidate(cIdx + 1);
          return;
        }
        var rawLrc = best.syncedLyrics || best.plainLyrics || '';
        if (!rawLrc) { tryCandidate(cIdx + 1); return; }
        var matchedLabel = cleanStr((best.trackName || '') + (best.artistName ? ' - ' + best.artistName : ''), 44);
        putCachedNetLrc(trackCacheId, rawLrc, best.duration || 0, matchedLabel);
        var parsed = parseLrc(rawLrc);
        applyParsedLyrics(parsed, best.duration || 0, matchedLabel ? ('♪ ' + matchedLabel) : 'LRCLIB');
      });
    })(0);
  }

  /* ─────────────────── Tự lấy tên bài & ảnh đại diện qua oEmbed công khai (kèm fallback noembed) ─────────────────── */
  function fetchTrackMeta(t, cb) {
    if (!t || t.provider === 'audio') return cb && cb(false);
    if (t.provider === 'youtube' && t.mediaId && !t.thumb) {
      t.thumb = 'https://i.ytimg.com/vi/' + t.mediaId + '/hqdefault.jpg';
    }
    var needTitle = !t.userNamed || !t.title || isAutoPlaceholderTitle(t.title, { provider: t.provider, id: t.mediaId }) || t.kind === 'short';
    var needThumb = !t.thumb;
    var needScResolve = t.provider === 'soundcloud' && t.kind === 'short' && !t.scResolved;
    if (!needTitle && !needThumb && !needScResolve) return cb && cb(false);

    var ep = '';
    if (t.provider === 'youtube') ep = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(t.url);
    else if (t.provider === 'spotify') ep = 'https://open.spotify.com/oembed?url=' + encodeURIComponent(t.url);
    else if (t.provider === 'soundcloud') ep = 'https://soundcloud.com/oembed?format=json&url=' + encodeURIComponent(t.url);
    if (!ep) return cb && cb(false);

    function applyMetaJson(j) {
      if (!j || typeof j !== 'object' || j.error) return cb && cb(false);
      var changed = false, titleUpdated = false;
      if (needTitle && j.title) {
        var nt = cleanStr(j.title, 110);
        if (t.provider === 'soundcloud' && j.author_name) {
          var bySuffix = ' by ' + String(j.author_name).trim();
          if (nt.length > bySuffix.length + 3 && nt.toLowerCase().slice(-bySuffix.length) === bySuffix.toLowerCase()) {
            nt = cleanStr(nt.slice(0, -bySuffix.length), 110);
          }
        }
        if (nt && nt !== t.title) { t.title = nt; changed = true; titleUpdated = true; }
      }
      if (j.thumbnail_url && /^https:\/\//i.test(j.thumbnail_url) && t.thumb !== j.thumbnail_url) {
        t.thumb = cleanStr(j.thumbnail_url, 400);
        changed = true;
      }
      if (t.provider === 'soundcloud' && typeof j.html === 'string') {
        var m = j.html.match(/src="https:\/\/w\.soundcloud\.com\/player\/\?[^"]*url=([^"&]+)/i);
        if (m && m[1]) {
          try {
            var dec = decodeURIComponent(m[1]);
            if (/^https:\/\/(api\.soundcloud\.com|soundcloud\.com)\//i.test(dec)) { t.scResolved = dec; changed = true; }
          } catch (e) {}
        }
      }
      if (changed) {
        for (var i = 0; i < queue.length; i++) {
          if (queue[i].uid === t.uid) {
            queue[i].title = t.title; queue[i].thumb = t.thumb; queue[i].scResolved = t.scResolved;
            saveQueue(); break;
          }
        }
        if (currentTrack && currentTrack.uid === t.uid) {
          currentTrack.title = t.title; currentTrack.thumb = t.thumb; currentTrack.scResolved = t.scResolved;
          renderQueueList();
          if (titleUpdated || !lrcState.lines.length) loadLyricsForCurrent(false);
          render();
        }
      }
      if (cb) cb(changed);
    }

    var ac = window.AbortController ? new AbortController() : null;
    var tm = ac ? setTimeout(function () { ac.abort(); }, 3500) : 0;
    fetch(ep, { signal: ac ? ac.signal : undefined }).then(function (r) {
      clearTimeout(tm);
      if (!r.ok) throw new Error('oembed');
      return r.json();
    }).then(applyMetaJson).catch(function () {
      clearTimeout(tm);
      fetch('https://noembed.com/embed?url=' + encodeURIComponent(t.url))
        .then(function (r2) { return r2.ok ? r2.json() : null; })
        .then(applyMetaJson)
        .catch(function () { if (cb) cb(false); });
    });
  }

  /* ─────────────────── Nạp script Embed API lười (chỉ khi phát nguồn đó) ─────────────────── */
  var scriptPromises = {};
  function loadScriptOnce(key, src, readyCheck, hookGlobal) {
    if (readyCheck()) return Promise.resolve();
    if (scriptPromises[key]) return scriptPromises[key];
    scriptPromises[key] = new Promise(function (resolve, reject) {
      var done = false;
      var finish = function (ok) { if (done) return; done = true; if (ok) resolve(); else { delete scriptPromises[key]; reject(new Error('script ' + key)); } };
      if (hookGlobal) hookGlobal(function () { finish(true); });
      var s = doc.createElement('script');
      s.src = src; s.async = true;
      s.onload = function () { if (!hookGlobal || readyCheck()) finish(true); };
      s.onerror = function () { finish(false); };
      (doc.head || root).appendChild(s);
      setTimeout(function () { finish(readyCheck()); }, 10000);
    });
    return scriptPromises[key];
  }

  /* ─────────────────── 4 Engine phát nhạc thống nhất ─────────────────── */
  var audio = new Audio();
  audio.preload = 'metadata';
  audio.setAttribute('playsinline', '');
  var volOK = true;
  try { audio.volume = 0.5; volOK = Math.abs(audio.volume - 0.5) < 0.02; } catch (e) { volOK = false; }
  function applyAudioVol() { try { audio.volume = clamp(vol, 0, 1, 0.4); } catch (e) {} }
  applyAudioVol();

  var ytPlayer = null, ytReady = false, ytPending = null;
  var scWidget = null, scReady = false, scIframe = null, scLastUrl = '';
  var spApi = null, spCtrl = null, spReady = false, spLastUri = '';

  function activeProvider() { return currentTrack ? currentTrack.provider : 'audio'; }

  function clearAutoplayGuard() { clearTimeout(autoplayTimer); autoplayTimer = 0; }
  function armAutoplayGuard(seq, ms) {
    clearAutoplayGuard();
    autoplayTimer = setTimeout(function () {
      if (seq !== loadSeq || !want || isPlaying || isSiteBlocked) return;
      autoplayBlocked = true;
      listenGestures();
      render();
    }, ms || 1700);
  }

  function stopAllExcept(keepProv) {
    clearAutoplayGuard();
    if (keepProv !== 'audio') { try { audio.pause(); } catch (e) {} }
    if (keepProv !== 'youtube' && ytPlayer && ytReady) { try { ytPlayer.pauseVideo(); } catch (e) {} }
    if (keepProv !== 'soundcloud' && scWidget && scReady) { try { scWidget.pause(); } catch (e) {} }
    if (keepProv !== 'spotify' && spCtrl && spReady) { try { spCtrl.pause(); } catch (e) {} }
  }

  /* --- 1. HTML5 Audio --- */
  audio.addEventListener('playing', function () {
    if (activeProvider() !== 'audio') return;
    isPlaying = true; autoplayBlocked = false; failedMsg = '';
    lrcState.activeIdx = -1;
    clearAutoplayGuard(); unlistenGestures(); render(); syncLyricsTick(true);
  });
  audio.addEventListener('seeked', function () {
    if (activeProvider() !== 'audio') return;
    lrcState.activeIdx = -1;
    syncLyricsTick(true);
  });
  audio.addEventListener('pause', function () {
    if (activeProvider() !== 'audio') return;
    if (!audio.ended) { isPlaying = false; render(); }
  });
  audio.addEventListener('loadedmetadata', function () {
    if (activeProvider() !== 'audio') return;
    curDur = isFinite(audio.duration) ? audio.duration : 0;
    if (audio._seekInit && curDur > 2 && audio._seekInit < curDur - 1) {
      try { audio.currentTime = audio._seekInit; } catch (e) {}
      audio._seekInit = 0;
    }
    renderProgress();
  });
  audio.addEventListener('timeupdate', function () {
    if (activeProvider() !== 'audio') return;
    curTime = audio.currentTime || 0;
    curDur = isFinite(audio.duration) ? audio.duration : curDur;
    maybeSaveTime();
    syncLyricsTick(false);
    renderProgress();
  });
  audio.addEventListener('ended', function () {
    if (activeProvider() !== 'audio') return;
    onTrackEnded();
  });
  audio.addEventListener('error', function () {
    if (activeProvider() !== 'audio') return;
    isPlaying = false;
    failedMsg = 'Không tải được file nhạc';
    render();
  });

  function loadAudioTrack(t, startSec, autoPlay, seq) {
    applyAudioVol();
    audio._seekInit = startSec > 1 ? startSec : 0;
    if (audio.getAttribute('data-cur') !== t.url) {
      audio.src = t.url;
      audio.setAttribute('data-cur', t.url);
    } else if (startSec >= 0) {
      try { audio.currentTime = startSec; audio._seekInit = 0; } catch (e) {}
    }
    if (autoPlay && !isSiteBlocked) playAudioNow(seq);
    else { isPlaying = false; render(); }
  }
  function playAudioNow(seq) {
    applyAudioVol();
    var p;
    try { p = audio.play(); } catch (e) { p = null; }
    if (p && p.then) {
      p.then(function () {
        if (seq && seq !== loadSeq) return;
        isPlaying = true; autoplayBlocked = false; unlistenGestures(); render();
      }, function (err) {
        if (err && err.name === 'AbortError') return;
        autoplayBlocked = true; isPlaying = false; listenGestures(); render();
      });
    }
  }

  /* --- 2. YouTube IFrame API --- */
  function ensureYouTube() {
    return loadScriptOnce('yt', 'https://www.youtube.com/iframe_api',
      function () { return !!(window.YT && window.YT.Player); },
      function (done) {
        var prev = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = function () { if (typeof prev === 'function') prev(); done(); };
      }
    );
  }
  function loadYouTubeTrack(t, startSec, autoPlay, seq) {
    ensureUI();
    armAutoplayGuard(seq, 2200);
    ensureYouTube().then(function () {
      if (seq !== loadSeq) return;
      if (!ytPlayer) {
        ytPending = { t: t, startSec: startSec, autoPlay: autoPlay, seq: seq };
        var mount = h('div');
        ui.ytBox.appendChild(mount);
        var pVars = { autoplay: autoPlay ? 1 : 0, playsinline: 1, controls: 1, rel: 0, modestbranding: 1, enablejsapi: 1, start: Math.floor(startSec || 0) };
        if (/^https?:\/\//i.test(location.origin || '')) pVars.origin = location.origin;
        ytPlayer = new window.YT.Player(mount, {
          width: '240',
          height: '136',
          videoId: t.mediaId,
          playerVars: pVars,
          events: {
            onReady: function () {
              ytReady = true;
              try {
                var ifr = ui.ytBox.querySelector('iframe');
                if (ifr) ifr.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
                ytPlayer.setVolume(Math.round(vol * 100));
              } catch (e) {}
              var p = ytPending; ytPending = null;
              if (p && p.seq === loadSeq && !isSiteBlocked) {
                try {
                  if (p.t.mediaId !== t.mediaId) {
                    if (p.autoPlay) ytPlayer.loadVideoById({ videoId: p.t.mediaId, startSeconds: Math.floor(p.startSec || 0) });
                    else ytPlayer.cueVideoById({ videoId: p.t.mediaId, startSeconds: Math.floor(p.startSec || 0) });
                  } else if (p.autoPlay) {
                    ytPlayer.playVideo();
                  }
                } catch (e) {}
              }
            },
            onStateChange: function (ev) {
              if (activeProvider() !== 'youtube') return;
              var S = window.YT.PlayerState || { ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };
              if (ev.data === S.PLAYING) {
                isPlaying = true; autoplayBlocked = false; failedMsg = '';
                lrcState.activeIdx = -1;
                clearAutoplayGuard(); unlistenGestures();
                try {
                  var vd = ytPlayer.getVideoData && ytPlayer.getVideoData();
                  if (vd && vd.title && currentTrack && !currentTrack.userNamed) {
                    var ytFull = cleanStr(vd.title, 110);
                    if (ytFull && ytFull !== currentTrack.title) {
                      currentTrack.title = ytFull;
                      for (var i = 0; i < queue.length; i++) if (queue[i].uid === currentTrack.uid) { queue[i].title = currentTrack.title; saveQueue(); }
                      loadLyricsForCurrent(false);
                    }
                  }
                  curDur = ytPlayer.getDuration ? (ytPlayer.getDuration() || 0) : 0;
                  resyncRemixTimestampsIfNeeded();
                } catch (e) {}
                render();
                syncLyricsTick(true);
              } else if (ev.data === S.PAUSED) {
                isPlaying = false; render();
              } else if (ev.data === S.ENDED) {
                isPlaying = false; onTrackEnded();
              }
            },
            onError: function () {
              if (activeProvider() !== 'youtube') return;
              isPlaying = false; clearAutoplayGuard();
              failedMsg = 'Video YouTube chặn phát nhúng';
              render();
              if (queue.length > 1) setTimeout(function () { if (failedMsg) nextTrack(true); }, 1800);
            }
          }
        });
      } else if (ytReady) {
        try {
          ytPlayer.setVolume(Math.round(vol * 100));
          if (autoPlay && !isSiteBlocked) ytPlayer.loadVideoById({ videoId: t.mediaId, startSeconds: Math.floor(startSec || 0) });
          else ytPlayer.cueVideoById({ videoId: t.mediaId, startSeconds: Math.floor(startSec || 0) });
        } catch (e) {}
      } else {
        ytPending = { t: t, startSec: startSec, autoPlay: autoPlay, seq: seq };
      }
    }).catch(function () {
      if (seq !== loadSeq) return;
      failedMsg = 'Không tải được YouTube API'; render();
    });
  }

  /* --- 3. SoundCloud Widget API --- */
  function ensureSoundCloud() {
    return loadScriptOnce('sc', 'https://w.soundcloud.com/player/api.js', function () { return !!(window.SC && window.SC.Widget); });
  }
  function loadSoundCloudTrack(t, startSec, autoPlay, seq) {
    ensureUI();
    armAutoplayGuard(seq, 2500);
    var proceed = function () {
      if (seq !== loadSeq) return;
      ensureSoundCloud().then(function () {
        if (seq !== loadSeq) return;
        var targetUrl = t.scResolved || t.url;
        var src = 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(targetUrl) + '&auto_play=' + (autoPlay && !isSiteBlocked ? 'true' : 'false') + '&visual=false&show_comments=false&buying=false&sharing=false&download=false';
        if (!scIframe) {
          scIframe = h('iframe', 'zm-sc-ifr', null, { allow: 'autoplay; encrypted-media', title: 'SoundCloud Player', src: src });
          ui.scBox.appendChild(scIframe);
          scLastUrl = targetUrl;
          scWidget = window.SC.Widget(scIframe);
          var E = window.SC.Widget.Events;
          scWidget.bind(E.READY, function () {
            scReady = true;
            try { scWidget.setVolume(Math.round(vol * 100)); } catch (e) {}
            if (activeProvider() === 'soundcloud' && want && !isSiteBlocked) { try { scWidget.play(); } catch (e) {} }
            syncSoundCloudMeta();
            setTimeout(syncSoundCloudMeta, 550);
            setTimeout(syncSoundCloudMeta, 1600);
          });
          scWidget.bind(E.PLAY, function () {
            if (activeProvider() !== 'soundcloud') return;
            isPlaying = true; autoplayBlocked = false; failedMsg = '';
            clearAutoplayGuard(); unlistenGestures();
            syncSoundCloudMeta();
            render();
          });
          scWidget.bind(E.PAUSE, function () {
            if (activeProvider() !== 'soundcloud') return;
            isPlaying = false; render();
          });
          scWidget.bind(E.PLAY_PROGRESS, function (ev) {
            if (activeProvider() !== 'soundcloud' || !ev) return;
            curTime = (ev.currentPosition || 0) / 1000;
            syncLyricsTick(false);
            renderProgress();
          });
          scWidget.bind(E.FINISH, function () {
            if (activeProvider() !== 'soundcloud') return;
            isPlaying = false; onTrackEnded();
          });
          scWidget.bind(E.ERROR, function () {
            if (activeProvider() !== 'soundcloud') return;
            isPlaying = false; clearAutoplayGuard();
            failedMsg = 'Không phát được link SoundCloud này'; render();
          });
        } else if (scReady && scLastUrl !== targetUrl) {
          scLastUrl = targetUrl;
          scWidget.load(targetUrl, {
            auto_play: !!(autoPlay && !isSiteBlocked),
            visual: false, show_comments: false,
            callback: function () {
              try { scWidget.setVolume(Math.round(vol * 100)); } catch (e) {}
              if (startSec > 1) { try { scWidget.seekTo(startSec * 1000); } catch (e) {} }
              syncSoundCloudMeta();
              setTimeout(syncSoundCloudMeta, 550);
            }
          });
        } else if (scReady) {
          if (startSec > 1) { try { scWidget.seekTo(startSec * 1000); } catch (e) {} }
          if (autoPlay && !isSiteBlocked) { try { scWidget.play(); } catch (e) {} }
          syncSoundCloudMeta();
        }
      }).catch(function () {
        if (seq !== loadSeq) return;
        failedMsg = 'Không tải được SoundCloud API'; render();
      });
    };
    if (t.kind === 'short' && !t.scResolved) fetchTrackMeta(t, proceed);
    else proceed();
  }
  function syncSoundCloudMeta() {
    if (!scWidget || !scReady) return;
    try {
      scWidget.getDuration(function (ms) {
        if (ms > 0 && activeProvider() === 'soundcloud') {
          curDur = ms / 1000;
          resyncRemixTimestampsIfNeeded();
          renderProgress();
        }
      });
      scWidget.getCurrentSound(function (s) {
        if (!s || !currentTrack || activeProvider() !== 'soundcloud') return;
        var changed = false, titleChanged = false;
        /* Tự động lấy ĐÚNG TÊN BÀI NHẠC trên SoundCloud khi người dùng chỉ dán link không tự đặt tên! */
        if (s.title && !currentTrack.userNamed) {
          var exactTitle = cleanStr(s.title, 110);
          if (exactTitle && exactTitle !== currentTrack.title) {
            currentTrack.title = exactTitle;
            changed = true;
            titleChanged = true;
          }
        }
        var rawArt = s.artwork_url || (s.user && s.user.avatar_url) || '';
        if (rawArt && /^https:\/\//i.test(rawArt)) {
          var hiArt = rawArt.replace('-large.', '-t500x500.');
          if (currentTrack.thumb !== hiArt) {
            currentTrack.thumb = hiArt;
            changed = true;
          }
        }
        if (changed) {
          for (var i = 0; i < queue.length; i++) {
            if (queue[i].uid === currentTrack.uid) {
              queue[i].title = currentTrack.title;
              queue[i].thumb = currentTrack.thumb;
              saveQueue();
              break;
            }
          }
          renderQueueList();
          render();
          if (titleChanged || !lrcState.lines.length) loadLyricsForCurrent(false);
        }
      });
    } catch (e) {}
  }

  /* --- 4. Spotify Embed iFrame API --- */
  function ensureSpotify() {
    if (spApi) return Promise.resolve(spApi);
    return loadScriptOnce('sp', 'https://open.spotify.com/embed/iframe-api/v1',
      function () { return !!spApi; },
      function (done) {
        var prev = window.onSpotifyIframeApiReady;
        window.onSpotifyIframeApiReady = function (IFrameAPI) {
          spApi = IFrameAPI;
          if (typeof prev === 'function') prev(IFrameAPI);
          done();
        };
      }
    ).then(function () { return spApi; });
  }
  function loadSpotifyTrack(t, startSec, autoPlay, seq) {
    ensureUI();
    var uri = 'spotify:' + (t.kind || 'track') + ':' + t.mediaId;
    armAutoplayGuard(seq, 2300);
    ensureSpotify().then(function (API) {
      if (seq !== loadSeq || !API) return;
      if (!spCtrl) {
        var mount = h('div');
        ui.spBox.appendChild(mount);
        spLastUri = uri;
        API.createController(mount, { uri: uri, width: '100%', height: 152 }, function (ctrl) {
          spCtrl = ctrl;
          ctrl.addListener('ready', function () {
            spReady = true;
            if (activeProvider() === 'spotify' && want && !isSiteBlocked) {
              try { ctrl.play(); } catch (e) {}
            }
          });
          ctrl.addListener('playback_update', function (ev) {
            if (activeProvider() !== 'spotify' || !ev || !ev.data) return;
            var d = ev.data;
            curTime = (d.position || 0) / 1000;
            curDur = (d.duration || 0) / 1000;
            var nowPlay = !d.isPaused && !d.isBuffering;
            if (!d.isPaused) {
              isPlaying = true; autoplayBlocked = false; failedMsg = '';
              clearAutoplayGuard(); unlistenGestures();
            } else if (isPlaying && d.position > 0 && d.duration > 0 && d.position >= d.duration - 700) {
              isPlaying = false; onTrackEnded(); return;
            } else if (d.isPaused && isPlaying) {
              isPlaying = false;
            }
            if (nowPlay) maybeSaveTime();
            syncLyricsTick(false);
            render();
          });
        });
      } else {
        if (spLastUri !== uri) {
          spLastUri = uri;
          try { spCtrl.loadUri(uri); } catch (e) {}
        }
        if (autoPlay && !isSiteBlocked && spReady) {
          setTimeout(function () { if (seq === loadSeq && want && !isSiteBlocked) { try { spCtrl.play(); } catch (e) {} } }, 250);
        }
      }
    }).catch(function () {
      if (seq !== loadSeq) return;
      failedMsg = 'Không tải được Spotify Embed API'; render();
    });
  }

  /* ─────────────────── Điều phối Phát / Tạm dừng / Chuyển bài ─────────────────── */
  function activateTrack(t, opts) {
    opts = opts || {};
    t = sanitizeTrack(t, !!t && !!t.isDefault);
    if (!t) return false;
    var seq = ++loadSeq;
    currentTrack = t;
    if (!t.isAdmin) ls('cur', t.uid);
    curTime = opts.startSec > 0 ? opts.startSec : 0;
    curDur = (t.provider === 'audio' && audio.getAttribute('data-cur') === t.url && isFinite(audio.duration)) ? audio.duration : 0;
    failedMsg = ''; isPlaying = false; autoplayBlocked = false;
    lrcState.activeIdx = -1; lrcState.lastT = 0;
    stopAllExcept(t.provider);

    var shouldPlay = opts.autoPlay != null ? !!opts.autoPlay : want;
    if (isSiteBlocked) { resumeAfterUnblock = shouldPlay; shouldPlay = false; }

    fetchTrackMeta(t);
    loadLyricsForCurrent(false);
    render();

    if (t.provider === 'audio') loadAudioTrack(t, curTime, shouldPlay, seq);
    else if (t.provider === 'youtube') loadYouTubeTrack(t, curTime, shouldPlay, seq);
    else if (t.provider === 'soundcloud') loadSoundCloudTrack(t, curTime, shouldPlay, seq);
    else if (t.provider === 'spotify') loadSpotifyTrack(t, curTime, shouldPlay, seq);

    return true;
  }

  function playCurrentFromGesture() {
    want = true; ls('on', '1'); autoplayBlocked = false; failedMsg = '';
    if (isSiteBlocked) { resumeAfterUnblock = true; render(); return; }
    var p = activeProvider(), seq = loadSeq;
    if (p === 'audio') playAudioNow(seq);
    else if (p === 'youtube') {
      if (ytPlayer && ytReady) {
        try { ytPlayer.unMute(); ytPlayer.setVolume(Math.round(vol * 100)); ytPlayer.playVideo(); } catch (e) {}
        armAutoplayGuard(seq, 1800);
      } else loadYouTubeTrack(currentTrack, curTime, true, seq);
    } else if (p === 'soundcloud') {
      if (scWidget && scReady) {
        try { scWidget.setVolume(Math.round(vol * 100)); scWidget.play(); } catch (e) {}
        armAutoplayGuard(seq, 1800);
      } else loadSoundCloudTrack(currentTrack, curTime, true, seq);
    } else if (p === 'spotify') {
      if (spCtrl && spReady) {
        try { if (spCtrl.play) spCtrl.play(); else if (spCtrl.togglePlay) spCtrl.togglePlay(); } catch (e) {}
        if (!drawerOpen) setDrawer(true);
      } else {
        setDrawer(true);
        loadSpotifyTrack(currentTrack, curTime, true, seq);
      }
    }
    render();
  }

  function pauseCurrent(keepWant) {
    if (!keepWant) { want = false; ls('on', '0'); }
    autoplayBlocked = false; clearAutoplayGuard();
    var p = activeProvider();
    if (p === 'audio') { try { audio.pause(); } catch (e) {} }
    else if (p === 'youtube' && ytPlayer && ytReady) { try { ytPlayer.pauseVideo(); } catch (e) {} }
    else if (p === 'soundcloud' && scWidget && scReady) { try { scWidget.pause(); } catch (e) {} }
    else if (p === 'spotify' && spCtrl && spReady) { try { spCtrl.pause(); } catch (e) {} }
    isPlaying = false;
    render();
  }

  function togglePlay() {
    userTouched = true;
    if (isPlaying && want) pauseCurrent(false);
    else playCurrentFromGesture();
  }

  function seekTo(sec) {
    sec = Math.max(0, +sec || 0);
    curTime = sec;
    var p = activeProvider();
    if (p === 'audio') { try { audio.currentTime = sec; } catch (e) {} }
    else if (p === 'youtube' && ytPlayer && ytReady) { try { ytPlayer.seekTo(sec, true); } catch (e) {} }
    else if (p === 'soundcloud' && scWidget && scReady) { try { scWidget.seekTo(sec * 1000); } catch (e) {} }
    else if (p === 'spotify' && spCtrl && spReady && spCtrl.seek) { try { spCtrl.seek(Math.floor(sec)); } catch (e) {} }
    syncLyricsTick(true);
    renderProgress();
  }

  function applyVolumeAll(v) {
    vol = clamp(v, 0, 1, vol);
    ls('vol', String(vol));
    applyAudioVol();
    if (ytPlayer && ytReady) { try { ytPlayer.setVolume(Math.round(vol * 100)); } catch (e) {} }
    if (scWidget && scReady) { try { scWidget.setVolume(Math.round(vol * 100)); } catch (e) {} }
    render();
  }

  function pushHistory(t, sec) {
    if (!t) return;
    historyStack.push({ track: cloneTrack(t), time: Math.max(0, Math.floor(sec || 0)) });
    if (historyStack.length > 35) historyStack.shift();
  }

  function currentQueueIndex() {
    if (!currentTrack) return -1;
    for (var i = 0; i < queue.length; i++) if (queue[i].uid === currentTrack.uid) return i;
    return -1;
  }

  function nextTrack(fromEnded) {
    if (!queue.length) queue = [cloneTrack(DEF_TRACK)];
    if (fromEnded && (repeat === 'one' || (repeat === 'all' && queue.length === 1 && !shuffle)) && currentTrack) {
      lrcState.activeIdx = -1;
      lrcState.lastT = 0;
      clearKineticBg();
      seekTo(0);
      playCurrentFromGesture();
      return;
    }
    var idx = currentQueueIndex();
    if (fromEnded && repeat === 'off' && idx === queue.length - 1 && !shuffle) {
      pauseCurrent(false);
      return;
    }
    if (currentTrack) pushHistory(currentTrack, fromEnded ? 0 : getEngineTime());
    var nextIdx = 0;
    if (shuffle && queue.length > 1) {
      do { nextIdx = Math.floor(Math.random() * queue.length); } while (nextIdx === idx);
    } else {
      nextIdx = idx >= 0 ? (idx + 1) % queue.length : 0;
    }
    want = true; ls('on', '1');
    activateTrack(queue[nextIdx], { startSec: 0, autoPlay: true });
  }

  function prevTrack() {
    userTouched = true;
    if (getEngineTime() > 4) { seekTo(0); return; }
    if (previousTrack && currentTrack && currentTrack.isAdmin) {
      backToPrevious();
      return;
    }
    if (historyStack.length) {
      var prev = historyStack.pop();
      want = true; ls('on', '1');
      activateTrack(prev.track, { startSec: prev.time || 0, autoPlay: true });
      return;
    }
    if (!queue.length) return;
    var idx = currentQueueIndex();
    var prevIdx = idx > 0 ? idx - 1 : queue.length - 1;
    want = true; ls('on', '1');
    activateTrack(queue[prevIdx], { startSec: 0, autoPlay: true });
  }

  function onTrackEnded() { nextTrack(true); }

  function getEngineTime() {
    var p = activeProvider();
    if (p === 'audio') return audio.currentTime || curTime || 0;
    if (p === 'youtube' && ytPlayer && ytReady && ytPlayer.getCurrentTime) {
      try { return ytPlayer.getCurrentTime() || curTime || 0; } catch (e) {}
    }
    return curTime || 0;
  }

  function maybeSaveTime(force) {
    var now = Date.now();
    if (!force && now - lastSaveT < 3000) return;
    lastSaveT = now;
    if (currentTrack && !currentTrack.isAdmin && curTime > 1) {
      ls('t', String(Math.floor(curTime)));
      ls('t_uid', currentTrack.uid);
    }
  }

  /* ─────────────────── Mở khoá tự phát ở lần chạm đầu tiên ─────────────────── */
  var GEST = ['pointerup', 'touchend', 'keydown', 'click'];
  var listeningGest = false;
  function onFirstGesture(e) {
    if (!want || isPlaying || isSiteBlocked) { unlistenGestures(); return; }
    if (e && e.target && ui && ui.root && ui.root.contains(e.target)) return;
    if (e && e.type === 'keydown' && (e.key === 'Tab' || e.key === 'Shift' || e.key === 'Escape')) return;
    if (activeProvider() === 'audio' || (activeProvider() === 'youtube' && ytReady) || (activeProvider() === 'soundcloud' && scReady)) {
      playCurrentFromGesture();
    }
  }
  function listenGestures() {
    if (listeningGest) return; listeningGest = true;
    GEST.forEach(function (ev) { doc.addEventListener(ev, onFirstGesture, true); });
  }
  function unlistenGestures() {
    if (!listeningGest) return; listeningGest = false;
    GEST.forEach(function (ev) { doc.removeEventListener(ev, onFirstGesture, true); });
  }

  /* ─────────────────── Tạm dừng khi bị Ban (zls:blocked / zls:unblocked) ─────────────────── */
  function handleSiteBlocked() {
    if (isSiteBlocked) return;
    isSiteBlocked = true;
    resumeAfterUnblock = isPlaying || (want && autoplayBlocked);
    pauseCurrent(true);
    render();
  }
  function handleSiteUnblocked() {
    if (!isSiteBlocked) return;
    isSiteBlocked = false;
    var should = resumeAfterUnblock && want;
    resumeAfterUnblock = false;
    render();
    if (should) playCurrentFromGesture();
  }
  window.addEventListener('zls:blocked', handleSiteBlocked);
  window.addEventListener('zls:unblocked', handleSiteUnblocked);

  /* ─────────────────── Admin gắn nhạc: push(musicObj) + Quay lại bài trước ─────────────────── */
  var toastTimer = 0;
  function pushAdminTrack(musicObj) {
    if (!musicObj || typeof musicObj !== 'object' || !musicObj.id || !musicObj.url) {
      activeAdminPush = null;
      renderDrawerAdminInfo();
      return false;
    }
    var p = parseUrl(musicObj.url, false);
    if (!p.ok) return false;
    activeAdminPush = {
      id: musicObj.id,
      url: p.url,
      title: cleanStr(musicObj.title, 110) || guessTitle(p),
      lyrics_query: cleanStr(musicObj.lyrics_query, 110),
      at: musicObj.at || null
    };
    renderDrawerAdminInfo();

    var seenId = lsRaw('zls_music_push_id');
    if (String(musicObj.id) === String(seenId || '')) return false;   // máy này đã tự chuyển bài đó rồi → không làm phiền lại
    lsRaw('zls_music_push_id', String(musicObj.id));

    if (currentTrack && (!currentTrack.isAdmin || String(currentTrack.adminId) !== String(musicObj.id))) {
      var savedT = getEngineTime();
      previousTrack = { track: cloneTrack(currentTrack), time: savedT, want: want };
      pushHistory(currentTrack, savedT);
    }

    var adminTrack = sanitizeTrack({
      uid: 'admin_' + musicObj.id,
      url: p.url,
      title: activeAdminPush.title,
      lyricsQuery: activeAdminPush.lyrics_query,
      isAdmin: true,
      adminId: musicObj.id
    }, false);
    if (!adminTrack) return false;

    want = true; ls('on', '1');
    activateTrack(adminTrack, { startSec: 0, autoPlay: true });
    showAdminToast(adminTrack.title);
    return true;
  }

  function backToPrevious() {
    userTouched = true;
    hideAdminToast();
    if (!previousTrack || !previousTrack.track) {
      if (historyStack.length) {
        var h0 = historyStack.pop();
        activateTrack(h0.track, { startSec: h0.time || 0, autoPlay: true });
        return true;
      }
      return false;
    }
    var prev = previousTrack;
    previousTrack = null;
    want = prev.want !== false;
    ls('on', want ? '1' : '0');
    activateTrack(prev.track, { startSec: prev.time || 0, autoPlay: want });
    return true;
  }

  /* ─────────────────── Kinetic Mods Lyric ở nền (xuất hiện ngẫu nhiên 1–3 chữ ở vùng thoáng 2 web) ─────────────────── */
  var bgKin = { lineIdx: -1, chunkIdx: -1, chunks: [], lastSpot: -1 };
  function clearKineticBg() {
    bgKin.lineIdx = -1; bgKin.chunkIdx = -1; bgKin.chunks = [];
    if (ui && ui.lrcStage) clearChildren(ui.lrcStage);
  }
  function splitIntoWordChunks(text) {
    var words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    var out = [], i = 0;
    while (i < words.length) {
      var rem = words.length - i;
      var take = rem <= 3 ? rem : (rem === 4 ? 2 : (Math.random() < 0.42 ? 2 : 3));
      if (words.length >= 6 && Math.random() < 0.18 && rem > 2) take = 1;
      out.push(words.slice(i, i + take).join(' '));
      i += take;
    }
    return out;
  }
  function isStudyBusyMode() {
    var rd = doc.getElementById('reader');
    if (rd && rd.classList.contains('show')) return true;
    var mod = doc.querySelector('.log-modal.show, .name-modal.show, .ov.show, #v5-revive-ov');
    if (mod) return true;
    return false;
  }
  function pickSafeBgSpot() {
    var vw = window.innerWidth || 1280, vh = window.innerHeight || 720;
    var isGitdc = !!doc.getElementById('folds');
    var hasQuizPlay = !!doc.querySelector('#app .opt, #app .q-box, #app .duel-grid');
    /* Trên màn hình nhỏ đang làm câu hỏi trắc nghiệm: chỉ hiện sát mép trên/dưới cực gọn hoặc tạm nghỉ để không vướng */
    if (hasQuizPlay && vw < 920) return null;
    var spots = [];
    if (isGitdc) {
      var foldsEl = doc.getElementById('folds');
      var fr = foldsEl ? foldsEl.getBoundingClientRect() : null;
      /* Khoảng trống thoáng góc trên bên phải cạnh tiêu đề Giải đề cương Lớp 11 */
      if (vw >= 820) {
        spots.push({ x: Math.round(vw * 0.68), y: Math.round(Math.max(82, vh * 0.13)), align: 'center' });
        spots.push({ x: Math.round(vw * 0.78), y: Math.round(Math.max(96, vh * 0.19)), align: 'center' });
      }
      /* Hai cánh lề trái & phải bên ngoài khung 1040px của danh sách HKI (không bao giờ bị che dưới .fold!) */
      if (vw >= 1220) {
        var sideW = Math.max(90, (vw - 1040) / 2);
        spots.push({ x: Math.round(sideW * 0.5), y: Math.round(vh * 0.34), align: 'center' });
        spots.push({ x: Math.round(vw - sideW * 0.5), y: Math.round(vh * 0.42), align: 'center' });
        spots.push({ x: Math.round(sideW * 0.52), y: Math.round(vh * 0.62), align: 'center' });
        spots.push({ x: Math.round(vw - sideW * 0.52), y: Math.round(vh * 0.68), align: 'center' });
      }
      /* Khoảng trống thoáng bên dưới Cuối HKII */
      var botTop = fr ? Math.max(fr.bottom + 26, vh * 0.74) : vh * 0.8;
      if (botTop < vh - 58) {
        spots.push({ x: Math.round(vw * 0.28), y: Math.round(Math.min(vh - 54, botTop + 14)), align: 'center' });
        spots.push({ x: Math.round(vw * 0.52), y: Math.round(Math.min(vh - 50, botTop + 22)), align: 'center' });
        spots.push({ x: Math.round(vw * 0.74), y: Math.round(Math.min(vh - 54, botTop + 14)), align: 'center' });
      }
      if (!spots.length) {
        spots.push({ x: Math.round(vw * 0.5), y: Math.round(vh - 46), align: 'center' });
      }
    } else {
      /* Trang Quizgame: né trọn vùng thẻ trung tâm (#app card / menu / vùng làm bài), chỉ nhảy chữ ở 2 bên cánh sao trời! */
      var cardEl = doc.querySelector('#app .card, #app .glass, #app > div');
      var cr = cardEl ? cardEl.getBoundingClientRect() : { left: vw * 0.28, right: vw * 0.72 };
      var leftMax = Math.max(90, cr.left - 36);
      var rightMin = Math.min(vw - 90, cr.right + 36);
      if (vw >= 900 && leftMax > 120) {
        spots.push({ x: Math.round(leftMax * 0.48), y: Math.round(vh * 0.24), align: 'center' });
        spots.push({ x: Math.round(leftMax * 0.54), y: Math.round(vh * 0.46), align: 'center' });
        spots.push({ x: Math.round(leftMax * 0.46), y: Math.round(vh * 0.68), align: 'center' });
        spots.push({ x: Math.round(rightMin + (vw - rightMin) * 0.52), y: Math.round(vh * 0.26), align: 'center' });
        spots.push({ x: Math.round(rightMin + (vw - rightMin) * 0.46), y: Math.round(vh * 0.50), align: 'center' });
        spots.push({ x: Math.round(rightMin + (vw - rightMin) * 0.52), y: Math.round(vh * 0.72), align: 'center' });
      } else if (!hasQuizPlay) {
        spots.push({ x: Math.round(vw * 0.24), y: Math.round(vh * 0.13), align: 'center' });
        spots.push({ x: Math.round(vw * 0.76), y: Math.round(vh * 0.14), align: 'center' });
        spots.push({ x: Math.round(vw * 0.50), y: Math.round(vh * 0.91), align: 'center' });
      }
    }
    if (!spots.length) return null;
    var pickIdx = Math.floor(Math.random() * spots.length);
    if (spots.length > 1 && pickIdx === bgKin.lastSpot) pickIdx = (pickIdx + 1) % spots.length;
    bgKin.lastSpot = pickIdx;
    var base = spots[pickIdx];
    var jx = Math.round((Math.random() - 0.5) * 34);
    var jy = Math.round((Math.random() - 0.5) * 24);
    return {
      x: Math.max(72, Math.min(vw - 72, base.x + jx)),
      y: Math.max(68, Math.min(vh - 44, base.y + jy)),
      rot: ((Math.random() - 0.5) * 5.2).toFixed(2),
      anim: ['zml-a1', 'zml-a2', 'zml-a3'][Math.floor(Math.random() * 3)]
    };
  }
  function spawnKineticPhrase(phrase) {
    if (!ui || !ui.lrcStage || !phrase || isStudyBusyMode()) return;
    var sp = pickSafeBgSpot();
    if (!sp) return;
    while (ui.lrcStage.childNodes.length >= 3) {
      ui.lrcStage.removeChild(ui.lrcStage.firstChild);
    }
    var node = h('div', 'zml-word ' + sp.anim, phrase);
    node.style.left = sp.x + 'px';
    node.style.top = sp.y + 'px';
    node.style.setProperty('--zmr', sp.rot + 'deg');
    ui.lrcStage.appendChild(node);
    setTimeout(function () {
      if (node.parentNode) node.classList.add('out');
    }, 1850);
    setTimeout(function () {
      if (node.parentNode) node.parentNode.removeChild(node);
    }, 2550);
  }

  /* ─────────────────── Đồng bộ vòng lặp thời gian & Lời nhạc nền ─────────────────── */
  function startTickLoop() {
    if (progressTimer) return;
    progressTimer = setInterval(function () {
      if (doc.hidden || !isPlaying) return;
      var p = activeProvider();
      if (p === 'youtube' && ytPlayer && ytReady && ytPlayer.getCurrentTime) {
        try {
          curTime = ytPlayer.getCurrentTime() || 0;
          curDur = ytPlayer.getDuration ? (ytPlayer.getDuration() || curDur) : curDur;
          maybeSaveTime();
          syncLyricsTick(false);
          renderProgress();
        } catch (e) {}
      } else if (p === 'spotify' && isPlaying) {
        curTime += 0.22;
        if (curDur > 0 && curTime > curDur) curTime = curDur;
        syncLyricsTick(false);
        renderProgress();
      } else if (lrcState.lines.length) {
        syncLyricsTick(false);
      }
    }, 220);
  }

  function syncLyricsTick(force) {
    if (!ui || !ui.lrcWrap) return;
    var lines = lrcState.lines;
    var onNow = !!(isPlaying && !isSiteBlocked && !failedMsg);
    var showBg = (lrcCfg.display === 'bg' || lrcCfg.display === 'both') && onNow && !isStudyBusyMode();
    var showIsl = (lrcCfg.display === 'island' || lrcCfg.display === 'both') && onNow;
    if (lrcCfg.display === 'off' || isSiteBlocked || !lines.length) {
      ui.lrcWrap.classList.remove('zm-lrc-show');
      clearKineticBg();
      ui.root.classList.remove('zm-has-lrc');
      lrcState.wasOn = false;
      return;
    }
    ui.lrcWrap.classList.toggle('zm-lrc-show', showBg);
    if (!showBg && ui.lrcStage && ui.lrcStage.firstChild) clearKineticBg();

    var t = getEngineTime();
    /* Phát hiện bài hát vừa lặp lại về đầu hoặc chuyển trạng thái phát -> ép làm mới ngay lập tức! */
    if (t + 0.8 < lrcState.lastT || onNow !== lrcState.wasOn) {
      force = true;
      bgKin.lineIdx = -1;
      bgKin.chunkIdx = -1;
    }
    lrcState.lastT = t;
    lrcState.wasOn = onNow;

    var idx = 0, lineStart = 0, lineDur = 3.6;
    if (lrcState.mode === 'synced') {
      idx = -1;
      for (var i = 0; i < lines.length; i++) {
        if (t + 0.18 >= lines[i].t) idx = i; else break;
      }
      if (idx < 0) idx = 0;
      lineStart = lines[idx] ? lines[idx].t : 0;
      var nextT = (idx + 1 < lines.length) ? lines[idx + 1].t : (curDur > lineStart ? curDur : lineStart + 4.0);
      lineDur = Math.max(1.2, Math.min(7.5, nextT - lineStart));
    } else {
      if (curDur > 8 && lines.length > 1) {
        var span = Math.max(1, curDur * 0.94);
        lineDur = Math.max(1.8, span / lines.length);
        idx = Math.min(lines.length - 1, Math.max(0, Math.floor(t / lineDur)));
        lineStart = idx * lineDur;
      } else {
        lineDur = 3.8;
        idx = Math.floor(t / lineDur) % lines.length;
        lineStart = Math.floor(t / lineDur) * lineDur;
      }
    }
    var curLine = lines[idx] ? lines[idx].text : '';

    /* Chạy từng cụm 1–3 chữ ngẫu nhiên ở nền theo tiến độ câu hát */
    if (showBg && curLine) {
      if (bgKin.lineIdx !== idx) {
        bgKin.lineIdx = idx;
        bgKin.chunkIdx = -1;
        bgKin.chunks = splitIntoWordChunks(curLine);
      }
      if (bgKin.chunks.length) {
        var rel = Math.max(0, t - lineStart);
        var cIdx = Math.min(bgKin.chunks.length - 1, Math.floor((rel / Math.max(0.8, lineDur * 0.88)) * bgKin.chunks.length));
        if (cIdx !== bgKin.chunkIdx) {
          bgKin.chunkIdx = cIdx;
          spawnKineticPhrase(bgKin.chunks[cIdx]);
        }
      }
    }

    if (!force && idx === lrcState.activeIdx) return;
    lrcState.activeIdx = idx;

    if (showIsl && curLine) {
      ui.sub.textContent = '♪ ' + curLine;
      ui.root.classList.add('zm-has-lrc');
      if (!lite()) {
        ui.sub.classList.remove('zm-sub-pop');
        void ui.sub.offsetWidth;
        ui.sub.classList.add('zm-sub-pop');
      }
    } else {
      ui.root.classList.remove('zm-has-lrc');
      if (onNow) ui.sub.textContent = lrcCfg.display !== 'off' && lines.length ? 'Đang phát · Có lời' : 'Đang phát';
    }
  }

  /* ─────────────────── Giao diện CSS & DOM ─────────────────── */
  var ui = null, snapEl = null;

  var CSS = [
    /* 1. Lớp lời nhạc nền kiểu Kinetic Mods Lyric (nhảy từng cụm 1–3 chữ ở vị trí ngẫu nhiên vùng thoáng, không bao giờ bị che hay chặn bài làm) */
    '#zm-lyrics{position:fixed;inset:0;z-index:32;pointer-events:none!important;user-select:none;-webkit-user-select:none;overflow:hidden;opacity:0;transition:opacity .35s ease}',
    '#zm-lyrics.zm-lrc-show{opacity:var(--zml-op,.86)}',
    '#zm-lyrics .zml-stage{position:absolute;inset:0;pointer-events:none!important}',
    '#zm-lyrics .zml-word{position:absolute;max-width:min(42vw,360px);transform:translate(-50%,-50%) rotate(var(--zmr,0deg));text-align:center;',
    'font-family:var(--zml-ff,"Plus Jakarta Sans",sans-serif);font-size:var(--zml-sz,24px);font-weight:var(--zml-fw,700);line-height:1.22;letter-spacing:-.01em;',
    'color:var(--zml-clr,#c084fc);padding:4px 10px;white-space:normal;word-break:keep-all;',
    'text-shadow:0 0 22px color-mix(in srgb,var(--zml-clr,#c084fc) 68%,transparent),0 3px 14px rgba(4,6,20,.78);',
    'will-change:transform,opacity;transition:opacity .52s ease,transform .58s cubic-bezier(.22,1,.36,1)}',
    '@keyframes zmlKin1{0%{opacity:0;filter:blur(6px);transform:translate(-50%,calc(-50% + 16px)) scale(.86) rotate(var(--zmr,0deg))}100%{opacity:1;filter:blur(0);transform:translate(-50%,-50%) scale(1) rotate(var(--zmr,0deg))}}',
    '@keyframes zmlKin2{0%{opacity:0;filter:blur(5px);transform:translate(calc(-50% - 14px),-50%) scale(.9) rotate(var(--zmr,0deg))}100%{opacity:1;filter:blur(0);transform:translate(-50%,-50%) scale(1) rotate(var(--zmr,0deg))}}',
    '@keyframes zmlKin3{0%{opacity:0;transform:translate(-50%,calc(-50% - 12px)) scale(1.12) rotate(var(--zmr,0deg))}100%{opacity:1;transform:translate(-50%,-50%) scale(1) rotate(var(--zmr,0deg))}}',
    '#zm-lyrics .zml-word.zml-a1{animation:zmlKin1 .44s cubic-bezier(.22,1,.36,1) both}',
    '#zm-lyrics .zml-word.zml-a2{animation:zmlKin2 .44s cubic-bezier(.22,1,.36,1) both}',
    '#zm-lyrics .zml-word.zml-a3{animation:zmlKin3 .42s cubic-bezier(.34,1.45,.64,1) both}',
    '#zm-lyrics .zml-word.out{opacity:0!important;transform:translate(-50%,calc(-50% - 14px)) scale(.94) rotate(var(--zmr,0deg))!important}',
    'html.zls-lite #zm-lyrics .zml-word{text-shadow:0 2px 6px rgba(0,0,0,.6);filter:none!important;animation:none!important}',

    /* 2. DynamicRust Single-Capsule Morphing Island (tối ưu 60fps không khựng, có ảnh đại diện trước loa, 1 sóng nhạc phía sau) */
    '#zm{--zmw:364px;--zml-ff:"Plus Jakarta Sans",sans-serif;--zml-clr:#c084fc;--zm-ink:#f8fafc;--zm-sub:rgba(241,245,249,.72);',
    '--zm-bg:linear-gradient(165deg,rgba(10,11,18,.94),rgba(5,6,11,.97));--zm-rim:rgba(255,255,255,.22);',
    '--zm-drawer:transparent;--zm-line:rgba(255,255,255,.13);--zm-soft:rgba(255,255,255,.08);',
    '--zm-shadow:0 18px 44px -10px rgba(0,0,0,.68),0 4px 12px rgba(0,0,0,.42);--zm-acc:#818cf8;--zm-acc2:#22d3ee;',
    'position:fixed;left:50%;top:calc(10px + env(safe-area-inset-top,0px));bottom:auto;z-index:2147483100;',
    'display:flex;flex-direction:column;align-items:center;gap:0;color:var(--zm-ink);transform:translate3d(-50%,0,0);transition:opacity .26s ease;',
    'font:600 12.5px/1.3 "Plus Jakarta Sans","Be Vietnam Pro",system-ui,-apple-system,sans-serif;-webkit-tap-highlight-color:transparent;user-select:none}',
    '#zm[data-glass="crystal"]{--zm-bg:linear-gradient(150deg,rgba(20,26,48,.74),rgba(10,14,28,.82));--zm-rim:rgba(186,230,253,.4)}',
    '#zm[data-glass="frosted"]{--zm-bg:linear-gradient(160deg,rgba(28,31,54,.9),rgba(16,18,34,.95));--zm-rim:rgba(255,255,255,.28)}',
    '#zm[data-glass="smoked"]{--zm-bg:linear-gradient(180deg,rgba(6,7,10,.97),rgba(2,3,6,.99));--zm-rim:rgba(255,255,255,.14)}',
    '#zm.zm-free{transform:none;align-items:flex-start}#zm.zm-free.zm-r{align-items:flex-end}',
    '#zm[data-zt="light"][data-glass="crystal"],#zm[data-zt="light"][data-glass="frosted"]{--zm-ink:#0f172a;--zm-sub:rgba(15,23,42,.66);--zm-bg:linear-gradient(155deg,rgba(255,255,255,.93),rgba(241,245,255,.96));--zm-line:rgba(99,102,241,.2);--zm-rim:rgba(255,255,255,.9);--zm-soft:rgba(79,70,229,.08);--zm-shadow:0 18px 42px -10px rgba(30,41,59,.22)}',
    '#zm,#zm *{box-sizing:border-box}',
    '#zm.zm-site-ban{display:none!important}',
    '#zm.zm-drag{transition:none!important;cursor:grabbing}',
    '#zm .zm-tab,#zm .zm-di-lyric{display:none!important}',
    '#zm .zm-bar-row{display:flex;flex-direction:column;align-items:center}',
    /* KHỐI VIÊN THUỐC DUY NHẤT TỰ BIẾN HÌNH MƯỢT 60FPS (Dùng grid 0fr->1fr + will-change tránh khựng layout) */
    '#zm .zm-panel{position:relative;width:var(--zmw);max-width:calc(100vw - 18px);display:flex;flex-direction:column;align-items:stretch;gap:0;padding:10px 13px 11px;border-radius:24px;',
    'background:var(--zm-bg);border:1px solid var(--zm-line);box-shadow:var(--zm-shadow),inset 0 1px 0 var(--zm-rim);',
    'backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);overflow:hidden;will-change:width,padding,border-radius;',
    'transition:width .32s cubic-bezier(.22,1,.36,1),padding .28s cubic-bezier(.22,1,.36,1),border-radius .28s cubic-bezier(.22,1,.36,1),opacity .25s ease}',
    '#zm .zm-head-row{display:flex;align-items:center;gap:8px;width:100%;min-height:24px;cursor:grab;touch-action:none}',
    '#zm .zm-clk{display:none;font:700 11.5px/1 ui-monospace,SFMono-Regular,Consolas,monospace;color:var(--zm-ink);opacity:.88;letter-spacing:.02em;flex:none}',
    '#zm .zm-div{display:none;width:1px;height:13px;background:rgba(255,255,255,.18);flex:none}',
    /* Ảnh đại diện của video/bài hát nằm TRƯỚC icon loa trên Dynamic Island */
    '#zm .zm-art{display:none;width:30px;height:30px;border-radius:9px;overflow:hidden;flex:none;border:1px solid rgba(255,255,255,.22);box-shadow:0 2px 8px rgba(0,0,0,.38);background:#1e1b4b;transition:width .28s cubic-bezier(.22,1,.36,1),height .28s cubic-bezier(.22,1,.36,1),border-radius .28s}',
    '#zm .zm-art.has{display:block}',
    '#zm .zm-art img{width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}',
    /* HUD Âm lượng khi cuộn chuột trên thanh đầu Island */
    '#zm .zm-vol-hud{position:absolute;right:14px;top:12px;padding:3px 9px;border-radius:99px;background:linear-gradient(135deg,#6366f1,#06b6d4);color:#fff;font:800 10.5px/1.2 ui-monospace,monospace;opacity:0;pointer-events:none;transition:opacity .2s ease;z-index:8}',
    '#zm .zm-vol-hud.show{opacity:1}',
    /* Chữ Lyric trực tiếp trên Dynamic Island dùng màu tím + độ đậm nhạt tuỳ chỉnh trong cài đặt! */
    '#zm.zm-has-lrc .zm-sub{font-family:var(--zml-ff,inherit);color:var(--zml-clr,#c084fc)!important;font-weight:var(--zml-fw,700);opacity:var(--zml-isl-op,1);font-size:11.6px;text-shadow:0 0 12px color-mix(in srgb,var(--zml-clr,#c084fc) 42%,transparent)}',
    '@keyframes zmSubFade{from{opacity:.45;transform:translateY(2px)}to{opacity:1;transform:none}}',
    '#zm .zm-sub.zm-sub-pop{animation:zmSubFade .24s ease-out both}',
    /* Khối điều khiển tua mượt bằng CSS Grid 0fr -> 1fr (không giật nhảy display:none!) */
    '#zm .zm-dh-wrap{display:grid;grid-template-rows:1fr;opacity:1;transition:grid-template-rows .28s cubic-bezier(.22,1,.36,1),opacity .22s ease}',
    '#zm .zm-dh-in{overflow:hidden;min-height:0}',
    /* TRẠNG THÁI COMPACT NOTCH MẶC ĐỊNH (khi chưa rê chuột .zm-peek & chưa mở Studio .zm-open) */
    '#zm.zm-col:not(.zm-peek):not(.zm-open) .zm-panel{width:190px;padding:5px 12px 5px 7px;border-radius:999px;opacity:.95}',
    '#zm.zm-col.zm-has-lrc:not(.zm-peek):not(.zm-open) .zm-panel{width:min(88vw,316px)}',
    '#zm.zm-col:not(.zm-on):not(.zm-peek):not(.zm-open) .zm-panel{width:124px;padding:4px 11px 4px 6px;opacity:.62}',
    '#zm.zm-col:not(.zm-peek):not(.zm-open) .zm-dh-wrap{grid-template-rows:0fr;opacity:0;pointer-events:none}',
    '#zm.zm-col:not(.zm-peek):not(.zm-open) .zm-pacts,#zm.zm-col:not(.zm-peek):not(.zm-open) .zm-badge{display:none!important}',
    '#zm.zm-col:not(.zm-peek):not(.zm-open):not(.zm-has-lrc) .zm-meta{display:none!important}',
    '#zm.zm-col:not(.zm-peek):not(.zm-open):not(.zm-has-lrc) .zm-clk,#zm.zm-col:not(.zm-peek):not(.zm-open):not(.zm-has-lrc) .zm-div{display:block}',
    '#zm.zm-col:not(.zm-peek):not(.zm-open) .zm-head-row{justify-content:space-between;gap:7px}',
    '#zm.zm-col.zm-has-lrc:not(.zm-peek):not(.zm-open) .zm-title-row{display:none!important}',
    '#zm.zm-col:not(.zm-peek):not(.zm-open) .zm-art{width:22px;height:22px;border-radius:7px}',
    '#zm.zm-col:not(.zm-peek):not(.zm-open) .zm-disc-btn{width:22px;height:22px;border-radius:7px}',
    '#zm.zm-col:not(.zm-on):not(.zm-peek):not(.zm-open) .zm-disc-btn{width:19px;height:19px;border-radius:6px}',
    '#zm.zm-col:not(.zm-peek):not(.zm-open) .zm-hub svg{width:11px;height:11px}',
    'html.zls-lite #zm .zm-panel{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}',
    /* Nút icon Loa gọn sạch (không chồng hình lên loa nữa!) */
    '#zm .zm-disc-btn{position:relative;flex:none;width:34px;height:34px;padding:0;border:0;border-radius:10px;background:none;cursor:pointer;outline:0;overflow:hidden;transition:transform .18s,width .28s cubic-bezier(.22,1,.36,1),height .28s cubic-bezier(.22,1,.36,1),border-radius .28s;box-shadow:inset 0 0 0 1px rgba(255,255,255,.16)}',
    '#zm .zm-disc-btn:hover{transform:scale(1.06)}#zm .zm-disc-btn:active{transform:scale(.93)}',
    '#zm .zm-glow{position:absolute;inset:-4px;background:radial-gradient(circle,rgba(168,85,247,.55),transparent 70%);opacity:0;transition:opacity .35s}',
    '#zm.zm-on .zm-glow{opacity:1}',
    '#zm .zm-disc{position:absolute;inset:0;background:linear-gradient(135deg,#4c1d95,#1e1b4b 60%,#0e7490)}',
    '#zm .zm-hub{position:absolute;inset:0;display:grid;place-items:center;background:rgba(8,10,22,.22);color:#fff;transition:background .2s}',
    '#zm .zm-disc-btn:hover .zm-hub{background:rgba(124,58,237,.55)}',
    '#zm.zm-off .zm-hub{background:rgba(15,23,42,.55)}',
    '#zm .zm-hub svg{width:14px;height:14px;fill:none;stroke:#fff;stroke-width:2.3;stroke-linecap:round;stroke-linejoin:round}',
    '@keyframes zmRing{0%{transform:scale(.95);opacity:.95}100%{transform:scale(1.5);opacity:0}}',
    '#zm .zm-disc-btn::after{content:"";position:absolute;inset:0;border-radius:inherit;border:2px solid #22d3ee;opacity:0;pointer-events:none}',
    '#zm.zm-blocked .zm-disc-btn::after{animation:zmRing 1.4s ease-out infinite}',

    '#zm .zm-meta{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:2px;cursor:pointer;padding:4px 2px}',
    '#zm .zm-title-row{display:flex;align-items:center;gap:5px;min-width:0}',
    '#zm .zm-badge{flex:none;font-size:9.5px;font-weight:800;padding:1px 6px;border-radius:99px;background:rgba(124,107,255,.25);color:#c4b5fd;letter-spacing:.02em}',
    '#zm[data-zt="light"] .zm-badge{background:rgba(124,107,255,.16);color:#5b21b6}',
    '#zm .zm-title{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:700;font-size:12.3px}',
    '#zm .zm-sub-row{display:flex;align-items:center;gap:6px;min-height:13px}',
    '#zm .zm-sub{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:10.5px;font-weight:500;color:var(--zm-sub)}',
    '#zm .zm-eq{display:none;align-items:flex-end;gap:2.5px;height:11px}',
    '#zm.zm-on .zm-eq{display:flex}',
    '#zm .zm-eq i{display:block;width:2.5px;height:3px;border-radius:2px;background:linear-gradient(#22d3ee,#7c6bff)}',
    '@keyframes zmBar{0%,100%{height:3px}50%{height:11px}}',
    '#zm.zm-on .zm-eq i{animation:zmBar .95s ease-in-out infinite}',
    '#zm .zm-eq i:nth-child(2){animation-delay:-.55s!important}#zm .zm-eq i:nth-child(3){animation-delay:-.25s!important}#zm .zm-eq i:nth-child(4){animation-delay:-.75s!important}',

    '#zm .zm-pacts{display:flex;align-items:center;gap:3px;flex:none}',
    '#zm .zm-ibtn{width:28px;height:28px;padding:0;border:0;border-radius:50%;background:var(--zm-soft);color:var(--zm-ink);display:grid;place-items:center;cursor:pointer;transition:background .18s,transform .18s}',
    '#zm .zm-ibtn:hover{background:linear-gradient(135deg,#7c6bff,#22d3ee);color:#fff}',
    '#zm .zm-ibtn:active{transform:scale(.9)}',
    '#zm .zm-ibtn svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2.3;stroke-linecap:round;stroke-linejoin:round}',
    '#zm .zm-ibtn.zm-open-on{background:linear-gradient(135deg,#7c6bff,#22d3ee);color:#fff}',
    '#zm .zm-play-prompt{display:none;padding:5px 10px;border-radius:99px;border:0;background:linear-gradient(135deg,#06b6d4,#7c3aed);color:#fff;font:700 11px/1 inherit;cursor:pointer;white-space:nowrap;box-shadow:0 4px 14px rgba(6,182,212,.45)}',
    '#zm.zm-blocked .zm-play-prompt{display:inline-flex;align-items:center;gap:4px}',
    '#zm.zm-blocked .zm-pacts .zm-hide-blk{display:none}',

    /* Nút mép thu gọn */
    '#zm .zm-tab{position:relative;flex:none;width:32px;height:32px;padding:0;border-radius:50%;display:grid;place-items:center;cursor:pointer;color:var(--zm-ink);background:var(--zm-bg);border:1px solid var(--zm-line);box-shadow:var(--zm-shadow);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);transition:transform .2s,background .2s}',
    '#zm .zm-tab::before{content:"";position:absolute;inset:-10px -8px}',
    '#zm .zm-tab:hover{background:linear-gradient(135deg,#7c6bff,#22d3ee);color:#fff;border-color:transparent}',
    '#zm .zm-tab svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;transition:transform .5s}',
    '#zm.zm-col .zm-tab svg{transform:rotate(180deg)}',
    '#zm.zm-r .zm-tab svg{transform:rotate(180deg)}#zm.zm-r.zm-col .zm-tab svg{transform:none}',
    '#zm .zm-tab::after{content:"";position:absolute;top:1px;right:1px;width:8px;height:8px;border-radius:50%;background:#8a8fb8;opacity:0;transform:scale(0);transition:.25s}',
    '#zm.zm-col .zm-tab::after{opacity:1;transform:scale(1)}',
    '#zm.zm-col.zm-on .zm-tab::after{background:#22d3ee}',

    /* 4. Banner thông báo Admin gắn nhạc (không che nội dung, 1 chạm quay lại bài cũ) */
    '#zm .zm-adm-toast{position:absolute;left:0;bottom:calc(100% + 10px);width:min(92vw,340px);padding:10px 12px;border-radius:18px;background:var(--zm-drawer);border:1px solid rgba(251,191,36,.5);box-shadow:0 16px 38px rgba(0,0,0,.45);display:none;flex-direction:column;gap:7px;z-index:5}',
    '#zm.zm-r .zm-adm-toast{left:auto;right:0}',
    '#zm.zm-top .zm-adm-toast{bottom:auto;top:calc(100% + 10px)}',
    '#zm .zm-adm-toast.show{display:flex;animation:zmToastIn .32s cubic-bezier(.2,.9,.3,1) both}',
    '@keyframes zmToastIn{from{opacity:0;transform:translateY(8px) scale(.96)}to{opacity:1;transform:none}}',
    '#zm .zm-at-top{display:flex;align-items:center;gap:7px;font-size:12px;font-weight:700}',
    '#zm .zm-at-txt{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '#zm .zm-at-acts{display:flex;gap:6px;align-items:center}',
    '#zm .zm-pill-btn{padding:5px 10px;border-radius:99px;border:1px solid var(--zm-line);background:var(--zm-soft);color:var(--zm-ink);font:700 11.5px/1.2 inherit;cursor:pointer;transition:background .18s,transform .15s}',
    '#zm .zm-pill-btn:hover{background:rgba(124,107,255,.25)}#zm .zm-pill-btn:active{transform:scale(.95)}',
    '#zm .zm-pill-btn.pri{background:linear-gradient(135deg,#7c3aed,#06b6d4);color:#fff;border-color:transparent}',
    '#zm .zm-pill-btn.warn{background:rgba(245,158,11,.18);border-color:rgba(245,158,11,.45);color:#fbbf24}',
    '#zm[data-zt="light"] .zm-pill-btn.warn{color:#b45309}',

    /* 5. Phần điều khiển mở rộng & Studio nằm LIỀN TRONG CÙNG 1 KHỐI DYNAMIC ISLAND */
    '#zm .zm-dh{padding:10px 2px 2px;display:flex;flex-direction:column;gap:8px;width:100%}',
    '#zm .zm-dh-top{display:none}',
    '#zm .zm-drawer{position:relative;left:auto;right:auto;top:auto;bottom:auto;width:100%;max-height:min(66dvh,420px);display:none;flex-direction:column;margin-top:10px;padding-top:8px;border-top:1px solid var(--zm-line);background:transparent;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none;overflow:hidden;z-index:2}',
    '#zm.zm-open .zm-drawer{display:flex;animation:zmToastIn .24s cubic-bezier(.22,1,.36,1) both}',
    '#zm .zm-dh-title{flex:1;min-width:0;font-weight:800;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#zm .zm-seek-row{display:flex;align-items:center;gap:7px;font-size:10.5px;color:var(--zm-sub);font-variant-numeric:tabular-nums}',
    '#zm .zm-range{flex:1;min-width:0;width:100%;height:18px;margin:0;background:none;cursor:pointer;-webkit-appearance:none;appearance:none;outline:0}',
    '#zm .zm-range::-webkit-slider-runnable-track{height:4px;border-radius:3px;background:linear-gradient(90deg,#7c6bff,#22d3ee) 0/var(--p,0%) 100% no-repeat,rgba(127,133,190,.28)}',
    '#zm .zm-range::-moz-range-track{height:4px;border-radius:3px;background:rgba(127,133,190,.28)}',
    '#zm .zm-range::-webkit-slider-thumb{-webkit-appearance:none;width:12px;height:12px;margin-top:-4px;border-radius:50%;background:#fff;border:2px solid #7c6bff;box-shadow:0 1px 4px rgba(0,0,0,.35)}',
    '#zm .zm-ctrl-row{display:flex;align-items:center;justify-content:space-between;gap:5px;min-width:0;flex-wrap:nowrap}',
    '#zm .zm-cbtn{flex:none;width:32px;height:32px;border-radius:10px;border:1px solid transparent;background:var(--zm-soft);color:var(--zm-ink);display:grid;place-items:center;cursor:pointer;padding:0;font:700 12px/1 inherit;transition:.16s}',
    '#zm .zm-cbtn:hover{background:rgba(124,107,255,.22)}',
    '#zm .zm-cbtn.on{background:rgba(124,107,255,.28);border-color:rgba(124,107,255,.65);color:#c4b5fd}',
    '#zm[data-zt="light"] .zm-cbtn.on{color:#5b21b6}',
    '#zm .zm-cbtn.main{width:38px;height:38px;border-radius:50%;background:linear-gradient(135deg,#7c6bff,#22d3ee);color:#fff}',
    '#zm .zm-cbtn svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2.3;stroke-linecap:round;stroke-linejoin:round}',
    '#zm .zm-vol-wrap{display:flex;align-items:center;gap:4px;flex:0 1 88px;min-width:0;max-width:88px}',
    '#zm .zm-vol-wrap .zm-range{width:54px;flex:1 1 54px}',
    '#zm.zm-novol .zm-vol-wrap{display:none}',

    /* Khung nhúng YouTube / SoundCloud / Spotify (giữ kích thước thật ngoài màn hình để YouTube API luôn phát ổn định) */
    '#zm .zm-embeds{position:fixed;left:-9999px;top:0;width:240px;height:140px;opacity:.01;pointer-events:none;overflow:hidden;z-index:-1}',
    '#zm .zm-embeds.zm-emb-vis{position:relative;left:auto;top:auto;width:100%;height:auto;opacity:1;pointer-events:auto;z-index:1;padding:6px 12px 2px}',
    '#zm .zm-emb-box{display:none;width:100%;border-radius:12px;overflow:hidden;background:rgba(0,0,0,.25)}',
    '#zm .zm-emb-box.act{display:block}',
    '#zm .zm-emb-box iframe{width:100%;border:0;display:block}',
    '#zm .zm-sc-ifr{height:120px}',

    /* Tabs trong Drawer (cho phép cuộn chuột mượt 100% không bị chặn!) */
    '#zm .zm-tabs{display:flex;gap:4px;padding:6px 12px;border-bottom:1px solid var(--zm-line);flex:none}',
    '#zm .zm-tbtn{flex:1;padding:6px 8px;border-radius:10px;border:0;background:transparent;color:var(--zm-sub);font:700 11.5px/1.2 inherit;cursor:pointer;transition:.16s}',
    '#zm .zm-tbtn.on{background:var(--zm-soft);color:var(--zm-ink);box-shadow:inset 0 0 0 1px var(--zm-line)}',
    '#zm .zm-body{flex:1;min-height:0;max-height:min(52dvh,340px);overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;padding:10px 12px 14px;display:flex;flex-direction:column;gap:9px}',
    '#zm .zm-qlist{overscroll-behavior:contain;touch-action:pan-y}',
    '#zm .zm-pane{display:none;flex-direction:column;gap:8px}',
    '#zm .zm-pane.on{display:flex}',

    '#zm .zm-inp{width:100%;padding:8px 10px;border-radius:10px;border:1px solid var(--zm-line);background:var(--zm-soft);color:var(--zm-ink);font:500 12px/1.3 inherit;outline:0;user-select:text;-webkit-user-select:text}',
    '#zm .zm-inp:focus{border-color:#7c6bff;box-shadow:0 0 0 2px rgba(124,107,255,.25)}',
    '#zm textarea.zm-inp{min-height:74px;resize:vertical}',
    '#zm .zm-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}',
    '#zm .zm-msg{font-size:11px;font-weight:600;color:var(--zm-sub);min-height:1.1em}',
    '#zm .zm-msg.err{color:#f87171}#zm .zm-msg.ok{color:#34d399}',

    /* Danh sách phát */
    '#zm .zm-qlist{display:flex;flex-direction:column;gap:5px;max-height:195px;overflow-y:auto;padding-right:2px}',
    '#zm .zm-qitem{display:flex;align-items:center;gap:7px;padding:6px 8px;border-radius:11px;border:1px solid transparent;background:var(--zm-soft);cursor:pointer;transition:.15s}',
    '#zm .zm-qitem:hover{border-color:var(--zm-line)}',
    '#zm .zm-qitem.cur{border-color:rgba(124,107,255,.65);background:rgba(124,107,255,.16)}',
    '#zm .zm-qitem .q-t{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px;font-weight:600}',
    '#zm .zm-qitem .q-p{font-size:9.5px;font-weight:800;opacity:.7;padding:1px 5px;border-radius:6px;background:rgba(127,133,190,.18)}',
    '#zm .zm-qdel{width:22px;height:22px;border:0;border-radius:6px;background:transparent;color:var(--zm-sub);cursor:pointer;font-size:12px;display:grid;place-items:center;padding:0}',
    '#zm .zm-qdel:hover{background:rgba(239,68,68,.2);color:#f87171}',

    /* Tuỳ chỉnh lời nhạc */
    '#zm .zm-lbl{font-size:11px;font-weight:700;color:var(--zm-sub);display:flex;justify-content:space-between;align-items:center}',
    '#zm .zm-chips{display:flex;gap:5px;flex-wrap:wrap}',
    '#zm .zm-chip{padding:5px 9px;border-radius:9px;border:1px solid var(--zm-line);background:var(--zm-soft);color:var(--zm-ink);font:600 11px/1.2 inherit;cursor:pointer}',
    '#zm .zm-chip.on{background:linear-gradient(135deg,#7c6bff,#22d3ee);color:#fff;border-color:transparent}',
    '#zm .zm-swatches{display:flex;gap:6px;align-items:center;flex-wrap:wrap}',
    '#zm .zm-sw{width:22px;height:22px;border-radius:50%;border:2px solid rgba(255,255,255,.35);cursor:pointer;padding:0;transition:transform .15s}',
    '#zm .zm-sw.on{transform:scale(1.18);box-shadow:0 0 0 2px #fff}',
    '#zm .zm-color-inp{width:28px;height:24px;padding:0;border:0;background:none;cursor:pointer}',

    /* Kéo thả & vùng hít mép */
    '#zm.zm-drag{transition:none!important;z-index:2147483102}',
    '#zm.zm-drag .zm-panel{cursor:grabbing;box-shadow:0 24px 50px rgba(8,6,36,.55),0 0 0 2px rgba(124,107,255,.55)}',
    '#zm-snap{position:fixed;inset:0;z-index:2147483099;pointer-events:none;opacity:0;transition:opacity .22s}',
    '#zm-snap.show{opacity:1}',
    '#zm-snap i{position:absolute;top:0;bottom:0;width:84px;opacity:.35;transition:.22s}',
    '#zm-snap i.l{left:0;background:linear-gradient(90deg,rgba(124,107,255,.5),transparent)}',
    '#zm-snap i.r{right:0;background:linear-gradient(270deg,rgba(124,107,255,.5),transparent)}',
    '#zm-snap i.hot{opacity:1;width:124px}',

    '@media (max-width:520px){#zm{--zmw:calc(100vw - 56px)}#zm .zm-drawer{width:calc(100vw - 18px)}}',
    '@media (prefers-reduced-motion:reduce){#zm,#zm *,#zm-lyrics *{animation:none!important;transition:none!important}}',
    'html.zls-lite #zm *{animation:none!important}html.zls-lite #zm{transition-duration:.01s}',
    'html.zls-hidden #zm *{animation-play-state:paused!important}',
    '#zm.zm-on .zm-eq i{animation-name:zmBar!important;animation-duration:.95s!important;animation-timing-function:ease-in-out!important;animation-iteration-count:infinite!important}',
    '#zm .zm-tbtn{display:inline-flex;align-items:center;justify-content:center;gap:5px}',
    '#zm .zm-tbtn svg{width:13.5px;height:13.5px;fill:none;stroke:currentColor;stroke-width:2.1;stroke-linecap:round;stroke-linejoin:round}'
  ].join('');

  /* Bộ Icon Vector sang trọng chuẩn SF / Lucide cho DynamicRust Studio */
  var IC = {
    volOn:   ['M11 5L6 9H3v6h3l5 4V5z', 'M15.5 8.5a5 5 0 0 1 0 7', 'M18.8 5.8a9 9 0 0 1 0 12.4'],
    volOff:  ['M11 5L6 9H3v6h3l5 4V5z', 'M16 9.5l5 5', 'M21 9.5l-5 5'],
    play:    ['M7.5 5.2l11 6.8-11 6.8V5.2z'],
    pause:   ['M7.5 5.5h3.2v13H7.5z', 'M13.3 5.5h3.2v13h-3.2z'],
    prev:    ['M6 6v12', 'M17.5 6L9 12l8.5 6V6z'],
    next:    ['M18 6v12', 'M6.5 6L15 12l-8.5 6V6z'],
    shuffle: ['M16 3h5v5', 'M4 20L21 3', 'M21 16v5h-5', 'M15 15l6 6', 'M4 4l5 5'],
    repeat:  ['M17 2l4 4-4 4', 'M3 11V9a4 4 0 0 1 4-4h14', 'M7 22l-4-4 4-4', 'M21 13v2a4 4 0 0 1-4 4H3'],
    repOne:  ['M17 2l4 4-4 4', 'M3 11V9a4 4 0 0 1 4-4h14', 'M7 22l-4-4 4-4', 'M21 13v2a4 4 0 0 1-4 4H3', 'M11 10h1v4'],
    screen:  ['M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5z', 'M8 21h8', 'M12 17v4'],
    list:    ['M9 18V5l12-2v13', 'M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M18 13a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'],
    spark:   ['M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z', 'M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16z'],
    crown:   ['M3 18h18', 'M4 15l-1-9 5.5 4L12 4l3.5 6L21 6l-1 9H4z'],
    sliders: ['M4 21v-7', 'M4 10V3', 'M12 21v-9', 'M12 8V3', 'M20 21v-5', 'M20 12V3', 'M2 14h4', 'M10 8h4', 'M18 16h4'],
    chev:    ['M18 15l-6-6-6 6']
  };

  function paintTheme() {
    if (!ui) return;
    var light = root.classList.contains('light') || doc.body.classList.contains('light') || root.getAttribute('data-theme') === 'light';
    if (!light && root.getAttribute('data-theme') !== 'dark') {
      try {
        var els = [doc.body, root];
        for (var k = 0; k < els.length; k++) {
          var m = /rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+))?/.exec(getComputedStyle(els[k]).backgroundColor || '');
          if (m && (m[4] === undefined || parseFloat(m[4]) > 0.5)) { light = (0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3]) > 150; break; }
        }
      } catch (e) {}
    }
    ui.root.setAttribute('data-zt', light ? 'light' : 'dark');
  }

  function applyLyricsStyle() {
    if (!ui || !ui.lrcWrap) return;
    var ff = activeFontCss();
    var fw = String(lrcCfg.weight || 700);
    var op = clamp(lrcCfg.opacity, 0.15, 1, 0.88);
    var w = ui.lrcWrap;
    w.setAttribute('data-pos', lrcCfg.pos);
    w.style.setProperty('--zml-ff', ff);
    w.style.setProperty('--zml-sz', lrcCfg.size + 'px');
    w.style.setProperty('--zml-fw', fw);
    w.style.setProperty('--zml-clr', lrcCfg.color);
    w.style.setProperty('--zml-op', String(op));
    ui.root.setAttribute('data-glass', lrcCfg.glass || 'liquid');
    ui.root.style.setProperty('--zml-ff', ff);
    ui.root.style.setProperty('--zml-fw', fw);
    ui.root.style.setProperty('--zml-clr', lrcCfg.color);
    ui.root.style.setProperty('--zml-isl-op', String(Math.max(0.32, op)));
    syncLyricsTick(true);
  }

  function renderLyricsDOM() {
    if (!ui || !ui.lrcWrap) return;
    if (lrcCfg.display === 'off' || !lrcState.lines.length || isSiteBlocked) {
      ui.lrcWrap.classList.remove('zm-lrc-show');
      clearKineticBg();
      ui.root.classList.remove('zm-has-lrc');
      return;
    }
    syncLyricsTick(true);
  }

  function ensureUI() {
    if (ui || !doc.body) return;
    var st = h('style', null, CSS, { id: 'zm-style' });
    (doc.head || root).appendChild(st);

    /* Lớp lời nhạc nền nhảy chữ Kinetic */
    var lrcWrap = h('div', null, null, { id: 'zm-lyrics', 'aria-hidden': 'true' });
    var lrcStage = h('div', 'zml-stage');
    var lrcPrev = h('div'), lrcCur = h('div'), lrcNext = h('div');
    lrcWrap.appendChild(lrcStage);
    doc.body.appendChild(lrcWrap);

    /* Khung chính #zm */
    var el = h('div', null, null, { id: 'zm', role: 'region', 'aria-label': 'Trình phát nhạc' });

    /* Viên thuốc Dynamic Island */
    var panel = h('div', 'zm-panel');
    /* Ảnh đại diện của video/bài hát đặt TRƯỚC nút icon loa */
    var artWrap = h('span', 'zm-art');
    var artImg = h('img', null, null, { alt: '', referrerpolicy: 'no-referrer' });
    artImg.addEventListener('error', function () { artWrap.classList.remove('has'); });
    artWrap.appendChild(artImg);

    var discBtn = h('button', 'zm-disc-btn', null, { type: 'button', 'aria-label': 'Phát / Tạm dừng (M)' });
    var glow = h('span', 'zm-glow'), disc = h('span', 'zm-disc'), hub = h('span', 'zm-hub');
    var hubIcon = svgIcon(IC.volOn);
    hub.appendChild(hubIcon);
    discBtn.appendChild(glow); discBtn.appendChild(disc); discBtn.appendChild(hub);

    var meta = h('div', 'zm-meta', null, { title: 'Bấm để mở danh sách nhạc & lời nhạc' });
    var titleRow = h('div', 'zm-title-row');
    var badge = h('span', 'zm-badge', 'MP3');
    var titleEl = h('span', 'zm-title', DEF_TITLE);
    titleRow.appendChild(badge); titleRow.appendChild(titleEl);
    var subRow = h('div', 'zm-sub-row');
    var subEl = h('span', 'zm-sub', '');
    /* Đã XÓA sóng nhạc thừa ở phía trước — chỉ giữ đúng 1 sóng nhạc notchEq ở phía sau! */
    subRow.appendChild(subEl);
    meta.appendChild(titleRow); meta.appendChild(subRow);

    var playPrompt = h('button', 'zm-play-prompt', '▶ Bấm để nghe', { type: 'button' });
    var pacts = h('div', 'zm-pacts');
    var qNextBtn = h('button', 'zm-ibtn zm-hide-blk', null, { type: 'button', title: 'Bài tiếp theo', 'aria-label': 'Bài tiếp theo' });
    qNextBtn.appendChild(svgIcon(IC.next));
    var openBtn = h('button', 'zm-ibtn', null, { type: 'button', title: 'Mở Dynamic Studio (Nhạc & Lời)', 'aria-label': 'Mở bảng nhạc' });
    openBtn.appendChild(svgIcon(IC.sliders));
    pacts.appendChild(playPrompt); pacts.appendChild(qNextBtn); pacts.appendChild(openBtn);

    var volHud = h('span', 'zm-vol-hud', '');
    var clkDiv = h('span', 'zm-div', '');
    var clkEl = h('span', 'zm-clk', '');
    function tickClock() {
      var d = new Date();
      clkEl.textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }
    tickClock();
    setInterval(tickClock, 15000);
    var headRow = h('div', 'zm-head-row');
    var notchEq = h('span', 'zm-eq', null, { 'aria-hidden': 'true' });
    for (var nei = 0; nei < 4; nei++) notchEq.appendChild(h('i'));
    headRow.appendChild(artWrap); headRow.appendChild(discBtn); headRow.appendChild(meta); headRow.appendChild(clkDiv); headRow.appendChild(clkEl); headRow.appendChild(notchEq); headRow.appendChild(pacts);

    /* Nút ẩn tương thích nội bộ (đã gộp hoàn toàn vào Dynamic Island) */
    var tabBtn = h('button', 'zm-tab', null, { type: 'button', 'aria-hidden': 'true' });

    var barRow = h('div', 'zm-bar-row');
    var diLyric = h('div', 'zm-di-lyric', '');

    /* Banner Admin phát nhạc */
    var admToast = h('div', 'zm-adm-toast', null, { role: 'status', 'aria-live': 'polite' });
    var atTop = h('div', 'zm-at-top');
    var atTxt = h('span', 'zm-at-txt', '');
    var atClose = h('button', 'zm-qdel', '✕', { type: 'button', 'aria-label': 'Đóng' });
    atTop.appendChild(atTxt); atTop.appendChild(atClose);
    var atActs = h('div', 'zm-at-acts');
    var atBack = h('button', 'zm-pill-btn warn', '↩ Quay lại bài trước', { type: 'button' });
    atActs.appendChild(atBack);
    admToast.appendChild(atTop); admToast.appendChild(atActs);

    /* Ngăn kéo mở rộng (Drawer) */
    var drawer = h('div', 'zm-drawer');
    var dh = h('div', 'zm-dh');
    var dhTop = h('div', 'zm-dh-top');
    var dhTitle = h('span', 'zm-dh-title', DEF_TITLE);
    var backPrevBtn = h('button', 'zm-pill-btn warn', '↩ Bài trước', { type: 'button', style: 'display:none' });
    var dhClose = h('button', 'zm-qdel', '✕', { type: 'button', title: 'Đóng ngăn nhạc' });
    dhTop.appendChild(dhTitle); dhTop.appendChild(backPrevBtn); dhTop.appendChild(dhClose);

    var seekRow = h('div', 'zm-seek-row');
    var tCurEl = h('span', null, '0:00');
    var seekInp = h('input', 'zm-range', null, { type: 'range', min: '0', max: '1000', value: '0', 'aria-label': 'Tua nhạc' });
    var tDurEl = h('span', null, '0:00');
    seekRow.appendChild(tCurEl); seekRow.appendChild(seekInp); seekRow.appendChild(tDurEl);

    var ctrlRow = h('div', 'zm-ctrl-row');
    var shufBtn = h('button', 'zm-cbtn', null, { type: 'button', title: 'Trộn bài' }); shufBtn.appendChild(svgIcon(IC.shuffle));
    var prevBtn = h('button', 'zm-cbtn', null, { type: 'button', title: 'Bài trước' }); prevBtn.appendChild(svgIcon(IC.prev));
    var mainPlayBtn = h('button', 'zm-cbtn main', null, { type: 'button', title: 'Phát / Tạm dừng' });
    var mainPlayIc = svgIcon(IC.play); mainPlayBtn.appendChild(mainPlayIc);
    var nextBtn = h('button', 'zm-cbtn', null, { type: 'button', title: 'Bài tiếp' }); nextBtn.appendChild(svgIcon(IC.next));
    var repBtn = h('button', 'zm-cbtn', null, { type: 'button', title: 'Chế độ lặp' });
    var repIc = svgIcon(IC.repeat); repBtn.appendChild(repIc);
    var embToggleBtn = h('button', 'zm-cbtn', null, { type: 'button', title: 'Hiện / ẩn khung phát gốc' }); embToggleBtn.appendChild(svgIcon(IC.screen));
    var volWrap = h('div', 'zm-vol-wrap');
    var volLbl = h('span', null, null, { style: 'display:grid;place-items:center;width:15px;height:15px;opacity:.82' });
    volLbl.appendChild(svgIcon(IC.volOn));
    var volInp = h('input', 'zm-range', null, { type: 'range', min: '0', max: '100', value: String(Math.round(vol * 100)), 'aria-label': 'Âm lượng' });
    volWrap.appendChild(volLbl); volWrap.appendChild(volInp);
    ctrlRow.appendChild(shufBtn); ctrlRow.appendChild(prevBtn); ctrlRow.appendChild(mainPlayBtn);
    ctrlRow.appendChild(nextBtn); ctrlRow.appendChild(repBtn); ctrlRow.appendChild(embToggleBtn); ctrlRow.appendChild(volWrap);

    dh.appendChild(dhTop); dh.appendChild(seekRow); dh.appendChild(ctrlRow);

    /* Khung chứa Embed chính thức */
    var embedsWrap = h('div', 'zm-embeds');
    var ytBox = h('div', 'zm-emb-box'), scBox = h('div', 'zm-emb-box'), spBox = h('div', 'zm-emb-box');
    embedsWrap.appendChild(ytBox); embedsWrap.appendChild(scBox); embedsWrap.appendChild(spBox);

    /* Tabs với bộ icon vector sang trọng (tab Admin CHỈ hiển thị khi đã xác thực OP qua máy chủ!) */
    var tabsBar = h('div', 'zm-tabs');
    var tabQueue = h('button', 'zm-tbtn on', null, { type: 'button' }); tabQueue.appendChild(svgIcon(IC.list)); tabQueue.appendChild(doc.createTextNode('Danh sách'));
    var tabLyrics = h('button', 'zm-tbtn', null, { type: 'button' }); tabLyrics.appendChild(svgIcon(IC.spark)); tabLyrics.appendChild(doc.createTextNode('Lời & Kính'));
    var tabAdmin = h('button', 'zm-tbtn', null, { type: 'button' }); tabAdmin.appendChild(svgIcon(IC.crown)); tabAdmin.appendChild(doc.createTextNode('OP Admin'));
    function syncOpTab() {
      var isOp = !!doc.documentElement.classList.contains('zls-op');
      tabAdmin.style.display = isOp ? '' : 'none';
      if (!isOp && activeTab === 'admin') {
        activeTab = 'queue';
        if (ui) {
          ui.tabs.queue.classList.add('on'); ui.tabs.admin.classList.remove('on');
          ui.panes.queue.classList.add('on'); ui.panes.admin.classList.remove('on');
        }
      }
    }
    syncOpTab();
    window.addEventListener('zls:op', syncOpTab);
    tabsBar.appendChild(tabQueue); tabsBar.appendChild(tabLyrics); tabsBar.appendChild(tabAdmin);

    var body = h('div', 'zm-body');

    /* Pane 1: Hàng chờ & Thêm link */
    var paneQueue = h('div', 'zm-pane on');
    var urlInp = h('input', 'zm-inp', null, { type: 'url', placeholder: 'Dán link YouTube, Spotify, SoundCloud, .mp3…', autocomplete: 'off' });
    var nameAddRow = h('div', 'zm-row');
    var nameInp = h('input', 'zm-inp', null, { type: 'text', maxlength: '110', placeholder: 'Tên hiển thị (tuỳ chọn)', style: 'flex:1;min-width:120px' });
    var addPlayBtn = h('button', 'zm-pill-btn pri', '▶ Phát ngay', { type: 'button' });
    var addQueueBtn = h('button', 'zm-pill-btn', '＋ Thêm', { type: 'button' });
    nameAddRow.appendChild(nameInp); nameAddRow.appendChild(addPlayBtn); nameAddRow.appendChild(addQueueBtn);
    var addMsg = h('div', 'zm-msg', 'Hỗ trợ YouTube · Spotify · SoundCloud · .mp3/.m4a/.ogg');
    var qHead = h('div', 'zm-lbl');
    var qCount = h('span', null, 'Danh sách phát');
    var qResetBtn = h('button', 'zm-pill-btn', '↺ Nhạc mặc định', { type: 'button', style: 'padding:3px 8px;font-size:10.5px' });
    qHead.appendChild(qCount); qHead.appendChild(qResetBtn);
    var qList = h('div', 'zm-qlist');
    paneQueue.appendChild(urlInp); paneQueue.appendChild(nameAddRow); paneQueue.appendChild(addMsg);
    paneQueue.appendChild(qHead); paneQueue.appendChild(qList);

    /* Pane 2: Chế độ Lời nhạc (Dynamic / Mods nền / Cả 2) + Chất liệu Liquid Glass + Phông & Màu */
    var paneLyrics = h('div', 'zm-pane');
    var dispLbl = h('div', 'zm-lbl');
    dispLbl.appendChild(h('span', null, 'Chế độ hiển thị lời'));
    var lrcStatusEl = h('span', 'zm-msg', '');
    dispLbl.appendChild(lrcStatusEl);
    var dispChips = h('div', 'zm-chips');
    var dispBtns = {};
    [['both', 'Bật cả 2'], ['island', 'Trên Dynamic'], ['bg', 'Ở nền (Mods)'], ['off', 'Tắt lời']].forEach(function (pair) {
      var db = h('button', 'zm-chip', pair[1], { type: 'button', 'data-disp': pair[0] });
      dispBtns[pair[0]] = db;
      dispChips.appendChild(db);
    });
    var lrcToggleBtn = h('button', 'zm-pill-btn pri', '', { type: 'button', style: 'display:none' });

    var glassLbl = h('div', 'zm-lbl', 'Chất liệu kính (DynamicRust Glass)');
    var glassChips = h('div', 'zm-chips');
    var glassBtns = {};
    Object.keys(GLASS_PRESETS).forEach(function (gk) {
      var gb = h('button', 'zm-chip', GLASS_PRESETS[gk], { type: 'button', 'data-glass': gk });
      glassBtns[gk] = gb;
      glassChips.appendChild(gb);
    });

    var lrcSearchRow = h('div', 'zm-row');
    var lrcQueryInp = h('input', 'zm-inp', null, { type: 'text', maxlength: '100', placeholder: 'Từ khoá tìm lời (VD: Nơi này có anh)', style: 'flex:1' });
    var lrcFindBtn = h('button', 'zm-pill-btn', 'Tìm lời', { type: 'button' });
    var lrcPasteBtn = h('button', 'zm-pill-btn', 'Lời riêng', { type: 'button' });
    lrcSearchRow.appendChild(lrcQueryInp); lrcSearchRow.appendChild(lrcFindBtn); lrcSearchRow.appendChild(lrcPasteBtn);

    var customBox = h('div', null, null, { style: 'display:none;flex-direction:column;gap:6px' });
    var customTa = h('textarea', 'zm-inp', null, { placeholder: 'Dán lời LRC có [00:12.30] hoặc lời thường từng dòng…' });
    var customActs = h('div', 'zm-row');
    var customSaveBtn = h('button', 'zm-pill-btn pri', 'Lưu lời riêng', { type: 'button' });
    var customClearBtn = h('button', 'zm-pill-btn', 'Xoá lời riêng', { type: 'button' });
    customActs.appendChild(customSaveBtn); customActs.appendChild(customClearBtn);
    customBox.appendChild(customTa); customBox.appendChild(customActs);

    var fontLbl = h('div', 'zm-lbl', 'Phông chữ (áp dụng cả Dynamic & Nền)');
    var fontChips = h('div', 'zm-chips');
    var fontBtns = {};
    Object.keys(FONTS).forEach(function (fk) {
      var fb = h('button', 'zm-chip', FONTS[fk].label, { type: 'button', 'data-font': fk });
      fb.style.fontFamily = FONTS[fk].css;
      fontBtns[fk] = fb;
      fontChips.appendChild(fb);
    });
    var customFontInp = h('input', 'zm-inp', null, { type: 'text', maxlength: '60', value: lrcCfg.customFont || '', placeholder: 'Hoặc gõ tên phông chữ trên máy (VD: Segoe UI, Arial)…' });

    var sizeLbl = h('div', 'zm-lbl');
    var sizeTxt = h('span', null, 'Cỡ chữ lời nền'), sizeVal = h('span', null, lrcCfg.size + 'px');
    sizeLbl.appendChild(sizeTxt); sizeLbl.appendChild(sizeVal);
    var sizeInp = h('input', 'zm-range', null, { type: 'range', min: '14', max: '48', step: '1', value: String(lrcCfg.size) });

    var weightLbl = h('div', 'zm-lbl', 'Độ đậm nét chữ (Dynamic & Nền)');
    var weightChips = h('div', 'zm-chips');
    var weightBtns = {};
    [[400, 'Mảnh'], [600, 'Vừa'], [700, 'Đậm'], [800, 'Rất đậm']].forEach(function (pair) {
      var wb = h('button', 'zm-chip', pair[1], { type: 'button', 'data-fw': String(pair[0]) });
      wb.style.fontWeight = String(pair[0]);
      weightBtns[pair[0]] = wb;
      weightChips.appendChild(wb);
    });

    var opLbl = h('div', 'zm-lbl');
    var opTxt = h('span', null, 'Độ đậm nhạt màu lời (Dynamic & Nền)'), opVal = h('span', null, Math.round(lrcCfg.opacity * 100) + '%');
    opLbl.appendChild(opTxt); opLbl.appendChild(opVal);
    var opInp = h('input', 'zm-range', null, { type: 'range', min: '15', max: '100', step: '5', value: String(Math.round(lrcCfg.opacity * 100)) });

    var clrLbl = h('div', 'zm-lbl', 'Màu chữ (Dynamic & Nền) · Vị trí nền');
    var swatchRow = h('div', 'zm-swatches');
    var swatchBtns = [];
    SWATCHES.forEach(function (hex) {
      var sb = h('button', 'zm-sw', null, { type: 'button', title: hex, 'data-clr': hex });
      sb.style.background = hex;
      swatchBtns.push(sb);
      swatchRow.appendChild(sb);
    });
    var clrInp = h('input', 'zm-color-inp', null, { type: 'color', value: lrcCfg.color, title: 'Chọn màu tuỳ ý' });
    swatchRow.appendChild(clrInp);

    var posChips = h('div', 'zm-chips');
    var posBtns = {};
    [['top', 'Trên'], ['center', 'Giữa'], ['bottom', 'Dưới']].forEach(function (pair) {
      var pb = h('button', 'zm-chip', pair[1], { type: 'button', 'data-pos': pair[0] });
      posBtns[pair[0]] = pb;
      posChips.appendChild(pb);
    });

    paneLyrics.appendChild(dispLbl); paneLyrics.appendChild(dispChips);
    paneLyrics.appendChild(glassLbl); paneLyrics.appendChild(glassChips);
    paneLyrics.appendChild(lrcSearchRow); paneLyrics.appendChild(customBox);
    paneLyrics.appendChild(fontLbl); paneLyrics.appendChild(fontChips); paneLyrics.appendChild(customFontInp);
    paneLyrics.appendChild(sizeLbl); paneLyrics.appendChild(sizeInp);
    paneLyrics.appendChild(weightLbl); paneLyrics.appendChild(weightChips);
    paneLyrics.appendChild(opLbl); paneLyrics.appendChild(opInp);
    paneLyrics.appendChild(clrLbl); paneLyrics.appendChild(swatchRow); paneLyrics.appendChild(posChips);

    /* Pane 3: Admin gắn nhạc cho cả lớp */
    var paneAdmin = h('div', 'zm-pane');
    var admCurInfo = h('div', 'zm-msg', 'Chưa có bài nhạc nào đang gắn.');
    var admPassInp = h('input', 'zm-inp', null, { type: 'password', placeholder: 'Mật khẩu Admin (LOG_PASS)', autocomplete: 'current-password' });
    var savedAdm = ssRaw('zls_adm'); if (savedAdm) admPassInp.value = savedAdm;
    var admUrlRow = h('div', 'zm-row');
    var admUrlInp = h('input', 'zm-inp', null, { type: 'url', placeholder: 'Link nhạc https://…', style: 'flex:1' });
    var admUseCurBtn = h('button', 'zm-pill-btn', 'Lấy bài đang nghe', { type: 'button' });
    admUrlRow.appendChild(admUrlInp); admUrlRow.appendChild(admUseCurBtn);
    var admTitleInp = h('input', 'zm-inp', null, { type: 'text', maxlength: '110', placeholder: 'Tên bài hiển thị (bỏ trống = tự lấy)' });
    var admLrcInp = h('input', 'zm-inp', null, { type: 'text', maxlength: '110', placeholder: 'Từ khoá lời nhạc LRCLIB (tuỳ chọn)' });
    var admActs = h('div', 'zm-row');
    var admPushBtn = h('button', 'zm-pill-btn pri', '👑 Gắn & phát toàn web', { type: 'button' });
    var admStopBtn = h('button', 'zm-pill-btn', '⏹ Gỡ nhạc gắn', { type: 'button' });
    admActs.appendChild(admPushBtn); admActs.appendChild(admStopBtn);
    var admStatus = h('div', 'zm-msg', 'Hoặc dùng lệnh Discord /nhac · /qnhac');
    paneAdmin.appendChild(admCurInfo); paneAdmin.appendChild(admPassInp); paneAdmin.appendChild(admUrlRow);
    paneAdmin.appendChild(admTitleInp); paneAdmin.appendChild(admLrcInp); paneAdmin.appendChild(admActs); paneAdmin.appendChild(admStatus);

    body.appendChild(paneQueue); body.appendChild(paneLyrics); body.appendChild(paneAdmin);
    drawer.appendChild(embedsWrap); drawer.appendChild(tabsBar); drawer.appendChild(body);

    /* Gộp toàn bộ: Header + Seek/Controls (bọc trong grid mượt) + Studio (drawer) vào DUY NHẤT 1 VIÊN THUỐC panel! */
    var dhWrap = h('div', 'zm-dh-wrap');
    var dhIn = h('div', 'zm-dh-in');
    dhIn.appendChild(dh);
    dhWrap.appendChild(dhIn);
    panel.appendChild(headRow); panel.appendChild(dhWrap); panel.appendChild(drawer); panel.appendChild(volHud);
    barRow.appendChild(panel);
    el.appendChild(barRow); el.appendChild(admToast);
    doc.body.appendChild(el);

    snapEl = h('div', null, null, { id: 'zm-snap' });
    snapEl.appendChild(h('i', 'l')); snapEl.appendChild(h('i', 'r'));
    doc.body.appendChild(snapEl);

    if (!volOK) el.classList.add('zm-novol');

    ui = {
      root: el, panel: panel, artWrap: artWrap, artImg: artImg, discEl: disc, volHud: volHud, diLyric: diLyric, meta: meta, discBtn: discBtn, hubIcon: hubIcon, badge: badge, title: titleEl, sub: subEl,
      playPrompt: playPrompt, qNextBtn: qNextBtn, openBtn: openBtn, tabBtn: tabBtn,
      admToast: admToast, atTxt: atTxt, atBack: atBack,
      drawer: drawer, dhTitle: dhTitle, backPrevBtn: backPrevBtn, tCur: tCurEl, tDur: tDurEl, seekInp: seekInp,
      shufBtn: shufBtn, prevBtn: prevBtn, mainPlayBtn: mainPlayBtn, mainPlayIc: mainPlayIc, nextBtn: nextBtn, repBtn: repBtn, repIc: repIc, embToggleBtn: embToggleBtn, volInp: volInp,
      embedsWrap: embedsWrap, ytBox: ytBox, scBox: scBox, spBox: spBox,
      tabs: { queue: tabQueue, lyrics: tabLyrics, admin: tabAdmin },
      panes: { queue: paneQueue, lyrics: paneLyrics, admin: paneAdmin },
      urlInp: urlInp, nameInp: nameInp, addMsg: addMsg, qCount: qCount, qList: qList,
      lrcWrap: lrcWrap, lrcStage: lrcStage, lrcPrev: lrcPrev, lrcCur: lrcCur, lrcNext: lrcNext,
      lrcToggleBtn: lrcToggleBtn, dispBtns: dispBtns, glassBtns: glassBtns, customFontInp: customFontInp,
      lrcStatusEl: lrcStatusEl, lrcQueryInp: lrcQueryInp, customBox: customBox, customTa: customTa,
      fontBtns: fontBtns, weightBtns: weightBtns, sizeVal: sizeVal, sizeInp: sizeInp, opVal: opVal, opInp: opInp, swatchBtns: swatchBtns, clrInp: clrInp, posBtns: posBtns,
      admCurInfo: admCurInfo, admPassInp: admPassInp, admUrlInp: admUrlInp, admTitleInp: admTitleInp, admLrcInp: admLrcInp, admStatus: admStatus
    };

    bindEvents(atClose, dhClose, addPlayBtn, addQueueBtn, qResetBtn, lrcFindBtn, lrcPasteBtn, customSaveBtn, customClearBtn, admUseCurBtn, admPushBtn, admStopBtn);
    applySide();
    initDrag();
    paintTheme();
    ensureExtraFonts();
    applyLyricsStyle();
    observeEnvironment();
    setCollapsed(collapsed, false);
    renderQueueList();
    render();
  }

  function observeEnvironment() {
    try {
      new MutationObserver(paintTheme).observe(root, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
      new MutationObserver(paintTheme).observe(doc.body, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
      var bm = doc.getElementById('banModal');
      if (bm) {
        new MutationObserver(function () {
          if (bm.classList.contains('show')) handleSiteBlocked();
          else if (isSiteBlocked && !root.classList.contains('zls-ban')) handleSiteUnblocked();
        }).observe(bm, { attributes: true, attributeFilter: ['class'] });
        if (bm.classList.contains('show')) handleSiteBlocked();
      }
      if (root.classList.contains('zls-ban')) handleSiteBlocked();
    } catch (e) {}
    addEventListener('resize', function () {
      if (yb != null && ui) { yb = Math.max(10, Math.min(innerHeight - ui.panel.offsetHeight - 10, yb)); applySide(); }
    });
    addEventListener('pagehide', function () { maybeSaveTime(true); });
  }

  function bindEvents(atClose, dhClose, addPlayBtn, addQueueBtn, qResetBtn, lrcFindBtn, lrcPasteBtn, customSaveBtn, customClearBtn, admUseCurBtn, admPushBtn, admStopBtn) {
    ui.discBtn.addEventListener('click', togglePlay);
    ui.playPrompt.addEventListener('click', function () { userTouched = true; playCurrentFromGesture(); });
    ui.meta.addEventListener('click', function () { userTouched = true; setDrawer(!drawerOpen); });
    ui.openBtn.addEventListener('click', function () { userTouched = true; setDrawer(!drawerOpen); });
    dhClose.addEventListener('click', function () { setDrawer(false); });
    ui.qNextBtn.addEventListener('click', function () { userTouched = true; nextTrack(false); });
    ui.tabBtn.addEventListener('click', function () { userTouched = true; if (!collapsed) setDrawer(false); setCollapsed(!collapsed, true); });

    atClose.addEventListener('click', hideAdminToast);
    ui.atBack.addEventListener('click', backToPrevious);
    ui.backPrevBtn.addEventListener('click', backToPrevious);

    ui.prevBtn.addEventListener('click', prevTrack);
    ui.mainPlayBtn.addEventListener('click', togglePlay);
    ui.nextBtn.addEventListener('click', function () { userTouched = true; nextTrack(false); });
    ui.shufBtn.addEventListener('click', function () { shuffle = !shuffle; ls('shuf', shuffle ? '1' : '0'); render(); });
    ui.repBtn.addEventListener('click', function () {
      repeat = repeat === 'all' ? 'one' : repeat === 'one' ? 'off' : 'all';
      ls('rep', repeat); render();
    });
    ui.embToggleBtn.addEventListener('click', function () { showEmbedFrame = !showEmbedFrame; render(); });

    ui.seekInp.addEventListener('change', function () {
      if (curDur > 0) seekTo((parseFloat(ui.seekInp.value) / 1000) * curDur);
    });
    ui.volInp.addEventListener('input', function () {
      userTouched = true;
      var nv = parseFloat(ui.volInp.value) / 100;
      applyVolumeAll(nv);
      if (nv > 0 && !want) playCurrentFromGesture();
    });

    ['queue', 'lyrics', 'admin'].forEach(function (tk) {
      ui.tabs[tk].addEventListener('click', function () {
        activeTab = tk;
        ['queue', 'lyrics', 'admin'].forEach(function (k) {
          ui.tabs[k].classList.toggle('on', k === tk);
          ui.panes[k].classList.toggle('on', k === tk);
        });
        if (tk === 'lyrics') renderDrawerLyricsInfo();
        if (tk === 'admin') renderDrawerAdminInfo();
      });
    });

    /* Thêm bài nhạc mới */
    function handleAdd(playNow) {
      var rawUrl = ui.urlInp.value.trim();
      var p = parseUrl(rawUrl, false);
      if (!p.ok) {
        ui.addMsg.textContent = '⚠️ ' + p.message;
        ui.addMsg.className = 'zm-msg err';
        return;
      }
      var added = addTrackInternal(p.url, { title: ui.nameInp.value.trim(), playNow: playNow });
      if (added) {
        ui.urlInp.value = ''; ui.nameInp.value = '';
        ui.addMsg.textContent = playNow ? '✅ Đang phát: ' + added.title : '✅ Đã thêm vào danh sách phát!';
        ui.addMsg.className = 'zm-msg ok';
      }
    }
    addPlayBtn.addEventListener('click', function () { handleAdd(true); });
    addQueueBtn.addEventListener('click', function () { handleAdd(false); });
    ui.urlInp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); handleAdd(true); } });
    qResetBtn.addEventListener('click', function () {
      var exists = queue.some(function (t) { return t.isDefault || t.url === DEF_TRACK.url; });
      if (!exists) { queue.unshift(cloneTrack(DEF_TRACK)); saveQueue(); renderQueueList(); }
      want = true; ls('on', '1');
      activateTrack(queue[0], { startSec: 0, autoPlay: true });
    });

    /* Cuộn chuột: Cho phép lăn chuột TỰ DO trong ngăn kéo (.zm-drawer / danh sách / cài đặt); chỉ chỉnh âm lượng khi cuộn trên thanh đầu thu gọn! */
    var volHudTimer = 0;
    ui.panel.addEventListener('wheel', function (e) {
      if (!volOK || drawerOpen) return;
      if (e.target && e.target.closest && e.target.closest('.zm-drawer,.zm-body,.zm-qlist,textarea,input')) return;
      e.preventDefault();
      userTouched = true;
      var step = e.deltaY < 0 ? 0.05 : -0.05;
      var nv = clamp(vol + step, 0, 1, vol);
      applyVolumeAll(nv);
      ui.volInp.value = String(Math.round(nv * 100));
      ui.volInp.style.setProperty('--p', Math.round(nv * 100) + '%');
      ui.volHud.textContent = 'VOL ' + Math.round(nv * 100) + '%';
      ui.volHud.classList.add('show');
      clearTimeout(volHudTimer);
      volHudTimer = setTimeout(function () { ui.volHud.classList.remove('show'); }, 1100);
    }, { passive: false });

    Object.keys(ui.dispBtns).forEach(function (dk) {
      ui.dispBtns[dk].addEventListener('click', function () {
        lrcCfg.display = dk; saveLrcCfg(); renderDrawerLyricsInfo(); render();
      });
    });
    Object.keys(ui.glassBtns).forEach(function (gk) {
      ui.glassBtns[gk].addEventListener('click', function () {
        lrcCfg.glass = gk; saveLrcCfg(); renderDrawerLyricsInfo();
      });
    });
    ui.customFontInp.addEventListener('input', function () {
      lrcCfg.customFont = cleanStr(ui.customFontInp.value, 60);
      saveLrcCfg();
    });
    lrcFindBtn.addEventListener('click', function () {
      if (!currentTrack) return;
      currentTrack.lyricsQuery = cleanStr(ui.lrcQueryInp.value, 100);
      for (var i = 0; i < queue.length; i++) if (queue[i].uid === currentTrack.uid) { queue[i].lyricsQuery = currentTrack.lyricsQuery; saveQueue(); }
      loadLyricsForCurrent(true);
    });
    ui.lrcQueryInp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); lrcFindBtn.click(); } });
    lrcPasteBtn.addEventListener('click', function () {
      var open = ui.customBox.style.display !== 'none';
      ui.customBox.style.display = open ? 'none' : 'flex';
      if (!open && currentTrack) ui.customTa.value = getCustomLrc(currentTrack);
    });
    customSaveBtn.addEventListener('click', function () {
      if (!currentTrack) return;
      setCustomLrc(currentTrack, ui.customTa.value);
      ui.customBox.style.display = 'none';
      loadLyricsForCurrent(false);
    });
    customClearBtn.addEventListener('click', function () {
      if (!currentTrack) return;
      ui.customTa.value = '';
      setCustomLrc(currentTrack, '');
      loadLyricsForCurrent(true);
    });

    Object.keys(ui.fontBtns).forEach(function (fk) {
      ui.fontBtns[fk].addEventListener('click', function () {
        lrcCfg.font = fk; lrcCfg.customFont = '';
        if (ui.customFontInp) ui.customFontInp.value = '';
        saveLrcCfg(); renderDrawerLyricsInfo();
      });
    });
    ui.sizeInp.addEventListener('input', function () {
      lrcCfg.size = clamp(ui.sizeInp.value, 14, 44, 26);
      ui.sizeVal.textContent = lrcCfg.size + 'px';
      saveLrcCfg();
    });
    Object.keys(ui.weightBtns).forEach(function (wk) {
      ui.weightBtns[wk].addEventListener('click', function () {
        lrcCfg.weight = parseInt(wk, 10) || 700;
        saveLrcCfg(); renderDrawerLyricsInfo();
      });
    });
    ui.opInp.addEventListener('input', function () {
      lrcCfg.opacity = clamp(parseFloat(ui.opInp.value) / 100, 0.15, 1, 0.88);
      ui.opVal.textContent = Math.round(lrcCfg.opacity * 100) + '%';
      saveLrcCfg();
    });
    ui.swatchBtns.forEach(function (sb) {
      sb.addEventListener('click', function () {
        lrcCfg.color = sb.getAttribute('data-clr');
        ui.clrInp.value = lrcCfg.color;
        saveLrcCfg(); renderDrawerLyricsInfo();
      });
    });
    ui.clrInp.addEventListener('input', function () {
      lrcCfg.color = ui.clrInp.value;
      saveLrcCfg(); renderDrawerLyricsInfo();
    });
    Object.keys(ui.posBtns).forEach(function (pk) {
      ui.posBtns[pk].addEventListener('click', function () { lrcCfg.pos = pk; saveLrcCfg(); renderDrawerLyricsInfo(); });
    });

    /* Admin gắn nhạc qua /api/announce (kind: 'music') */
    admUseCurBtn.addEventListener('click', function () {
      if (!currentTrack) return;
      ui.admUrlInp.value = currentTrack.url;
      ui.admTitleInp.value = currentTrack.title || '';
      ui.admLrcInp.value = currentTrack.lyricsQuery || '';
    });
    function callAdminMusic(payload, btn) {
      var pw = ui.admPassInp.value.trim() || ssRaw('zls_adm') || '';
      if (!pw) { ui.admStatus.textContent = '⚠️ Nhập mật khẩu Admin trước.'; ui.admStatus.className = 'zm-msg err'; return; }
      btn.disabled = true;
      ui.admStatus.textContent = 'Đang gửi…'; ui.admStatus.className = 'zm-msg';
      fetch('/api/announce', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-log-pass': pw },
        body: JSON.stringify(Object.assign({ kind: 'music' }, payload))
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, body: j }; });
      }).then(function (res) {
        btn.disabled = false;
        if (!res.ok) {
          ui.admStatus.textContent = res.status === 401 ? '⛔ Sai mật khẩu Admin.' : ('⚠️ ' + (res.body.error || ('Lỗi ' + res.status)));
          ui.admStatus.className = 'zm-msg err';
          return;
        }
        ssRaw('zls_adm', pw);
        if (payload.action === 'stop') {
          activeAdminPush = null;
          ui.admStatus.textContent = '⏹ Đã gỡ nhạc đang gắn trên web.';
          ui.admStatus.className = 'zm-msg ok';
          renderDrawerAdminInfo();
        } else if (res.body && res.body.music) {
          ui.admStatus.textContent = '✅ Đã phát cho toàn web (#' + res.body.music.id + ')!';
          ui.admStatus.className = 'zm-msg ok';
          pushAdminTrack(res.body.music);
        }
      }).catch(function () {
        btn.disabled = false;
        ui.admStatus.textContent = '⚠️ Không kết nối được máy chủ.';
        ui.admStatus.className = 'zm-msg err';
      });
    }
    admPushBtn.addEventListener('click', function () {
      var p = parseUrl(ui.admUrlInp.value.trim(), false);
      if (!p.ok) { ui.admStatus.textContent = '⚠️ ' + p.message; ui.admStatus.className = 'zm-msg err'; return; }
      callAdminMusic({ url: p.url, title: ui.admTitleInp.value.trim(), lyrics_query: ui.admLrcInp.value.trim() }, admPushBtn);
    });
    admStopBtn.addEventListener('click', function () {
      callAdminMusic({ action: 'stop' }, admStopBtn);
    });

    /* Phím tắt M + Escape đóng ngăn kéo */
    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && drawerOpen) { setDrawer(false); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.key !== 'm' && e.key !== 'M') return;
      var t = e.target, tag = t && t.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
      togglePlay();
    });

    /* Hover mượt mà (chống khựng nhấp nháy khi lướt chuột qua góc bo tròn) */
    var peekInT = 0, peekOutT = 0;
    doc.addEventListener('pointerdown', function (e) {
      if (!ui || !ui.root) return;
      if (ui.root.contains(e.target)) return;
      if (drawerOpen) setDrawer(false);
      ui.root.classList.remove('zm-peek');
      if (!collapsed) setCollapsed(true, false);
    }, { passive: true });
    ui.root.addEventListener('pointerenter', function () {
      clearTimeout(colTimer);
      clearTimeout(peekOutT);
      peekInT = setTimeout(function () { if (ui && ui.root) ui.root.classList.add('zm-peek'); }, 40);
    });
    ui.root.addEventListener('pointerleave', function () {
      clearTimeout(peekInT);
      peekOutT = setTimeout(function () {
        if (!ui || !ui.root) return;
        ui.root.classList.remove('zm-peek');
        if (!drawerOpen) setCollapsed(true, false);
      }, 150);
    });
  }

  function scheduleAutoCollapse() {
    clearTimeout(colTimer);
    if (AUTO_COL <= 0 || collapsed || drawerOpen) return;
    colTimer = setTimeout(function () {
      if (!drawerOpen && (!ui || !ui.root.matches(':hover'))) setCollapsed(true, false);
    }, AUTO_COL);
  }

  function addTrackInternal(rawUrl, opts) {
    opts = opts || {};
    var p = parseUrl(rawUrl, false);
    if (!p.ok) return null;
    var customName = cleanStr(opts.title, 110);
    var existing = null;
    for (var i = 0; i < queue.length; i++) {
      if (queue[i].url === p.url) { existing = queue[i]; break; }
    }
    var tr = existing;
    if (!tr) {
      tr = sanitizeTrack({ url: p.url, title: customName, userNamed: !!customName, lyricsQuery: opts.lyricsQuery || '' }, false);
      if (!tr) return null;
      queue.push(tr);
      if (queue.length > MAX_QUEUE) queue.shift();
      saveQueue();
    } else if (customName) {
      tr.title = customName;
      tr.userNamed = true;
      saveQueue();
    } else if (!tr.userNamed) {
      fetchTrackMeta(tr);
    }
    fetchTrackMeta(tr);
    renderQueueList();
    if (opts.playNow !== false) {
      if (currentTrack && currentTrack.uid !== tr.uid) pushHistory(currentTrack, getEngineTime());
      want = true; ls('on', '1');
      activateTrack(tr, { startSec: 0, autoPlay: true });
    }
    return tr;
  }

  function removeTrackByUid(uid) {
    if (queue.length <= 1) {
      queue = [cloneTrack(DEF_TRACK)];
      saveQueue();
      renderQueueList();
      if (currentTrack && currentTrack.uid === uid) activateTrack(queue[0], { startSec: 0, autoPlay: isPlaying });
      return;
    }
    var idx = -1;
    for (var i = 0; i < queue.length; i++) if (queue[i].uid === uid) { idx = i; break; }
    if (idx < 0) return;
    queue.splice(idx, 1);
    saveQueue();
    renderQueueList();
    if (currentTrack && currentTrack.uid === uid) {
      var nextT = queue[Math.min(idx, queue.length - 1)];
      activateTrack(nextT, { startSec: 0, autoPlay: isPlaying });
    }
  }

  function showAdminToast(title) {
    if (!ui) return;
    clearTimeout(toastTimer);
    ui.atTxt.textContent = '👑 Admin vừa phát nhạc: ' + (title || 'Bài mới');
    ui.atBack.style.display = previousTrack ? '' : 'none';
    ui.admToast.classList.add('show');
    if (collapsed) setCollapsed(false, false);
    toastTimer = setTimeout(hideAdminToast, 14000);
  }
  function hideAdminToast() {
    clearTimeout(toastTimer);
    if (ui && ui.admToast) ui.admToast.classList.remove('show');
  }

  function setDrawer(open) {
    drawerOpen = !!open;
    if (!ui) return;
    if (drawerOpen && collapsed) setCollapsed(false, false);
    ui.root.classList.toggle('zm-open', drawerOpen);
    ui.openBtn.classList.toggle('zm-open-on', drawerOpen);
    if (drawerOpen) {
      clearTimeout(colTimer);
      hideAdminToast();
      renderQueueList();
      renderDrawerLyricsInfo();
      renderDrawerAdminInfo();
    } else {
      scheduleAutoCollapse();
    }
    renderEmbedVisibility();
  }

  function setCollapsed(c, remember) {
    collapsed = !!c;
    if (remember) { ls('col', collapsed ? '1' : ''); storedCol = collapsed ? '1' : ''; }
    if (collapsed && drawerOpen) drawerOpen = false;
    if (ui) {
      ui.root.classList.toggle('zm-col', collapsed);
      ui.root.classList.toggle('zm-open', drawerOpen && !collapsed);
      ui.tabBtn.setAttribute('aria-expanded', String(!collapsed));
      ui.tabBtn.title = collapsed ? 'Mở bảng nhạc' : 'Thu gọn vào mép';
    }
    if (!collapsed && !drawerOpen) scheduleAutoCollapse();
    else clearTimeout(colTimer);
  }

  function applySide() {
    if (!ui) return;
    var fx = ls('di_x'), fy = ls('di_y');
    if (fx !== '' && fy !== '' && !isNaN(Number(fx)) && !isNaN(Number(fy))) {
      var x = Math.max(8, Math.min(innerWidth - 150, Number(fx)));
      var y = Math.max(8, Math.min(innerHeight - 54, Number(fy)));
      ui.root.classList.add('zm-free');
      ui.root.style.left = x + 'px';
      ui.root.style.top = y + 'px';
      ui.root.style.right = 'auto';
      ui.root.style.bottom = 'auto';
      ui.root.classList.toggle('zm-r', x > innerWidth / 2);
      ui.root.classList.toggle('zm-top', y < innerHeight / 2);
    } else {
      ui.root.classList.remove('zm-free', 'zm-r');
      ui.root.classList.add('zm-top');
      ui.root.style.left = '50%';
      ui.root.style.top = 'calc(10px + env(safe-area-inset-top,0px))';
      ui.root.style.right = 'auto';
      ui.root.style.bottom = 'auto';
    }
  }

  function initDrag() {
    var d = null, swallow = false;
    ui.root.addEventListener('click', function (e) { if (swallow) { e.preventDefault(); e.stopPropagation(); } }, true);
    ui.panel.addEventListener('dblclick', function (e) {
      if (e.target && e.target.closest && e.target.closest('button,input')) return;
      ls('di_x', ''); ls('di_y', '');
      applySide();
    });
    ui.panel.addEventListener('pointerdown', function (e) {
      if (e.button && e.button > 0) return;
      if (e.target && e.target.closest && e.target.closest('button,input,textarea,select,.zm-drawer,.zm-range')) return;
      d = { id: e.pointerId, x: e.clientX, y: e.clientY, r: ui.root.getBoundingClientRect(), on: false, nx: 0, ny: 0 };
      addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
    });
    function move(e) {
      if (!d || e.pointerId !== d.id) return;
      var dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.on) {
        if (Math.sqrt(dx * dx + dy * dy) < 6) return;
        d.on = true; userTouched = true; clearTimeout(colTimer);
        if (drawerOpen) setDrawer(false);
        ui.root.classList.add('zm-drag', 'zm-free');
      }
      var vw = innerWidth, vh = innerHeight;
      var nx = Math.max(6, Math.min(vw - d.r.width - 6, d.r.left + dx));
      var ny = Math.max(6, Math.min(vh - d.r.height - 6, d.r.top + dy));
      d.nx = nx; d.ny = ny;
      ui.root.style.left = nx + 'px';
      ui.root.style.top = ny + 'px';
      ui.root.style.transform = 'scale(1.03)';
      if (e.cancelable) e.preventDefault();
    }
    function end(e) {
      if (!d || e.pointerId !== d.id) return;
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      var cur = d; d = null;
      ui.root.classList.remove('zm-drag');
      ui.root.style.transform = '';
      if (!cur.on) return;
      swallow = true; setTimeout(function () { swallow = false; }, 90);
      var centerDist = Math.abs((cur.nx + cur.r.width / 2) - innerWidth / 2);
      if (cur.ny < 56 && centerDist < 120) {
        ls('di_x', ''); ls('di_y', '');
      } else {
        ls('di_x', String(Math.round(cur.nx)));
        ls('di_y', String(Math.round(cur.ny)));
      }
      applySide();
      scheduleAutoCollapse();
    }
  }

  /* ─────────────────── Render UI ─────────────────── */
  function renderQueueList() {
    if (!ui) return;
    ui.qCount.textContent = 'Danh sách phát (' + queue.length + '/' + MAX_QUEUE + ')';
    clearChildren(ui.qList);
    queue.forEach(function (t) {
      var row = h('div', 'zm-qitem' + (currentTrack && currentTrack.uid === t.uid ? ' cur' : ''));
      var prov = h('span', 'q-p', PROV_NAME[t.provider] || 'MP3');
      var ttl = h('span', 'q-t', t.title || guessTitle(t));
      var del = h('button', 'zm-qdel', '✕', { type: 'button', title: 'Xoá khỏi danh sách' });
      row.addEventListener('click', function (e) {
        if (e.target === del || del.contains(e.target)) return;
        userTouched = true;
        if (currentTrack && currentTrack.uid !== t.uid) pushHistory(currentTrack, getEngineTime());
        want = true; ls('on', '1');
        activateTrack(t, { startSec: 0, autoPlay: true });
      });
      del.addEventListener('click', function (e) {
        e.stopPropagation();
        removeTrackByUid(t.uid);
      });
      row.appendChild(prov); row.appendChild(ttl); row.appendChild(del);
      ui.qList.appendChild(row);
    });
  }

  function renderDrawerLyricsInfo() {
    if (!ui) return;
    ui.lrcStatusEl.textContent = lrcState.status || '';
    if (currentTrack && doc.activeElement !== ui.lrcQueryInp) {
      ui.lrcQueryInp.value = currentTrack.lyricsQuery || cleanLyricsQuery(currentTrack.title) || '';
    }
    if (ui.dispBtns) Object.keys(ui.dispBtns).forEach(function (dk) { ui.dispBtns[dk].classList.toggle('on', lrcCfg.display === dk); });
    if (ui.glassBtns) Object.keys(ui.glassBtns).forEach(function (gk) { ui.glassBtns[gk].classList.toggle('on', (lrcCfg.glass || 'liquid') === gk); });
    if (ui.weightBtns) Object.keys(ui.weightBtns).forEach(function (wk) { ui.weightBtns[wk].classList.toggle('on', String(lrcCfg.weight || 700) === String(wk)); });
    Object.keys(ui.fontBtns).forEach(function (fk) { ui.fontBtns[fk].classList.toggle('on', !lrcCfg.customFont && lrcCfg.font === fk); });
    Object.keys(ui.posBtns).forEach(function (pk) { ui.posBtns[pk].classList.toggle('on', lrcCfg.pos === pk); });
    ui.swatchBtns.forEach(function (sb) { sb.classList.toggle('on', sb.getAttribute('data-clr').toLowerCase() === lrcCfg.color.toLowerCase()); });
  }

  function renderDrawerAdminInfo() {
    if (!ui) return;
    if (activeAdminPush) {
      ui.admCurInfo.textContent = '👑 Đang gắn #' + activeAdminPush.id + ': ' + activeAdminPush.title;
      ui.admCurInfo.className = 'zm-msg ok';
    } else {
      ui.admCurInfo.textContent = 'Hiện không có bài nhạc nào đang gắn toàn trang.';
      ui.admCurInfo.className = 'zm-msg';
    }
  }

  function renderEmbedVisibility() {
    if (!ui) return;
    var p = activeProvider();
    var needVis = drawerOpen && (p === 'spotify' || showEmbedFrame || (autoplayBlocked && p !== 'audio'));
    ui.embedsWrap.classList.toggle('zm-emb-vis', needVis);
    ui.ytBox.classList.toggle('act', p === 'youtube');
    ui.scBox.classList.toggle('act', p === 'soundcloud');
    ui.spBox.classList.toggle('act', p === 'spotify');
    ui.embToggleBtn.classList.toggle('on', showEmbedFrame || p === 'spotify');
  }

  function renderProgress() {
    if (!ui) return;
    var t = getEngineTime();
    ui.tCur.textContent = fmtSec(t);
    ui.tDur.textContent = curDur > 0 ? fmtSec(curDur) : '--:--';
    var pct = curDur > 0 ? clamp((t / curDur) * 100, 0, 100, 0) : 0;
    ui.seekInp.value = String(Math.round(pct * 10));
    ui.seekInp.style.setProperty('--p', pct.toFixed(1) + '%');
  }

  function render() {
    if (!ui) return;
    var p = activeProvider();
    var on = isPlaying && !isSiteBlocked;
    var blk = autoplayBlocked && want && !on && !isSiteBlocked;
    var cl = ui.root.classList;
    cl.toggle('zm-on', on);
    cl.toggle('zm-off', !on && !blk);
    cl.toggle('zm-blocked', blk);
    cl.toggle('zm-site-ban', isSiteBlocked);

    clearChildren(ui.hubIcon);
    var hubPaths = on ? IC.volOn : IC.volOff;
    for (var i = 0; i < hubPaths.length; i++) {
      var hp = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
      hp.setAttribute('d', hubPaths[i]);
      ui.hubIcon.appendChild(hp);
    }
    clearChildren(ui.mainPlayIc);
    var mpPaths = on ? IC.pause : IC.play;
    for (var j = 0; j < mpPaths.length; j++) {
      var mp = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
      mp.setAttribute('d', mpPaths[j]);
      ui.mainPlayIc.appendChild(mp);
    }

    var ttl = currentTrack ? currentTrack.title : DEF_TITLE;
    ui.badge.textContent = (currentTrack && currentTrack.isAdmin ? 'OP · ' : '') + (PROV_NAME[p] || 'MP3');
    ui.title.textContent = ttl;
    ui.dhTitle.textContent = (currentTrack && currentTrack.isAdmin ? '👑 ' : '') + ttl;
    /* Hiện hình đại diện của video/bài nhạc ở phía trước icon loa */
    if (ui.artWrap && ui.artImg) {
      var thumbUrl = '';
      if (currentTrack) {
        if (currentTrack.thumb) thumbUrl = currentTrack.thumb;
        else if (currentTrack.provider === 'youtube' && currentTrack.mediaId) {
          thumbUrl = 'https://i.ytimg.com/vi/' + encodeURIComponent(currentTrack.mediaId) + '/hqdefault.jpg';
        }
      }
      if (thumbUrl) {
        if (ui.artImg.getAttribute('src') !== thumbUrl) ui.artImg.setAttribute('src', thumbUrl);
        ui.artWrap.classList.add('has');
      } else {
        ui.artWrap.classList.remove('has');
        ui.artImg.removeAttribute('src');
      }
    }

    var showIsl = (lrcCfg.display === 'island' || lrcCfg.display === 'both');
    if (failedMsg) { ui.sub.textContent = '⚠️ ' + failedMsg; cl.remove('zm-has-lrc'); }
    else if (blk) { ui.sub.textContent = 'Bấm để nghe ♪'; cl.remove('zm-has-lrc'); }
    else if (on) {
      var activeLine = (showIsl && lrcState.lines.length && lrcState.activeIdx >= 0 && lrcState.lines[lrcState.activeIdx]) ? lrcState.lines[lrcState.activeIdx].text : '';
      if (activeLine) { ui.sub.textContent = '♪ ' + activeLine; cl.add('zm-has-lrc'); }
      else { ui.sub.textContent = lrcCfg.display !== 'off' && lrcState.lines.length ? 'Đang phát · Có lời' : 'Đang phát'; cl.remove('zm-has-lrc'); }
    }
    else { ui.sub.textContent = 'Tạm dừng · Bấm để mở'; cl.remove('zm-has-lrc'); }

    ui.shufBtn.classList.toggle('on', shuffle);
    ui.repBtn.classList.toggle('on', repeat !== 'off');
    if (ui.repIc) {
      clearChildren(ui.repIc);
      var rPaths = repeat === 'one' ? IC.repOne : IC.repeat;
      for (var rk = 0; rk < rPaths.length; rk++) {
        var rp = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
        rp.setAttribute('d', rPaths[rk]);
        ui.repIc.appendChild(rp);
      }
    }
    ui.repBtn.title = repeat === 'one' ? 'Lặp 1 bài' : repeat === 'all' ? 'Lặp danh sách' : 'Không lặp';

    ui.volInp.value = String(Math.round(vol * 100));
    ui.volInp.style.setProperty('--p', Math.round(vol * 100) + '%');

    ui.backPrevBtn.style.display = previousTrack ? '' : 'none';
    renderEmbedVisibility();
    renderProgress();
    renderQueueList();
    renderLyricsDOM();
  }

  /* ─────────────────── Khởi động ─────────────────── */
  function boot() {
    ensureUI();
    startTickLoop();
    var savedSec = ls('t_uid') === (currentTrack && currentTrack.uid) ? (parseFloat(ls('t')) || 0) : 0;
    activateTrack(currentTrack, { startSec: savedSec, autoPlay: want });
    if (window.__zlsMusicPending) {
      var pend = window.__zlsMusicPending;
      window.__zlsMusicPending = null;
      pushAdminTrack(pend);
    }
    scheduleAutoCollapse();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot); else boot();

  /* ─────────────────── API công khai (tương thích 100% bản cũ + mở rộng) ─────────────────── */
  window.ZMusic = {
    get playing() { return isPlaying && !isSiteBlocked; },
    get audio() { return audio; },
    get current() { return cloneTrack(currentTrack); },
    get queue() { return queue.map(cloneTrack); },
    toggle: togglePlay,
    play: function () { userTouched = true; playCurrentFromGesture(); },
    pause: function () { pauseCurrent(false); },
    next: function () { userTouched = true; nextTrack(false); },
    prev: prevTrack,
    backToPrevious: backToPrevious,
    addTrack: function (url, opts) { return addTrackInternal(url, opts); },
    setVolume: function (v) { applyVolumeAll(v); },
    collapse: function (c) { setCollapsed(c !== false, true); },
    openDrawer: function (o) { setDrawer(o !== false); },
    push: pushAdminTrack,
    parseUrl: function (u) { return parseUrl(u, false); },
    parseLrc: parseLrc
  };
})();
