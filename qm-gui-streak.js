/*! qm-gui-streak.js — Hệ thống Ô Chuỗi Đa Cấp, Lời An Ủi Ấm Áp, Thú Linh Cổ Vũ & Chủ đề GUI Bài Làm cho Quizgame
 *  • Kết hợp trực tiếp với zls-cursor.js (dùng chung model Thú Linh + Đuôi Nguyên Tố + Trang Bị & cài đặt GUI bài làm).
 *  • 7 cấp tiến hóa Ô Chuỗi với icon SVG riêng + hiệu ứng bung hạt cột mốc + lời động viên/an ủi tự nhiên khi lỡ tuột chuỗi.
 */
(function () {
  'use strict';
  if (window.QMStreak) return;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function isLite() {
    return !!(document.documentElement.classList.contains('zls-lite') || (window.ZPerf && window.ZPerf.lite));
  }
  function guiCfg() {
    return (window.ZCursor && ZCursor.getGui) ? ZCursor.getGui() : { theme: 'nebula', optStyle: 'crystal', barStyle: 'comet', petOnCard: true, streakFx: true };
  }
  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * ICON SVG ĐA CẤP CHO Ô CHUỖI (7 CẤP + TRẠNG THÁI HỒI PHỤC KHI MẤT CHUỖI)
   * ═══════════════════════════════════════════════════════════════════════ */
  var TIER_SVGS = {
    seed: '<svg viewBox="0 0 28 28" width="20" height="20" aria-hidden="true">' +
      '<circle cx="14" cy="14" r="11" fill="rgba(148,163,184,.14)" stroke="rgba(148,163,184,.35)" stroke-width="1.2"/>' +
      '<path d="M14 20 V12" stroke="#34d399" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M14 14 C10 14 8.5 10.5 11.5 9.5 C13.5 9 14 11.5 14 14 Z" fill="#6ee7b7"/>' +
      '<path d="M14 12.5 C18 12.5 19.5 9 16.5 8 C14.5 7.5 14 10 14 12.5 Z" fill="#34d399"/>' +
      '<circle cx="19.5" cy="17.5" r="1.1" fill="#fde047"/>' +
    '</svg>',
    mend: '<svg viewBox="0 0 28 28" width="22" height="22" aria-hidden="true">' +
      '<path d="M14 23.5 C14 23.5 5 18 5 11.2 C5 8 7.5 5.8 10.3 5.8 C12.1 5.8 13.4 6.8 14 8.1 C14.6 6.8 15.9 5.8 17.7 5.8 C20.5 5.8 23 8 23 11.2 C23 18 14 23.5 14 23.5 Z" fill="#fb7185" stroke="#881337" stroke-width="1.2"/>' +
      '<path d="M14 8.2 L12.3 13 L15.4 15.2 L13.2 20" fill="none" stroke="#fff1f2" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M21 8 C24 7.5 25.5 4.5 22.8 3.8 C21 3.5 20.8 5.8 21 8 Z" fill="#6ee7b7"/>' +
    '</svg>',
    spark: '<svg viewBox="0 0 28 28" width="21" height="21" aria-hidden="true">' +
      '<path d="M14 2.5 L16.8 10.2 L24.5 13 L16.8 15.8 L14 23.5 L11.2 15.8 L3.5 13 L11.2 10.2 Z" fill="#fde047" stroke="#ca8a04" stroke-width="1.2" stroke-linejoin="round"/>' +
      '<path d="M14 6.5 L15.5 11.2 L20.2 13 L15.5 14.8 L14 19.5 L12.5 14.8 L7.8 13 L12.5 11.2 Z" fill="#fef9c3"/>' +
      '<circle cx="22" cy="6" r="1.8" fill="#67e8f9"/><circle cx="6.5" cy="20.5" r="1.4" fill="#f472b6"/>' +
    '</svg>',
    bolt: '<svg viewBox="0 0 28 28" width="22" height="22" aria-hidden="true">' +
      '<circle cx="14" cy="14" r="11.5" fill="rgba(251,191,36,.16)" stroke="#f59e0b" stroke-width="1.2" stroke-dasharray="4 2.5"/>' +
      '<path d="M15.8 2.8 L6.8 15.2 H13.4 L11.6 25.2 L21.2 12.6 H14.5 Z" fill="#fde047" stroke="#92400e" stroke-width="1.25" stroke-linejoin="round"/>' +
      '<path d="M15 6.5 L9.8 14 H14.2 L13.2 20.8 L18.4 13.5 H14 Z" fill="#ffffff"/>' +
    '</svg>',
    flame: '<svg viewBox="0 0 28 28" width="22" height="22" aria-hidden="true">' +
      '<path d="M14.5 2.2 C15.5 7.5 22.5 9.8 22.5 16.8 C22.5 22 18.8 25.5 14 25.5 C9.2 25.5 5.5 22 5.5 16.5 C5.5 12.2 8.2 9.5 9.8 7.5 C9.5 10.2 11 11.5 11.5 11.5 C10.8 7.8 12.2 4.2 14.5 2.2 Z" fill="#f97316" stroke="#7c2d12" stroke-width="1.2" stroke-linejoin="round"/>' +
      '<path d="M14.2 8.2 C15.2 11.5 19.2 13 19.2 17.5 C19.2 20.8 16.8 23.4 14 23.4 C11.2 23.4 8.8 20.8 8.8 17.5 C8.8 14.5 11 12.5 14.2 8.2 Z" fill="#fbbf24"/>' +
      '<path d="M14 13.5 C15 15.5 16.6 16.8 16.6 19 C16.6 20.8 15.4 22 14 22 C12.6 22 11.4 20.8 11.4 19 C11.4 16.8 13 15.5 14 13.5 Z" fill="#fef9c3"/>' +
      '<circle cx="7" cy="6.5" r="1.3" fill="#fde047"/><circle cx="21.5" cy="7.5" r="1.1" fill="#fb923c"/>' +
    '</svg>',
    plasma: '<svg viewBox="0 0 28 28" width="23" height="23" aria-hidden="true">' +
      '<path d="M4 15 L1.8 10.5 L6.8 12.2 Z" fill="#7dd3fc"/><path d="M24 15 L26.2 10.5 L21.2 12.2 Z" fill="#7dd3fc"/>' +
      '<path d="M14.5 2 C16 7.2 22.5 9.8 22.5 16.8 C22.5 22 18.8 25.5 14 25.5 C9.2 25.5 5.5 22 5.5 16.5 C5.5 11.8 8.8 8.8 10.2 7 C9.8 9.8 11.2 11.2 11.8 11.2 C11 7.4 12.2 4 14.5 2 Z" fill="#0284c7" stroke="#1e1b4b" stroke-width="1.2" stroke-linejoin="round"/>' +
      '<path d="M14.2 7.8 C15.5 11.2 19.2 13 19.2 17.5 C19.2 20.8 16.8 23.4 14 23.4 C11.2 23.4 8.8 20.8 8.8 17.5 C8.8 14.2 11.2 12 14.2 7.8 Z" fill="#38bdf8"/>' +
      '<polygon points="14,12.2 17.2,17.2 14,22.2 10.8,17.2" fill="#e0f2fe"/>' +
      '<circle cx="14" cy="17.2" r="1.6" fill="#ffffff"/>' +
    '</svg>',
    galaxy: '<svg viewBox="0 0 28 28" width="23" height="23" aria-hidden="true">' +
      '<ellipse cx="14" cy="14" rx="12" ry="5.5" transform="rotate(-24 14 14)" fill="none" stroke="#67e8f9" stroke-width="1.5"/>' +
      '<circle cx="14" cy="14" r="7.8" fill="#7c3aed" stroke="#2e1065" stroke-width="1.2"/>' +
      '<path d="M9.5 12 C12 9 16.5 9.5 18 12.5 C15.5 11.5 12.5 12.5 10.5 15.5 Z" fill="#e879f9"/>' +
      '<path d="M14 7.8 L15.2 11.4 L18.8 12.6 L15.2 13.8 L14 17.4 L12.8 13.8 L9.2 12.6 L12.8 11.4 Z" fill="#fef08a"/>' +
      '<circle cx="5" cy="8" r="1.4" fill="#fde047"/><circle cx="23" cy="19.5" r="1.3" fill="#f472b6"/>' +
    '</svg>',
    crown: '<svg viewBox="0 0 30 28" width="24" height="23" aria-hidden="true">' +
      '<path d="M4 17 L1 11 L6.5 13 Z" fill="#fde047"/><path d="M26 17 L29 11 L23.5 13 Z" fill="#fde047"/>' +
      '<path d="M5.5 20.5 L7.2 8.5 L12.2 13.5 L15 5.2 L17.8 13.5 L22.8 8.5 L24.5 20.5 Z" fill="#fbbf24" stroke="#78350f" stroke-width="1.35" stroke-linejoin="round"/>' +
      '<rect x="5.5" y="19.5" width="19" height="3.5" rx="1.6" fill="#fde047" stroke="#78350f" stroke-width="1.2"/>' +
      '<circle cx="15" cy="14.8" r="1.9" fill="#f43f5e"/><circle cx="10.2" cy="15.6" r="1.3" fill="#38bdf8"/><circle cx="19.8" cy="15.6" r="1.3" fill="#38bdf8"/>' +
      '<path d="M15 1.2 L15.8 3.2 L17.8 4 L15.8 4.8 L15 6.8 L14.2 4.8 L12.2 4 L14.2 3.2 Z" fill="#ffffff"/>' +
    '</svg>'
  };

  function getTier(n) {
    if (n >= 20) return { lv: 6, key: 'crown',  title: 'Huyền thoại', badge: 'Thần Thoại', bursts: ['👑', '🌟', '🔥', '💎'] };
    if (n >= 12) return { lv: 5, key: 'galaxy', title: 'Bất bại',     badge: 'Tinh Vân',   bursts: ['🌌', '✨', '💫', '🔮'] };
    if (n >= 8)  return { lv: 4, key: 'plasma', title: 'Băng hỏa',    badge: 'Băng Hỏa',   bursts: ['💠', '❄️', '⚡', '✨'] };
    if (n >= 5)  return { lv: 3, key: 'flame',  title: 'Rực cháy',    badge: 'Lửa Sao',    bursts: ['🔥', '🌟', '🧡', '✨'] };
    if (n >= 3)  return { lv: 2, key: 'bolt',   title: 'Đang lên tay',badge: 'Tia Chớp',   bursts: ['⚡', '⭐', '💛'] };
    if (n >= 1)  return { lv: 1, key: 'spark',  title: 'Tinh quang',  badge: 'Tinh Quang', bursts: ['✨', '🌟'] };
    return             { lv: 0, key: 'seed',   title: 'Khởi động',   badge: '',           bursts: ['🌱'] };
  }

  /* Kho lời chúc cột mốc & lời an ủi tự nhiên, đa dạng khi lỡ mất chuỗi */
  function buildMilestoneLine(streak, isNewRecord) {
    var recTag = (isNewRecord && streak >= 4) ? ' · 🏆 Kỷ lục mới!' : '';
    if (streak === 3)  return '⚡ Combo 3 câu thông suốt! Khởi đầu mượt quá luôn!' + recTag;
    if (streak === 5)  return '🔥 Chuỗi 5 rực cháy! Bạn đang vào phom cực chuẩn đó!' + recTag;
    if (streak === 8)  return '💠 Băng Hỏa 8 câu liên tiếp! Khó thế mà vẫn cân đẹp!' + recTag;
    if (streak === 10) return '🌟 Cột mốc 10 câu đúng thông! Phong độ quá đỉnh luôn!' + recTag;
    if (streak === 12) return '🌌 Tinh Vân 12 chuỗi bất bại! Kiến thức chắc như đinh đóng cột!' + recTag;
    if (streak === 15) return '🚀 15 câu liên hoàn đúng!! Tầm này đi thi là ẵm trọn điểm cao!' + recTag;
    if (streak >= 20 && streak % 5 === 0) return '👑 HUYỀN THOẠI ' + streak + ' CHUỖI!! Không gì cản nổi bạn nữa rồi!' + recTag;
    if (isNewRecord && streak >= 6) return '🏆 Phá kỷ lục cá nhân mới: ' + streak + ' câu liên tiếp! Xuất sắc quá!';
    return '';
  }

  function buildConsolationLine(lost, reason) {
    if (reason === 'timeout') {
      if (lost >= 3) {
        return pick([
          '⏳ Hết giờ làm đứt mất chuỗi ' + lost + ' rồi… Không sao đâu nha, câu này hơi dài thôi, hít thở sâu gỡ lại ngay câu sau nhé! 🌱💖',
          '🐾 Đừng tiếc chuỗi ' + lost + ' nha! Đọc kỹ đề là thói quen tốt lắm, câu tiếp theo mình lấy lại đà liền nè ✨'
        ]);
      }
      return '⏳ Hết giờ mất rồi! Đừng bối rối nha, bình tĩnh chinh phục câu tiếp theo nào 🌱💪';
    }
    if (reason === 'skip') {
      if (lost >= 2) {
        return '⏭ Tạm gác chuỗi ' + lost + ' để lướt qua câu khó là chiến thuật khôn ngoan đó! Câu sau mình xây lại chuỗi mới nha 🌟🐾';
      }
      return '';
    }
    /* Trả lời sai */
    if (lost >= 10) {
      return pick([
        '👑 Giữ được chuỗi ' + lost + ' câu liên tiếp là siêu đỉnh rồi đó!! Sai 1 câu ở đây để nhớ thật kỹ khi đi thi thật không bao giờ nhầm nữa nha 💖🌈',
        '🫂 Thú linh ôm an ủi bạn một cái nè! Chuỗi ' + lost + ' câu vừa rồi quá xuất sắc, mình cùng lập kỷ lục mới rực rỡ hơn nữa nhé! 🌸✨'
      ]);
    }
    if (lost >= 5) {
      return pick([
        '🌸 Tiếc ghê, chuỗi ' + lost + ' câu vừa dừng lại… Nhưng bạn đã nắm bài rất chắc rồi, bình tĩnh lấy lại phong độ ngay câu kế tiếp nha! 💪✨',
        '🐾 Vẫy đuôi cổ vũ bạn nè~ Tuột chuỗi ' + lost + ' không làm mất đi số điểm bạn vừa ghi được đâu, làm lại chuỗi mới càng máu lửa hơn nha! 🔥'
      ]);
    }
    if (lost >= 2) {
      return pick([
        '🌱 Tuột mất chuỗi ' + lost + ' rồi, đừng buồn nha! Nhầm một lần là nhớ bài lâu gấp đôi đó, làm lại chuỗi mới nào! 💜',
        '✨ Không sao hết nè! Vấp nhẹ một chút thôi, câu tiếp theo mình bật dậy lấy lại chuỗi liền nha! 🐾💪',
        '🍀 Bình tĩnh nha! Đứt chuỗi ' + lost + ' chỉ là bước đệm để bạn bứt phá chuỗi dài hơn ở mấy câu tới thôi!'
      ]);
    }
    if (lost === 1) {
      return pick([
        '🌱 Đừng nản nha! Câu vừa rồi đã được lưu vào mục Luyện tập để bạn ôn lại thật chắc đó, cố lên nào! 💪',
        '🐾 Sai một xíu không sao cả, thú linh vẫn đang cổ vũ bạn hết mình ở câu kế tiếp nè! ✨'
      ]);
    }
    /* lost === 0: sai khi chưa có chuỗi — hiện câu động viên nhẹ nhàng 50% thời gian để không bị rối */
    return Math.random() < 0.55
      ? '🌱 Bình tĩnh đọc kỹ từng từ khóa nha, câu sau chắc chắn bạn sẽ mở hàng chuỗi mới thành công! 💜'
      : '';
  }

  var state = {
    seq: 0,
    renderedSeq: 0,
    lastEvent: null,   // 'hit' | 'break'
    lastLost: 0,
    lastReason: '',
    lastOk: null,      // true | false | null (cho biểu cảm thú linh trên khung bài)
    bannerType: '',    // 'cheer' | 'console'
    bannerText: '',
    bannerUntil: 0,
    /* Trạng thái đi dạo vòng quanh chu vi khung GUI bài làm */
    walkDist: 90,
    lastTick: 0,
    rafId: 0,
    pauseUntil: 0,
    nextPauseAt: 0,
    cardW: 560,
    cardH: 340
  };

  var CSS = [
    /* ── Ô CHUỖI ĐA CẤP (STREAK HUD) ── */
    '.qms-pill{position:relative;display:inline-flex;align-items:center;gap:8px;padding:5px 13px 5px 9px;border-radius:999px;font-weight:700;font-size:13px;line-height:1.15;border:1.5px solid rgba(148,163,184,.25);background:rgba(15,23,42,.68);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);transition:transform .28s cubic-bezier(.34,1.56,.64,1),box-shadow .3s,border-color .3s;user-select:none}',
    '.light .qms-pill{background:rgba(255,255,255,.88)}',
    '.qms-ic{display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:rgba(255,255,255,.07);flex-shrink:0}',
    '.qms-ic svg{display:block;overflow:visible}',
    '.qms-body{display:flex;flex-direction:column;align-items:flex-start;gap:1px}',
    '.qms-main{display:flex;align-items:baseline;gap:4px;font-size:13.5px;font-weight:800;letter-spacing:-.01em}',
    '.qms-num{font-size:15px;font-weight:900;font-variant-numeric:tabular-nums}',
    '.qms-sub{font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;opacity:.86}',
    /* Các cấp màu & Hào quang */
    '.qms-lv0{color:var(--muted);border-color:var(--border)}',
    '.qms-lv1{color:#fde047;border-color:rgba(250,204,21,.48);background:linear-gradient(135deg,rgba(250,204,21,.14),rgba(56,189,248,.10));box-shadow:0 0 16px rgba(250,204,21,.18)}',
    '.qms-lv2{color:#fbbf24;border-color:rgba(245,158,11,.62);background:linear-gradient(135deg,rgba(245,158,11,.20),rgba(6,182,212,.14));box-shadow:0 0 20px rgba(245,158,11,.28)}',
    '.qms-lv3{color:#ffedd5;border-color:rgba(249,115,22,.72);background:linear-gradient(135deg,rgba(234,88,12,.30),rgba(225,29,72,.22));box-shadow:0 0 24px rgba(249,115,22,.42);animation:qmsPulseHot 1.7s ease-in-out infinite}',
    '.qms-lv3 .qms-sub{color:#fed7aa}',
    '.qms-lv4{color:#e0f2fe;border-color:rgba(56,189,248,.78);background:linear-gradient(135deg,rgba(2,132,199,.34),rgba(124,58,237,.28));box-shadow:0 0 26px rgba(56,189,248,.48);animation:qmsPulseIce 1.45s ease-in-out infinite}',
    '.qms-lv4 .qms-sub{color:#7dd3fc}',
    '.qms-lv5{color:#fdf4ff;border-color:rgba(232,121,249,.82);background:linear-gradient(135deg,rgba(124,58,237,.40),rgba(219,39,119,.30),rgba(6,182,212,.30));box-shadow:0 0 30px rgba(192,132,252,.55);animation:qmsPulseGalaxy 1.3s ease-in-out infinite}',
    '.qms-lv5 .qms-sub{color:#f5d0fe}',
    '.qms-lv6{color:#fef9c3;border-color:#fde047;background:linear-gradient(135deg,rgba(217,119,6,.42),rgba(225,29,72,.34),rgba(124,58,237,.38));box-shadow:0 0 34px rgba(250,204,21,.62),0 0 12px rgba(244,114,182,.45);animation:qmsPulseGod 1.15s ease-in-out infinite}',
    '.qms-lv6 .qms-sub{color:#fde047}',
    /* Trạng thái vừa đứt chuỗi -> Mầm xanh khích lệ */
    '.qms-mend-st{color:#fecdd3;border-color:rgba(251,113,133,.55);background:linear-gradient(135deg,rgba(244,63,94,.18),rgba(16,185,129,.16));box-shadow:0 0 20px rgba(244,63,94,.22)}',
    '.qms-mend-st .qms-sub{color:#6ee7b7}',
    '.light .qms-lv1,.light .qms-lv2{color:#92400e}.light .qms-lv3{color:#9a3412}.light .qms-lv4{color:#075985}.light .qms-lv5{color:#6b21a8}.light .qms-lv6{color:#854d0e}.light .qms-mend-st{color:#9f1239}',
    '@keyframes qmsPulseHot{0%,100%{box-shadow:0 0 18px rgba(249,115,22,.32)}50%{box-shadow:0 0 30px rgba(249,115,22,.62)}}',
    '@keyframes qmsPulseIce{0%,100%{box-shadow:0 0 18px rgba(56,189,248,.35)}50%{box-shadow:0 0 32px rgba(56,189,248,.68)}}',
    '@keyframes qmsPulseGalaxy{0%,100%{box-shadow:0 0 20px rgba(192,132,252,.4)}50%{box-shadow:0 0 36px rgba(232,121,249,.75)}}',
    '@keyframes qmsPulseGod{0%,100%{box-shadow:0 0 22px rgba(250,204,21,.45);transform:scale(1)}50%{box-shadow:0 0 38px rgba(250,204,21,.82);transform:scale(1.035)}}',
    '.qms-pop{animation:qmsPop .46s cubic-bezier(.34,1.65,.64,1)!important}',
    '@keyframes qmsPop{0%{transform:scale(.82)}55%{transform:scale(1.14)}100%{transform:scale(1)}}',
    '.qms-shake-mend{animation:qmsMend .52s ease!important}',
    '@keyframes qmsMend{0%,100%{transform:translateX(0)}22%{transform:translateX(-6px) rotate(-2deg)}48%{transform:translateX(5px) rotate(2deg)}74%{transform:translateX(-3px)}}',
    /* Hạt bung quanh Ô Chuỗi */
    '.qms-spark{position:absolute;left:50%;top:50%;pointer-events:none;font-size:14px;z-index:20;animation:qmsSparkFly .78s cubic-bezier(.16,1,.3,1) forwards}',
    '@keyframes qmsSparkFly{0%{opacity:1;transform:translate(-50%,-50%) scale(.5)}100%{opacity:0;transform:translate(calc(-50% + var(--dx)),calc(-50% + var(--dy))) scale(1.25) rotate(var(--rot))}}',

    /* ── THANH LỜI AN ỦI & ĂN MỪNG CỘT MỐC ── */
    '.qms-banner{display:flex;align-items:center;gap:10px;padding:9px 13px;margin-bottom:11px;border-radius:14px;font-size:12.8px;font-weight:600;line-height:1.42;animation:qmsBannerIn .34s cubic-bezier(.22,1,.36,1) both}',
    '@keyframes qmsBannerIn{from{opacity:0;transform:translateY(-8px) scale(.97)}to{opacity:1;transform:none}}',
    '.qms-banner.is-cheer{background:linear-gradient(135deg,rgba(124,58,237,.22),rgba(6,182,212,.18));border:1px solid rgba(103,232,249,.45);color:#ecfeff;box-shadow:0 8px 24px rgba(6,182,212,.16)}',
    '.qms-banner.is-console{background:linear-gradient(135deg,rgba(244,63,94,.15),rgba(168,85,247,.16),rgba(16,185,129,.14));border:1px solid rgba(249,168,212,.42);color:#fdf2f8;box-shadow:0 8px 24px rgba(244,63,94,.14)}',
    '.light .qms-banner.is-cheer{color:#0f172a;background:linear-gradient(135deg,rgba(124,58,237,.12),rgba(6,182,212,.14))}',
    '.light .qms-banner.is-console{color:#1e293b;background:linear-gradient(135deg,rgba(244,63,94,.10),rgba(16,185,129,.10))}',
    '.qms-bn-pet{flex-shrink:0;display:grid;place-items:center;width:36px;height:34px}',

    /* ── HUY HIỆU COMBO TRONG THẺ CÂU HỎI ── */
    '.qms-card-tag{display:inline-flex;align-items:center;gap:5px;padding:3px 10px;border-radius:99px;font-size:11px;font-weight:800;letter-spacing:.03em;border:1px solid rgba(251,191,36,.4);background:rgba(251,191,36,.13);color:#fde047}',
    '.qms-card-tag svg{width:14px;height:14px}',
    '.qms-card-tag.lv3{background:rgba(249,115,22,.18);border-color:rgba(249,115,22,.45);color:#fdba74}',
    '.qms-card-tag.lv4{background:rgba(56,189,248,.18);border-color:rgba(56,189,248,.48);color:#7dd3fc}',
    '.qms-card-tag.lv5{background:rgba(192,132,252,.22);border-color:rgba(232,121,249,.5);color:#f5d0fe}',
    '.qms-card-tag.lv6{background:linear-gradient(90deg,rgba(245,158,11,.25),rgba(236,72,153,.25));border-color:#fde047;color:#fef08a}',
    '.light .qms-card-tag{color:#92400e}',

    /* ── THÚ LINH ĐI DẠO VÒNG QUANH KHUNG GUI BÀI LÀM ── */
    '.qm-card-pet{position:absolute;left:0;top:0;width:0;height:0;z-index:12;pointer-events:none;will-change:transform;filter:drop-shadow(0 6px 12px rgba(0,0,0,.38))}',
    'html[data-zgui-pet="0"] .qm-card-pet{display:none!important}',
    'html[data-zgui-sfx="0"] .qms-banner{display:none!important}',
    '.qm-pet-actor{position:absolute;left:-23px;top:-22px;width:46px;height:42px;display:grid;place-items:center;transform-origin:50% 65%;will-change:transform}',
    '.qm-card-pet.is-happy .qm-pet-actor{animation:qmPetCheer .58s cubic-bezier(.34,1.6,.64,1)}',
    '@keyframes qmPetCheer{0%{margin-top:0}45%{margin-top:-15px}100%{margin-top:0}}',
    '.qm-card-pet.is-sad .qm-pet-actor{animation:qmPetComfort .6s ease}',
    '@keyframes qmPetComfort{0%,100%{margin-left:0}30%{margin-left:-4px}65%{margin-left:4px}}',
    '.qm-pet-react{position:absolute;left:0;bottom:24px;transform:translateX(-50%);font-size:11px;font-weight:700;padding:3px 9px;border-radius:99px;background:rgba(15,23,42,.9);border:1px solid rgba(196,181,253,.42);color:#f8fafc;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,.35)}',
    '.light .qm-pet-react{background:rgba(255,255,255,.95);color:#1e293b}',

    /* ── NÚT MỞ NHANH GUI BÀI LÀM ── */
    '.qm-gui-btn{border-color:rgba(167,139,250,.35)!important;color:#c4b5fd!important;padding:5px 10px!important;font-size:12.5px!important}',
    '.qm-gui-btn:hover{border-color:#67e8f9!important;color:#fff!important;background:rgba(124,58,237,.22)!important}',
    '.light .qm-gui-btn{color:#6d28d9!important}',

    /* ── TÙY CHỈNH GUI BÀI LÀM: 6 CHỦ ĐỀ KHUNG (CARD THEMES) ── */
    '.qm-quiz-card{transition:border-color .3s,box-shadow .3s,background .3s;overflow:visible!important}',
    'html[data-zgui-theme="frost"] .qm-quiz-card{border-color:rgba(56,189,248,.48);background:linear-gradient(160deg,rgba(12,28,52,.86),rgba(15,23,42,.88));box-shadow:0 18px 48px rgba(2,132,199,.18),inset 0 1px 0 rgba(186,230,253,.28)}',
    'html.light[data-zgui-theme="frost"] .qm-quiz-card{background:linear-gradient(160deg,rgba(240,249,255,.94),rgba(224,242,254,.92));border-color:rgba(14,165,233,.4)}',
    'html[data-zgui-theme="sakura"] .qm-quiz-card{border-color:rgba(244,114,182,.48);background:linear-gradient(160deg,rgba(46,18,44,.85),rgba(24,16,38,.88));box-shadow:0 18px 48px rgba(236,72,153,.18),inset 0 1px 0 rgba(251,207,232,.26)}',
    'html.light[data-zgui-theme="sakura"] .qm-quiz-card{background:linear-gradient(160deg,rgba(255,241,242,.95),rgba(253,242,248,.92));border-color:rgba(244,114,182,.45)}',
    'html[data-zgui-theme="kitsune"] .qm-quiz-card{border-color:rgba(251,146,60,.5);background:linear-gradient(160deg,rgba(45,22,14,.86),rgba(24,16,28,.89));box-shadow:0 18px 48px rgba(249,115,22,.18),inset 0 1px 0 rgba(254,215,170,.25)}',
    'html.light[data-zgui-theme="kitsune"] .qm-quiz-card{background:linear-gradient(160deg,rgba(255,251,235,.95),rgba(255,237,213,.92));border-color:rgba(249,115,22,.45)}',
    'html[data-zgui-theme="emerald"] .qm-quiz-card{border-color:rgba(52,211,153,.46);background:linear-gradient(160deg,rgba(10,36,32,.86),rgba(13,22,34,.89));box-shadow:0 18px 48px rgba(16,185,129,.17),inset 0 1px 0 rgba(167,243,208,.24)}',
    'html.light[data-zgui-theme="emerald"] .qm-quiz-card{background:linear-gradient(160deg,rgba(236,253,245,.95),rgba(209,250,229,.9));border-color:rgba(16,185,129,.42)}',
    'html[data-zgui-theme="royal"] .qm-quiz-card{border-color:rgba(232,121,249,.58);background:linear-gradient(155deg,rgba(32,18,60,.88),rgba(14,24,52,.89));box-shadow:0 20px 54px rgba(168,85,247,.24),0 0 24px rgba(56,189,248,.14),inset 0 1px 0 rgba(254,240,138,.3)}',
    'html.light[data-zgui-theme="royal"] .qm-quiz-card{background:linear-gradient(155deg,rgba(250,245,255,.95),rgba(236,254,255,.92));border-color:rgba(168,85,247,.48)}',

    /* ── TÙY CHỈNH KIỂU Ô ĐÁP ÁN (OPTION STYLES) ── */
    'html[data-zgui-opt="crystal"] #gs .opt{background:linear-gradient(135deg,rgba(255,255,255,.055),rgba(255,255,255,.018));border-color:rgba(196,181,253,.22);box-shadow:inset 0 1px 0 rgba(255,255,255,.1)}',
    'html[data-zgui-opt="crystal"] #gs .opt:hover:not(.opt-disabled){border-color:#67e8f9;background:linear-gradient(135deg,rgba(124,58,237,.16),rgba(6,182,212,.12));box-shadow:0 6px 20px rgba(6,182,212,.16)}',
    'html[data-zgui-opt="crystal"] #gs .opt-key{background:linear-gradient(135deg,rgba(124,58,237,.32),rgba(6,182,212,.25));border:1px solid rgba(196,181,253,.3);color:#f8fafc}',
    'html.light[data-zgui-opt="crystal"] #gs .opt-key{color:#312e81}',
    'html[data-zgui-opt="neon"] #gs .opt{border-width:1.5px;border-color:rgba(139,92,246,.32);border-radius:12px}',
    'html[data-zgui-opt="neon"] #gs .opt:hover:not(.opt-disabled){border-color:#22d3ee;box-shadow:0 0 18px rgba(34,211,238,.32),inset 0 0 12px rgba(139,92,246,.16);transform:translateX(6px)}',
    'html[data-zgui-opt="pill"] #gs .opt{border-radius:999px;padding-left:16px;padding-right:18px;box-shadow:0 3px 0 rgba(148,163,184,.18)}',
    'html[data-zgui-opt="pill"] #gs .opt-key{border-radius:50%}',

    /* ── TÙY CHỈNH THANH TIẾN ĐỘ (PROGRESS BAR STYLES) ── */
    'html[data-zgui-bar="comet"] #gs .pbar{height:7px;overflow:visible;background:rgba(148,163,184,.18)}',
    'html[data-zgui-bar="comet"] #gs .pfill{position:relative;background:linear-gradient(90deg,#7c3aed,#ec4899,#22d3ee);box-shadow:0 0 12px rgba(34,211,238,.45)}',
    'html[data-zgui-bar="comet"] #gs .pfill::after{content:"✦";position:absolute;right:-6px;top:50%;transform:translateY(-50%);font-size:12px;color:#fef08a;text-shadow:0 0 8px #22d3ee,0 0 4px #fff;pointer-events:none}',
    'html[data-zgui-bar="minimal"] #gs .pbar{height:3px}',
    'html.zls-lite .qms-pill,html.zls-lite .qm-card-pet{animation:none!important}'
  ].join('\n');

  function injectStyle() {
    if (document.getElementById('qm-gui-streak-css')) return;
    var st = document.createElement('style');
    st.id = 'qm-gui-streak-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function reset() {
    state.seq = 0;
    state.renderedSeq = 0;
    state.lastEvent = null;
    state.lastLost = 0;
    state.lastReason = '';
    state.lastOk = null;
    state.bannerType = '';
    state.bannerText = '';
    state.bannerUntil = 0;
  }

  function onNextQuestion() {
    state.lastOk = null;
    /* Giữ lời an ủi khi vừa bấm Bỏ qua để người chơi kịp đọc ở đầu câu kế tiếp; hết hạn thì tự ẩn */
    if (state.bannerUntil && Date.now() > state.bannerUntil) {
      state.bannerText = '';
      state.bannerType = '';
    }
    if (state.lastEvent === 'break' && state.lastReason !== 'skip') {
      state.lastEvent = null;
    }
  }

  function onHit(newStreak, isNewRecord) {
    state.seq++;
    state.lastEvent = 'hit';
    state.lastOk = true;
    state.lastLost = 0;
    state.lastReason = '';
    var line = buildMilestoneLine(newStreak, isNewRecord);
    if (line) {
      state.bannerType = 'cheer';
      state.bannerText = line;
      state.bannerUntil = Date.now() + 4500;
    } else if (state.bannerType === 'console') {
      state.bannerText = '';
      state.bannerType = '';
    }
  }

  function onBreak(prevStreak, reason) {
    state.seq++;
    state.lastEvent = 'break';
    state.lastOk = false;
    state.lastLost = prevStreak || 0;
    state.lastReason = reason || 'wrong';
    var line = buildConsolationLine(prevStreak || 0, state.lastReason);
    if (line) {
      state.bannerType = 'console';
      state.bannerText = line;
      state.bannerUntil = Date.now() + (reason === 'skip' ? 4200 : 4800);
    } else {
      state.bannerText = '';
      state.bannerType = '';
    }
  }

  function renderTopPill(streak, bestStreak) {
    var g = guiCfg();
    var justBroken = (state.lastEvent === 'break' && state.lastLost >= 1 && streak === 0 && g.streakFx !== false);
    if (justBroken) {
      return '<div id="qm-streak-pill" class="qms-pill qms-mend-st" title="Đừng buồn nha, câu sau lấy lại chuỗi ngay!">' +
        '<span class="qms-ic">' + TIER_SVGS.mend + '</span>' +
        '<span class="qms-body">' +
          '<span class="qms-main">Tuột chuỗi ' + state.lastLost + '</span>' +
          '<span class="qms-sub">🌱 Làm lại nào!</span>' +
        '</span>' +
      '</div>';
    }
    var t = getTier(streak);
    if (streak === 0) {
      return '<div id="qm-streak-pill" class="qms-pill qms-lv0" title="Trả lời đúng liên tiếp để tích chuỗi!">' +
        '<span class="qms-ic">' + TIER_SVGS.seed + '</span>' +
        '<span class="qms-body">' +
          '<span class="qms-main">0 chuỗi</span>' +
          '<span class="qms-sub">Khởi động ✨</span>' +
        '</span>' +
      '</div>';
    }
    var isBest = bestStreak > 0 && streak >= bestStreak && streak >= 3;
    return '<div id="qm-streak-pill" class="qms-pill qms-lv' + t.lv + '" title="Chuỗi đúng liên tiếp: ' + streak + ' (Kỷ lục: ' + bestStreak + ')">' +
      '<span class="qms-ic">' + TIER_SVGS[t.key] + '</span>' +
      '<span class="qms-body">' +
        '<span class="qms-main"><span class="qms-num">' + streak + '</span><span>chuỗi</span></span>' +
        '<span class="qms-sub">' + esc(isBest ? '🏆 Đỉnh kỷ lục' : t.title) + '</span>' +
      '</span>' +
    '</div>';
  }

  function renderBanner() {
    if (!state.bannerText || Date.now() > state.bannerUntil) return '';
    if (guiCfg().streakFx === false) return '';
    var isCon = state.bannerType === 'console';
    var petHtml = (window.ZCursor && ZCursor.renderPetSVG)
      ? '<span class="qms-bn-pet">' + ZCursor.renderPetSVG({ state: isCon ? 'sad' : 'happy', size: 36 }) + '</span>'
      : '<span>' + (isCon ? '🌱' : '🌟') + '</span>';
    return '<div class="qms-banner ' + (isCon ? 'is-console' : 'is-cheer') + '" role="status">' +
      petHtml +
      '<span>' + esc(state.bannerText) + '</span>' +
    '</div>';
  }

  function renderCardBadge(streak, bestStreak) {
    if (streak < 2) return '';
    var t = getTier(streak);
    var rec = (bestStreak > 0 && streak >= bestStreak && streak >= 4) ? ' · KỶ LỤC' : '';
    return '<span class="qms-card-tag lv' + t.lv + '">' +
      TIER_SVGS[t.key] +
      '<span>' + esc(t.badge) + ' ×' + streak + rec + '</span>' +
    '</span>';
  }

  /* Tính tọa độ (x, y), hướng mặt và độ nghiêng dọc theo đường viền bo góc của khung GUI bài làm */
  function pointOnCardPerimeter(W, H, dist) {
    var pad = 4; /* nhích nhẹ ra mép viền để chân thú bám chuẩn trên khung kính */
    var x0 = -pad, y0 = -pad - 6, x1 = W + pad, y1 = H + pad - 4;
    var rw = Math.max(60, x1 - x0), rh = Math.max(60, y1 - y0);
    var cr = Math.min(22, rw * 0.15, rh * 0.15);
    var topLen = rw - 2 * cr;
    var rightLen = rh - 2 * cr;
    var botLen = topLen;
    var leftLen = rightLen;
    var arcLen = 0.5 * Math.PI * cr;
    var total = topLen + rightLen + botLen + leftLen + 4 * arcLen;
    var d = ((dist % total) + total) % total;

    var x = 0, y = 0, tx = 1, ty = 0;
    if (d < topLen) {
      /* Cạnh trên: đi từ trái sang phải */
      x = x0 + cr + d; y = y0; tx = 1; ty = 0;
    } else if ((d -= topLen) < arcLen) {
      /* Góc trên-phải */
      var a1 = -Math.PI / 2 + (d / arcLen) * (Math.PI / 2);
      x = x1 - cr + Math.cos(a1) * cr; y = y0 + cr + Math.sin(a1) * cr;
      tx = -Math.sin(a1); ty = Math.cos(a1);
    } else if ((d -= arcLen) < rightLen) {
      /* Cạnh phải: lon ton chạy từ trên xuống dưới */
      x = x1; y = y0 + cr + d; tx = 0; ty = 1;
    } else if ((d -= rightLen) < arcLen) {
      /* Góc dưới-phải */
      var a2 = (d / arcLen) * (Math.PI / 2);
      x = x1 - cr + Math.cos(a2) * cr; y = y1 - cr + Math.sin(a2) * cr;
      tx = -Math.sin(a2); ty = Math.cos(a2);
    } else if ((d -= arcLen) < botLen) {
      /* Cạnh dưới: đi từ phải sang trái */
      x = x1 - cr - d; y = y1; tx = -1; ty = 0;
    } else if ((d -= botLen) < arcLen) {
      /* Góc dưới-trái */
      var a3 = Math.PI / 2 + (d / arcLen) * (Math.PI / 2);
      x = x0 + cr + Math.cos(a3) * cr; y = y1 - cr + Math.sin(a3) * cr;
      tx = -Math.sin(a3); ty = Math.cos(a3);
    } else if ((d -= arcLen) < leftLen) {
      /* Cạnh trái: leo từ dưới lên trên */
      x = x0; y = y1 - cr - d; tx = 0; ty = -1;
    } else {
      /* Góc trên-trái */
      d -= leftLen;
      var a4 = Math.PI + (d / arcLen) * (Math.PI / 2);
      x = x0 + cr + Math.cos(a4) * cr; y = y0 + cr + Math.sin(a4) * cr;
      tx = -Math.sin(a4); ty = Math.cos(a4);
    }

    /* Trong SVG 54x48, đuôi nằm bên phải (x=35..52) → đi sang phải/xuống dùng scaleX(-1) để đuôi vẫy phía sau; đi sang trái/lên dùng scaleX(1) */
    var faceX = (tx > 0.15 || (Math.abs(tx) <= 0.15 && ty > 0)) ? -1 : 1;
    var lean = 0;
    if (Math.abs(ty) > 0.35) {
      lean = ty > 0 ? 15 : 13; /* nghiêng mình dễ thương khi chạy dọc 2 mép bên mà không bao giờ bị lộn ngược đầu */
    }
    return { x: x, y: y, faceX: faceX, lean: lean };
  }

  function setActorPose(petNode, pState) {
    if (!petNode || !window.ZCursor || !ZCursor.renderPetSVG) return;
    var actor = petNode.querySelector('.qm-pet-actor');
    if (!actor) return;
    var c = ZCursor.get ? ZCursor.get() : {};
    var key = (c.animal || 'cat') + ':' + (c.tail || 'auto') + ':' + (c.gear || 'auto') + ':' + pState;
    if (actor.dataset.pk !== key) {
      actor.dataset.pk = key;
      actor.innerHTML = ZCursor.renderPetSVG({ state: pState, size: 46 });
    }
  }

  function applyWalkFrame(petNode, now) {
    var card = petNode.parentElement;
    if (card && card.offsetWidth > 40 && card.offsetHeight > 40) {
      state.cardW = card.offsetWidth;
      state.cardH = card.offsetHeight;
    }
    var inMain = !!document.getElementById('gs');
    var activeGame = inMain ? ((typeof S !== 'undefined' && S) ? S : null) : ((typeof PR !== 'undefined' && PR) ? PR : null);
    var answered = !!(activeGame && activeGame.answered);
    var frozen = !!(activeGame && activeGame.frozen);
    var streak = (inMain && activeGame) ? (activeGame.streak || 0) : 0;

    if (!state.lastTick) state.lastTick = now;
    var dt = Math.min(0.06, Math.max(0, (now - state.lastTick) / 1000));
    state.lastTick = now;

    var pausing = false;
    if (!answered && !frozen && !isLite()) {
      if (!state.nextPauseAt) state.nextPauseAt = now + 5500 + Math.random() * 3500;
      if (now >= state.nextPauseAt) {
        state.pauseUntil = now + 1150;
        state.nextPauseAt = state.pauseUntil + 6000 + Math.random() * 4500;
      }
      pausing = now < state.pauseUntil;
      if (!pausing) {
        var spd = 56 + Math.min(28, streak * 2.5);
        state.walkDist += spd * dt;
      }
    }

    var pt = pointOnCardPerimeter(state.cardW, state.cardH, state.walkDist);
    var moving = !answered && !frozen && !pausing && !isLite();
    var hop = moving ? Math.abs(Math.sin(state.walkDist * 0.15)) * -4.2 : 0;
    var sqY = moving ? (1 + Math.sin(state.walkDist * 0.3) * 0.045) : 1;

    petNode.style.transform = 'translate3d(' + pt.x.toFixed(1) + 'px,' + (pt.y + hop).toFixed(1) + 'px,0)';
    var actor = petNode.querySelector('.qm-pet-actor');
    if (actor) {
      actor.style.transform = 'scaleX(' + pt.faceX + ') scaleY(' + sqY.toFixed(3) + ') rotate(' + (moving ? pt.lean : 0) + 'deg)';
    }

    var desiredState = 'idle';
    if (answered) desiredState = state.lastOk === true ? 'happy' : 'sad';
    else if (moving) desiredState = (Math.floor(state.walkDist / 160) % 5 === 4) ? 'idle' : 'move';
    setActorPose(petNode, desiredState);
  }

  function patrolTick(now) {
    state.rafId = 0;
    if (document.hidden || guiCfg().petOnCard === false) {
      state.lastTick = 0;
      return;
    }
    var petNode = document.getElementById('qm-card-pet');
    if (!petNode) {
      state.lastTick = 0;
      return;
    }
    applyWalkFrame(petNode, now);
    if (!isLite()) {
      state.rafId = requestAnimationFrame(patrolTick);
    }
  }

  function startPatrol() {
    var petNode = document.getElementById('qm-card-pet');
    if (!petNode || guiCfg().petOnCard === false) return;
    applyWalkFrame(petNode, (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now());
    if (!state.rafId && !document.hidden && !isLite()) {
      state.rafId = requestAnimationFrame(patrolTick);
    }
  }

  function renderCardPet(S) {
    if (!window.ZCursor || !ZCursor.renderPetSVG) return '';
    var pState = 'move';
    var cls = 'qm-card-pet';
    var bubble = '';
    if (S && S.answered) {
      if (state.lastOk === true) {
        pState = 'happy';
        cls += ' is-happy';
        bubble = S.streak >= 3 ? ('Combo ×' + S.streak + '! ✨') : 'Giỏi quá! 💖';
      } else if (state.lastOk === false) {
        pState = 'sad';
        cls += ' is-sad';
        bubble = state.lastLost >= 2 ? 'Đừng buồn nha 🌱' : 'Cố lên nè 💪';
      }
    } else if (S && S.frozen) {
      pState = 'idle';
      bubble = 'Đang ngưng đọng ❄️';
    }
    var initPt = pointOnCardPerimeter(state.cardW, state.cardH, state.walkDist);
    return '<div class="' + cls + '" id="qm-card-pet" aria-hidden="true" style="transform:translate3d(' + initPt.x.toFixed(1) + 'px,' + initPt.y.toFixed(1) + 'px,0)">' +
      (bubble ? '<span class="qm-pet-react">' + esc(bubble) + '</span>' : '') +
      '<div class="qm-pet-actor" style="transform:scaleX(' + initPt.faceX + ')">' + ZCursor.renderPetSVG({ state: pState, size: 46 }) + '</div>' +
    '</div>';
  }

  function afterRender(streak) {
    startPatrol();
    if (state.renderedSeq === state.seq) return;
    state.renderedSeq = state.seq;
    if (guiCfg().streakFx === false) return;
    var pill = document.getElementById('qm-streak-pill');
    if (!pill) return;
    if (state.lastEvent === 'break') {
      pill.classList.add('qms-shake-mend');
      return;
    }
    if (state.lastEvent === 'hit' && streak >= 1) {
      pill.classList.add('qms-pop');
      if (streak >= 2 && !isLite()) {
        var t = getTier(streak);
        var count = Math.min(12, 4 + t.lv * 2);
        for (var i = 0; i < count; i++) {
          var sp = document.createElement('span');
          sp.className = 'qms-spark';
          var ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
          var dist = 26 + Math.random() * 28;
          sp.style.setProperty('--dx', Math.round(Math.cos(ang) * dist) + 'px');
          sp.style.setProperty('--dy', Math.round(Math.sin(ang) * dist - 6) + 'px');
          sp.style.setProperty('--rot', Math.round((Math.random() - 0.5) * 90) + 'deg');
          sp.textContent = t.bursts[i % t.bursts.length];
          pill.appendChild(sp);
          sp.addEventListener('animationend', function () { if (this.parentNode) this.parentNode.removeChild(this); });
        }
      }
    }
  }

  /* Cập nhật trực tiếp thú linh đang đi dạo quanh khung GUI khi người dùng đổi model/đuôi/trang bị hoặc bật lại công tắc */
  window.addEventListener('zls:gui', function () {
    var petNode = document.getElementById('qm-card-pet');
    if (petNode) {
      var actor = petNode.querySelector('.qm-pet-actor');
      if (actor) actor.dataset.pk = '';
      startPatrol();
    }
  });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) { state.lastTick = 0; startPatrol(); }
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', injectStyle);
  else injectStyle();

  window.QMStreak = {
    reset: reset,
    onNextQuestion: onNextQuestion,
    onHit: onHit,
    onBreak: onBreak,
    renderTopPill: renderTopPill,
    renderBanner: renderBanner,
    renderCardBadge: renderCardBadge,
    renderCardPet: renderCardPet,
    afterRender: afterRender
  };
})();
