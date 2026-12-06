/*! zls-log.js v5 — Cổng Khởi Động (Load Web) + Liên kết 3 thiết bị (Mã xác nhận 6 số) + Đồng bộ 2 Web + Quản trị OP
 *  Dùng chung cho cả QUIZGAME và GIẢI ĐỀ CƯƠNG 11A1.
 *  • Lần đầu vào trên thiết bị chưa liên kết: Load Web -> Cổng liên kết (Họ tên + Lớp 11A1 + Mã xác nhận 6 số nếu máy 2/3, hoặc Đồng bộ từ web kia).
 *  • Các lần vào sau khi đã liên kết: CHỈ chạy màn hình Load Web mượt nhanh rồi mở thẳng vào trang; đổi/gỡ thiết bị cần quyền OP của Admin.
 *  • Lưu định danh 4 lớp (localStorage + Cookie 400 ngày + IndexedDB + CacheStorage) + tự khôi phục tên từ Server -> đổi mạng không bao giờ mất phiên.
 */
(function () {
  'use strict';
  if (window.ZLS) return;

  var curScript = document.currentScript;
  var SUBJECT = ((curScript && curScript.getAttribute('data-subject')) || 'Quizgame').slice(0, 80);
  var SITE_TITLE = ((curScript && curScript.getAttribute('data-title')) || (SUBJECT === 'Trang chủ' ? 'GIẢI ĐỀ CƯƠNG 11A1' : 'QUIZGAME 11A1')).slice(0, 60);
  var PEER_URL = ((curScript && curScript.getAttribute('data-peer')) || '').replace(/\/$/, '');

  if (location.protocol === 'file:') {
    window.ZLS = {
      log: function () {},
      isBlocked: function () { return false; },
      name: function () { return ''; },
      vid: function () { return ''; },
      fp: function () { return ''; },
      hwfp: function () { return ''; },
      syncToken: function () { return ''; },
      decorateUrl: function (u) { return u; },
      ensureFresh: function () { return Promise.resolve(); },
      mountOpLinks: function () {},
      openOpLinks: function () {},
      off: true
    };
    return;
  }

  var reduced = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function isLite() { return !!(document.documentElement.classList.contains('zls-lite') || (window.ZPerf && window.ZPerf.lite) || reduced); }

  function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { if (v === '' || v == null) localStorage.removeItem(k); else localStorage.setItem(k, String(v)); } catch (e) {} }
  function ckGet(k) {
    try {
      var m = document.cookie.split('; ').find(function (x) { return x.indexOf(k + '=') === 0; });
      return m ? decodeURIComponent(m.slice(k.length + 1)) : '';
    } catch (e) { return ''; }
  }
  function ckSet(k, v) {
    try {
      document.cookie = k + '=' + encodeURIComponent(v) + '; Path=/; Max-Age=34560000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
    } catch (e) {}
  }

  /* ===================== ĐỊNH DANH BỀN VỮNG 4 LỚP ===================== */
  var _vid = '', _fp = '', _hwfp = '', _syncToken = lsGet('zls_sync_tok');

  function idbKV(mode, fn, ms) {
    return new Promise(function (res) {
      var done = false;
      var end = function (v) { if (!done) { done = true; res(v || ''); } };
      setTimeout(function () { end(''); }, ms || 900);
      try {
        var rq = indexedDB.open('zls', 1);
        rq.onupgradeneeded = function () { try { rq.result.createObjectStore('kv'); } catch (e) {} };
        rq.onerror = function () { end(''); };
        rq.onsuccess = function () {
          try {
            var tx = rq.result.transaction('kv', mode), r = fn(tx.objectStore('kv'));
            if (r) { r.onsuccess = function () { end(r.result || ''); }; r.onerror = function () { end(''); }; }
            else tx.oncomplete = function () { end(''); };
            tx.onerror = function () { end(''); };
          } catch (e) { end(''); }
        };
      } catch (e) { end(''); }
    });
  }

  function cacheSave(obj) {
    try {
      if (!window.caches) return;
      caches.open('zls-id-v5').then(function (c) {
        c.put('/__zls_identity_v5', new Response(JSON.stringify(obj), { headers: { 'Content-Type': 'application/json' } })).catch(function () {});
      }).catch(function () {});
    } catch (e) {}
  }

  function cacheLoad(ms) {
    return new Promise(function (res) {
      var done = false;
      var end = function (v) { if (!done) { done = true; res(v || null); } };
      setTimeout(function () { end(null); }, ms || 700);
      try {
        if (!window.caches) { end(null); return; }
        caches.open('zls-id-v5').then(function (c) { return c.match('/__zls_identity_v5'); })
          .then(function (r) { return r ? r.json() : null; })
          .then(function (j) { end(j); })
          .catch(function () { end(null); });
      } catch (e) { end(null); }
    });
  }

  function validVidStr(v) { return !!(v && /^[A-Za-z0-9_-]{8,64}$/.test(v)); }
  function isSignedToken(v) { return /_[0-9a-f]{16}$/.test(String(v || '')); }

  function newVid() {
    return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now() + '-' + Math.random().toString(36).slice(2, 11));
  }

  function saveIdentity(vidVal, nameVal, syncVal) {
    if (validVidStr(vidVal)) {
      _vid = vidVal;
      lsSet('zls_vid', vidVal);
      ckSet('zls_vid', vidVal);
      idbKV('readwrite', function (st) { st.put(vidVal, 'vid'); return null; });
    }
    if (typeof nameVal === 'string') {
      visitorName = nameVal.trim();
      lsSet('zls_name', visitorName);
      if (visitorName) idbKV('readwrite', function (st) { st.put(visitorName, 'name'); return null; });
    }
    if (typeof syncVal === 'string' && syncVal) {
      _syncToken = syncVal;
      lsSet('zls_sync_tok', syncVal);
    }
    cacheSave({ vid: _vid, name: visitorName, sync: _syncToken });
  }

  function getVid() {
    if (_vid) return _vid;
    var v = lsGet('zls_vid') || ckGet('zls_vid');
    if (validVidStr(v)) { _vid = v; return _vid; }
    _vid = newVid();
    saveIdentity(_vid);
    return _vid;
  }

  function adoptVid(v) {
    if (!validVidStr(v)) return;
    // Không bao giờ ghi đè token đã ký bằng mã thô chưa ký
    if (isSignedToken(_vid) && !isSignedToken(v)) return;
    if (v !== _vid) saveIdentity(v);
  }

  async function restoreIdentity() {
    var lsV = lsGet('zls_vid'), ckV = ckGet('zls_vid');
    // Ưu tiên token đã có chữ ký của server
    if (isSignedToken(lsV)) _vid = lsV;
    else if (isSignedToken(ckV)) _vid = ckV;
    else if (validVidStr(lsV)) _vid = lsV;
    else if (validVidStr(ckV)) _vid = ckV;

    if (!_vid || !visitorName) {
      var resArr = await Promise.all([
        idbKV('readonly', function (st) { return st.get('vid'); }, 800),
        idbKV('readonly', function (st) { return st.get('name'); }, 800),
        cacheLoad(700)
      ]);
      var idbV = resArr[0], idbN = resArr[1], cObj = resArr[2];
      var candidates = [idbV, cObj && cObj.vid].filter(validVidStr);
      var signedCand = candidates.find(isSignedToken);
      if (signedCand && !isSignedToken(_vid)) _vid = signedCand;
      else if (!_vid && candidates[0]) _vid = candidates[0];

      if (!visitorName) {
        var recoveredName = String(idbN || (cObj && cObj.name) || '').trim();
        if (recoveredName) { visitorName = recoveredName; lsSet('zls_name', visitorName); }
      }
      if (!_syncToken && cObj && cObj.sync) {
        _syncToken = String(cObj.sync);
        lsSet('zls_sync_tok', _syncToken);
      }
    }
    if (_vid) saveIdentity(_vid);
  }

  /* ===================== FINGERPRINT & HINTS ===================== */
  function cyrb128(str) {
    var h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
    for (var i = 0, k; i < str.length; i++) {
      k = str.charCodeAt(i);
      h1 = h2 ^ Math.imul(h1 ^ k, 597399067); h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
      h3 = h4 ^ Math.imul(h3 ^ k, 951274213); h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
    }
    h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067); h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
    h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213); h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
    h1 ^= (h2 ^ h3 ^ h4); h2 ^= h1; h3 ^= h1; h4 ^= h1;
    return [h1, h2, h3, h4].map(function (x) { return (x >>> 0).toString(16).padStart(8, '0'); }).join('');
  }

  function detectDevice(ua) {
    ua = ua || navigator.userAgent;
    if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return 'Máy tính bảng';
    if (/Mobi|Android|iPhone|iPod|Windows Phone|BlackBerry/i.test(ua)) return 'Điện thoại';
    return 'Máy tính để bàn';
  }
  function detectOS(ua) {
    ua = ua || navigator.userAgent;
    if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1)) return 'iOS';
    if (/Windows NT 10/i.test(ua)) return 'Windows 10/11';
    if (/Windows/i.test(ua)) return 'Windows';
    if (/Android/i.test(ua)) return 'Android';
    if (/Mac OS X/i.test(ua)) return 'macOS';
    if (/Linux/i.test(ua)) return 'Linux';
    return 'Không xác định';
  }
  function detectBrowser(ua) {
    ua = ua || navigator.userAgent;
    if (/FBAN|FBAV|FB_IAB|Messenger/i.test(ua)) return 'Messenger/Facebook (trình duyệt trong app)';
    if (/Zalo/i.test(ua)) return 'Zalo (trình duyệt trong app)';
    if (/Instagram/i.test(ua)) return 'Instagram (trình duyệt trong app)';
    if (/Edg\//i.test(ua)) return 'Edge';
    if (/OPR\//i.test(ua) || /Opera/i.test(ua)) return 'Opera';
    if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) return 'Chrome';
    if (/Firefox\//i.test(ua)) return 'Firefox';
    if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) return 'Safari';
    return 'Khác';
  }

  var _gpu = null;
  function gpuName() {
    if (_gpu !== null) return _gpu;
    _gpu = '';
    try {
      var c = document.createElement('canvas');
      var gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (gl) {
        var x = gl.getExtension('WEBGL_debug_renderer_info');
        _gpu = x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL) || '').slice(0, 120) : '';
        try { var lc = gl.getExtension('WEBGL_lose_context'); if (lc) lc.loseContext(); } catch (e) {}
      }
    } catch (e) {}
    return _gpu;
  }

  function getFp() {
    if (_fp) return _fp;
    try {
      var ua = navigator.userAgent, s = window.screen || {};
      var mobile = (navigator.maxTouchPoints || 0) > 0 && /Mobi|Android|iPhone|iPad|iPod/i.test(ua);
      var scr = mobile ? Math.min(s.width || 0, s.height || 0) + 'x' + Math.max(s.width || 0, s.height || 0) + '@' + Math.round(window.devicePixelRatio || 1) : 'pc';
      _fp = cyrb128([detectOS(ua), navigator.platform || '', navigator.hardwareConcurrency || 0, gpuName(),
        (Intl.DateTimeFormat().resolvedOptions().timeZone || ''), (navigator.language || '').split('-')[0], scr].join('|'));
    } catch (e) { _fp = ''; }
    return _fp;
  }

  // Dấu vân tay phần cứng xuyên trình duyệt (không phụ thuộc WebGL ANGLE hay chuỗi trình duyệt)
  function getHwFp() {
    if (_hwfp) return _hwfp;
    try {
      var ua = navigator.userAgent, s = window.screen || {};
      var w = Math.min(s.width || 0, s.height || 0), h = Math.max(s.width || 0, s.height || 0);
      var dpr = Math.round((window.devicePixelRatio || 1) * 100);
      var touch = (navigator.maxTouchPoints || 0) > 0 ? '1' : '0';
      var tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      _hwfp = cyrb128(['hw5', detectOS(ua), w + 'x' + h, dpr, touch, tz].join('|'));
    } catch (e) { _hwfp = ''; }
    return _hwfp;
  }

  var _hintsP = null;
  function collectHints() {
    if (_hintsP) return _hintsP;
    _hintsP = (async function () {
      var out = { model: '', platVer: '', arch: '', plat: '' };
      try {
        var u = navigator.userAgentData;
        if (u) {
          out.plat = u.platform || '';
          if (u.getHighEntropyValues) {
            var h = await Promise.race([
              u.getHighEntropyValues(['model', 'platformVersion', 'architecture', 'bitness']),
              new Promise(function (r) { setTimeout(function () { r({}); }, 1400); })
            ]);
            out.model = h.model || ''; out.platVer = h.platVer || h.platformVersion || ''; out.arch = h.architecture || ''; out.plat = h.platform || out.plat;
          }
        }
      } catch (e) {}
      return out;
    })();
    return _hintsP;
  }

  function scrStr() { return (screen.width || 0) + 'x' + (screen.height || 0) + '@' + (window.devicePixelRatio || 1); }
  function buildLabel(ua) { return detectDevice(ua) + ' · ' + detectOS(ua); }

  function api(path, opt, ms) {
    var c = window.AbortController ? new AbortController() : null;
    var t = c ? setTimeout(function () { c.abort(); }, ms || 8500) : 0;
    opt = opt || {};
    if (c) opt.signal = c.signal;
    return fetch(path, opt).then(function (r) { clearTimeout(t); return r; }, function (e) { clearTimeout(t); throw e; });
  }

  /* ===================== TRẠNG THÁI CHUNG ===================== */
  var visitorName = lsGet('zls_name').trim();
  var needRename = false, oldName = '', renameAckAt = 0, isBypassUser = false;
  var S = { blocked: false, until: null, reason: '', backoff: 12000, inflight: false, timer: 0, count: 0 };
  var booted = false, queued = null, lastSub = '', lastAt = 0, lastStatusTime = 0;

  function emit(n, detail) {
    try { window.dispatchEvent(new CustomEvent(n, detail ? { detail: detail } : undefined)); } catch (e) {}
  }

  function extractGivenName(fullStr) {
    var clean = String(fullStr || '')
      .replace(/11\s*a1/ig, ' ')
      .replace(/\b\d{1,2}\s*[\/\-.]\s*\d{1,2}\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) return 'bạn';
    var parts = clean.split(' ');
    return parts[parts.length - 1] || clean;
  }

  async function logVisit(subject) {
    try {
      var ua = navigator.userAgent, hints = await collectHints();
      var body = JSON.stringify({
        subject: subject || SUBJECT,
        visitor_name: visitorName,
        visitor_id: getVid(),
        fp: getFp(),
        hwfp: getHwFp(),
        device: detectDevice(ua),
        device_label: buildLabel(ua),
        device_model: hints.model || ((ua.match(/(iPhone|iPad|iPod)\d+,\d+/) || [''])[0]),
        device_pick: lsGet('zls_dev_pick'),
        plat_ver: hints.platVer || '', arch: hints.arch || '', ch_plat: hints.plat || '', touch: navigator.maxTouchPoints || 0,
        os: detectOS(ua), browser: detectBrowser(ua), gpu: gpuName(),
        cores: navigator.hardwareConcurrency || 0, memory: navigator.deviceMemory || 0,
        tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || ''), lang: navigator.language || 'unknown',
        screen: scrStr(), viewport: window.innerWidth + 'x' + window.innerHeight,
        referrer: document.referrer || 'truy cập trực tiếp', ua: ua
      });
      api('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true })
        .then(function (r) { if (r && (r.status === 403 || r.status === 409)) pollStatus(true); })
        .catch(function () {});
      setTimeout(maybeAskPick, 1400);
    } catch (e) {}
  }

  /* ===================== CHỌN ĐỜI iPHONE / iPAD (Safari 26+) ===================== */
  var PICK_ENABLED = true;
  var PICK_LIST = ['11', '11 Pro', '11 Pro Max', 'SE (2020)', 'SE (2022)', '12 mini', '12', '12 Pro', '12 Pro Max', '13 mini', '13', '13 Pro', '13 Pro Max',
    '14', '14 Plus', '14 Pro', '14 Pro Max', '15', '15 Plus', '15 Pro', '15 Pro Max', '16e', '16', '16 Plus', '16 Pro', '16 Pro Max', '17e', '17', 'Air', '17 Pro', '17 Pro Max'];
  var PICK_LIST_IPAD = ['iPad (đời 7)', 'iPad (đời 8)', 'iPad (đời 9)', 'iPad (đời 10)', 'iPad (A16)', 'iPad mini (đời 5)', 'iPad mini (đời 6)', 'iPad mini (A17 Pro)', 'iPad Air (đời 3)', 'iPad Air (đời 4)', 'iPad Air (đời 5)', 'iPad Air 11" (M2)', 'iPad Air 13" (M2)', 'iPad Air 11" (M3)', 'iPad Air 13" (M3)', 'iPad Pro 11" (đời 1–4)', 'iPad Pro 11" (M4)', 'iPad Pro 11" (M5)', 'iPad Pro 12.9" (đời 3–6)', 'iPad Pro 13" (M4)', 'iPad Pro 13" (M5)'];
  function pickKind() {
    var ua = navigator.userAgent;
    if (/CriOS|FxiOS|EdgiOS|OPiOS|FBAN|FBAV|FBSV|FBDV|Instagram|Zalo|Line\/|Messenger|TikTok|MicroMessenger/i.test(ua)) return '';
    if (/iPhone/.test(ua)) return 'iphone';
    if (/iPad/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1)) return 'ipad';
    return '';
  }
  function pickOptions() { return pickKind() === 'ipad' ? PICK_LIST_IPAD.slice() : PICK_LIST.map(function (x) { return 'iPhone ' + x; }); }
  function needIphonePick() {
    if (!PICK_ENABLED) return false;
    var ua = navigator.userAgent;
    if (!pickKind()) return false;
    if ((parseInt((/Version\/(\d+)/.exec(ua) || [])[1], 10) || 0) < 26) return false;
    if (lsGet('zls_dev_pick')) return false;
    var sk = parseInt(lsGet('zls_dev_pick_skip'), 10) || 0;
    return !(sk && Date.now() - sk < 7 * 864e5);
  }
  var pickShown = false;
  function maybeAskPick() {
    try {
      if (pickShown || !visitorName || !needIphonePick() || S.blocked || needRename || (gateEl && gateEl.classList.contains('show'))) return;
      pickShown = true;
      var modal = document.createElement('section');
      modal.className = 'zls5-ov show';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      var card = document.createElement('div');
      card.className = 'zls5-card';
      var isIpad = pickKind() === 'ipad';
      var h2 = document.createElement('h2');
      h2.className = 'zls5-title';
      h2.textContent = isIpad ? '📱 Bạn dùng iPad nào?' : '📱 Bạn dùng iPhone nào?';
      var p = document.createElement('p');
      p.className = 'zls5-sub';
      p.textContent = 'Safari 26 ẩn đời máy nên hệ thống chỉ hỏi 1 lần. Xem tại Cài đặt › Cài đặt chung › Giới thiệu.';
      var sel = document.createElement('select');
      sel.className = 'zls5-inp';
      var opt0 = document.createElement('option');
      opt0.value = '';
      opt0.textContent = '— Chọn đời ' + (isIpad ? 'iPad' : 'iPhone') + ' —';
      sel.appendChild(opt0);
      pickOptions().forEach(function (x) {
        var o = document.createElement('option');
        o.value = x; o.textContent = x;
        sel.appendChild(o);
      });
      var okB = document.createElement('button');
      okB.type = 'button'; okB.className = 'zls5-btn'; okB.textContent = 'Xác nhận';
      var skB = document.createElement('button');
      skB.type = 'button'; skB.className = 'zls5-btn ghost'; skB.textContent = 'Bỏ qua';
      okB.addEventListener('click', function () {
        if (!sel.value) { sel.focus(); return; }
        lsSet('zls_dev_pick', sel.value);
        modal.remove();
        logVisit('Cập nhật đời máy');
      });
      skB.addEventListener('click', function () {
        lsSet('zls_dev_pick_skip', String(Date.now()));
        modal.remove();
      });
      card.appendChild(h2); card.appendChild(p); card.appendChild(sel); card.appendChild(okB); card.appendChild(skB);
      modal.appendChild(card);
      document.body.appendChild(modal);
    } catch (e) {}
  }

  /* ===================== GIAO DIỆN CỔNG TINH VÂN (LOAD WEB + LIÊN KẾT LẦN ĐẦU) ===================== */
  var CSS = [
    'html.zls-lock,body.zls-lock{overflow:hidden!important}',
    'html.zls-ban body>*:not(.zls5-ov):not(#zn-root){visibility:hidden!important;pointer-events:none!important}',
    /* Màn hình Khởi động Load Web + Cổng liên kết (Awwwards Editorial + Kinetic #10/#13 Spinner, 0% GPU Blur Lag) */
    '#zls5-gate{position:fixed;inset:0;z-index:2147483200;display:none;align-items:center;justify-content:center;padding:16px;font-family:"Plus Jakarta Sans","Be Vietnam Pro",Inter,system-ui,-apple-system,sans-serif;color:#f8fafc;overflow-y:auto;background:#06070d radial-gradient(65% 55% at 50% 0%,rgba(99,102,241,.15),transparent 72%);opacity:1;transition:opacity .36s cubic-bezier(.22,1,.36,1),transform .42s cubic-bezier(.22,1,.36,1)}',
    '#zls5-gate.show{display:flex}',
    '#zls5-gate.reveal-out{opacity:0;transform:translateY(-14px) scale(.99);pointer-events:none}',
    '#zls5-gate::before{content:"";position:fixed;inset:0;pointer-events:none;background-image:linear-gradient(rgba(255,255,255,.028) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.028) 1px,transparent 1px);background-size:44px 44px;-webkit-mask-image:radial-gradient(ellipse 68% 60% at 50% 45%,#000 20%,transparent 85%);mask-image:radial-gradient(ellipse 68% 60% at 50% 45%,#000 20%,transparent 85%)}',
    '#zls5-stars{display:none!important}',
    '.zls5-shell{position:relative;z-index:2;width:min(94vw,440px);margin:auto;display:flex;flex-direction:column;align-items:center}',
    /* Khối Load Web (Kinetic Loader #10 + #13) */
    '.zls5-boot{display:flex;flex-direction:column;align-items:center;text-align:center;width:100%;padding:20px 8px;transition:transform .36s cubic-bezier(.22,1,.36,1),opacity .28s ease}',
    '#zls5-gate[data-stage="link"] .zls5-boot{padding:4px 8px 12px}',
    '.zls5-crest{position:relative;width:108px;height:108px;display:grid;place-items:center;margin-bottom:20px;transition:width .34s cubic-bezier(.22,1,.36,1),height .34s cubic-bezier(.22,1,.36,1),margin .3s ease}',
    '#zls5-gate[data-stage="link"] .zls5-crest,#zls5-gate[data-stage="code"] .zls5-crest{width:68px;height:68px;margin-bottom:8px}',
    '.zls5-crest svg{width:100%;height:100%;overflow:visible}',
    '.zls5-r1{transform-origin:60px 60px;animation:zls5Sweep 1.35s cubic-bezier(.62,.08,.34,.96) infinite}',
    '.zls5-r2{transform-origin:60px 60px;animation:zls5SweepRev 1.9s cubic-bezier(.5,.1,.5,.9) infinite}',
    '.zls5-r3{transform-origin:60px 60px;animation:zls5Spin 3.2s linear infinite}',
    '.zls5-nd{transform-box:fill-box;transform-origin:center;animation:zls5Morph 1.35s ease-in-out infinite}',
    '.zls5-nd.n2{animation-delay:-.34s}.zls5-nd.n3{animation-delay:-.68s}.zls5-nd.n4{animation-delay:-1.02s}',
    '@keyframes zls5Sweep{0%{transform:rotate(0deg);stroke-dashoffset:180}50%{stroke-dashoffset:55}100%{transform:rotate(360deg);stroke-dashoffset:180}}',
    '@keyframes zls5SweepRev{to{transform:rotate(-360deg)}}',
    '@keyframes zls5Spin{to{transform:rotate(360deg)}}',
    '@keyframes zls5Morph{0%,100%{transform:scale(.62) rotate(0deg);opacity:.45}50%{transform:scale(1.14) rotate(45deg);opacity:1}}',
    '.zls5-pct{position:absolute;font:800 13px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-variant-numeric:tabular-nums;letter-spacing:.03em;color:#f8fafc}',
    '#zls5-gate[data-stage="link"] .zls5-pct,#zls5-gate[data-stage="code"] .zls5-pct{font-size:16px}',
    '.zls5-eyebrow{font:700 10.5px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.26em;text-transform:uppercase;color:#818cf8;margin:0 0 8px;opacity:.9}',
    '.zls5-brand{font-size:clamp(21px,5vw,27px);font-weight:800;letter-spacing:-.025em;color:#f8fafc;margin:0 0 8px}',
    '.zls5-tele{font-size:13px;color:#94a3b8;min-height:1.4em;margin:0 0 18px;font-weight:500;letter-spacing:.01em}',
    '.zls5-track{width:min(76vw,240px);height:2.5px;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden;position:relative}',
    '.zls5-fill{height:100%;width:12%;border-radius:99px;background:linear-gradient(90deg,#6366f1,#22d3ee,#f472b6);transition:width .28s cubic-bezier(.22,1,.36,1)}',
    '#zls5-gate[data-stage="link"] .zls5-track,#zls5-gate[data-stage="code"] .zls5-track{display:none}',
    /* Thẻ Liên kết lần đầu (CHỈ hiện khi thiết bị chưa liên kết) */
    '.zls5-card{width:100%;box-sizing:border-box;padding:22px 20px 20px;border-radius:22px;background:rgba(13,16,30,.94);border:1px solid rgba(148,163,184,.18);box-shadow:0 24px 64px -16px rgba(0,0,0,.75),inset 0 1px 0 rgba(255,255,255,.06);animation:zls5CardIn .36s cubic-bezier(.22,1,.36,1) both}',
    '@keyframes zls5CardIn{from{opacity:0;transform:translateY(18px) scale(.96)}to{opacity:1;transform:none}}',
    '.zls5-panel{display:none}',
    '#zls5-gate[data-stage="link"] #zls5-p-link,#zls5-gate[data-stage="code"] #zls5-p-done,#zls5-gate[data-stage="sso"] #zls5-p-sso{display:block}',
    '.zls5-badge-top{display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border-radius:99px;font-size:11.5px;font-weight:700;letter-spacing:.03em;background:rgba(99,102,241,.18);border:1px solid rgba(165,180,252,.3);color:#c7d2fe;margin-bottom:10px}',
    '.zls5-title{margin:0 0 5px;font-size:20px;font-weight:800;color:#f8fafc;letter-spacing:-.01em}',
    '.zls5-sub{margin:0 0 14px;font-size:13.2px;line-height:1.55;color:#b4bce6}',
    '.zls5-grid2{display:grid;grid-template-columns:1fr 118px;gap:10px;margin-bottom:8px}',
    '@media(max-width:400px){.zls5-grid2{grid-template-columns:1fr}}',
    '.zls5-fld label{display:block;font-size:11.5px;font-weight:700;color:#cbd5e1;margin-bottom:5px;text-transform:uppercase;letter-spacing:.04em;text-align:left}',
    '.zls5-inp{width:100%;box-sizing:border-box;padding:12px 13px;border-radius:13px;border:1.5px solid rgba(165,180,252,.25);background:rgba(7,9,24,.78);color:#fff;font:600 15px inherit;outline:none;transition:border-color .2s,box-shadow .2s}',
    '.zls5-inp::placeholder{color:#6e78a8;font-weight:400}',
    '.zls5-inp:focus{border-color:#38bdf8;box-shadow:0 0 0 3px rgba(56,189,248,.2)}',
    '.zls5-inp.ok{border-color:#34d399}',
    '.zls5-inp.bad{border-color:#fb7185}',
    '.zls5-pills{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 10px}',
    '.zls5-pill{font-size:11.5px;font-weight:600;padding:3px 9px;border-radius:99px;background:rgba(255,255,255,.05);color:#8e98c9;border:1px solid rgba(255,255,255,.07);transition:all .2s}',
    '.zls5-pill.on{background:rgba(16,185,129,.16);color:#6ee7b7;border-color:rgba(16,185,129,.4)}',
    '.zls5-linkbox{margin:10px 0;padding:12px;border-radius:14px;background:rgba(14,165,233,.09);border:1px solid rgba(56,189,248,.32);text-align:left}',
    '.zls5-linkbox b{display:block;font-size:12.5px;color:#7dd3fc;margin-bottom:4px}',
    '.zls5-linkbox p{margin:0 0 8px;font-size:12.2px;color:#cbd5e1;line-height:1.45}',
    '.zls5-code-inp{letter-spacing:.26em;text-align:center;font:800 18px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}',
    '.zls5-btn{width:100%;margin-top:8px;padding:13px 16px;border:0;border-radius:14px;background:linear-gradient(135deg,#7c3aed 0%,#06b6d4 100%);color:#fff;font:700 15px inherit;cursor:pointer;box-shadow:0 10px 26px -8px rgba(6,182,212,.55);transition:transform .16s,filter .2s,opacity .2s}',
    '.zls5-btn:hover{filter:brightness(1.08);transform:translateY(-1px)}',
    '.zls5-btn:active{transform:scale(.98)}',
    '.zls5-btn:disabled{opacity:.55;cursor:wait;transform:none}',
    '.zls5-btn.ghost{background:rgba(255,255,255,.07);border:1px solid rgba(165,180,252,.22);box-shadow:none;font-size:13px;padding:10px 12px;color:#dbe4ff}',
    '.zls5-row-links{display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;margin-top:10px}',
    '.zls5-txtbtn{background:none;border:0;padding:4px 2px;color:#7dd3fc;font:600 12.2px inherit;cursor:pointer;text-decoration:underline;text-underline-offset:3px}',
    '.zls5-note{margin-top:12px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.07);font-size:11.8px;line-height:1.5;color:#9aa5d6;text-align:left}',
    '.zls5-note strong{color:#e2e8f0}',
    '.zls5-note .warn{color:#fda4af;display:block;margin-top:4px}',
    '.zls5-err{margin:10px 0 0;font-size:13px;line-height:1.5;color:#fda4af;text-align:left;min-height:1.1em}',
    '.zls5-devcopy{display:block;margin-top:7px;padding:9px 11px;border-radius:11px;border:1px dashed rgba(125,211,252,.45);background:rgba(15,23,42,.8);color:#e0f2fe;font:700 12.2px ui-monospace,Menlo,Consolas,monospace;word-break:break-all;cursor:pointer;text-align:center}',
    '.zls5-choice-list{display:flex;flex-direction:column;gap:6px;margin-top:8px}',
    '.zls5-choice-btn{padding:10px 12px;border-radius:11px;border:1px solid rgba(165,180,252,.32);background:rgba(99,102,241,.14);color:#fff;font:700 13.5px inherit;text-align:left;cursor:pointer;transition:background .15s}',
    '.zls5-choice-btn:hover{background:rgba(99,102,241,.3)}',
    /* Màn hiển thị Mã xác nhận 6 số LẦN ĐẦU DUY NHẤT */
    '.zls5-bigcode{margin:14px 0;padding:16px 12px;border-radius:16px;background:linear-gradient(135deg,rgba(16,185,129,.16),rgba(6,182,212,.16));border:1.5px solid rgba(52,211,153,.5);text-align:center}',
    '.zls5-bigcode span{display:block;font-size:11.5px;text-transform:uppercase;letter-spacing:.08em;color:#a7f3d0;font-weight:700;margin-bottom:4px}',
    '.zls5-bigcode code{font:900 30px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.16em;color:#ecfdf5;text-shadow:0 0 18px rgba(16,185,129,.55)}',
    /* Modal chặn truy cập (Ban) */
    '.zls5-ov{position:fixed;inset:0;z-index:2147483300;display:none;align-items:center;justify-content:center;padding:16px;background:radial-gradient(circle at 50% 35%,rgba(153,27,27,.72),rgba(9,6,18,.95) 72%);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);font-family:Inter,system-ui,sans-serif;color:#fff}',
    '.zls5-ov.show{display:flex}',
    /* Nút đồng bộ 2 web gọn ở góc trên bên trái (không đè lên trình phát nhạc #zm ở góc dưới trái hay #zcur-fab ở góc dưới phải) */
    '#zls5-sync-pill{position:fixed;left:calc(14px + env(safe-area-inset-left,0px));top:calc(16px + env(safe-area-inset-top,0px));z-index:41;padding:8px 13px;border-radius:99px;border:1px solid rgba(103,232,249,.34);background:rgba(13,18,38,.76);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);color:#cffafe;font:700 12px Inter,"Be Vietnam Pro",system-ui,sans-serif;cursor:pointer;display:none;align-items:center;gap:6px;box-shadow:0 8px 22px rgba(0,0,0,.28);transition:transform .2s,border-color .2s,background .2s}',
    '#zls5-sync-pill.on{display:inline-flex}',
    '#zls5-sync-pill:hover{transform:translateY(-1px) scale(1.03);border-color:#67e8f9;background:rgba(15,23,48,.9)}',
    /* Khung OP Quản lý Thiết bị & Liên kết trong Nhật ký */
    '.zop-wrap{font-size:13.5px;line-height:1.5}',
    '.zop-top{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}',
    '.zop-top input{flex:1;min-width:180px;padding:8px 13px;border-radius:99px;border:1px solid rgba(148,163,184,.35);background:rgba(127,127,127,.1);color:inherit;font:inherit}',
    '.zop-card{border:1px solid rgba(148,163,184,.26);border-radius:14px;padding:12px 14px;margin-bottom:10px;background:rgba(127,127,127,.07)}',
    '.zop-hd{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:6px}',
    '.zop-who{font-weight:800;font-size:14.5px}',
    '.zop-badges{display:flex;gap:6px;flex-wrap:wrap;align-items:center}',
    '.zop-b{padding:2px 9px;border-radius:99px;font-size:11.5px;font-weight:700;background:rgba(99,102,241,.18);color:#4f46e5}',
    '.zop-b.full{background:rgba(245,158,11,.2);color:#b45309}',
    '.zop-b.lock{background:rgba(244,63,94,.18);color:#be123c}',
    '.zop-code{font:800 12.5px ui-monospace,Menlo,Consolas,monospace;padding:3px 9px;border-radius:8px;background:rgba(16,185,129,.16);border:1px solid rgba(16,185,129,.45);color:#047857;cursor:pointer}',
    '.zop-devs{display:flex;flex-direction:column;gap:5px;margin:8px 0}',
    '.zop-dev{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;padding:6px 9px;border-radius:10px;background:rgba(127,127,127,.11);font-size:12.2px}',
    '.zop-dev code{font:700 11.8px ui-monospace,Menlo,Consolas,monospace;color:#0284c7;word-break:break-all}',
    '.zop-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}',
    '.zop-btn{padding:5px 10px;border-radius:99px;border:1px solid rgba(148,163,184,.4);background:rgba(127,127,127,.12);color:inherit;font:700 11.8px inherit;cursor:pointer}',
    '.zop-btn:hover{border-color:#0284c7}',
    '.zop-btn.danger{border-color:rgba(225,29,72,.5);background:rgba(244,63,94,.12);color:#be123c}',
    '.zop-wrap[data-zt="dark"] .zop-b{color:#c7d2fe}',
    '.zop-wrap[data-zt="dark"] .zop-b.full{color:#fcd34d}',
    '.zop-wrap[data-zt="dark"] .zop-b.lock{color:#fda4af}',
    '.zop-wrap[data-zt="dark"] .zop-code{color:#6ee7b7}',
    '.zop-wrap[data-zt="dark"] .zop-dev code{color:#7dd3fc}',
    '.zop-wrap[data-zt="dark"] .zop-btn.danger{color:#fda4af;border-color:rgba(244,63,94,.55)}',
    'html.zls-lite #zls5-gate::before,html.zls-lite #zls5-stars{display:none!important}',
    'html.zls-lite .zls5-card{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}',
    '@media(prefers-reduced-motion:reduce){#zls5-gate::before,.zls5-r1,.zls5-r2,.zls5-r3{animation:none!important}#zls5-gate,.zls5-fill{transition:none!important}}'
  ].join('\n');

  var gateEl, starCv, pctEl, teleEl, fillEl;
  var nameInp, clsInp, pillName, pillCls, codeBox, codeInp, syncBox, syncInp, errEl, okBtn;
  var doneCodeEl, doneEnterBtn, banModal, syncPill;
  var starRaf = 0, stars = [];

  function setBootProgress(pct, text) {
    if (pctEl) pctEl.textContent = Math.round(pct) + '%';
    if (fillEl) fillEl.style.width = Math.max(8, Math.min(100, pct)) + '%';
    if (teleEl && text) teleEl.textContent = text;
  }

  function startGateStars() { /* disabled heavy canvas redraw during page boot for 0-lag load */ }

  function stopGateStars() {
    if (starRaf) { cancelAnimationFrame(starRaf); starRaf = 0; }
  }

  function lockScroll(on) {
    document.documentElement.classList.toggle('zls-lock', !!on);
    if (document.body) document.body.classList.toggle('zls-lock', !!on);
  }

  function hideLegacyNameModal() {
    var old = document.getElementById('nameModal');
    if (old) { old.classList.remove('show'); old.style.display = 'none'; }
  }

  function revealSite(greetText) {
    hideLegacyNameModal();
    setBootProgress(100, greetText || ('✨ Chào mừng ' + extractGivenName(visitorName) + '! Đang mở không gian học tập…'));
    if (pctEl) pctEl.textContent = '100%';
    var delay = isLite() ? 80 : 280;
    setTimeout(function () {
      if (!gateEl) return;
      gateEl.classList.add('reveal-out');
      setTimeout(function () {
        stopGateStars();
        gateEl.classList.remove('show', 'reveal-out');
        gateEl.dataset.stage = 'boot';
        if (!S.blocked) lockScroll(false);
        updateSyncPill();
      }, isLite() ? 40 : 460);
    }, delay);
  }

  function openLinkStage(customSubtitle) {
    hideLegacyNameModal();
    if (S.blocked || !gateEl) return;
    gateEl.dataset.stage = 'link';
    gateEl.classList.remove('reveal-out');
    gateEl.classList.add('show');
    if (pctEl) pctEl.textContent = '🔐';
    if (teleEl) teleEl.textContent = customSubtitle || 'Liên kết định danh lần đầu (các lần sau tự động vào thẳng)';
    lockScroll(true);
    startGateStars();
    setTimeout(function () { try { if (nameInp) nameInp.focus(); } catch (e) {} }, 180);
  }

  function parseCombinedName() {
    var rawN = (nameInp ? nameInp.value : '').replace(/\s+/g, ' ').trim();
    var rawC = (clsInp ? clsInp.value : '').replace(/\s+/g, ' ').trim();
    var has11InName = /11\s*a1(?!\d)/i.test(rawN);
    var has11InCls = /^11\s*a1$/i.test(rawC);
    var combined = has11InName ? rawN : (rawN + (rawC ? ' ' + rawC : '')).trim();
    var onlyLetters = rawN.replace(/11\s*a1(?!\d)/ig, ' ').replace(/[^\p{L}]/gu, '');
    return {
      rawName: rawN,
      rawClass: rawC,
      combined: combined,
      hasName: onlyLetters.length >= 2,
      hasClass: has11InName || has11InCls
    };
  }

  function refreshFormPills() {
    if (!nameInp || !clsInp) return;
    var st = parseCombinedName();
    pillName.classList.toggle('on', st.hasName);
    pillCls.classList.toggle('on', st.hasClass);
    nameInp.className = 'zls5-inp' + (!st.rawName ? '' : (isBypassUser || st.hasName ? ' ok' : ' bad'));
    clsInp.className = 'zls5-inp' + (!st.rawClass ? '' : (isBypassUser || st.hasClass ? ' ok' : ' bad'));
  }

  function renderError(msg, deviceId, options) {
    errEl.textContent = '';
    if (msg) {
      var span = document.createElement('div');
      span.textContent = msg;
      errEl.appendChild(span);
    }
    if (Array.isArray(options) && options.length) {
      var list = document.createElement('div');
      list.className = 'zls5-choice-list';
      options.slice(0, 8).forEach(function (o) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'zls5-choice-btn';
        b.textContent = '👉 ' + o.label;
        b.addEventListener('click', function () {
          var cleanN = String(o.name || '').replace(/\s*11\s*a1\s*$/i, '').trim();
          nameInp.value = cleanN;
          clsInp.value = '11A1';
          refreshFormPills();
          submitLinkForm();
        });
        list.appendChild(b);
      });
      errEl.appendChild(list);
    }
    if (deviceId) {
      var dc = document.createElement('code');
      dc.className = 'zls5-devcopy';
      dc.tabIndex = 0;
      dc.setAttribute('role', 'button');
      dc.textContent = '🔑 Mã thiết bị: ' + deviceId + ' (bấm để sao chép gửi OP)';
      var doCopy = function () {
        copyText(deviceId);
        dc.textContent = '✅ Đã sao chép mã thiết bị: ' + deviceId;
      };
      dc.addEventListener('click', doCopy);
      dc.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); doCopy(); } });
      errEl.appendChild(dc);
    }
  }

  function copyText(str) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(str).catch(function () {});
        return;
      }
    } catch (e) {}
    try {
      var ta = document.createElement('textarea');
      ta.value = str;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    } catch (e2) {}
  }

  var formBusy = false, lastNeedCodeFor = '';
  async function submitLinkForm() {
    if (formBusy) return;
    var st = parseCombinedName();
    if (isBypassUser) {
      if (st.combined.length < 2) { renderError('Vui lòng nhập tên ít nhất 2 ký tự.'); return; }
    } else {
      if (!st.hasName) { renderError('Vui lòng nhập họ và tên thật của bạn trong danh sách lớp.'); nameInp.focus(); return; }
      if (!st.hasClass) { renderError('Vui lòng nhập đúng lớp 11A1 ở ô Lớp.'); clsInp.focus(); return; }
    }
    if (needRename && !isBypassUser && st.combined.toLowerCase() === oldName.toLowerCase()) {
      renderError('Vui lòng nhập lại tên đúng khác với tên cũ chưa hợp lệ.');
      return;
    }

    var rawCode = codeInp ? codeInp.value.replace(/[\s\-·._]/g, '').trim() : '';
    if (!rawCode && codeBox && !codeBox.hidden && lastNeedCodeFor === st.combined.toLowerCase()) {
      renderError('Tên này đã có thiết bị liên kết. Vui lòng nhập Mã xác nhận 6 số vào ô phía trên để gắn thêm thiết bị!');
      codeInp.focus();
      return;
    }
    if (rawCode && !/^\d{6}$/.test(rawCode)) {
      renderError('Mã xác nhận liên kết phải gồm đúng 6 chữ số (VD: 482-915).');
      codeInp.focus();
      return;
    }

    formBusy = true;
    okBtn.disabled = true;
    okBtn.textContent = '⏳ Đang xác thực & liên kết…';
    renderError('');

    var r = null;
    try {
      var resp = await api('/api/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'checkname',
          vid: getVid(),
          fp: getFp(),
          hwfp: getHwFp(),
          name: st.combined,
          link_code: rawCode || undefined
        })
      });
      r = resp.ok ? await resp.json() : null;
    } catch (e) { r = null; }

    formBusy = false;
    okBtn.disabled = false;
    okBtn.textContent = '🚀 Xác nhận & Liên kết thiết bị';

    if (!r) {
      renderError('Không kết nối được máy chủ kiểm tra tên. Hãy kiểm tra mạng và thử lại sau vài giây.');
      return;
    }
    if (r.vid) adoptVid(r.vid);

    if (!r.ok) {
      if (r.code === 'invalid' || r.code === 'banned') {
        saveIdentity(_vid, '');
        pollStatus(true);
        return;
      }
      if (r.options && r.options.length) {
        renderError(r.message || 'Chọn đúng họ tên đầy đủ của bạn:', '', r.options);
        return;
      }
      if (r.need_link_code) {
        lastNeedCodeFor = st.combined.toLowerCase();
        codeBox.hidden = false;
        setTimeout(function () { try { codeInp.focus(); } catch (e) {} }, 80);
      }
      var showDev = (r.code === 'taken' || r.code === 'repeat' || r.code === 'max_devices' || r.code === 'op_locked' || r.code === 'bad_code' || r.code === 'already_linked') ? (r.device || '') : '';
      renderError(r.message || 'Không thể liên kết tên này.', showDev);
      return;
    }

    var finalName = r.owner_name || st.combined;
    saveIdentity(r.vid || getVid(), finalName, r.sync_token || '');

    if (needRename) {
      needRename = false;
      renameAckAt = Date.now();
      api('/api/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vid: getVid(), fp: getFp(), hwfp: getHwFp(), ack: true, new_name: finalName, link_code: rawCode || undefined })
      }).catch(function () {});
    }

    lastSub = SUBJECT;
    lastAt = Date.now();
    logVisit(SUBJECT);
    emit('zls:name', { name: finalName });

    // Chỉ lần liên kết ĐẦU TIÊN (thiết bị 1/3) mới hiện thẻ Mã xác nhận 6 số để học sinh lưu lại!
    if (r.first_link && (r.link_code_fmt || r.link_code)) {
      var codeDisp = r.link_code_fmt || r.link_code;
      doneCodeEl.textContent = codeDisp;
      doneEnterBtn.onclick = function () {
        copyText(codeDisp);
        revealSite('🎉 Đã sao chép mã ' + codeDisp + ' · Chào ' + extractGivenName(finalName) + '!');
      };
      gateEl.dataset.stage = 'code';
      if (teleEl) teleEl.textContent = 'Liên kết thành công Thiết bị 1/' + (r.max_devices || 3) + '!';
    } else {
      revealSite('✅ Đã liên kết thiết bị (' + (r.device_count || 1) + '/' + (r.max_devices || 3) + ') · Chào ' + extractGivenName(finalName) + '!');
    }
  }

  async function redeemSyncTokenClient(tok, silent) {
    tok = String(tok || '').trim();
    if (!tok) return false;
    try {
      var resp = await api('/api/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync', vid: getVid(), fp: getFp(), hwfp: getHwFp(), sync_token: tok })
      });
      var r = resp.ok ? await resp.json() : null;
      if (r && r.vid) adoptVid(r.vid);
      if (r && r.ok && r.owner_name) {
        saveIdentity(r.vid || getVid(), r.owner_name, r.sync_token || tok);
        lastSub = SUBJECT;
        lastAt = Date.now();
        logVisit(SUBJECT + ' (đồng bộ)');
        emit('zls:name', { name: r.owner_name });
        return true;
      }
      if (!silent && r && r.message) {
        renderError(r.message, r.device || '');
      }
    } catch (e) {
      if (!silent) renderError('Lỗi mạng khi đồng bộ tài khoản. Hãy thử lại.');
    }
    return false;
  }

  function extractHashSyncToken() {
    try {
      var h = String(location.hash || '');
      var m = h.match(/(?:^|[#&])zls_sync=([^&]+)/);
      if (!m) return '';
      var tok = decodeURIComponent(m[1]);
      var cleanHash = h.replace(/([#&])zls_sync=[^&]+(&?)/, function (_, p1, p2) {
        return p1 === '#' && p2 ? '#' : (p2 ? '&' : '');
      });
      if (cleanHash === '#') cleanHash = '';
      history.replaceState(null, '', location.pathname + location.search + cleanHash);
      if (document.referrer) {
        try {
          var refOrigin = new URL(document.referrer).origin;
          if (refOrigin && refOrigin !== location.origin && /^https:/i.test(refOrigin)) lsSet('zls_peer_origin', refOrigin);
        } catch (e2) {}
      }
      return tok;
    } catch (e) { return ''; }
  }

  function getPeerOrigin() {
    return PEER_URL || lsGet('zls_peer_origin') || '';
  }

  function decorateUrl(url) {
    if (!url || !_syncToken) return url;
    try {
      var u = new URL(url, location.href);
      if (u.origin === location.origin) return url;
      var base = url.split('#')[0];
      return base + '#zls_sync=' + encodeURIComponent(_syncToken);
    } catch (e) { return url; }
  }

  function updateSyncPill() {
    if (!syncPill) return;
    syncPill.classList.toggle('on', !!(visitorName && _syncToken && !S.blocked));
  }

  /* ===================== DỰNG DOM ===================== */
  function buildUI() {
    var st = document.createElement('style');
    st.id = 'zls5-style';
    st.textContent = CSS;
    document.head.appendChild(st);

    gateEl = document.createElement('section');
    gateEl.id = 'zls5-gate';
    gateEl.dataset.stage = 'boot';
    gateEl.className = 'show';
    gateEl.setAttribute('role', 'dialog');
    gateEl.setAttribute('aria-modal', 'true');

    starCv = document.createElement('canvas');
    starCv.id = 'zls5-stars';
    starCv.setAttribute('aria-hidden', 'true');
    gateEl.appendChild(starCv);

    var shell = document.createElement('div');
    shell.className = 'zls5-shell';

    // 1) Phần Load Web (Kinetic #10 + #13 Dual-Arc & 4-Node Morphing Orbit)
    var bootBox = document.createElement('div');
    bootBox.className = 'zls5-boot';
    var crest = document.createElement('div');
    crest.className = 'zls5-crest';
    crest.innerHTML =
      '<svg viewBox="0 0 120 120" aria-hidden="true">' +
      '<defs><linearGradient id="zls5g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#818cf8"/><stop offset="52%" stop-color="#22d3ee"/><stop offset="100%" stop-color="#f472b6"/></linearGradient></defs>' +
      '<circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="2"/>' +
      '<circle class="zls5-r1" cx="60" cy="60" r="50" fill="none" stroke="url(#zls5g1)" stroke-width="2.6" stroke-dasharray="95 220" stroke-linecap="round"/>' +
      '<circle class="zls5-r2" cx="60" cy="60" r="38" fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-dasharray="36 90" stroke-linecap="round" opacity=".82"/>' +
      '<g class="zls5-r3">' +
        '<rect class="zls5-nd n1" x="56.5" y="25" width="7" height="7" rx="2" fill="#818cf8"/>' +
        '<rect class="zls5-nd n2" x="88" y="56.5" width="7" height="7" rx="2" fill="#22d3ee"/>' +
        '<rect class="zls5-nd n3" x="56.5" y="88" width="7" height="7" rx="2" fill="#f472b6"/>' +
        '<rect class="zls5-nd n4" x="25" y="56.5" width="7" height="7" rx="2" fill="#34d399"/>' +
      '</g>' +
      '</svg>';
    pctEl = document.createElement('span');
    pctEl.className = 'zls5-pct';
    pctEl.textContent = '12%';
    crest.appendChild(pctEl);

    var eyebrow = document.createElement('p');
    eyebrow.className = 'zls5-eyebrow';
    eyebrow.textContent = '11A1 · LEARNING SYSTEM';

    var brand = document.createElement('h1');
    brand.className = 'zls5-brand';
    brand.textContent = SITE_TITLE;

    teleEl = document.createElement('p');
    teleEl.className = 'zls5-tele';
    teleEl.textContent = 'Khởi tạo định danh thiết bị…';

    var track = document.createElement('div');
    track.className = 'zls5-track';
    fillEl = document.createElement('div');
    fillEl.className = 'zls5-fill';
    track.appendChild(fillEl);

    bootBox.appendChild(crest);
    bootBox.appendChild(eyebrow);
    bootBox.appendChild(brand);
    bootBox.appendChild(teleEl);
    bootBox.appendChild(track);
    shell.appendChild(bootBox);

    // 2) Phần Liên kết lần đầu (#zls5-p-link)
    var pLink = document.createElement('div');
    pLink.id = 'zls5-p-link';
    pLink.className = 'zls5-card zls5-panel';

    var topBadge = document.createElement('div');
    topBadge.className = 'zls5-badge-top';
    topBadge.textContent = '✨ LIÊN KẾT LẦN ĐẦU · TỐI ĐA 3 THIẾT BỊ / TÊN';

    var lTitle = document.createElement('h2');
    lTitle.className = 'zls5-title';
    lTitle.textContent = 'Xác thực Học sinh 11A1';

    var lSub = document.createElement('p');
    lSub.className = 'zls5-sub';
    lSub.textContent = 'Chỉ thực hiện 1 lần duy nhất trên thiết bị này. Các lần vào sau sẽ tự động mở thẳng vào trang.';

    var grid2 = document.createElement('div');
    grid2.className = 'zls5-grid2';

    var f1 = document.createElement('div'); f1.className = 'zls5-fld';
    var lb1 = document.createElement('label'); lb1.setAttribute('for', 'zls5Name'); lb1.textContent = 'Họ và tên';
    nameInp = document.createElement('input');
    nameInp.id = 'zls5Name'; nameInp.className = 'zls5-inp'; nameInp.type = 'text'; nameInp.maxLength = 50;
    nameInp.placeholder = 'VD: Vũ Thành Vinh'; nameInp.autocomplete = 'name';
    f1.appendChild(lb1); f1.appendChild(nameInp);

    var f2 = document.createElement('div'); f2.className = 'zls5-fld';
    var lb2 = document.createElement('label'); lb2.setAttribute('for', 'zls5Cls'); lb2.textContent = 'Lớp';
    clsInp = document.createElement('input');
    clsInp.id = 'zls5Cls'; clsInp.className = 'zls5-inp ok'; clsInp.type = 'text'; clsInp.maxLength = 10;
    clsInp.placeholder = '11A1'; clsInp.value = '11A1';
    f2.appendChild(lb2); f2.appendChild(clsInp);

    grid2.appendChild(f1); grid2.appendChild(f2);

    var pills = document.createElement('div'); pills.className = 'zls5-pills';
    pillName = document.createElement('span'); pillName.className = 'zls5-pill'; pillName.textContent = '✓ Có tên trong lớp';
    pillCls = document.createElement('span'); pillCls.className = 'zls5-pill on'; pillCls.textContent = '✓ Đúng lớp 11A1';
    pills.appendChild(pillName); pills.appendChild(pillCls);

    // Khung nhập Mã xác nhận 6 số (khi liên kết máy thứ 2 / thứ 3)
    codeBox = document.createElement('div');
    codeBox.className = 'zls5-linkbox';
    codeBox.hidden = true;
    var cbT = document.createElement('b'); cbT.textContent = '🔢 Mã xác nhận liên kết (6 chữ số)';
    var cbP = document.createElement('p'); cbP.textContent = 'Dùng để gắn thiết bị/trình duyệt thứ 2 hoặc thứ 3 vào cùng tên của bạn (được cấp lúc liên kết máy đầu tiên hoặc do Admin OP cấp).';
    codeInp = document.createElement('input');
    codeInp.type = 'text'; codeInp.inputMode = 'numeric'; codeInp.maxLength = 9;
    codeInp.className = 'zls5-inp zls5-code-inp'; codeInp.placeholder = '000-000';
    codeBox.appendChild(cbT); codeBox.appendChild(cbP); codeBox.appendChild(codeInp);

    // Khung đồng bộ từ web kia
    syncBox = document.createElement('div');
    syncBox.className = 'zls5-linkbox';
    syncBox.hidden = true;
    var sbT = document.createElement('b'); sbT.textContent = '🔄 Đồng bộ nhanh giữa Giải Đề Cương ↔ Quizgame';
    var sbP = document.createElement('p'); sbP.textContent = 'Bấm nút "🔄 Mã đồng bộ 2 web" ở góc dưới trang bạn đã đăng nhập để sao chép mã, rồi dán vào ô dưới đây:';
    syncInp = document.createElement('input');
    syncInp.type = 'text'; syncInp.className = 'zls5-inp'; syncInp.placeholder = 'Dán mã đồng bộ v5.... tại đây';
    var syncGoBtn = document.createElement('button');
    syncGoBtn.type = 'button'; syncGoBtn.className = 'zls5-btn ghost'; syncGoBtn.textContent = '⚡ Xác nhận đồng bộ ngay';
    syncGoBtn.addEventListener('click', async function () {
      var val = syncInp.value.trim();
      if (!val) { renderError('Hãy dán mã đồng bộ từ trang kia vào ô trên.'); return; }
      syncGoBtn.disabled = true; syncGoBtn.textContent = '⏳ Đang đồng bộ…';
      var ok = await redeemSyncTokenClient(val, false);
      syncGoBtn.disabled = false; syncGoBtn.textContent = '⚡ Xác nhận đồng bộ ngay';
      if (ok) revealSite('🔄 Đồng bộ 2 web thành công · Chào ' + extractGivenName(visitorName) + '!');
    });
    if (getPeerOrigin()) {
      var ssoPopupBtn = document.createElement('button');
      ssoPopupBtn.type = 'button'; ssoPopupBtn.className = 'zls5-btn ghost';
      ssoPopupBtn.textContent = '🌐 Đồng bộ 1 chạm từ trang kia';
      ssoPopupBtn.addEventListener('click', function () {
        var peer = getPeerOrigin();
        if (!peer) return;
        window.open(peer + '/?zls_sso=1&origin=' + encodeURIComponent(location.origin), 'zls_sso_pop', 'width=440,height=520');
      });
      syncBox.appendChild(ssoPopupBtn);
    }
    syncBox.appendChild(sbT); syncBox.appendChild(sbP); syncBox.appendChild(syncInp); syncBox.appendChild(syncGoBtn);

    okBtn = document.createElement('button');
    okBtn.type = 'button'; okBtn.className = 'zls5-btn';
    okBtn.textContent = '🚀 Xác nhận & Liên kết thiết bị';
    okBtn.addEventListener('click', submitLinkForm);

    var rowLinks = document.createElement('div');
    rowLinks.className = 'zls5-row-links';
    var toggleCodeBtn = document.createElement('button');
    toggleCodeBtn.type = 'button'; toggleCodeBtn.className = 'zls5-txtbtn';
    toggleCodeBtn.textContent = '🔑 Nhập mã liên kết máy 2–3';
    toggleCodeBtn.addEventListener('click', function () {
      codeBox.hidden = !codeBox.hidden;
      if (!codeBox.hidden) codeInp.focus();
    });
    var toggleSyncBtn = document.createElement('button');
    toggleSyncBtn.type = 'button'; toggleSyncBtn.className = 'zls5-txtbtn';
    toggleSyncBtn.textContent = '🔄 Đồng bộ từ web kia';
    toggleSyncBtn.addEventListener('click', function () {
      syncBox.hidden = !syncBox.hidden;
      if (!syncBox.hidden) syncInp.focus();
    });
    rowLinks.appendChild(toggleCodeBtn);
    rowLinks.appendChild(toggleSyncBtn);

    errEl = document.createElement('div');
    errEl.className = 'zls5-err';
    errEl.setAttribute('aria-live', 'polite');

    var note = document.createElement('div');
    note.className = 'zls5-note';
    var nStrong = document.createElement('strong');
    nStrong.textContent = '📌 Quy tắc bảo vệ tài khoản: ';
    var nTxt = document.createElement('span');
    nTxt.textContent = 'Mỗi học sinh được liên kết tối đa 3 thiết bị bằng 1 mã xác nhận. Sau khi đã liên kết, muốn đổi hoặc gỡ thiết bị cần quyền OP của Admin.';
    var nWarn = document.createElement('span');
    nWarn.className = 'warn';
    nWarn.textContent = '🚫 Nhập tên giả mạo không có trong danh sách lớp 11A1 sẽ bị khóa thiết bị tự động.';
    note.appendChild(nStrong); note.appendChild(nTxt); note.appendChild(nWarn);

    pLink.appendChild(topBadge);
    pLink.appendChild(lTitle);
    pLink.appendChild(lSub);
    pLink.appendChild(grid2);
    pLink.appendChild(pills);
    pLink.appendChild(codeBox);
    pLink.appendChild(syncBox);
    pLink.appendChild(okBtn);
    pLink.appendChild(rowLinks);
    pLink.appendChild(errEl);
    pLink.appendChild(note);
    shell.appendChild(pLink);

    // 3) Phần Hiển thị Mã xác nhận lần đầu (#zls5-p-done)
    var pDone = document.createElement('div');
    pDone.id = 'zls5-p-done';
    pDone.className = 'zls5-card zls5-panel';
    var dBadge = document.createElement('div'); dBadge.className = 'zls5-badge-top'; dBadge.textContent = '🎉 ĐÃ LIÊN KẾT THIẾT BỊ 1/3';
    var dTitle = document.createElement('h2'); dTitle.className = 'zls5-title'; dTitle.textContent = 'Lưu Mã Xác Nhận Của Bạn';
    var dSub = document.createElement('p'); dSub.className = 'zls5-sub';
    dSub.textContent = 'Mã 6 số dưới đây CHỈ HIỆN LẦN ĐẦU NÀY dùng để liên kết thêm tối đa 3 thiết bị/trình duyệt vào tên của bạn. Về sau nếu mất mã hoặc muốn đổi thiết bị cần Admin (OP) hỗ trợ.';
    var bigBox = document.createElement('div'); bigBox.className = 'zls5-bigcode';
    var bigLbl = document.createElement('span'); bigLbl.textContent = 'Mã xác nhận 3 thiết bị';
    doneCodeEl = document.createElement('code'); doneCodeEl.textContent = '------';
    bigBox.appendChild(bigLbl); bigBox.appendChild(doneCodeEl);
    doneEnterBtn = document.createElement('button');
    doneEnterBtn.type = 'button'; doneEnterBtn.className = 'zls5-btn';
    doneEnterBtn.textContent = '📋 Sao chép mã & Vào học ngay →';
    pDone.appendChild(dBadge); pDone.appendChild(dTitle); pDone.appendChild(dSub); pDone.appendChild(bigBox); pDone.appendChild(doneEnterBtn);
    shell.appendChild(pDone);

    // 4) Phần Xác nhận SSO sang trang kia (#zls5-p-sso)
    var pSso = document.createElement('div');
    pSso.id = 'zls5-p-sso';
    pSso.className = 'zls5-card zls5-panel';
    pSso.id = 'zls5-p-sso';
    shell.appendChild(pSso);

    gateEl.appendChild(shell);
    document.body.appendChild(gateEl);

    // Modal Ban
    banModal = document.createElement('section');
    banModal.className = 'zls5-ov';
    banModal.setAttribute('role', 'alertdialog');
    banModal.setAttribute('aria-modal', 'true');
    var bCard = document.createElement('div');
    bCard.className = 'zls5-card';
    bCard.style.textAlign = 'center';
    var bIc = document.createElement('div'); bIc.style.fontSize = '48px'; bIc.textContent = '🚫';
    var bH = document.createElement('h2'); bH.className = 'zls5-title'; bH.textContent = 'Thiết bị đang bị chặn truy cập';
    var bR = document.createElement('p'); bR.id = 'zls5BR'; bR.className = 'zls5-sub'; bR.style.color = '#fecdd3';
    var bU = document.createElement('p'); bU.id = 'zls5BU'; bU.className = 'zls5-sub';
    var bC = document.createElement('p'); bC.id = 'zls5BC'; bC.style.fontWeight = '800'; bC.style.fontSize = '17px';
    bCard.appendChild(bIc); bCard.appendChild(bH); bCard.appendChild(bR); bCard.appendChild(bU); bCard.appendChild(bC);
    banModal.appendChild(bCard);
    document.body.appendChild(banModal);

    // Nút sao chép Mã đồng bộ 2 web
    syncPill = document.createElement('button');
    syncPill.type = 'button';
    syncPill.id = 'zls5-sync-pill';
    syncPill.title = 'Sao chép mã đồng bộ đăng nhập sang web kia (Giải Đề Cương ↔ Quizgame)';
    syncPill.textContent = '🔄 Đồng bộ 2 web';
    syncPill.addEventListener('click', function () {
      if (!_syncToken) return;
      copyText(_syncToken);
      syncPill.textContent = '✅ Đã chép mã đồng bộ!';
      setTimeout(function () { syncPill.textContent = '🔄 Đồng bộ 2 web'; }, 2400);
    });
    document.body.appendChild(syncPill);

    nameInp.addEventListener('input', refreshFormPills);
    clsInp.addEventListener('input', refreshFormPills);
    [nameInp, clsInp, codeInp].forEach(function (inp) {
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') submitLinkForm(); });
    });

    // Nhận token SSO từ cửa sổ popup của web kia
    window.addEventListener('message', async function (e) {
      if (!e.data || e.data.type !== 'zls:sso-token' || !e.data.sync_token) return;
      var ok = await redeemSyncTokenClient(e.data.sync_token, false);
      if (ok) {
        if (e.origin && /^https:/i.test(e.origin)) lsSet('zls_peer_origin', e.origin);
        revealSite('🔄 Đồng bộ 1 chạm thành công · Chào ' + extractGivenName(visitorName) + '!');
      }
    });

    // Tự động gắn #zls_sync vào link chuyển sang web kia
    document.addEventListener('click', function (e) {
      if (!_syncToken) return;
      var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      try {
        var u = new URL(a.href, location.href);
        var peer = getPeerOrigin();
        if (u.origin !== location.origin && (u.hostname.indexOf('key-decuong') >= 0 || u.hostname.indexOf('quiz') >= 0 || (peer && u.origin === peer))) {
          a.href = decorateUrl(a.href);
        }
      } catch (err) {}
    }, true);

    startGateStars();
  }

  /* ===================== BAN / STATUS / POLLING ===================== */
  function fmtVN(iso) { try { return new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }); } catch (e) { return String(iso); } }
  function fmtLeft(ms) {
    if (ms < 6e4) return Math.max(1, Math.ceil(ms / 1000)) + ' giây';
    var m = Math.max(1, Math.round(ms / 6e4)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), n = m % 60;
    return ((d ? d + ' ngày ' : '') + (h ? h + ' giờ ' : '') + (!d && n ? n + ' phút' : '')).trim() || '1 phút';
  }

  function renderBan() {
    banModal.querySelector('#zls5BR').textContent = S.reason || 'Bạn đã vi phạm quy định của trang.';
    banModal.querySelector('#zls5BU').textContent = S.until ? 'Hết hạn: ' + fmtVN(S.until) : 'Thời hạn: vĩnh viễn (đến khi Admin gỡ)';
    clearInterval(S.count);
    var c = banModal.querySelector('#zls5BC');
    function tick() {
      if (!S.until) { c.textContent = '⏳ Vĩnh viễn'; return; }
      var ms = new Date(S.until).getTime() - Date.now();
      if (ms <= 0) { c.textContent = '⏳ Đang kiểm tra gỡ chặn…'; pollStatus(true); return; }
      c.textContent = '⏳ Còn lại: ' + fmtLeft(ms);
    }
    tick();
    S.count = setInterval(tick, 1000);
  }

  function showBan() {
    if (gateEl) gateEl.classList.remove('show');
    stopGateStars();
    document.documentElement.classList.add('zls-lock', 'zls-ban');
    banModal.classList.add('show');
    renderBan();
    updateSyncPill();
    emit('zls:blocked');
  }

  function hideBan() {
    clearInterval(S.count);
    banModal.classList.remove('show');
    document.documentElement.classList.remove('zls-ban');
    if (needRename || !visitorName) openLinkStage();
    else lockScroll(false);
    updateSyncPill();
    emit('zls:unblocked');
  }

  function feedSideChannels(s) {
    if (s && s.ann && s.ann.length) {
      if (window.ZNotice) window.ZNotice.feed(s.ann);
      else window.addEventListener('load', function () { if (window.ZNotice) window.ZNotice.feed(s.ann); }, { once: true });
    }
    if (s && 'music' in s) {
      if (window.ZMusic && typeof window.ZMusic.push === 'function') window.ZMusic.push(s.music);
      else if (s.music) window.__zlsMusicPending = s.music;
    }
  }

  function startRename() {
    needRename = true;
    oldName = visitorName;
    saveIdentity(_vid, '');
    if (nameInp) nameInp.value = '';
    renderError('Admin (OP) yêu cầu thiết bị này xác thực lại họ tên thật + 11A1.');
    openLinkStage('Yêu cầu xác thực lại tên từ Admin (OP)');
  }

  function applyStatus(s) {
    if (!s) return;
    feedSideChannels(s);
    if (s.vid) adoptVid(s.vid);
    if (s.sync_token) saveIdentity(_vid, visitorName, s.sync_token);
    isBypassUser = !!s.bypass;

    // Tự khôi phục tên đã liên kết từ server nếu bộ nhớ trình duyệt bị xóa cục bộ
    if (s.linked && s.owner_name && !s.rename) {
      if (visitorName !== s.owner_name) {
        saveIdentity(_vid, s.owner_name, s.sync_token || '');
        emit('zls:name', { name: s.owner_name });
      }
    }

    if (s.blocked) {
      var was = S.blocked, changed = S.until !== (s.until || null) || S.reason !== (s.reason || '');
      S.blocked = true; S.until = s.until || null; S.reason = s.reason || '';
      if (!was) showBan(); else if (changed) renderBan();
    } else if (S.blocked) {
      S.blocked = false; S.until = null; S.reason = '';
      hideBan();
    }

    if (s.rename && !needRename && Date.now() - renameAckAt > 15000) {
      startRename();
    } else if (!s.rename && needRename && gateEl && gateEl.classList.contains('show') && visitorName) {
      needRename = false;
      revealSite();
    }
    updateSyncPill();
  }

  function pollStatus(force) {
    if (S.inflight) return Promise.resolve();
    if (!force && document.visibilityState !== 'visible' && !S.blocked) return Promise.resolve();
    S.inflight = true;
    return api('/api/status?vid=' + encodeURIComponent(getVid()) + '&fp=' + getFp() + '&hwfp=' + getHwFp(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (s) { S.backoff = 12000; lastStatusTime = Date.now(); applyStatus(s || {}); })
      .catch(function () { S.backoff = Math.min(S.backoff * 2, 30000); })
      .then(function () { S.inflight = false; schedulePoll(); });
  }

  function schedulePoll() {
    clearTimeout(S.timer);
    var d = S.blocked ? 5000 : Math.round(S.backoff * (0.85 + Math.random() * 0.3));
    S.timer = setTimeout(function () { pollStatus(false); }, d);
  }

  async function ensureFreshStatus() {
    if (Date.now() - lastStatusTime < 2500) return;
    await pollStatus(true);
  }

  ['visibilitychange', 'focus', 'pageshow', 'online'].forEach(function (ev) {
    window.addEventListener(ev, function () {
      if (booted && !(ev === 'visibilitychange' && document.visibilityState !== 'visible')) pollStatus(true);
    });
  });

  /* ===================== QUẢN TRỊ OP (THIẾT BỊ & MÃ LIÊN KẾT) ===================== */
  var opContainer = null, opGetPass = null, opFilter = '';

  function mountOpLinks(container, getPassFn) {
    if (!container) return;
    opContainer = container;
    opGetPass = getPassFn;
    container.innerHTML = '';
    var wrap = document.createElement('div');
    wrap.className = 'zop-wrap';

    var top = document.createElement('div');
    top.className = 'zop-top';
    var inp = document.createElement('input');
    inp.type = 'search';
    inp.placeholder = '🔍 Tìm học sinh (VD: Vinh, Bảo) hoặc mã máy…';
    var reloadBtn = document.createElement('button');
    reloadBtn.type = 'button';
    reloadBtn.className = 'zop-btn';
    reloadBtn.textContent = '↻ Làm mới';

    var listBox = document.createElement('div');
    listBox.id = 'zop-list';

    inp.addEventListener('input', function () {
      opFilter = inp.value.trim().toLowerCase();
      renderOpRows(listBox, wrap._items || []);
    });
    reloadBtn.addEventListener('click', function () { loadOpData(wrap, listBox); });

    top.appendChild(inp);
    top.appendChild(reloadBtn);
    wrap.appendChild(top);
    wrap.appendChild(listBox);
    container.appendChild(wrap);
    container._wrap = wrap;
    container._list = listBox;
  }

  async function opApi(method, qs, body) {
    var pw = opGetPass ? opGetPass() : '';
    var r = await api('/api/bans' + (qs || ''), {
      method: method,
      headers: { 'x-log-pass': pw, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store'
    });
    var j = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(j.message || j.error || ('HTTP ' + r.status));
    return j;
  }

  async function loadOpData(wrap, listBox) {
    if (!wrap || !listBox) return;
    listBox.textContent = '⏳ Đang tải danh sách liên kết thiết bị 11A1…';
    try {
      var data = await opApi('GET', '?op=links');
      wrap._items = data.items || [];
      renderOpRows(listBox, wrap._items);
    } catch (e) {
      listBox.textContent = '❌ Không tải được dữ liệu OP: ' + e.message;
    }
  }

  function detectOpDark(el) {
    try {
      for (var cur = el; cur && cur !== document.documentElement; cur = cur.parentElement) {
        var bg = getComputedStyle(cur).backgroundColor || '';
        var m = /rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+))?/.exec(bg);
        if (m && (m[4] === undefined || parseFloat(m[4]) > 0.45)) {
          return (0.299 * (+m[1]) + 0.587 * (+m[2]) + 0.114 * (+m[3])) < 145;
        }
      }
    } catch (e) {}
    return document.documentElement.getAttribute('data-theme') === 'dark';
  }

  function renderOpRows(listBox, items) {
    if (listBox && listBox.parentElement) {
      listBox.parentElement.setAttribute('data-zt', detectOpDark(listBox) ? 'dark' : 'light');
    }
    listBox.textContent = '';
    var q = opFilter;
    var filtered = items.filter(function (it) {
      if (!q) return true;
      if (it.label.toLowerCase().indexOf(q) >= 0 || it.person_id.indexOf(q) >= 0) return true;
      return (it.devices || []).some(function (d) { return d.vid.toLowerCase().indexOf(q) >= 0 || (d.last_ip || '').indexOf(q) >= 0; });
    });
    if (!filtered.length) {
      var emp = document.createElement('div');
      emp.style.padding = '20px'; emp.style.opacity = '0.7'; emp.style.textAlign = 'center';
      emp.textContent = 'Không có học sinh / thiết bị nào khớp bộ lọc.';
      listBox.appendChild(emp);
      return;
    }
    filtered.forEach(function (it) {
      var card = document.createElement('div');
      card.className = 'zop-card';

      var hd = document.createElement('div'); hd.className = 'zop-hd';
      var who = document.createElement('span'); who.className = 'zop-who'; who.textContent = '👤 ' + it.label;
      var badges = document.createElement('div'); badges.className = 'zop-badges';

      var bCnt = document.createElement('span');
      bCnt.className = 'zop-b' + (it.device_count >= it.max_devices ? ' full' : '');
      bCnt.textContent = '📱 ' + it.device_count + '/' + it.max_devices + ' máy';
      badges.appendChild(bCnt);

      if (it.locked) {
        var bLk = document.createElement('span');
        bLk.className = 'zop-b lock';
        bLk.textContent = '🔒 Khóa mã';
        badges.appendChild(bLk);
      }

      var bCode = document.createElement('code');
      bCode.className = 'zop-code';
      bCode.title = 'Bấm để copy mã xác nhận 6 số';
      bCode.textContent = '🔑 ' + it.code_fmt;
      bCode.addEventListener('click', function () {
        copyText(it.code);
        bCode.textContent = '✅ Đã chép ' + it.code_fmt;
        setTimeout(function () { bCode.textContent = '🔑 ' + it.code_fmt; }, 1600);
      });
      badges.appendChild(bCode);

      hd.appendChild(who); hd.appendChild(badges);
      card.appendChild(hd);

      var devs = document.createElement('div'); devs.className = 'zop-devs';
      (it.devices || []).forEach(function (d, idx) {
        var row = document.createElement('div'); row.className = 'zop-dev';
        var tag = document.createElement('span'); tag.textContent = '#' + (idx + 1);
        var cd = document.createElement('code'); cd.textContent = d.vid;
        var meta = document.createElement('span');
        meta.style.opacity = '0.75';
        meta.textContent = (d.last_ip ? 'IP ' + d.last_ip : '') + (d.last_at ? ' · ' + fmtVN(d.last_at) : '');

        var swapBtn = document.createElement('button');
        swapBtn.type = 'button'; swapBtn.className = 'zop-btn'; swapBtn.textContent = '🔄 Đổi máy';
        swapBtn.addEventListener('click', async function () {
          var nv = window.prompt('Dán MÃ THIẾT BỊ MỚI thay cho máy ' + d.vid.slice(0, 10) + '… của ' + it.label + ':');
          if (!nv) return;
          try {
            await opApi('POST', '', { action: 'op_add_device', person_id: it.person_id, vid: nv.trim(), replace_vid: d.vid });
            loadOpData(opContainer._wrap, opContainer._list);
          } catch (err) { window.alert('Lỗi: ' + err.message); }
        });

        var rmBtn = document.createElement('button');
        rmBtn.type = 'button'; rmBtn.className = 'zop-btn danger'; rmBtn.textContent = '🗑 Gỡ';
        rmBtn.addEventListener('click', async function () {
          if (!window.confirm('Gỡ thiết bị ' + d.vid + ' khỏi ' + it.label + '?')) return;
          try {
            await opApi('POST', '', { action: 'op_remove_device', vid: d.vid });
            loadOpData(opContainer._wrap, opContainer._list);
          } catch (err) { window.alert('Lỗi: ' + err.message); }
        });

        row.appendChild(tag); row.appendChild(cd); row.appendChild(meta); row.appendChild(swapBtn); row.appendChild(rmBtn);
        devs.appendChild(row);
      });
      card.appendChild(devs);

      var acts = document.createElement('div'); acts.className = 'zop-acts';
      var rotB = document.createElement('button');
      rotB.type = 'button'; rotB.className = 'zop-btn'; rotB.textContent = '🎲 Cấp mã 6 số mới';
      rotB.addEventListener('click', async function () {
        try {
          var res = await opApi('POST', '', { action: 'op_rotate_code', person_id: it.person_id });
          copyText(res.code);
          window.alert('Đã cấp mã mới cho ' + it.label + ': ' + res.code_fmt + ' (đã tự copy vào clipboard!)');
          loadOpData(opContainer._wrap, opContainer._list);
        } catch (err) { window.alert('Lỗi: ' + err.message); }
      });

      var addB = document.createElement('button');
      addB.type = 'button'; addB.className = 'zop-btn'; addB.textContent = '➕ Gắn mã máy';
      addB.addEventListener('click', async function () {
        var nv = window.prompt('Dán MÃ THIẾT BỊ cần gắn cho ' + it.label + ' (tối đa ' + it.max_devices + ' máy):');
        if (!nv) return;
        try {
          await opApi('POST', '', { action: 'op_add_device', person_id: it.person_id, vid: nv.trim() });
          loadOpData(opContainer._wrap, opContainer._list);
        } catch (err) { window.alert('Lỗi: ' + err.message); }
      });

      var lkB = document.createElement('button');
      lkB.type = 'button'; lkB.className = 'zop-btn';
      lkB.textContent = it.locked ? '🔓 Mở tự liên kết' : '🔒 Khóa chỉ OP';
      lkB.addEventListener('click', async function () {
        try {
          await opApi('POST', '', { action: 'op_set_lock', person_id: it.person_id, locked: !it.locked });
          loadOpData(opContainer._wrap, opContainer._list);
        } catch (err) { window.alert('Lỗi: ' + err.message); }
      });

      acts.appendChild(rotB); acts.appendChild(addB); acts.appendChild(lkB);
      if (it.device_count > 0) {
        var rstB = document.createElement('button');
        rstB.type = 'button'; rstB.className = 'zop-btn danger'; rstB.textContent = '🧹 Reset hết máy';
        rstB.addEventListener('click', async function () {
          if (!window.confirm('Gỡ TOÀN BỘ ' + it.device_count + ' thiết bị cũ của ' + it.label + ' và cấp mã 6 số mới?')) return;
          try {
            var res = await opApi('POST', '', { action: 'op_reset_person', person_id: it.person_id });
            copyText(res.code);
            window.alert('Đã gỡ ' + res.removed + ' máy của ' + it.label + ' · Mã mới: ' + res.code_fmt + ' (đã tự copy!)');
            loadOpData(opContainer._wrap, opContainer._list);
          } catch (err) { window.alert('Lỗi: ' + err.message); }
        });
        acts.appendChild(rstB);
      }
      card.appendChild(acts);
      listBox.appendChild(card);
    });
  }

  function openOpLinks() {
    if (opContainer && opContainer._wrap && opContainer._list) {
      loadOpData(opContainer._wrap, opContainer._list);
    }
  }

  // Tự động thêm tab "🔗 Thiết bị (OP)" vào #logModal trên cả 2 web nếu có sẵn #logModal
  function autoAttachOpTab() {
    var modal = document.getElementById('logModal');
    if (!modal) return;
    var passInp = document.getElementById('logPass');
    var getPw = function () {
      if (passInp && passInp.value) return passInp.value;
      try { return sessionStorage.getItem('zls_adm') || ''; } catch (e) { return ''; }
    };

    // Cấu trúc quizgame (.log-tabs)
    var qTabs = modal.querySelector('.log-tabs');
    var logView = document.getElementById('logView');
    if (qTabs && logView && !document.getElementById('tabOpLinks')) {
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'log-tab'; btn.id = 'tabOpLinks'; btn.dataset.tab = 'oplinks';
      btn.textContent = '🔗 Thiết bị (OP)';
      var pane = document.createElement('div');
      pane.id = 'paneOpLinks'; pane.hidden = true;
      logView.appendChild(pane);
      qTabs.appendChild(btn);

      btn.addEventListener('click', function () {
        qTabs.querySelectorAll('.log-tab').forEach(function (t) { t.classList.toggle('active', t === btn); });
        ['paneAccess', 'paneFiles', 'paneAnn', 'paneDuel', 'paneOpLinks'].forEach(function (id) {
          var p = document.getElementById(id);
          if (p) p.hidden = (id !== 'paneOpLinks');
        });
        if (!pane._mounted) { pane._mounted = true; mountOpLinks(pane, getPw); }
        openOpLinks();
      });
      qTabs.addEventListener('click', function (e) {
        var t = e.target && e.target.closest ? e.target.closest('.log-tab') : null;
        if (t && t !== btn) {
          pane.hidden = true;
          btn.classList.remove('active');
          btn.setAttribute('aria-selected', 'false');
        }
      });
      return;
    }

    // Cấu trúc gitdc (.ltabs)
    var gTabs = modal.querySelector('.ltabs');
    if (gTabs && logView && !modal.querySelector('[data-lt="oplinks"]')) {
      var gBtn = document.createElement('button');
      gBtn.type = 'button'; gBtn.className = 'ltab'; gBtn.dataset.lt = 'oplinks';
      gBtn.textContent = '🔗 Thiết bị (OP)';
      var gPane = document.createElement('div');
      gPane.id = 'opLinksPane'; gPane.hidden = true;
      logView.appendChild(gPane);
      gTabs.appendChild(gBtn);

      gBtn.addEventListener('click', function () {
        gTabs.querySelectorAll('.ltab').forEach(function (t) { t.classList.toggle('on', t === gBtn); });
        ['logPane', 'annPane', 'opLinksPane'].forEach(function (id) {
          var p = document.getElementById(id);
          if (p) p.hidden = (id !== 'opLinksPane');
        });
        if (!gPane._mounted) { gPane._mounted = true; mountOpLinks(gPane, getPw); }
        openOpLinks();
      });
      gTabs.addEventListener('click', function (e) {
        var t = e.target && e.target.closest ? e.target.closest('.ltab') : null;
        if (t && t !== gBtn) gPane.hidden = true;
      });
    }
  }

  /* ===================== KHỞI ĐỘNG CHÍNH ===================== */
  async function boot() {
    hideLegacyNameModal();
    buildUI();
    autoAttachOpTab();
    lockScroll(true);

    setBootProgress(24, 'Khôi phục định danh phần cứng…');
    try { await restoreIdentity(); } catch (e) {}

    // Kiểm tra chế độ SSO popup (đồng bộ 1 chạm cho web kia)
    var sp = new URLSearchParams(location.search);
    var isSsoPopup = sp.get('zls_sso') === '1' && !!window.opener;
    var hashSyncTok = extractHashSyncToken();

    setBootProgress(52, hashSyncTok ? 'Đang đồng bộ phiên liên web…' : 'Kết nối máy chủ xác thực 11A1…');

    var s = null;
    try {
      var r = await api('/api/status?vid=' + encodeURIComponent(getVid()) + '&fp=' + getFp() + '&hwfp=' + getHwFp(), { cache: 'no-store' });
      s = r.ok ? await r.json() : null;
    } catch (e) { s = null; }

    if (s) {
      lastStatusTime = Date.now();
      if (s.vid) adoptVid(s.vid);
      if (s.sync_token) saveIdentity(_vid, visitorName, s.sync_token);
      isBypassUser = !!s.bypass;
      feedSideChannels(s);
    }

    if (s && s.blocked) {
      S.blocked = true; S.until = s.until || null; S.reason = s.reason || '';
      showBan();
      booted = true;
      schedulePoll();
      return;
    }

    // Nếu mở từ link chuyển trang có #zls_sync=... và chưa liên kết trên trang này → tự động đồng bộ luôn!
    if (hashSyncTok && !(s && s.linked)) {
      var syncedOk = await redeemSyncTokenClient(hashSyncTok, true);
      if (syncedOk) {
        revealSite('🔄 Đã đồng bộ tự động · Chào ' + extractGivenName(visitorName) + '!');
        booted = true;
        schedulePoll();
        return;
      }
    }

    // Xử lý cửa sổ SSO popup cho web kia
    if (isSsoPopup) {
      var targetOrigin = sp.get('origin') || '';
      var pSso = document.getElementById('zls5-p-sso');
      if (s && s.linked && s.sync_token && /^https?:\/\//i.test(targetOrigin)) {
        gateEl.dataset.stage = 'sso';
        pSso.textContent = '';
        var h2 = document.createElement('h2'); h2.className = 'zls5-title'; h2.textContent = '🔄 Đồng bộ sang trang kia?';
        var pp = document.createElement('p'); pp.className = 'zls5-sub';
        pp.textContent = 'Gửi phiên đăng nhập "' + (s.owner_name || visitorName) + '" sang ' + targetOrigin + '?';
        var bYes = document.createElement('button'); bYes.type = 'button'; bYes.className = 'zls5-btn'; bYes.textContent = '✅ Đồng ý đồng bộ ngay';
        bYes.addEventListener('click', function () {
          try { window.opener.postMessage({ type: 'zls:sso-token', sync_token: s.sync_token }, targetOrigin); } catch (e) {}
          window.close();
        });
        pSso.appendChild(h2); pSso.appendChild(pp); pSso.appendChild(bYes);
        return;
      }
    }

    if (s && s.rename) {
      startRename();
    } else if (s && s.linked && s.owner_name) {
      // ĐÃ LIÊN KẾT TRÊN SERVER → khôi phục tên (kể cả khi localStorage bị xóa!) và CHỈ chạy Load Web!
      saveIdentity(s.vid || getVid(), s.owner_name, s.sync_token || '');
      setBootProgress(88, 'Xác thực hoàn tất · Đang tải tài nguyên…');
      lastSub = SUBJECT; lastAt = Date.now();
      logVisit(SUBJECT);
      emit('zls:name', { name: visitorName });
      revealSite();
    } else if (!s && visitorName) {
      // Máy chủ tạm thời chập chờn khi đổi mạng nhưng máy đã có tên lưu cục bộ → cho vào thẳng, không bắt nhập lại!
      setBootProgress(90, 'Chế độ ngoại tuyến tạm thời…');
      revealSite();
    } else if (s && !s.linked && visitorName) {
      // Có tên cũ ở localStorage mà chưa ghim hoặc cần kiểm tra thụ động
      lastSub = SUBJECT; lastAt = Date.now();
      setBootProgress(86, 'Đồng bộ hồ sơ thiết bị…');
      logVisit(SUBJECT);
      emit('zls:name', { name: visitorName });
      revealSite();
    } else {
      setBootProgress(75, 'Thiết bị mới — Mở cổng liên kết lần đầu…');
      openLinkStage();
    }

    booted = true;
    if (queued) { var q = queued; queued = null; window.ZLS.log(q); }
    schedulePoll();
  }

  window.ZLS = {
    log: function (subject) {
      subject = String(subject || SUBJECT).slice(0, 80);
      if (!booted) { queued = subject; return; }
      if (S.blocked || needRename || !visitorName) return;
      var now = Date.now();
      if (subject === lastSub && now - lastAt < 30000) return;
      lastSub = subject; lastAt = now;
      logVisit(subject);
    },
    isBlocked: function () { return S.blocked; },
    name: function () { return visitorName; },
    givenName: function () { return extractGivenName(visitorName); },
    vid: getVid,
    fp: getFp,
    hwfp: getHwFp,
    syncToken: function () { return _syncToken; },
    decorateUrl: decorateUrl,
    ensureFresh: ensureFreshStatus,
    mountOpLinks: mountOpLinks,
    openOpLinks: openOpLinks
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
