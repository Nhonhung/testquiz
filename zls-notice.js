/* zls-notice.js — Thông báo của admin: HIỂN THỊ cho mọi người + tab QUẢN LÝ trong Nhật ký (OP).
 *
 *  Người dùng:  trang gọi ZNotice.feed(s.ann) mỗi khi /api/status trả về → không tốn thêm request nào.
 *               Thẻ thông báo nổi TRÊN CẢ khung nhập tên / màn ban (z-index cao nhất), không chặn thao tác bên dưới.
 *  Admin (OP):  ZNotice.mountAdmin(container, () => matKhauLog) rồi gọi ZNotice.adminOpen() mỗi khi mở tab.
 *  Hiệu ứng chỉ dùng transform + opacity (chạy trên GPU, không gây reflow) · tự tắt bớt khi máy yếu / bật "giảm chuyển động".
 */
(function () {
  'use strict';
  if (window.ZNotice) return;
  var root = document.documentElement;
  var reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function lite() { return !!(window.ZPerf && window.ZPerf.lite) || reduce; }

  /* ───────────────────────── kiểu màu có sẵn ───────────────────────── */
  var STYLES = {
    info:    { n: 'Thông tin', a: '#7c6bff', b: '#22d3ee', ic: '📣' },
    success: { n: 'Tin vui',   a: '#10b981', b: '#a3e635', ic: '🎉' },
    warn:    { n: 'Lưu ý',     a: '#f59e0b', b: '#fb923c', ic: '⚠️' },
    danger:  { n: 'Khẩn',      a: '#ef4444', b: '#f43f5e', ic: '🚨' },
    party:   { n: 'Sự kiện',   a: '#ec4899', b: '#a855f7', ic: '🎊' },
    dark:    { n: 'Trầm',      a: '#64748b', b: '#94a3b8', ic: '📌' }
  };
  var ANIMS = { pop: 'Nảy lên', slide: 'Trượt vào', drop: 'Rơi xuống', zoom: 'Phóng to', fade: 'Mờ dần' };
  var POS = { top: 'Trên', center: 'Giữa', bottom: 'Dưới' };

  /* ───────────────────────── CSS ───────────────────────── */
  var CSS = [
    '#zn-root{position:fixed;inset:0;z-index:2147483600;pointer-events:none;display:flex;flex-direction:column;align-items:center;padding:calc(env(safe-area-inset-top,0px) + 14px) 12px calc(env(safe-area-inset-bottom,0px) + 14px);box-sizing:border-box;overflow:hidden}',
    '#zn-root[data-pos=top]{justify-content:flex-start}#zn-root[data-pos=center]{justify-content:center}#zn-root[data-pos=bottom]{justify-content:flex-end}',
    '.zn-card{--dy:-1;position:relative;pointer-events:auto;cursor:pointer;width:min(94vw,440px);box-sizing:border-box;padding:14px 40px 16px 14px;border-radius:20px;color:#f4f5ff;',
    'background:linear-gradient(155deg,rgba(26,28,62,.97),rgba(13,14,34,.97));border:1px solid color-mix(in srgb,var(--a) 55%,transparent);',
    'box-shadow:0 18px 50px -12px rgba(0,0,0,.65),0 0 0 1px rgba(255,255,255,.04) inset,0 0 38px -8px color-mix(in srgb,var(--a) 70%,transparent);',
    'display:flex;gap:12px;align-items:flex-start;overflow:hidden;opacity:0;font-family:inherit;-webkit-tap-highlight-color:transparent;contain:layout paint}',
    '#zn-root[data-pos=bottom] .zn-card{--dy:1}',
    '.zn-card::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:linear-gradient(180deg,var(--a),var(--b))}',
    '.zn-ic{flex:none;width:46px;height:46px;border-radius:15px;display:grid;place-items:center;font-size:25px;line-height:1;background:linear-gradient(145deg,var(--a),var(--b));box-shadow:0 6px 16px -4px color-mix(in srgb,var(--a) 80%,transparent)}',
    '.zn-ic>span{display:inline-block;animation:znBob 1.6s ease-in-out .5s infinite}',
    '.zn-tx{min-width:0;flex:1}',
    '.zn-t{font-weight:800;font-size:15.5px;line-height:1.3;margin:1px 0 3px;word-break:break-word;background:linear-gradient(90deg,#fff,color-mix(in srgb,var(--b) 55%,#fff));-webkit-background-clip:text;background-clip:text;color:transparent}',
    '.zn-b{font-size:13.8px;line-height:1.5;color:#d3d6f3;white-space:pre-wrap;word-break:break-word}',
    '.zn-x{position:absolute;top:8px;right:8px;width:26px;height:26px;border:0;border-radius:50%;background:rgba(255,255,255,.1);color:#cfd2f0;font-size:14px;line-height:1;cursor:pointer;display:grid;place-items:center;padding:0;font-family:inherit}',
    '.zn-x:hover{background:rgba(255,255,255,.2)}',
    '.zn-bar{position:absolute;left:0;right:0;bottom:0;height:3px;background:rgba(255,255,255,.08)}',
    '.zn-bar i{display:block;height:100%;width:100%;transform-origin:left center;background:linear-gradient(90deg,var(--a),var(--b));animation:znBar var(--dur) linear forwards}',
    '.zn-card.pause .zn-bar i,.zn-card.pause .zn-ic>span{animation-play-state:paused}',
    '.zn-card::after{content:"";position:absolute;top:0;bottom:0;left:-60%;width:40%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.16),transparent);transform:skewX(-18deg) translateX(0);animation:znShine 1.1s ease-out .45s 1 both;pointer-events:none}',
    /* vào */
    '.zn-in-pop{animation:znPop .62s cubic-bezier(.34,1.56,.64,1) both}',
    '.zn-in-slide{animation:znSlide .5s cubic-bezier(.16,1,.3,1) both}',
    '.zn-in-drop{animation:znDrop .85s cubic-bezier(.33,0,.3,1) both}',
    '.zn-in-zoom{animation:znZoom .5s cubic-bezier(.16,1,.3,1) both}',
    '.zn-in-fade{animation:znFade .5s ease-out both}',
    /* ra */
    '.zn-out-pop{animation:znOutPop .42s cubic-bezier(.5,0,.75,0) forwards}',
    '.zn-out-slide{animation:znOutSlide .45s cubic-bezier(.5,0,.75,0) forwards}',
    '.zn-out-drop{animation:znOutDrop .45s cubic-bezier(.5,0,.75,0) forwards}',
    '.zn-out-zoom{animation:znOutZoom .4s ease-in forwards}',
    '.zn-out-fade{animation:znFade .4s ease-in reverse forwards}',
    '@keyframes znPop{0%{opacity:0;transform:translateY(calc(var(--dy)*26px)) scale(.7)}60%{opacity:1;transform:translateY(calc(var(--dy)*-4px)) scale(1.05)}100%{opacity:1;transform:none}}',
    '@keyframes znSlide{0%{opacity:0;transform:translateY(calc(var(--dy)*-130%))}100%{opacity:1;transform:none}}',
    '@keyframes znDrop{0%{opacity:0;transform:translateY(calc(var(--dy)*-160px))}18%{opacity:1}55%{transform:none}70%{transform:translateY(calc(var(--dy)*-16px))}84%{transform:none}92%{transform:translateY(calc(var(--dy)*-5px))}100%{opacity:1;transform:none}}',
    '@keyframes znZoom{0%{opacity:0;transform:scale(1.4)}100%{opacity:1;transform:none}}',
    '@keyframes znFade{0%{opacity:0;transform:translateY(calc(var(--dy)*-8px))}100%{opacity:1;transform:none}}',
    '@keyframes znOutPop{0%{opacity:1;transform:none}100%{opacity:0;transform:translateY(calc(var(--dy)*-18px)) scale(.86)}}',
    '@keyframes znOutSlide{0%{opacity:1;transform:none}100%{opacity:0;transform:translateX(70%)}}',
    '@keyframes znOutDrop{0%{opacity:1;transform:none}100%{opacity:0;transform:translateY(calc(var(--dy)*-120px))}}',
    '@keyframes znOutZoom{0%{opacity:1;transform:none}100%{opacity:0;transform:scale(.6)}}',
    '@keyframes znBar{from{transform:scaleX(1)}to{transform:scaleX(0)}}',
    '@keyframes znShine{from{transform:skewX(-18deg) translateX(0)}to{transform:skewX(-18deg) translateX(520%)}}',
    '@keyframes znBob{0%,100%{transform:translateY(0) rotate(0)}30%{transform:translateY(-3px) rotate(-8deg)}60%{transform:translateY(0) rotate(7deg)}}',
    '@keyframes znConf{0%{opacity:1;transform:translate(0,0) rotate(0) scale(1)}100%{opacity:0;transform:translate(var(--cx),var(--cy)) rotate(var(--cr)) scale(.6)}}',
    '.zn-conf{position:absolute;left:36px;top:36px;font-size:15px;pointer-events:none;animation:znConf 1.15s ease-out forwards;will-change:transform,opacity}',
    '@media(prefers-reduced-motion:reduce){.zn-card,.zn-card *{animation-duration:.01s!important;animation-delay:0s!important}.zn-bar i{animation-duration:var(--dur)!important}}',
    'html.zls-lite .zn-card::after,html.zls-lite .zn-ic>span{animation:none}',

    /* ───── khung quản lý (admin) — dùng màu kế thừa nên hợp cả sáng/tối của 2 web ───── */
    '.zn-ad{font-size:14px;line-height:1.45}',
    '.zn-ad h4{margin:14px 0 8px;font-size:13px;letter-spacing:.3px;opacity:.75;text-transform:uppercase}',
    '.zn-ad label{display:block;font-weight:700;font-size:12.5px;margin:10px 0 4px;opacity:.85}',
    '.zn-ad input[type=text],.zn-ad input[type=number],.zn-ad textarea,.zn-ad select{width:100%;box-sizing:border-box;padding:9px 11px;border-radius:11px;border:1px solid rgba(127,127,127,.4);background:rgba(127,127,127,.12);color:inherit;font:inherit;outline:none}',
    '.zn-ad textarea{resize:vertical;min-height:70px}',
    '.zn-ad input:focus,.zn-ad textarea:focus,.zn-ad select:focus{border-color:#8b7dff;box-shadow:0 0 0 3px rgba(139,125,255,.25)}',
    '.zn-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}',
    '.zn-row>*{flex:1;min-width:120px}.zn-row>.zn-fit{flex:none;min-width:0}',
    '.zn-chips{display:flex;gap:6px;flex-wrap:wrap}',
    '.zn-chip{display:inline-flex;align-items:center;gap:6px;padding:7px 11px;border-radius:999px;border:1px solid rgba(127,127,127,.4);background:rgba(127,127,127,.1);color:inherit;font:inherit;font-size:13px;font-weight:700;cursor:pointer}',
    '.zn-chip.on{background:linear-gradient(135deg,var(--a,#7c6bff),var(--b,#22d3ee));border-color:transparent;color:#fff}',
    '.zn-chip i{width:10px;height:10px;border-radius:50%;background:linear-gradient(135deg,var(--a),var(--b))}',
    '.zn-chip.on i{background:#fff}',
    '.zn-emo{width:54px!important;text-align:center;font-size:20px!important;flex:none!important;min-width:0!important}',
    '.zn-btn{padding:10px 14px;border-radius:12px;border:1px solid rgba(127,127,127,.4);background:rgba(127,127,127,.14);color:inherit;font:inherit;font-weight:800;cursor:pointer}',
    '.zn-btn:active{transform:scale(.97)}',
    '.zn-btn.pri{background:linear-gradient(135deg,#7c3aed,#06b6d4);border-color:transparent;color:#fff}',
    '.zn-btn.sm{padding:6px 10px;font-size:12.5px;border-radius:10px}',
    '.zn-btn[disabled]{opacity:.5;pointer-events:none}',
    '.zn-msg{min-height:1.3em;margin:8px 0 0;font-size:13px;font-weight:700}',
    '.zn-msg.ok{color:#34d399}.zn-msg.er{color:#f87171}',
    '.zn-hist{display:flex;flex-direction:column;gap:8px;margin-top:6px}',
    '.zn-h{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:14px;border:1px solid rgba(127,127,127,.3);background:rgba(127,127,127,.08)}',
    '.zn-h .e{font-size:22px;line-height:1.2}',
    '.zn-h .m{flex:1;min-width:0}.zn-h .m b{display:block;word-break:break-word}.zn-h .m span{display:block;opacity:.75;font-size:12.5px;word-break:break-word}',
    '.zn-h .m small{display:block;opacity:.6;font-size:11.5px;margin-top:3px}',
    '.zn-h .bt{display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end;max-width:210px}',
    '.zn-badge{display:inline-block;margin-left:6px;padding:1px 8px;border-radius:999px;font-size:11px;font-weight:800;background:rgba(127,127,127,.25)}',
    '.zn-badge.live{background:#10b98133;color:#34d399}.zn-badge.off{background:#ef444422;color:#f87171}',
    '.zn-sw{display:flex;gap:8px;align-items:center;font-weight:700}.zn-sw input{width:auto!important}'
  ].join('');
  var styleEl = document.createElement('style'); styleEl.id = 'zn-css'; styleEl.textContent = CSS;
  (document.head || root).appendChild(styleEl);

  /* ───────────────────────── tiện ích ───────────────────────── */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function ssGet(k) { try { return sessionStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  function jget(raw, d) { try { var j = JSON.parse(raw); return j && typeof j === 'object' ? j : d; } catch (e) { return d; } }
  function colorOf(a) {
    var s = STYLES[a.style] || STYLES.info;
    if (/^#[0-9a-fA-F]{6}$/.test(a.color || '')) return { a: a.color, b: a.color };
    return { a: s.a, b: s.b };
  }

  /* ───────────────────────── âm báo (nhẹ, tạo khi cần) ───────────────────────── */
  var _ac = null;
  function chime(style) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      if (!_ac) _ac = new AC();
      if (_ac.state === 'suspended') { _ac.resume(); }
      if (_ac.state !== 'running') return;   // chưa có thao tác chạm nào → trình duyệt không cho phát, bỏ qua im lặng
      var t = _ac.currentTime, seq = style === 'danger' ? [660, 520, 660] : style === 'success' || style === 'party' ? [523, 659, 784, 1047] : [784, 1047];
      seq.forEach(function (f, i) {
        var o = _ac.createOscillator(), g = _ac.createGain(), s = t + i * .11;
        o.type = 'sine'; o.frequency.setValueAtTime(f, s);
        g.gain.setValueAtTime(.0001, s); g.gain.exponentialRampToValueAtTime(.085, s + .02); g.gain.exponentialRampToValueAtTime(.0001, s + .5);
        o.connect(g); g.connect(_ac.destination); o.start(s); o.stop(s + .55);
      });
    } catch (e) {}
  }

  /* ───────────────────────── hiển thị ───────────────────────── */
  var rootEl = null, current = null, queue = [], gapT = 0;
  function ensureRoot(pos) {
    if (!rootEl) { rootEl = document.createElement('div'); rootEl.id = 'zn-root'; rootEl.setAttribute('aria-live', 'polite'); rootEl.setAttribute('role', 'status'); root.appendChild(rootEl); }   // gắn vào <html> để lớp phủ ban (ẩn mọi con của <body>) không che mất
    rootEl.setAttribute('data-pos', pos || 'top');
    return rootEl;
  }
  function confetti(card) {
    if (lite()) return;
    var em = ['🎉', '✨', '🎊', '💜', '⭐'], n = 9;
    for (var i = 0; i < n; i++) {
      var s = document.createElement('span'); s.className = 'zn-conf'; s.textContent = em[i % em.length];
      var ang = (Math.PI * 2 * i) / n, r = 70 + Math.random() * 60;
      s.style.cssText = '--cx:' + Math.round(Math.cos(ang) * r) + 'px;--cy:' + Math.round(Math.sin(ang) * r - 20) + 'px;--cr:' + Math.round((Math.random() - .5) * 360) + 'deg;animation-delay:' + (i * 25) + 'ms';
      card.appendChild(s);
      setTimeout((function (x) { return function () { x.remove(); }; })(s), 1500);
    }
  }
  function next() {
    if (current || !queue.length) return;
    var a = queue.shift();
    if (a.preview !== true) {   // đánh dấu đã xem
      var k = a.repeat_mode === 'session' ? 'zn_sess' : 'zn_seen', store = jget(k === 'zn_sess' ? ssGet(k) : lsGet(k), {});
      store[a.id] = Date.now();
      var ids = Object.keys(store); if (ids.length > 60) ids.sort(function (x, y) { return store[x] - store[y]; }).slice(0, ids.length - 60).forEach(function (i) { delete store[i]; });
      (k === 'zn_sess' ? ssSet : lsSet)(k, JSON.stringify(store));
    }
    render(a);
  }
  function render(a) {
    var host = ensureRoot(a.pos), c = colorOf(a), st = STYLES[a.style] || STYLES.info;
    var dur = a.duration_ms === 0 ? 0 : Math.max(1000, Math.min(120000, +a.duration_ms || 5000));
    var anim = ANIMS[a.anim] ? a.anim : 'pop', L = lite();
    if (L && (anim === 'drop' || anim === 'pop')) anim = 'fade';   // máy yếu / giảm chuyển động: dùng hiệu ứng nhẹ nhất
    var el = document.createElement('div');
    el.className = 'zn-card zn-in-' + anim; el.style.setProperty('--a', c.a); el.style.setProperty('--b', c.b); el.style.setProperty('--dur', (dur / 1000) + 's');
    el.innerHTML = '<div class="zn-ic"><span>' + esc(a.icon || st.ic) + '</span></div><div class="zn-tx">' +
      (a.title ? '<div class="zn-t">' + esc(a.title) + '</div>' : '') + (a.body ? '<div class="zn-b">' + esc(a.body) + '</div>' : '') +
      '</div><button class="zn-x" type="button" aria-label="Đóng">✕</button>' + (dur ? '<div class="zn-bar"><i></i></div>' : '');
    host.appendChild(el);
    var closed = false, remain = dur, startAt = Date.now(), timer = 0;
    function close() {
      if (closed) return; closed = true; clearTimeout(timer);
      el.classList.remove('zn-in-' + anim); el.classList.add('zn-out-' + (L && (anim === 'drop' || anim === 'pop') ? 'fade' : anim));
      var done = function () { el.remove(); if (current === handle) current = null; clearTimeout(gapT); gapT = setTimeout(next, 280); };
      el.addEventListener('animationend', done, { once: true }); setTimeout(done, 700);
    }
    var handle = { close: close, id: a.id }; current = handle;
    if (dur) { timer = setTimeout(close, remain); }
    // rê chuột vào thì giữ nguyên (đọc cho kỹ), rời ra thì chạy tiếp
    el.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'mouse' || !dur || closed) return; clearTimeout(timer); remain -= Date.now() - startAt; el.classList.add('pause'); });
    el.addEventListener('pointerleave', function (e) { if (e.pointerType !== 'mouse' || !dur || closed) return; startAt = Date.now(); el.classList.remove('pause'); timer = setTimeout(close, Math.max(600, remain)); });
    el.addEventListener('click', close);
    if (a.sound !== false) chime(a.style);
    if (a.style === 'party' || a.style === 'success') setTimeout(function () { if (!closed) confetti(el); }, 250);
  }

  var Z = window.ZNotice = {
    STYLES: STYLES, ANIMS: ANIMS, POS: POS,
    /* người dùng: nhận danh sách từ /api/status */
    feed: function (list) {
      if (!Array.isArray(list) || !list.length) return;
      var seen = jget(lsGet('zn_seen'), {}), sess = jget(ssGet('zn_sess'), {}), now = Date.now();
      var fresh = list.filter(function (a) {
        if (!a || !a.id) return false;
        if (a.expires_at && new Date(a.expires_at).getTime() <= now) return false;
        if ((current && current.id === a.id) || queue.some(function (q) { return q.id === a.id; })) return false;
        return a.repeat_mode === 'session' ? !sess[a.id] : !seen[a.id];
      }).sort(function (x, y) { return x.id - y.id; }).slice(-3);   // tối đa 3 cái cùng lúc, cũ trước mới sau
      if (!fresh.length) return;
      queue.push.apply(queue, fresh); next();
    },
    /* xem thử (không đánh dấu đã xem) */
    show: function (a) { a = Object.assign({ id: 'preview', preview: true }, a); if (current) { current.close(); } queue.unshift(a); setTimeout(next, current ? 480 : 0); },
    clear: function () { queue = []; if (current) current.close(); }
  };

  /* ───────────────────────── QUẢN LÝ (admin / OP) ───────────────────────── */
  var AD = { el: null, pass: function () { return ''; }, form: null, hist: [] };
  var DEF = { title: '', body: '', icon: '📣', style: 'info', color: '', useColor: false, anim: 'pop', pos: 'top', sec: 5, forever: false, sound: true, repeat_mode: 'once', exp: '60' };
  var EXP = [['5', '5 phút'], ['30', '30 phút'], ['60', '1 giờ'], ['360', '6 giờ'], ['1440', '1 ngày'], ['10080', '7 ngày'], ['0', 'Không hết hạn']];
  var EMO = ['📣', '🎉', '⚠️', '🚨', '📚', '🏆', '🎁', '💜', '🔧', '🐱', '⏰', '✅'];

  function api(method, qs, body) {
    return fetch('/api/announce' + (qs || ''), {
      method: method, headers: { 'x-log-pass': AD.pass(), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store'
    }).then(function (r) {
      if (r.status === 204) return null;
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || ('http ' + r.status)); e.tableMissing = j.table_missing; throw e; } return j; });
    });
  }
  function formData() {
    var f = AD.form;
    return {
      title: f.title.value.trim(), body: f.body.value.trim(), icon: (f.icon.value || '').trim() || '📣',
      style: AD.style, color: f.useColor.checked ? f.color.value : '', anim: f.anim.value, pos: AD.pos,
      duration_ms: f.forever.checked ? 0 : Math.round(Math.max(1, Math.min(120, parseFloat(f.sec.value) || 5)) * 1000),
      sound: f.sound.checked, repeat_mode: f.rep.value, expires_in_min: +f.exp.value || 0
    };
  }
  function saveForm() { try { var d = formData(); lsSet('zn_form', JSON.stringify({ icon: d.icon, style: d.style, color: d.color, anim: d.anim, pos: d.pos, sec: d.duration_ms ? d.duration_ms / 1000 : 5, forever: !d.duration_ms, sound: d.sound, repeat_mode: d.repeat_mode, exp: String(d.expires_in_min) })); } catch (e) {} }
  function fill(d) {
    var f = AD.form;
    f.title.value = d.title || ''; f.body.value = d.body || ''; f.icon.value = d.icon || '📣';
    AD.style = STYLES[d.style] ? d.style : 'info'; AD.pos = POS[d.pos] ? d.pos : 'top';
    f.useColor.checked = !!(d.color); if (d.color) f.color.value = d.color;
    f.anim.value = ANIMS[d.anim] ? d.anim : 'pop';
    var ms = d.duration_ms === 0 ? 0 : (d.duration_ms || (d.sec ? d.sec * 1000 : 5000));
    f.forever.checked = ms === 0 || !!d.forever; f.sec.value = ms ? Math.round(ms / 100) / 10 : (d.sec || 5); f.sec.disabled = f.forever.checked;
    f.sound.checked = d.sound !== false; f.rep.value = d.repeat_mode === 'session' ? 'session' : 'once';
    f.exp.value = d.exp != null ? String(d.exp) : f.exp.value;
    paintChips();
  }
  function paintChips() {
    [].forEach.call(AD.el.querySelectorAll('[data-st]'), function (b) { b.classList.toggle('on', b.getAttribute('data-st') === AD.style); });
    [].forEach.call(AD.el.querySelectorAll('[data-ps]'), function (b) { b.classList.toggle('on', b.getAttribute('data-ps') === AD.pos); });
  }
  function msg(t, ok) { var m = AD.el.querySelector('.zn-msg'); m.textContent = t || ''; m.className = 'zn-msg' + (t ? (ok ? ' ok' : ' er') : ''); }
  function fmtT(iso) { try { return new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }); } catch (e) { return iso || ''; } }

  function drawHist() {
    var box = AD.el.querySelector('.zn-hist'), now = Date.now();
    if (!AD.hist.length) { box.innerHTML = '<div style="opacity:.6;padding:8px 2px">Chưa có thông báo nào.</div>'; return; }
    box.innerHTML = AD.hist.map(function (a) {
      var exp = a.expires_at ? new Date(a.expires_at).getTime() : 0, live = a.active !== false && (!exp || exp > now);
      var badge = a.active === false ? '<span class="zn-badge off">Đã dừng</span>' : (live ? '<span class="zn-badge live">Đang hiệu lực</span>' : '<span class="zn-badge">Hết hạn</span>');
      var d = a.duration_ms === 0 ? 'không tự tắt' : (a.duration_ms / 1000) + 's';
      return '<div class="zn-h" data-id="' + a.id + '"><div class="e">' + esc(a.icon || '📣') + '</div><div class="m"><b>' + esc(a.title || '(không tiêu đề)') + badge + '</b>' +
        (a.body ? '<span>' + esc(a.body.length > 140 ? a.body.slice(0, 140) + '…' : a.body) + '</span>' : '') +
        '<small>' + fmtT(a.created_at) + ' · ' + esc(ANIMS[a.anim] || a.anim) + ' · ' + d + (a.expires_at ? ' · hết hạn ' + fmtT(a.expires_at) : '') + '</small></div>' +
        '<div class="bt"><button class="zn-btn sm" data-a="view">👁</button><button class="zn-btn sm" data-a="again" title="Nạp lại vào form để gửi lại / chỉnh sửa">↻</button>' +
        (live ? '<button class="zn-btn sm" data-a="stop" title="Dừng ngay">⏹</button>' : '') + '<button class="zn-btn sm" data-a="del" title="Xóa">🗑</button></div></div>';
    }).join('');
  }
  function load() {
    return api('GET', '?all=1').then(function (j) { AD.hist = j.ann || []; drawHist(); })
      .catch(function (e) { AD.el.querySelector('.zn-hist').innerHTML = '<div class="zn-msg er">' + esc(e.tableMissing ? 'Chưa tạo bảng — chạy file supabase_announcements.sql trong Supabase (SQL Editor) rồi bấm làm mới.' : 'Không tải được: ' + e.message) + '</div>'; });
  }

  Z.mountAdmin = function (el, getPass) {
    AD.el = el; AD.pass = getPass || AD.pass;
    var saved = Object.assign({}, DEF, jget(lsGet('zn_form'), {}));
    el.classList.add('zn-ad');
    el.innerHTML =
      '<h4>✍️ Soạn thông báo</h4>' +
      '<label>Tiêu đề</label><input type="text" id="znT" maxlength="80" placeholder="Ví dụ: Cập nhật mới!" autocomplete="off">' +
      '<label>Nội dung</label><textarea id="znB" maxlength="400" placeholder="Nội dung thông báo (tối đa 400 ký tự)…"></textarea>' +
      '<label>Biểu tượng &amp; kiểu màu</label><div class="zn-row"><input type="text" class="zn-emo" id="znI" maxlength="4"><div class="zn-chips" id="znSt">' +
      Object.keys(STYLES).map(function (k) { return '<button type="button" class="zn-chip" data-st="' + k + '" style="--a:' + STYLES[k].a + ';--b:' + STYLES[k].b + '"><i></i>' + STYLES[k].n + '</button>'; }).join('') + '</div></div>' +
      '<div class="zn-chips" style="margin-top:6px">' + EMO.map(function (e) { return '<button type="button" class="zn-chip" data-emo="' + e + '" style="padding:4px 9px">' + e + '</button>'; }).join('') + '</div>' +
      '<div class="zn-row" style="margin-top:8px"><label class="zn-sw zn-fit" style="margin:0"><input type="checkbox" id="znUC"> Màu riêng</label><input type="color" id="znC" value="#7c6bff" style="width:46px;height:34px;padding:0;border:0;background:none;flex:none;min-width:0"></div>' +
      '<div class="zn-row"><div><label>Hiệu ứng xuất hiện / biến mất</label><select id="znA">' + Object.keys(ANIMS).map(function (k) { return '<option value="' + k + '">' + ANIMS[k] + '</option>'; }).join('') + '</select></div>' +
      '<div><label>Vị trí</label><div class="zn-chips">' + Object.keys(POS).map(function (k) { return '<button type="button" class="zn-chip" data-ps="' + k + '">' + POS[k] + '</button>'; }).join('') + '</div></div></div>' +
      '<div class="zn-row"><div><label>Hiển thị trong (giây)</label><input type="number" id="znS" min="1" max="120" step="0.5"></div>' +
      '<div><label>Hết hạn sau</label><select id="znE">' + EXP.map(function (x) { return '<option value="' + x[0] + '">' + x[1] + '</option>'; }).join('') + '</select></div>' +
      '<div><label>Cho xem</label><select id="znR"><option value="once">1 lần / thiết bị</option><option value="session">Mỗi lần mở trang</option></select></div></div>' +
      '<div class="zn-row" style="margin-top:8px"><label class="zn-sw zn-fit" style="margin:0"><input type="checkbox" id="znF"> Không tự tắt (bấm ✕ mới đóng)</label><label class="zn-sw zn-fit" style="margin:0"><input type="checkbox" id="znSd"> 🔔 Âm báo</label></div>' +
      '<div class="zn-row" style="margin-top:12px"><button type="button" class="zn-btn" id="znPv">👁 Xem thử</button><button type="button" class="zn-btn pri" id="znSend">📣 Gửi cho mọi người</button></div>' +
      '<p class="zn-msg"></p>' +
      '<h4>🕘 Lịch sử thông báo <button type="button" class="zn-btn sm" id="znRl" style="float:right;text-transform:none">↻ Làm mới</button></h4><div class="zn-hist"></div>';
    var q = function (id) { return el.querySelector('#' + id); };
    AD.form = { title: q('znT'), body: q('znB'), icon: q('znI'), useColor: q('znUC'), color: q('znC'), anim: q('znA'), sec: q('znS'), forever: q('znF'), sound: q('znSd'), rep: q('znR'), exp: q('znE') };
    fill(saved);
    el.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t || !el.contains(t)) return;
      if (t.hasAttribute('data-st')) { AD.style = t.getAttribute('data-st'); if (!AD.form.icon.value || Object.keys(STYLES).some(function (k) { return STYLES[k].ic === AD.form.icon.value; })) AD.form.icon.value = STYLES[AD.style].ic; paintChips(); saveForm(); return; }
      if (t.hasAttribute('data-ps')) { AD.pos = t.getAttribute('data-ps'); paintChips(); saveForm(); return; }
      if (t.hasAttribute('data-emo')) { AD.form.icon.value = t.getAttribute('data-emo'); return; }
      var a = t.getAttribute('data-a'), row = t.closest('.zn-h'), id = row ? +row.getAttribute('data-id') : 0, item = AD.hist.filter(function (x) { return x.id === id; })[0];
      if (a === 'view' && item) return Z.show(item);
      if (a === 'again' && item) { fill(item); window.scrollTo && 0; msg('Đã nạp vào form — chỉnh rồi bấm Gửi.', true); AD.form.title.focus(); return; }
      if (a === 'stop' && id) return api('PATCH', '?id=' + id, { active: false }).then(load).catch(function (er) { msg(er.message); });
      if (a === 'del' && id) return api('DELETE', '?id=' + id).then(load).catch(function (er) { msg(er.message); });
    });
    ['znUC', 'znF', 'znSd', 'znA', 'znS', 'znR', 'znE', 'znC'].forEach(function (id) { q(id).addEventListener('change', function () { AD.form.sec.disabled = AD.form.forever.checked; saveForm(); }); });
    q('znPv').addEventListener('click', function () { var d = formData(); if (!d.title && !d.body) return msg('Nhập tiêu đề hoặc nội dung để xem thử.'); msg(''); Z.show(d); });
    q('znRl').addEventListener('click', load);
    q('znSend').addEventListener('click', function () {
      var d = formData(), b = q('znSend'); if (!d.title && !d.body) return msg('Nhập tiêu đề hoặc nội dung trước khi gửi.');
      b.disabled = true; msg('Đang gửi…', true); saveForm();
      api('POST', '', d).then(function () {
        msg('✅ Đã gửi! Mọi người sẽ thấy trong vòng vài giây (máy đang mở trang nhận trong ≤ 15 giây).', true);
        AD.form.title.value = ''; AD.form.body.value = ''; return load();
      }).catch(function (er) { msg('❌ ' + (er.tableMissing ? 'Chưa tạo bảng announcements (chạy supabase_announcements.sql).' : er.message)); }).then(function () { b.disabled = false; });
    });
  };
  Z.adminOpen = function () { if (AD.el) load(); };
})();