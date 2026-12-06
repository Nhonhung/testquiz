/*! zls-perf.js — giữ web MƯỢT và MÁT trên điện thoại / máy yếu (dùng chung cho 2 web; nhúng sớm trong <head>)
 *  • Nhận biết máy yếu (ít nhân CPU / ít RAM / bật tiết kiệm dữ liệu / iPhone màn nhỏ đời cũ / "giảm chuyển động") → <html class="zls-lite">
 *  • Tự đo FPS vài lần trong lúc dùng: thấy giật (< ~38 khung/giây) → tự chuyển sang chế độ nhẹ, không cần người dùng làm gì
 *  • Tab bị ẩn / màn hình tắt → TẠM DỪNG toàn bộ hoạt ảnh CSS (<html class="zls-hidden">) → hết nóng máy khi để nền
 *  • Chế độ nhẹ: bỏ backdrop-filter / blur nặng, tắt hoạt ảnh nền trang trí, giảm độ phân giải canvas
 *  API:  ZPerf.lite · ZPerf.tier ('low' | 'mid' | 'high') · ZPerf.dpr(max) · ZPerf.fpsCap · ZPerf.setLite(true|false|null=tự động)
 *  Người dùng có thể ép: localStorage.zls_perf = 'lite' | 'full' (mặc định tự động). Sự kiện: window 'zls:lite' (detail:{lite}) */
(function () {
  'use strict';
  if (window.ZPerf) return;
  var root = document.documentElement, nav = navigator, ua = nav.userAgent || '';
  var cores = nav.hardwareConcurrency || 0, mem = nav.deviceMemory || 0;
  var iOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) >= 5);
  var mobile = iOS || /Android|Mobi/i.test(ua);
  var conn = nav.connection || {};
  var reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function ls(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  var forced = ls('zls_perf');   // 'lite' | 'full' | ''

  // iPhone đời cũ: màn nhỏ (320/375 rộng, hệ số 2) — Safari không cho biết đời máy nên đoán qua kích thước
  var sw = Math.min(screen.width || 0, screen.height || 0), dpr = window.devicePixelRatio || 1;
  var oldIphone = iOS && /iPhone/.test(ua) && (sw <= 375 && dpr <= 2);
  var weak = (cores && cores <= 4) || (mem && mem <= 3) || !!conn.saveData || /2g|3g/.test(conn.effectiveType || '') || oldIphone;
  var tier = reduce || weak ? 'low' : (mobile ? 'mid' : (cores >= 8 && (!mem || mem >= 8) ? 'high' : 'mid'));
  var lite = forced === 'lite' ? true : forced === 'full' ? false : (tier === 'low');

  var P = window.ZPerf = {
    lite: lite, tier: tier, mobile: mobile, iOS: iOS, reduce: reduce,
    fpsCap: lite ? 30 : (mobile ? 45 : 60),                       // trần khung hình cho canvas / vòng lặp tự vẽ
    dpr: function (max) { return Math.min(window.devicePixelRatio || 1, max || 2, P.lite ? 1.5 : (P.mobile ? 2 : 2)); },
    setLite: function (v) { v = v === null ? (tier === 'low') : !!v; if (v === P.lite) return; P.lite = v; P.fpsCap = v ? 30 : (mobile ? 45 : 60); apply(); try { window.dispatchEvent(new CustomEvent('zls:lite', { detail: { lite: v } })); } catch (e) {} }
  };

  /* ───────────── CSS dùng chung ───────────── */
  var css = [
    /* tab ẩn: dừng mọi hoạt ảnh CSS (không tốn GPU / pin) */
    'html.zls-hidden *,html.zls-hidden *::before,html.zls-hidden *::after{animation-play-state:paused!important}',
    /* chế độ nhẹ: các hiệu ứng tốn GPU nhất */
    'html.zls-lite *,html.zls-lite *::before,html.zls-lite *::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;text-shadow:none!important}',
    'html.zls-lite{--glass:rgba(255,255,255,.94)}',
    'html.zls-lite[data-theme="dark"]{--glass:rgba(22,25,72,.95)}',
    'html.zls-lite .bg i,html.zls-lite #bg-aurora i{animation:none!important;filter:none!important}',
    'html.zls-lite .cur,html.zls-lite #cursor-dot,html.zls-lite #cursor-ring,html.zls-lite #cursor-glow{display:none!important}',
    'html.zls-lite .rip-ink,html.zls-lite .spark{display:none!important}',
    /* khi có hộp thoại che toàn màn hình, nền bên dưới không cần chuyển động */
    'body.lock .bg i,body.lock #bg-aurora i{animation-play-state:paused!important}'
  ].join('');
  var st = document.createElement('style'); st.id = 'zls-perf-css'; st.textContent = css;
  (document.head || root).appendChild(st);

  function apply() { root.classList.toggle('zls-lite', !!P.lite); root.classList.toggle('zls-mobile', mobile); root.classList.toggle('zls-ios', iOS); }
  apply();

  /* tab ẩn → tạm dừng hoạt ảnh */
  function vis() { root.classList.toggle('zls-hidden', document.hidden); }
  document.addEventListener('visibilitychange', vis, { passive: true }); vis();

  /* ───────────── tự đo FPS: giật thì chuyển sang chế độ nhẹ ───────────── */
  var slowHits = 0, sampling = false;
  function sample(done) {
    if (sampling || document.hidden || !window.requestAnimationFrame) return done && done(60);
    sampling = true; var n = 0, t0 = 0, last = 0, worst = 0;
    function f(t) {
      if (!t0) { t0 = last = t; return requestAnimationFrame(f); }
      var dt = t - last; last = t; n++; if (dt > worst) worst = dt;
      if (t - t0 < 1400 && !document.hidden) return requestAnimationFrame(f);
      sampling = false; done && done(n * 1000 / Math.max(1, t - t0));
    }
    requestAnimationFrame(f);
  }
  function check() {
    if (forced || P.lite) return;
    sample(function (fps) {
      // màn 120 Hz / 60 Hz đều > 45; dưới ~38 là thực sự giật. Cần 2 lần liên tiếp để khỏi nhầm khi vừa mở trang nặng
      if (fps && fps < 38) { slowHits++; if (slowHits >= 2) { P.setLite(true); return; } setTimeout(check, 2500); }
      else slowHits = 0;
    });
  }
  if (!forced && !lite) [3500, 22000, 70000, 180000].forEach(function (ms) { setTimeout(check, ms); });
})();
