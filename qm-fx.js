/*! qm-fx.js — Ánh sáng theo trỏ chuột & gợn sóng trên các ô trò chơi (event delegation, rAF-throttled) */
(function () {
  'use strict';
  if (window.__qmFxInit) return;
  window.__qmFxInit = true;

  var reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function isLite() { return !!(document.documentElement.classList.contains('zls-lite') || (window.ZPerf && window.ZPerf.lite)); }

  var pendingCell = null, px = 0, py = 0, raf = 0;
  function updateSpot() {
    raf = 0;
    if (!pendingCell) return;
    var r = pendingCell.getBoundingClientRect();
    pendingCell.style.setProperty('--fx-x', (px - r.left).toFixed(0) + 'px');
    pendingCell.style.setProperty('--fx-y', (py - r.top).toFixed(0) + 'px');
    pendingCell = null;
  }

  document.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch' || reduce || isLite()) return;
    var t = e.target && e.target.closest ? e.target.closest('.opt, .menu-grid2 .btn, .menu-grid3b .btn') : null;
    if (!t) return;
    pendingCell = t;
    px = e.clientX;
    py = e.clientY;
    if (!raf) raf = requestAnimationFrame(updateSpot);
  }, { passive: true });

  document.addEventListener('pointerdown', function (e) {
    if (reduce || isLite()) return;
    var t = e.target && e.target.closest ? e.target.closest('.opt:not(.opt-disabled), .menu-grid2 .btn:not(:disabled), .menu-grid3b .btn:not(:disabled)') : null;
    if (!t) return;
    var r = t.getBoundingClientRect();
    var sz = Math.max(r.width, r.height);
    var rip = document.createElement('span');
    rip.className = 'qm-cell-rip';
    rip.style.width = sz + 'px';
    rip.style.height = sz + 'px';
    rip.style.left = (e.clientX - r.left) + 'px';
    rip.style.top = (e.clientY - r.top) + 'px';
    t.appendChild(rip);
    setTimeout(function () { if (rip.parentNode) rip.parentNode.removeChild(rip); }, 560);
  }, { passive: true });
})();
