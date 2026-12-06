/*! zls-cursor.js — Hệ thống Con trỏ Băng Tinh, Thú Linh Nguyên Tố Kết Hợp & Tùy chỉnh GUI Bài Làm
 *  • 8 Model Thú Linh Chibi SVG nguyên bản kết hợp tự do với 7 Đuôi Nguyên Tố & 7 Trang Bị Dễ Thương!
 *  • Menu 2 ngăn tiện lợi: [🖱️ Cài đặt chuột] & [🎨 GUI bài làm] (đồng bộ trực tiếp với Quizgame & Đề Cương).
 *  • Siêu tối ưu: tự dừng hoàn toàn vòng lặp rAF (0% CPU/GPU) ngay khi chuột đứng yên & tự mờ sau 2s nghỉ.
 */
(function () {
  'use strict';
  if (window.ZCursor) return;

  var coarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);
  var reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function isLite() { return !!(document.documentElement.classList.contains('zls-lite') || (window.ZPerf && window.ZPerf.lite)); }

  var STORE_KEY = 'zls_cursor_v6';
  var LEGACY_KEY = 'zls_cursor_v5';
  var GUI_KEY = 'zls_quiz_gui_v1';

  /* 8 Loài Thú Linh Chibi (ánh xạ tự động ID cũ sang model mới) */
  var ANIMAL_ALIAS = { corgi: 'wolf', fox: 'kitsune', panda: 'redpanda', hamster: 'deer', morpho: 'dragon' };
  var ANIMALS = [
    { id: 'cat',      name: 'Mèo Tinh Vân', defTail: 'nebula',  scarf: '#f5d0fe', burst: ['🌸', '🐾', '💜'], paw: true },
    { id: 'kitsune',  name: 'Cáo Cửu Vĩ',   defTail: 'solar',   scarf: '#fecdd3', burst: ['🌟', '🔥', '🧡'], paw: true },
    { id: 'bunny',    name: 'Thỏ Anh Đào',  defTail: 'sakura',  scarf: '#fbcfe8', burst: ['🌸', '💗', '🥕'], paw: true },
    { id: 'wolf',     name: 'Sói Băng Tuyết',defTail: 'frost',  scarf: '#bae6fd', burst: ['❄️', '🐾', '💎'], paw: true },
    { id: 'redpanda', name: 'Gấu Trúc Đỏ',  defTail: 'emerald', scarf: '#bbf7d0', burst: ['🍃', '🧡', '✨'], paw: true },
    { id: 'dragon',   name: 'Rồng Pha Lê',  defTail: 'frost',   scarf: '#c7d2fe', burst: ['💠', '✨', '🌊'], paw: false },
    { id: 'penguin',  name: 'Cánh Cụt Sao', defTail: 'nebula',  scarf: '#fde68a', burst: ['⭐', '❄️', '🔮'], paw: false },
    { id: 'deer',     name: 'Hươu Rừng Sớm',defTail: 'sakura',  scarf: '#dcfce7', burst: ['🌸', '🍃', '💛'], paw: false }
  ];

  var TAILS = [
    { id: 'auto',    name: 'Theo loài', icon: '✨' },
    { id: 'solar',   name: 'Lửa Sao',   icon: '🔥' },
    { id: 'nebula',  name: 'Tinh Vân',  icon: '🌌' },
    { id: 'frost',   name: 'Băng Tinh', icon: '❄️' },
    { id: 'sakura',  name: 'Anh Đào',   icon: '🌸' },
    { id: 'emerald', name: 'Lá Ngọc',   icon: '🍃' },
    { id: 'rainbow', name: 'Ngân Hà',   icon: '🌈' },
    { id: 'none',    name: 'Tắt đuôi',  icon: '➖' }
  ];

  var GEARS = [
    { id: 'auto',    name: 'Mặc định',  icon: '🧣' },
    { id: 'crown',   name: 'Vương miện',icon: '👑' },
    { id: 'wizard',  name: 'Phù thủy',  icon: '🎩' },
    { id: 'wreath',  name: 'Vòng hoa',  icon: '🌸' },
    { id: 'goggles', name: 'Phi công',  icon: '🥽' },
    { id: 'bellbow', name: 'Nơ chuông', icon: '🔔' },
    { id: 'halo',    name: 'Cánh tiên', icon: '😇' }
  ];

  var PALETTES = [
    { id: 'aurora',  name: 'Cực Quang', hues: [262, 192, 162] },
    { id: 'sakura',  name: 'Anh Đào',   hues: [336, 352, 295] },
    { id: 'solar',   name: 'Hoàng Kim', hues: [42,  24,  55]  },
    { id: 'emerald', name: 'Ngọc Lục',  hues: [156, 178, 135] },
    { id: 'rainbow', name: 'Cầu Vồng',  hues: null }
  ];

  var POINTERS = [
    { id: 'frost',  name: 'Băng Tinh', icon: '❄️' },
    { id: 'sakura', name: 'Hoa Đào',   icon: '🌸' },
    { id: 'prism',  name: 'Tinh Vân',  icon: '💠' },
    { id: 'wand',   name: 'Đũa Sao',   icon: '🪄' },
    { id: 'paw',    name: 'Đệm Mèo',   icon: '🐾' },
    { id: 'dot',    name: 'Chấm Tròn', icon: '⚪' }
  ];

  var GUI_THEMES = [
    { id: 'nebula',  name: 'Tinh Vân',   icon: '🌌', desc: 'Kính vũ trụ tím lam' },
    { id: 'frost',   name: 'Băng Tinh',  icon: '❄️', desc: 'Pha lê băng phát sáng' },
    { id: 'sakura',  name: 'Anh Đào',    icon: '🌸', desc: 'Hồng phấn mộng mơ' },
    { id: 'kitsune', name: 'Lửa Sao',    icon: '🔥', desc: 'Hoàng kim cửu vĩ ấm' },
    { id: 'emerald', name: 'Rừng Ngọc',  icon: '🍃', desc: 'Ngọc lục bảo đom đóm' },
    { id: 'royal',   name: 'Ngân Hà',    icon: '👑', desc: 'Viền cầu vồng thần thoại' }
  ];

  var GUI_OPTS = [
    { id: 'soft',    name: 'Bo mềm',     icon: '🫧' },
    { id: 'crystal', name: 'Pha lê',     icon: '💎' },
    { id: 'neon',    name: 'Viền Neon',  icon: '⚡' },
    { id: 'pill',    name: 'Viên thuốc', icon: '💊' }
  ];

  var GUI_BARS = [
    { id: 'comet',   name: 'Sao băng',   icon: '☄️' },
    { id: 'aurora',  name: 'Cực quang',  icon: '🌈' },
    { id: 'minimal', name: 'Tối giản',   icon: '➖' }
  ];

  /* ═══════════════════════════════════════════════════════════════════════
   * BỘ VẼ MODEL THÚ LINH CHIBI NGUYÊN TỐ KẾT HỢP (0 xung đột ID Gradient)
   * ═══════════════════════════════════════════════════════════════════════ */
  function renderTailLayer(tailId) {
    switch (tailId) {
      case 'solar': /* Đuôi Cửu Vĩ Lửa Sao Hoàng Kim */
        return '<g class="zpet-tail">' +
          '<path d="M35 39 C47 39 54 27 49 14 C46 19 43 20 42 15 C38 22 36 30 34 36 Z" fill="#f97316" stroke="#7c2d12" stroke-width="1.5" stroke-linejoin="round"/>' +
          '<path d="M35 39 C44 37 49 28 46 18 C43 23 40 25 36 35 Z" fill="#fbbf24"/>' +
          '<path d="M34 35 C42 30 44 21 40 12 C37 18 34 24 33 33 Z" fill="#fde047" opacity=".9"/>' +
          '<path d="M45 21 L46.2 23.6 L49 24.4 L46.4 25.6 L45.5 28.2 L44.3 25.6 L41.7 24.6 L44.2 23.5 Z" fill="#fffbeb"/>' +
          '<circle cx="48" cy="14" r="1.4" fill="#fef08a"/>' +
        '</g>';
      case 'nebula': /* Đuôi Tinh Vân Tím Sao Đêm */
        return '<g class="zpet-tail">' +
          '<path d="M34 39 C48 40 54 28 48 16 C45 12 39 14 39 19 C39 23 36 29 33 35 Z" fill="#7c3aed" stroke="#2e1065" stroke-width="1.5" stroke-linejoin="round"/>' +
          '<path d="M35 38 C45 37 49 28 45 19 C42 17 39 20 38 25 C37 30 35 34 34 37 Z" fill="#a855f7"/>' +
          '<circle cx="44" cy="22" r="4.2" fill="#c084fc" opacity=".65"/>' +
          '<circle cx="41" cy="29" r="3.2" fill="#38bdf8" opacity=".55"/>' +
          '<path d="M45.5 18 L46.5 20.4 L49 21.2 L46.5 22.1 L45.5 24.5 L44.5 22.1 L42 21.2 L44.5 20.4 Z" fill="#fef08a"/>' +
          '<circle cx="41" cy="27" r="1.1" fill="#ffffff"/>' +
        '</g>';
      case 'frost': /* Đuôi Băng Tinh Pha Lê */
        return '<g class="zpet-tail">' +
          '<path d="M34 38 L46 15 L45 25 L52 21 L45 33 L50 34 L36 40 Z" fill="#38bdf8" stroke="#0c4a6e" stroke-width="1.45" stroke-linejoin="round"/>' +
          '<path d="M35 37 L44 19 L43 27 L48 25 L42 35 Z" fill="#bae6fd"/>' +
          '<path d="M36 36 L42 23 L41 30 Z" fill="#ffffff" opacity=".9"/>' +
          '<path d="M48 14 L49 16.5 L51.5 17.5 L49 18.5 L48 21 L47 18.5 L44.5 17.5 L47 16.5 Z" fill="#e0f2fe"/>' +
        '</g>';
      case 'sakura': /* Đuôi Hoa Anh Đào Bay */
        return '<g class="zpet-tail">' +
          '<path d="M34 39 C47 40 53 29 48 18 C44 14 38 17 38 23 C37 28 35 33 33 36 Z" fill="#f472b6" stroke="#831843" stroke-width="1.45" stroke-linejoin="round"/>' +
          '<path d="M35 38 C45 38 49 29 45 20 C42 18 39 21 38 27 Z" fill="#fbcfe8"/>' +
          '<g transform="translate(44,23)"><circle cx="0" cy="-2.4" r="1.9" fill="#fff1f2"/><circle cx="2.3" cy="-0.7" r="1.9" fill="#fff1f2"/><circle cx="1.4" cy="2" r="1.9" fill="#fff1f2"/><circle cx="-1.4" cy="2" r="1.9" fill="#fff1f2"/><circle cx="-2.3" cy="-0.7" r="1.9" fill="#fff1f2"/><circle cx="0" cy="0" r="1.2" fill="#fde047"/></g>' +
          '<circle cx="40" cy="31" r="1.5" fill="#ffe4e6"/>' +
        '</g>';
      case 'emerald': /* Đuôi Lá Ngọc Rừng Xanh */
        return '<g class="zpet-tail">' +
          '<path d="M34 39 C47 39 53 27 47 16 C42 15 38 20 37 26 C36 31 34 35 33 37 Z" fill="#10b981" stroke="#064e3b" stroke-width="1.45" stroke-linejoin="round"/>' +
          '<path d="M35 38 C44 36 48 28 45 19 C41 20 38 25 36 35 Z" fill="#6ee7b7"/>' +
          '<path d="M43 21 C47 19 49 22 46 25 C43 26 42 23 43 21 Z" fill="#bef264" stroke="#14532d" stroke-width="0.9"/>' +
          '<circle cx="41" cy="29" r="1.3" fill="#fef08a"/>' +
        '</g>';
      case 'rainbow': /* Đuôi Ngân Hà Cầu Vồng */
        return '<g class="zpet-tail">' +
          '<path d="M34 39 C48 40 54 28 48 15 C44 15 41 19 40 24 C38 30 35 34 33 37 Z" fill="#f472b6" stroke="#3b0764" stroke-width="1.45" stroke-linejoin="round"/>' +
          '<path d="M35 38 C46 37 50 27 46 18 C43 19 41 23 38 32 Z" fill="#fde047"/>' +
          '<path d="M35 38 C43 35 46 27 44 21 C41 23 39 28 36 36 Z" fill="#38bdf8"/>' +
          '<path d="M46 15 L47.2 17.8 L50 18.8 L47.2 19.8 L46 22.6 L44.8 19.8 L42 18.8 L44.8 17.8 Z" fill="#ffffff"/>' +
        '</g>';
      default:
        return '';
    }
  }

  function renderBackGear(gearId) {
    if (gearId !== 'halo') return '';
    return '<g class="zpet-wings">' +
      /* Đôi cánh tiên pha lê hai bên lưng */
      '<path d="M13 31 C3 25 2 33 9 36 C5 38 7 42 14 38 Z" fill="#e0f2fe" stroke="#6366f1" stroke-width="1.2" opacity=".92"/>' +
      '<path d="M35 31 C45 25 46 33 39 36 C43 38 41 42 34 38 Z" fill="#e0f2fe" stroke="#6366f1" stroke-width="1.2" opacity=".92"/>' +
    '</g>';
  }

  function renderNeckGear(gearId, defaultScarf) {
    if (gearId === 'bellbow') {
      return '<g class="zpet-neck">' +
        '<path d="M15 35 C20 37.5 28 37.5 33 35" fill="none" stroke="#dc2626" stroke-width="3.2" stroke-linecap="round"/>' +
        '<path d="M19 36 L14 39.5 L17 42 L22 37.5 Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.1" stroke-linejoin="round"/>' +
        '<path d="M29 36 L34 39.5 L31 42 L26 37.5 Z" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.1" stroke-linejoin="round"/>' +
        '<circle cx="24" cy="38" r="3.1" fill="#fbbf24" stroke="#78350f" stroke-width="1.2"/>' +
        '<line x1="22.3" y1="38.5" x2="25.7" y2="38.5" stroke="#78350f" stroke-width="1"/>' +
        '<circle cx="24" cy="39.6" r="0.9" fill="#78350f"/>' +
      '</g>';
    }
    return '<g class="zpet-neck">' +
      '<path d="M14.5 34.5 C19 37 29 37 33.5 34.5 C34.5 37.8 31.5 40 24 40 C16.5 40 13.5 37.8 14.5 34.5 Z" fill="' + defaultScarf + '" stroke="#3b2854" stroke-width="1.5" stroke-linejoin="round"/>' +
      '<circle cx="26.5" cy="37.2" r="2.2" fill="#fef08a" stroke="#3b2854" stroke-width="1"/>' +
    '</g>';
  }

  function renderHeadGear(gearId) {
    switch (gearId) {
      case 'crown':
        return '<g class="zpet-hat">' +
          '<path d="M16.5 13.5 L18 6.2 L21.8 10.2 L24 4.8 L26.2 10.2 L30 6.2 L31.5 13.5 Z" fill="#fbbf24" stroke="#78350f" stroke-width="1.4" stroke-linejoin="round"/>' +
          '<rect x="16.5" y="12.5" width="15" height="2.6" rx="1.2" fill="#fde047" stroke="#78350f" stroke-width="1.2"/>' +
          '<circle cx="24" cy="10.8" r="1.3" fill="#f43f5e"/><circle cx="19.6" cy="11.2" r="1" fill="#38bdf8"/><circle cx="28.4" cy="11.2" r="1" fill="#38bdf8"/>' +
        '</g>';
      case 'wizard':
        return '<g class="zpet-hat">' +
          '<ellipse cx="24" cy="14" rx="13.5" ry="3.4" fill="#4c1d95" stroke="#1e1b4b" stroke-width="1.4"/>' +
          '<path d="M14.5 13.5 C16.5 6.5 21.5 2.5 29.5 2 C27.5 6 28.5 9.5 33.5 13.5 Z" fill="#6d28d9" stroke="#1e1b4b" stroke-width="1.4" stroke-linejoin="round"/>' +
          '<path d="M15.8 12.8 C20 14.2 28 14.2 32.2 12.8" fill="none" stroke="#fbbf24" stroke-width="2.2" stroke-linecap="round"/>' +
          '<path d="M24 6.2 L24.9 8.2 L27 8.8 L24.9 9.5 L24 11.5 L23.1 9.5 L21 8.8 L23.1 8.2 Z" fill="#fde047"/>' +
        '</g>';
      case 'wreath':
        return '<g class="zpet-hat">' +
          '<path d="M12.5 15.5 Q24 11.5 35.5 15.5" fill="none" stroke="#4ade80" stroke-width="2.4" stroke-linecap="round"/>' +
          '<circle cx="15.5" cy="14.6" r="2.6" fill="#fbcfe8" stroke="#9d174d" stroke-width="0.9"/><circle cx="15.5" cy="14.6" r="0.9" fill="#fde047"/>' +
          '<circle cx="24" cy="13.2" r="3" fill="#f9a8d4" stroke="#9d174d" stroke-width="0.9"/><circle cx="24" cy="13.2" r="1.1" fill="#fef08a"/>' +
          '<circle cx="32.5" cy="14.6" r="2.6" fill="#fbcfe8" stroke="#9d174d" stroke-width="0.9"/><circle cx="32.5" cy="14.6" r="0.9" fill="#fde047"/>' +
        '</g>';
      case 'goggles':
        return '<g class="zpet-hat">' +
          '<path d="M11.5 16.8 Q24 14.2 36.5 16.8" fill="none" stroke="#78350f" stroke-width="2.6" stroke-linecap="round"/>' +
          '<ellipse cx="18.8" cy="15.8" rx="4.6" ry="3.5" fill="#d97706" stroke="#451a03" stroke-width="1.3"/>' +
          '<ellipse cx="18.8" cy="15.8" rx="3.1" ry="2.2" fill="#7dd3fc"/><circle cx="17.8" cy="15" r="0.9" fill="#ffffff"/>' +
          '<ellipse cx="29.2" cy="15.8" rx="4.6" ry="3.5" fill="#d97706" stroke="#451a03" stroke-width="1.3"/>' +
          '<ellipse cx="29.2" cy="15.8" rx="3.1" ry="2.2" fill="#7dd3fc"/><circle cx="28.2" cy="15" r="0.9" fill="#ffffff"/>' +
        '</g>';
      case 'halo':
        return '<g class="zpet-hat">' +
          '<ellipse cx="24" cy="5.2" rx="8.5" ry="2.3" fill="none" stroke="#fde047" stroke-width="2.3"/>' +
          '<ellipse cx="24" cy="5.2" rx="8.5" ry="2.3" fill="none" stroke="#ffffff" stroke-width="0.9" opacity=".85"/>' +
        '</g>';
      default:
        return '';
    }
  }

  function renderEyesAndMouth(state, eyeColor, noseType) {
    var eyes = '', mouth = '', fx = '';
    if (state === 'move') {
      eyes = '<path d="M15.2 24.5 Q18 21.2 20.8 24.5" fill="none" stroke="#3b2854" stroke-width="2.2" stroke-linecap="round"/>' +
             '<path d="M27.2 24.5 Q30 21.2 32.8 24.5" fill="none" stroke="#3b2854" stroke-width="2.2" stroke-linecap="round"/>';
      mouth = noseType === 'beak'
        ? '<polygon points="21.5,25.2 26.5,25.2 24,29.2" fill="#fbbf24" stroke="#78350f" stroke-width="1.2" stroke-linejoin="round"/>'
        : '<path d="M21.2 27 Q24 30.8 26.8 27 Z" fill="#fb7185" stroke="#3b2854" stroke-width="1.4" stroke-linejoin="round"/>';
    } else if (state === 'click' || state === 'happy') {
      eyes = '<path d="M15.2 22.8 L19.8 24.4 L15.2 26" fill="none" stroke="#3b2854" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>' +
             '<path d="M32.8 22.8 L28.2 24.4 L32.8 26" fill="none" stroke="#3b2854" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>';
      mouth = noseType === 'beak'
        ? '<polygon points="21,25 27,25 24,29.8" fill="#f59e0b" stroke="#78350f" stroke-width="1.2" stroke-linejoin="round"/>'
        : '<path d="M20.6 26.8 Q24 31.6 27.4 26.8 Z" fill="#f43f5e" stroke="#3b2854" stroke-width="1.45" stroke-linejoin="round"/>';
      fx = '<path d="M8 12 L9 14.2 L11.2 15 L9 15.8 L8 18 L7 15.8 L4.8 15 L7 14.2 Z" fill="#fde047"/>';
    } else if (state === 'sad') {
      eyes = '<ellipse cx="18" cy="24.5" rx="2.7" ry="3" fill="#311b47"/><ellipse cx="18" cy="25" rx="1.8" ry="1.9" fill="' + eyeColor + '"/><circle cx="17.2" cy="23.3" r="1.05" fill="#fff"/>' +
             '<ellipse cx="30" cy="24.5" rx="2.7" ry="3" fill="#311b47"/><ellipse cx="30" cy="25" rx="1.8" ry="1.9" fill="' + eyeColor + '"/><circle cx="29.2" cy="23.3" r="1.05" fill="#fff"/>' +
             '<path d="M14.8 20.8 Q17.8 22.2 20.2 20.5" fill="none" stroke="#3b2854" stroke-width="1.5" stroke-linecap="round"/>' +
             '<path d="M33.2 20.8 Q30.2 22.2 27.8 20.5" fill="none" stroke="#3b2854" stroke-width="1.5" stroke-linecap="round"/>' +
             '<ellipse cx="15.4" cy="27.4" rx="1.3" ry="1.9" fill="#7dd3fc"/><ellipse cx="32.6" cy="27.4" rx="1.3" ry="1.9" fill="#7dd3fc"/>';
      mouth = noseType === 'beak'
        ? '<polygon points="22,26 26,26 24,28.4" fill="#fbbf24" stroke="#78350f" stroke-width="1.2" stroke-linejoin="round"/>'
        : '<path d="M21.4 28.8 Q24 26.6 26.6 28.8" fill="none" stroke="#3b2854" stroke-width="1.6" stroke-linecap="round"/>';
    } else {
      eyes = '<ellipse cx="18" cy="24.2" rx="2.75" ry="3.15" fill="#2e1065"/><ellipse cx="18" cy="24.8" rx="1.95" ry="2.05" fill="' + eyeColor + '"/><circle cx="17" cy="22.9" r="1.05" fill="#ffffff"/><circle cx="19" cy="25.6" r="0.55" fill="#ffffff"/>' +
             '<ellipse cx="30" cy="24.2" rx="2.75" ry="3.15" fill="#2e1065"/><ellipse cx="30" cy="24.8" rx="1.95" ry="2.05" fill="' + eyeColor + '"/><circle cx="29" cy="22.9" r="1.05" fill="#ffffff"/><circle cx="31" cy="25.6" r="0.55" fill="#ffffff"/>';
      mouth = noseType === 'beak'
        ? '<polygon points="21.6,25.2 26.4,25.2 24,28.4" fill="#fbbf24" stroke="#78350f" stroke-width="1.2" stroke-linejoin="round"/>'
        : '<circle cx="24" cy="25.8" r="1.05" fill="#f472b6"/><path d="M21.4 27.2 Q24 29.2 24 27.1 Q24 29.2 26.6 27.2" fill="none" stroke="#3b2854" stroke-width="1.55" stroke-linecap="round"/>';
    }
    return '<ellipse cx="13.5" cy="27.5" rx="2.5" ry="1.35" fill="#f472b6" opacity=".8"/>' +
           '<ellipse cx="34.5" cy="27.5" rx="2.5" ry="1.35" fill="#f472b6" opacity=".8"/>' +
           eyes + mouth + fx;
  }

  function renderSpeciesBody(id, state) {
    switch (id) {
      case 'kitsune': /* Cáo Cửu Vĩ Tinh Tú */
        return '<path d="M14 35 C13 41 16 44 24 44 C32 44 35 41 34 35 Z" fill="#fb923c" stroke="#431407" stroke-width="1.7"/>' +
          '<path d="M18.5 36 C19 41.5 29 41.5 29.5 36 Z" fill="#fff7ed"/>' +
          '<path d="M10.5 19 L6.5 5.5 L19.5 12.5 Z" fill="#fb923c" stroke="#431407" stroke-width="1.8" stroke-linejoin="round"/>' +
          '<path d="M8.4 8.8 L6.5 5.5 L10.8 7.5 Z" fill="#431407"/><path d="M11.5 16.5 L9.8 10.2 L16.8 13.2 Z" fill="#fed7aa"/>' +
          '<path d="M37.5 19 L41.5 5.5 L28.5 12.5 Z" fill="#fb923c" stroke="#431407" stroke-width="1.8" stroke-linejoin="round"/>' +
          '<path d="M39.6 8.8 L41.5 5.5 L37.2 7.5 Z" fill="#431407"/><path d="M36.5 16.5 L38.2 10.2 L31.2 13.2 Z" fill="#fed7aa"/>' +
          '<path d="M9.5 23 C5 24.5 5.5 29 9.5 30 C7 32 9 34.5 13 34.2 C16.5 36.2 31.5 36.2 35 34.2 C39 34.5 41 32 38.5 30 C42.5 29 43 24.5 38.5 23 C37.5 14.5 29.5 11.2 24 11.2 C18.5 11.2 10.5 14.5 9.5 23 Z" fill="#fb923c" stroke="#431407" stroke-width="1.8" stroke-linejoin="round"/>' +
          '<path d="M12 27.5 C15 24 19.5 25.5 24 25.5 C28.5 25.5 33 24 36 27.5 C35 33.5 30.5 35.5 24 35.5 C17.5 35.5 13 33.5 12 27.5 Z" fill="#fffbeb"/>' +
          '<path d="M24 14.2 L25.4 17.4 L24 19.6 L22.6 17.4 Z" fill="#ef4444"/>' +
          '<ellipse cx="18.5" cy="43.2" rx="3.1" ry="2" fill="#fff7ed" stroke="#431407" stroke-width="1.4"/>' +
          '<ellipse cx="29.5" cy="43.2" rx="3.1" ry="2" fill="#fff7ed" stroke="#431407" stroke-width="1.4"/>' +
          renderEyesAndMouth(state, '#f59e0b', 'normal');

      case 'bunny': /* Thỏ Hoa Anh Đào */
        return '<path d="M14.5 35 C13.5 41 16.5 44 24 44 C31.5 44 34.5 41 33.5 35 Z" fill="#fffbfc" stroke="#4a1d46" stroke-width="1.7"/>' +
          '<path d="M15.5 15 C13 3.5 18.5 1.8 21 12.5 Z" fill="#ffffff" stroke="#4a1d46" stroke-width="1.75" stroke-linejoin="round"/>' +
          '<path d="M16.8 13.5 C15.2 5.8 18.2 4.8 19.7 12.2 Z" fill="#fbcfe8"/>' +
          '<path d="M32.5 15 C35 3.5 29.5 1.8 27 12.5 Z" fill="#ffffff" stroke="#4a1d46" stroke-width="1.75" stroke-linejoin="round"/>' +
          '<path d="M31.2 13.5 C32.8 5.8 29.8 4.8 28.3 12.2 Z" fill="#fbcfe8"/>' +
          '<path d="M10.5 24 C7.5 26 8 31.5 12.5 33.5 C16 36.2 32 36.2 35.5 33.5 C40 31.5 40.5 26 37.5 24 C36.8 15.5 30 12 24 12 C18 12 11.2 15.5 10.5 24 Z" fill="#ffffff" stroke="#4a1d46" stroke-width="1.8" stroke-linejoin="round"/>' +
          '<ellipse cx="18.5" cy="43.2" rx="3.3" ry="2.1" fill="#fff1f2" stroke="#4a1d46" stroke-width="1.4"/>' +
          '<ellipse cx="29.5" cy="43.2" rx="3.3" ry="2.1" fill="#fff1f2" stroke="#4a1d46" stroke-width="1.4"/>' +
          renderEyesAndMouth(state, '#ec4899', 'normal');

      case 'wolf': /* Sói Băng Tuyết */
        return '<path d="M14 35 C13 41 16 44 24 44 C32 44 35 41 34 35 Z" fill="#94a3b8" stroke="#1e293b" stroke-width="1.7"/>' +
          '<path d="M18 35.5 C18.5 41.5 29.5 41.5 30 35.5 Z" fill="#f8fafc"/>' +
          '<path d="M11 18.5 L8 5.8 L19.5 12.2 Z" fill="#94a3b8" stroke="#1e293b" stroke-width="1.8" stroke-linejoin="round"/>' +
          '<path d="M12 16 L10.2 9.5 L16.8 12.8 Z" fill="#e0f2fe"/>' +
          '<path d="M37 18.5 L40 5.8 L28.5 12.2 Z" fill="#94a3b8" stroke="#1e293b" stroke-width="1.8" stroke-linejoin="round"/>' +
          '<path d="M36 16 L37.8 9.5 L31.2 12.8 Z" fill="#e0f2fe"/>' +
          '<path d="M9.5 22.5 C5.5 24 6 28.5 9.5 29.8 C7.5 32 9.5 34.5 13.5 34 C17 36 31 36 34.5 34 C38.5 34.5 40.5 32 38.5 29.8 C42 28.5 42.5 24 38.5 22.5 C37.5 14.5 29.5 11 24 11 C18.5 11 10.5 14.5 9.5 22.5 Z" fill="#94a3b8" stroke="#1e293b" stroke-width="1.8" stroke-linejoin="round"/>' +
          '<path d="M12.5 24 C14.5 19.5 19.5 19.5 21.5 23.2 L24 25 L26.5 23.2 C28.5 19.5 33.5 19.5 35.5 24 C36 31.5 31 35.5 24 35.5 C17 35.5 12 31.5 12.5 24 Z" fill="#f8fafc"/>' +
          '<ellipse cx="18.5" cy="43.2" rx="3.1" ry="2" fill="#f8fafc" stroke="#1e293b" stroke-width="1.4"/>' +
          '<ellipse cx="29.5" cy="43.2" rx="3.1" ry="2" fill="#f8fafc" stroke="#1e293b" stroke-width="1.4"/>' +
          renderEyesAndMouth(state, '#0ea5e9', 'normal');

      case 'redpanda': /* Gấu Trúc Đỏ Lá Ngọc */
        return '<path d="M14 35 C13 41 16 44 24 44 C32 44 35 41 34 35 Z" fill="#ea580c" stroke="#431407" stroke-width="1.7"/>' +
          '<circle cx="12" cy="13.5" r="5.2" fill="#fff7ed" stroke="#431407" stroke-width="1.7"/><circle cx="12" cy="14" r="2.8" fill="#9a3412"/>' +
          '<circle cx="36" cy="13.5" r="5.2" fill="#fff7ed" stroke="#431407" stroke-width="1.7"/><circle cx="36" cy="14" r="2.8" fill="#9a3412"/>' +
          '<path d="M10 23.5 C6.5 25.5 7 31 12 33.5 C16 36 32 36 36 33.5 C41 31 41.5 25.5 38 23.5 C37 15 30 11.5 24 11.5 C18 11.5 11 15 10 23.5 Z" fill="#ea580c" stroke="#431407" stroke-width="1.8" stroke-linejoin="round"/>' +
          '<ellipse cx="18.2" cy="19.5" rx="2.3" ry="1.5" fill="#fffbeb"/><ellipse cx="29.8" cy="19.5" rx="2.3" ry="1.5" fill="#fffbeb"/>' +
          '<path d="M12.5 28 C15 24.5 19.5 25.2 24 25.2 C28.5 25.2 33 24.5 35.5 28 C34.5 33.5 30 35.5 24 35.5 C18 35.5 13.5 33.5 12.5 28 Z" fill="#fff7ed"/>' +
          '<ellipse cx="18.5" cy="43.2" rx="3.2" ry="2" fill="#431407"/><ellipse cx="29.5" cy="43.2" rx="3.2" ry="2" fill="#431407"/>' +
          renderEyesAndMouth(state, '#92400e', 'normal');

      case 'dragon': /* Rồng Thủy Tinh Pha Lê */
        return '<path d="M12 32 L4.5 25.5 L7.5 33 L4.5 36.5 L13 36.5 Z" fill="#a5f3fc" stroke="#1e3a8a" stroke-width="1.3" stroke-linejoin="round"/>' +
          '<path d="M36 32 L43.5 25.5 L40.5 33 L43.5 36.5 L35 36.5 Z" fill="#a5f3fc" stroke="#1e3a8a" stroke-width="1.3" stroke-linejoin="round"/>' +
          '<path d="M14.5 35 C13.5 41 16.5 44 24 44 C31.5 44 34.5 41 33.5 35 Z" fill="#93c5fd" stroke="#1e3a8a" stroke-width="1.7"/>' +
          '<path d="M18.5 35.5 C19 41.8 29 41.8 29.5 35.5 Z" fill="#eff6ff"/>' +
          '<path d="M16.5 13 L13.5 5.2 L18 8.5 L19.5 5.8 L19.8 12.2 Z" fill="#fde047" stroke="#78350f" stroke-width="1.3" stroke-linejoin="round"/>' +
          '<path d="M31.5 13 L34.5 5.2 L30 8.5 L28.5 5.8 L28.2 12.2 Z" fill="#fde047" stroke="#78350f" stroke-width="1.3" stroke-linejoin="round"/>' +
          '<path d="M10.5 20 L6 16.5 L9.5 24.5 Z" fill="#bae6fd" stroke="#1e3a8a" stroke-width="1.5" stroke-linejoin="round"/>' +
          '<path d="M37.5 20 L42 16.5 L38.5 24.5 Z" fill="#bae6fd" stroke="#1e3a8a" stroke-width="1.5" stroke-linejoin="round"/>' +
          '<path d="M11 23.5 C8.5 26 9.5 32 14 34 C17.5 36 30.5 36 34 34 C38.5 32 39.5 26 37 23.5 C36 15 30 11.5 24 11.5 C18 11.5 12 15 11 23.5 Z" fill="#dbeafe" stroke="#1e3a8a" stroke-width="1.8" stroke-linejoin="round"/>' +
          '<polygon points="24,14 25.8,16.8 24,19.4 22.2,16.8" fill="#38bdf8"/>' +
          '<ellipse cx="18.5" cy="43.2" rx="3.1" ry="2" fill="#dbeafe" stroke="#1e3a8a" stroke-width="1.4"/>' +
          '<ellipse cx="29.5" cy="43.2" rx="3.1" ry="2" fill="#dbeafe" stroke="#1e3a8a" stroke-width="1.4"/>' +
          renderEyesAndMouth(state, '#2563eb', 'normal');

      case 'penguin': /* Cánh Cụt Phù Thủy Sao */
        return '<path d="M12 31 C7.5 34 7.5 39 12.5 39.5 Z" fill="#312e81" stroke="#1e1b4b" stroke-width="1.5" stroke-linejoin="round"/>' +
          '<path d="M36 31 C40.5 34 40.5 39 35.5 39.5 Z" fill="#312e81" stroke="#1e1b4b" stroke-width="1.5" stroke-linejoin="round"/>' +
          '<path d="M11.5 24 C10.5 14.5 16.5 11 24 11 C31.5 11 37.5 14.5 36.5 24 C37.5 35 33.5 43.5 24 43.5 C14.5 43.5 10.5 35 11.5 24 Z" fill="#312e81" stroke="#1e1b4b" stroke-width="1.8" stroke-linejoin="round"/>' +
          '<path d="M14 24.5 C14 19.5 19.5 19.5 24 22.5 C28.5 19.5 34 19.5 34 24.5 C34.5 34.5 30.5 42 24 42 C17.5 42 13.5 34.5 14 24.5 Z" fill="#ffffff"/>' +
          '<ellipse cx="18.5" cy="43.4" rx="3.4" ry="1.9" fill="#fbbf24" stroke="#78350f" stroke-width="1.3"/>' +
          '<ellipse cx="29.5" cy="43.4" rx="3.4" ry="1.9" fill="#fbbf24" stroke="#78350f" stroke-width="1.3"/>' +
          renderEyesAndMouth(state, '#6366f1', 'beak');

      case 'deer': /* Hươu Sao Rừng Sớm */
        return '<path d="M14.5 35 C13.5 41 16.5 44 24 44 C31.5 44 34.5 41 33.5 35 Z" fill="#f59e0b" stroke="#451a03" stroke-width="1.7"/>' +
          '<circle cx="17.5" cy="39.5" r="1.1" fill="#fef3c7"/><circle cx="30.5" cy="39.5" r="1.1" fill="#fef3c7"/>' +
          '<path d="M17.5 12.5 L14.5 4.8 M16 8.5 L12.5 7.5 M16.8 9.8 L19.5 6.8" fill="none" stroke="#78350f" stroke-width="2.1" stroke-linecap="round"/>' +
          '<path d="M30.5 12.5 L33.5 4.8 M32 8.5 L35.5 7.5 M31.2 9.8 L28.5 6.8" fill="none" stroke="#78350f" stroke-width="2.1" stroke-linecap="round"/>' +
          '<circle cx="14.5" cy="4.8" r="1.7" fill="#fbcfe8"/><circle cx="33.5" cy="4.8" r="1.7" fill="#fbcfe8"/>' +
          '<path d="M11.5 17.5 C5 15 4.5 20.5 10.5 22 Z" fill="#fbbf24" stroke="#451a03" stroke-width="1.6"/><path d="M36.5 17.5 C43 15 43.5 20.5 37.5 22 Z" fill="#fbbf24" stroke="#451a03" stroke-width="1.6"/>' +
          '<path d="M11 23.5 C8.5 26 9.5 32 14 34 C17.5 36 30.5 36 34 34 C38.5 32 39.5 26 37 23.5 C36 15 30 11.8 24 11.8 C18 11.8 12 15 11 23.5 Z" fill="#fbbf24" stroke="#451a03" stroke-width="1.8" stroke-linejoin="round"/>' +
          '<path d="M14 28 C16.5 25 20.5 25.5 24 25.5 C27.5 25.5 31.5 25 34 28 C33 33.5 29.5 35.5 24 35.5 C18.5 35.5 15 33.5 14 28 Z" fill="#fffbeb"/>' +
          '<ellipse cx="18.5" cy="43.2" rx="3" ry="1.9" fill="#78350f"/><ellipse cx="29.5" cy="43.2" rx="3" ry="1.9" fill="#78350f"/>' +
          renderEyesAndMouth(state, '#b45309', 'normal');

      default: /* 'cat' — Mèo Nyan Tinh Vân */
        return '<path d="M14.5 35 C13.5 41 16.5 44 24 44 C31.5 44 34.5 41 33.5 35 Z" fill="#ffffff" stroke="#3b2854" stroke-width="1.7"/>' +
          '<path d="M10.5 19 L7.2 5.8 L19.2 12.5 Z" fill="#ffffff" stroke="#3b2854" stroke-width="1.85" stroke-linejoin="round"/>' +
          '<path d="M11.5 16.2 L9.6 9.4 L16.5 12.8 Z" fill="#fbcfe8"/>' +
          '<path d="M37.5 19 L40.8 5.8 L28.8 12.5 Z" fill="#ffffff" stroke="#3b2854" stroke-width="1.85" stroke-linejoin="round"/>' +
          '<path d="M36.5 16.2 L38.4 9.4 L31.5 12.8 Z" fill="#fbcfe8"/>' +
          '<path d="M9.5 22.5 C5 23.8 5 27.8 9 28.8 C6.2 30.2 7.2 33 12 33 C15.5 35.8 32.5 35.8 36 33 C40.8 33 41.8 30.2 39 28.8 C43 27.8 43 23.8 38.5 22.5 C37.5 14.5 29 11 24 11 C19 11 10.5 14.5 9.5 22.5 Z" fill="#ffffff" stroke="#3b2854" stroke-width="1.85" stroke-linejoin="round"/>' +
          '<path d="M11 20 C12 14.5 17 12 20 12.5 C18 16.5 15 19 11 20 Z" fill="#ddd6fe" opacity=".85"/>' +
          '<path d="M37 20 C36 14.5 31 12 28 12.5 C30 16.5 33 19 37 20 Z" fill="#fbcfe8" opacity=".75"/>' +
          '<path d="M21.2 11.5 L22.6 8.4 L24.2 11 L25.8 8.2 L26.8 11.5" fill="#ffffff" stroke="#3b2854" stroke-width="1.55" stroke-linejoin="round"/>' +
          '<ellipse cx="18.5" cy="43.2" rx="3.2" ry="2" fill="#ffffff" stroke="#3b2854" stroke-width="1.4"/>' +
          '<ellipse cx="29.5" cy="43.2" rx="3.2" ry="2" fill="#ffffff" stroke="#3b2854" stroke-width="1.4"/>' +
          renderEyesAndMouth(state, '#8b5cf6', 'normal');
    }
  }

  function findAnimalSpec(id) {
    var norm = ANIMAL_ALIAS[id] || id || 'cat';
    for (var i = 0; i < ANIMALS.length; i++) if (ANIMALS[i].id === norm) return ANIMALS[i];
    return ANIMALS[0];
  }

  function renderPetSVG(opts) {
    var o = opts || {};
    var spec = findAnimalSpec(o.animal || cfg.animal);
    var tailId = (o.tail !== undefined ? o.tail : cfg.tail) || 'auto';
    if (tailId === 'auto') tailId = spec.defTail;
    var gearId = (o.gear !== undefined ? o.gear : cfg.gear) || 'auto';
    var state = o.state || 'idle';
    var sz = o.size || 38;
    return '<svg class="zcur-pet-svg" viewBox="0 0 54 48" width="' + sz + '" height="' + Math.round(sz * 48 / 54) + '" aria-hidden="true" style="overflow:visible">' +
      renderTailLayer(tailId) +
      renderBackGear(gearId) +
      renderSpeciesBody(spec.id, state) +
      renderNeckGear(gearId, spec.scarf) +
      renderHeadGear(gearId) +
    '</svg>';
  }

  /* Bộ SVG đầu con trỏ nghệ thuật (tâm mũi click chuẩn tại góc trên-trái 2,2) */
  var POINTER_SVGS = {
    frost: {
      normal: '<svg viewBox="0 0 36 36" width="32" height="32">' +
        '<path d="M2 2 L11.5 4.2 L7.6 7.6 L4.2 11.5 Z" fill="#e0f2fe" stroke="#0c4a6e" stroke-width="1.4" stroke-linejoin="round"/>' +
        '<path d="M3.5 3.5 L8.8 4.8 L6.5 6.5 Z" fill="#ffffff"/>' +
        '<g transform="translate(19.5,19.5)">' +
          '<g fill="#bae6fd" stroke="#0369a1" stroke-width="1.15" stroke-linejoin="round">' +
            '<path d="M0 -12.5 C2.4 -7.5 2.4 -3.5 0 0 C-2.4 -3.5 -2.4 -7.5 0 -12.5 Z"/><path d="M0 12.5 C2.4 7.5 2.4 3.5 0 0 C-2.4 3.5 -2.4 7.5 0 12.5 Z"/>' +
            '<path d="M-12.5 0 C-7.5 -2.4 -3.5 -2.4 0 0 C-3.5 2.4 -7.5 2.4 -12.5 0 Z"/><path d="M12.5 0 C7.5 -2.4 3.5 -2.4 0 0 C3.5 2.4 7.5 2.4 12.5 0 Z"/>' +
            '<path d="M-8.8 -8.8 C-4.2 -6.8 -2.2 -4.2 0 0 C-4.2 -2.2 -6.8 -4.2 -8.8 -8.8 Z"/><path d="M8.8 -8.8 C6.8 -4.2 4.2 -2.2 0 0 C2.2 -4.2 4.2 -6.8 8.8 -8.8 Z"/>' +
            '<path d="M-8.8 8.8 C-6.8 4.2 -4.2 2.2 0 0 C-2.2 4.2 -4.2 6.8 -8.8 8.8 Z"/><path d="M8.8 8.8 C4.2 6.8 2.2 4.2 0 0 C4.2 2.2 6.8 4.2 8.8 8.8 Z"/>' +
          '</g>' +
          '<circle cx="0" cy="0" r="3.8" fill="#e0f2fe" stroke="#0284c7" stroke-width="1"/>' +
          '<circle cx="-1.3" cy="-1.2" r="1.1" fill="#ffffff"/><circle cx="1.4" cy="-0.8" r="1" fill="#7dd3fc"/><circle cx="0.2" cy="1.5" r="1" fill="#ffffff"/>' +
        '</g></svg>',
      hover: '<svg viewBox="0 0 38 38" width="34" height="34">' +
        '<path d="M5.5 2.2 C6.8 2.2 7.6 3.2 7.6 4.6 L7.6 7.2 C8.8 6.8 10.2 7.4 10.6 8.6 C11.7 8.5 12.8 9.3 12.8 10.6 L12.8 13.4 C12.8 15.6 10.8 17.2 8.2 17.2 L6.2 17.2 C4.2 17.2 2.6 15.5 2.6 13.4 L2.6 9.8 C2.6 8.7 3.5 8 4.4 8.2 L4.4 4.6 C4.4 3.2 4.6 2.2 5.5 2.2 Z" fill="#f0f9ff" stroke="#0c4a6e" stroke-width="1.35" stroke-linejoin="round"/>' +
        '<path d="M4.6 14.5 L10.8 14.5" stroke="#38bdf8" stroke-width="1.3" stroke-linecap="round"/>' +
        '<path d="M21 5 L22.2 8.2 L25.4 9.4 L22.2 10.6 L21 13.8 L19.8 10.6 L16.6 9.4 L19.8 8.2 Z" fill="#ffffff" stroke="#0284c7" stroke-width="0.9"/>' +
        '<path d="M8.5 22 L9.5 24.6 L12.1 25.6 L9.5 26.6 L8.5 29.2 L7.5 26.6 L4.9 25.6 L7.5 24.6 Z" fill="#e0f2fe" stroke="#0284c7" stroke-width="0.9"/>' +
        '<g transform="translate(22.5,23)">' +
          '<g fill="#7dd3fc" stroke="#075985" stroke-width="1.1" stroke-linejoin="round">' +
            '<path d="M0 -11 C2.1 -6.5 2.1 -3 0 0 C-2.1 -3 -2.1 -6.5 0 -11 Z"/><path d="M0 11 C2.1 6.5 2.1 3 0 0 C-2.1 3 -2.1 6.5 0 11 Z"/>' +
            '<path d="M-11 0 C-6.5 -2.1 -3 -2.1 0 0 C-3 2.1 -6.5 2.1 -11 0 Z"/><path d="M11 0 C6.5 -2.1 3 -2.1 0 0 C3 2.1 6.5 2.1 11 0 Z"/>' +
            '<path d="M-7.8 -7.8 C-3.8 -6 -2 -3.8 0 0 C-3.8 -2 -6 -3.8 -7.8 -7.8 Z"/><path d="M7.8 -7.8 C6 -3.8 3.8 -2 0 0 C2 -3.8 3.8 -6 7.8 -7.8 Z"/>' +
            '<path d="M-7.8 7.8 C-6 3.8 -3.8 2 0 0 C-2 3.8 -3.8 6 -7.8 7.8 Z"/><path d="M7.8 7.8 C3.8 6 2 3.8 0 0 C3.8 2 6 3.8 7.8 7.8 Z"/>' +
          '</g>' +
          '<circle cx="0" cy="0" r="3.2" fill="#ffffff"/>' +
        '</g></svg>'
    },
    sakura: {
      normal: '<svg viewBox="0 0 36 36" width="32" height="32">' +
        '<path d="M2 2 L11.5 4.4 L7.5 7.5 L4.4 11.5 Z" fill="#fce7f3" stroke="#831843" stroke-width="1.4" stroke-linejoin="round"/>' +
        '<g transform="translate(19.5,19.5)">' +
          '<path d="M0 -11.5 C4 -9 4.5 -3.5 0 0 C-4.5 -3.5 -4 -9 0 -11.5 Z" fill="#fbcfe8" stroke="#9d174d" stroke-width="1.15"/>' +
          '<path transform="rotate(72)" d="M0 -11.5 C4 -9 4.5 -3.5 0 0 C-4.5 -3.5 -4 -9 0 -11.5 Z" fill="#fbcfe8" stroke="#9d174d" stroke-width="1.15"/>' +
          '<path transform="rotate(144)" d="M0 -11.5 C4 -9 4.5 -3.5 0 0 C-4.5 -3.5 -4 -9 0 -11.5 Z" fill="#f9a8d4" stroke="#9d174d" stroke-width="1.15"/>' +
          '<path transform="rotate(216)" d="M0 -11.5 C4 -9 4.5 -3.5 0 0 C-4.5 -3.5 -4 -9 0 -11.5 Z" fill="#f9a8d4" stroke="#9d174d" stroke-width="1.15"/>' +
          '<path transform="rotate(288)" d="M0 -11.5 C4 -9 4.5 -3.5 0 0 C-4.5 -3.5 -4 -9 0 -11.5 Z" fill="#fbcfe8" stroke="#9d174d" stroke-width="1.15"/>' +
          '<circle cx="0" cy="0" r="3.1" fill="#fef08a" stroke="#ca8a04" stroke-width="1"/>' +
        '</g></svg>',
      hover: '<svg viewBox="0 0 38 38" width="34" height="34">' +
        '<path d="M2 2 L12.5 4.8 L8.2 8.2 L4.8 12.5 Z" fill="#ffffff" stroke="#9d174d" stroke-width="1.4" stroke-linejoin="round"/>' +
        '<path d="M22 4.5 L23.1 7.5 L26.1 8.6 L23.1 9.7 L22 12.7 L20.9 9.7 L17.9 8.6 L20.9 7.5 Z" fill="#fef08a" stroke="#be185d" stroke-width="0.9"/>' +
        '<g transform="translate(21.5,22) rotate(18)">' +
          '<path d="M0 -12 C4.2 -9.5 4.8 -3.5 0 0 C-4.8 -3.5 -4.2 -9.5 0 -12 Z" fill="#f472b6" stroke="#831843" stroke-width="1.15"/>' +
          '<path transform="rotate(72)" d="M0 -12 C4.2 -9.5 4.8 -3.5 0 0 C-4.8 -3.5 -4.2 -9.5 0 -12 Z" fill="#fbcfe8" stroke="#831843" stroke-width="1.15"/>' +
          '<path transform="rotate(144)" d="M0 -12 C4.2 -9.5 4.8 -3.5 0 0 C-4.8 -3.5 -4.2 -9.5 0 -12 Z" fill="#f472b6" stroke="#831843" stroke-width="1.15"/>' +
          '<path transform="rotate(216)" d="M0 -12 C4.2 -9.5 4.8 -3.5 0 0 C-4.8 -3.5 -4.2 -9.5 0 -12 Z" fill="#fbcfe8" stroke="#831843" stroke-width="1.15"/>' +
          '<path transform="rotate(288)" d="M0 -12 C4.2 -9.5 4.8 -3.5 0 0 C-4.8 -3.5 -4.2 -9.5 0 -12 Z" fill="#f9a8d4" stroke="#831843" stroke-width="1.15"/>' +
          '<circle cx="0" cy="0" r="3.4" fill="#fffbeb"/>' +
        '</g></svg>'
    },
    prism: {
      normal: '<svg viewBox="0 0 34 34" width="30" height="30">' +
        '<path d="M2 2 L27 11.5 L16.2 15.2 L12.5 26 Z" fill="#c4b5fd" stroke="#1e1b4b" stroke-width="1.6" stroke-linejoin="round"/>' +
        '<path d="M2 2 L27 11.5 L16.2 15.2 Z" fill="#e0f2fe"/>' +
        '<polygon points="21,20 24,23 21,26 18,23" fill="#67e8f9" stroke="#1e1b4b" stroke-width="1.1"/>' +
      '</svg>',
      hover: '<svg viewBox="0 0 36 36" width="32" height="32">' +
        '<path d="M2 2 L29 11 L17 15.5 L12 28 Z" fill="#e879f9" stroke="#1e1b4b" stroke-width="1.6" stroke-linejoin="round"/>' +
        '<path d="M2 2 L29 11 L17 15.5 Z" fill="#fef08a"/>' +
        '<path d="M23 19 L24.5 22.5 L28 24 L24.5 25.5 L23 29 L21.5 25.5 L18 24 L21.5 22.5 Z" fill="#ffffff" stroke="#4c1d95" stroke-width="1"/>' +
      '</svg>'
    },
    wand: {
      normal: '<svg viewBox="0 0 36 36" width="32" height="32">' +
        '<line x1="11" y1="11" x2="29" y2="29" stroke="#f5d0fe" stroke-width="4" stroke-linecap="round"/>' +
        '<line x1="11" y1="11" x2="29" y2="29" stroke="#7e22ce" stroke-width="1.8" stroke-linecap="round"/>' +
        '<path d="M9.5 2 L12 7.2 L17.6 8 L13.4 11.8 L14.5 17.4 L9.5 14.6 L4.5 17.4 L5.6 11.8 L1.4 8 L7 7.2 Z" fill="#fde047" stroke="#713f12" stroke-width="1.3" stroke-linejoin="round"/>' +
        '<circle cx="9.5" cy="10" r="2" fill="#ffffff"/>' +
      '</svg>',
      hover: '<svg viewBox="0 0 36 36" width="34" height="34">' +
        '<line x1="11" y1="11" x2="30" y2="30" stroke="#fbcfe8" stroke-width="4.4" stroke-linecap="round"/>' +
        '<line x1="11" y1="11" x2="30" y2="30" stroke="#9333ea" stroke-width="1.8" stroke-linecap="round"/>' +
        '<path d="M9.5 1.5 L12.4 7 L18.4 7.8 L13.9 12 L15.1 18 L9.5 15 L3.9 18 L5.1 12 L0.6 7.8 L6.6 7 Z" fill="#fef08a" stroke="#a21caf" stroke-width="1.35" stroke-linejoin="round"/>' +
        '<path d="M25 6 L26.2 9 L29.2 10.2 L26.2 11.4 L25 14.4 L23.8 11.4 L20.8 10.2 L23.8 9 Z" fill="#67e8f9"/>' +
      '</svg>'
    },
    paw: {
      normal: '<svg viewBox="0 0 36 36" width="31" height="31">' +
        '<path d="M2 2 L10 4.2 L6.8 6.8 L4.2 10 Z" fill="#fff1f2" stroke="#4c1d95" stroke-width="1.3" stroke-linejoin="round"/>' +
        '<g transform="translate(19,19) rotate(-22)">' +
          '<circle cx="0" cy="0" r="10.5" fill="#fffaf5" stroke="#4c1d95" stroke-width="1.5"/>' +
          '<ellipse cx="0" cy="3" rx="5" ry="3.8" fill="#f9a8d4"/>' +
          '<circle cx="-5.2" cy="-3" r="2.2" fill="#f9a8d4"/><circle cx="-1.7" cy="-5.2" r="2.2" fill="#f9a8d4"/><circle cx="2" cy="-5.2" r="2.2" fill="#f9a8d4"/><circle cx="5.2" cy="-3" r="2.2" fill="#f9a8d4"/>' +
        '</g></svg>',
      hover: '<svg viewBox="0 0 36 36" width="33" height="33">' +
        '<path d="M2 2 L11 4.5 L7.2 7.2 L4.5 11 Z" fill="#fde047" stroke="#4c1d95" stroke-width="1.3" stroke-linejoin="round"/>' +
        '<g transform="translate(19.5,19.5) rotate(-12) scale(1.06)">' +
          '<circle cx="0" cy="0" r="10.5" fill="#fdf2f8" stroke="#7c3aed" stroke-width="1.6"/>' +
          '<ellipse cx="0" cy="3" rx="5.2" ry="4" fill="#f472b6"/>' +
          '<circle cx="-5.2" cy="-3" r="2.3" fill="#f472b6"/><circle cx="-1.7" cy="-5.2" r="2.3" fill="#f472b6"/><circle cx="2" cy="-5.2" r="2.3" fill="#f472b6"/><circle cx="5.2" cy="-3" r="2.3" fill="#f472b6"/>' +
        '</g></svg>'
    }
  };

  function loadCfg() {
    var def = { mode: 'both', animal: 'cat', tail: 'auto', gear: 'auto', palette: 'aurora', pointer: 'frost', size: 1 };
    try {
      var raw = localStorage.getItem(STORE_KEY) || localStorage.getItem(LEGACY_KEY);
      if (!raw) return def;
      var p = JSON.parse(raw);
      if (p && typeof p === 'object') {
        if (['off', 'trail', 'animal', 'both'].indexOf(p.mode) >= 0) def.mode = p.mode;
        var mapped = ANIMAL_ALIAS[p.animal] || p.animal;
        if (ANIMALS.some(function (a) { return a.id === mapped; })) def.animal = mapped;
        if (TAILS.some(function (t) { return t.id === p.tail; })) def.tail = p.tail;
        if (GEARS.some(function (g) { return g.id === p.gear; })) def.gear = p.gear;
        if (PALETTES.some(function (c) { return c.id === p.palette; })) def.palette = p.palette;
        if (POINTERS.some(function (pt) { return pt.id === p.pointer; })) def.pointer = p.pointer;
        var sz = parseFloat(p.size);
        if (isFinite(sz) && sz >= 0.75 && sz <= 1.45) def.size = sz;
      }
    } catch (e) {}
    return def;
  }

  function saveCfg(c) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(c)); } catch (e) {}
  }

  function loadGuiCfg() {
    var def = { theme: 'nebula', optStyle: 'crystal', barStyle: 'comet', petOnCard: true, streakFx: true };
    try {
      var raw = localStorage.getItem(GUI_KEY);
      if (!raw) return def;
      var p = JSON.parse(raw);
      if (p && typeof p === 'object') {
        if (GUI_THEMES.some(function (t) { return t.id === p.theme; })) def.theme = p.theme;
        if (GUI_OPTS.some(function (o) { return o.id === p.optStyle; })) def.optStyle = p.optStyle;
        if (GUI_BARS.some(function (b) { return b.id === p.barStyle; })) def.barStyle = p.barStyle;
        if (typeof p.petOnCard === 'boolean') def.petOnCard = p.petOnCard;
        if (typeof p.streakFx === 'boolean') def.streakFx = p.streakFx;
      }
    } catch (e) {}
    return def;
  }

  function saveGuiCfg(g) {
    try { localStorage.setItem(GUI_KEY, JSON.stringify(g)); } catch (e) {}
  }

  var cfg = loadCfg();
  var guiCfg = loadGuiCfg();
  var activeTab = 'cursor';

  function applyGuiRootAttrs() {
    var root = document.documentElement;
    root.setAttribute('data-zgui-theme', guiCfg.theme || 'nebula');
    root.setAttribute('data-zgui-opt', guiCfg.optStyle || 'crystal');
    root.setAttribute('data-zgui-bar', guiCfg.barStyle || 'comet');
    root.setAttribute('data-zgui-pet', guiCfg.petOnCard ? '1' : '0');
    root.setAttribute('data-zgui-sfx', guiCfg.streakFx ? '1' : '0');
  }
  applyGuiRootAttrs();

  function emitGuiChange() {
    applyGuiRootAttrs();
    try {
      window.dispatchEvent(new CustomEvent('zls:gui', { detail: { gui: Object.assign({}, guiCfg), cursor: Object.assign({}, cfg) } }));
    } catch (e) {}
  }

  function getAnimal() { return findAnimalSpec(cfg.animal); }
  function getPalette() {
    for (var i = 0; i < PALETTES.length; i++) if (PALETTES[i].id === cfg.palette) return PALETTES[i];
    return PALETTES[0];
  }

  function disableLegacyCursor() {
    if (coarse) return;
    document.documentElement.classList.remove('has-cursor');
    ['cursor-dot', 'cursor-ring', 'cursor-glow', 'halo', 'dot'].forEach(function (id) {
      var n = document.getElementById(id);
      if (n) { n.style.display = 'none'; n.setAttribute('data-zcur-hidden', '1'); }
    });
  }

  var CSS = [
    'html.zcur-hide-native,html.zcur-hide-native *:not(input):not(textarea):not(select):not([contenteditable="true"]):not(.rte-field){cursor:none!important}',
    'html.zcur-hide-native input,html.zcur-hide-native textarea,html.zcur-hide-native [contenteditable="true"],html.zcur-hide-native .rte-field{cursor:text!important}',
    '#zcur-cv{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none!important;z-index:2147483640;display:block;transition:opacity .5s ease}',
    '#zcur-pet{position:fixed;left:0;top:0;pointer-events:none!important;z-index:2147483641;will-change:transform,opacity;opacity:0;transition:opacity .24s ease;user-select:none;-webkit-user-select:none;filter:drop-shadow(0 4px 10px rgba(0,0,0,.35))}',
    '#zcur-pet.on{opacity:1}',
    '#zcur-pet-in{display:flex;align-items:center;justify-content:center;line-height:1;transform-origin:50% 65%;transition:filter .15s}',
    '#zcur-pet-in svg{width:calc(40px * var(--zcs,1));height:auto;display:block}',
    '#zcur-pet.hover #zcur-pet-in{filter:drop-shadow(0 0 9px rgba(167,139,250,.85))}',
    '#zcur-tip-dot{position:fixed;left:0;top:0;pointer-events:none!important;z-index:2147483642;opacity:0;will-change:transform,opacity;transition:opacity .22s ease}',
    '#zcur-tip-dot.is-dot{width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;background:#fff;box-shadow:0 0 10px #a78bfa,0 0 3px #22d3ee}',
    '#zcur-tip-dot.is-dot.hover{width:12px;height:12px;margin:-6px 0 0 -6px;background:#67e8f9}',
    '#zcur-tip-dot.is-svg{margin:-2px 0 0 -2px;filter:drop-shadow(0 0 8px rgba(125,211,252,.65)) drop-shadow(0 2px 6px rgba(0,0,0,.45))}',
    '#zcur-tip-dot.is-svg svg{display:block;transform:scale(var(--zcs,1));transform-origin:2px 2px;transition:transform .14s cubic-bezier(.34,1.56,.64,1)}',
    '#zcur-tip-dot.is-svg.down svg{transform:scale(calc(var(--zcs,1) * .86))}',
    '#zcur-tip-dot.on{opacity:1}',
    'html.zcur-idle #zcur-tip-dot.on{opacity:.14!important;transition:opacity .55s ease}',
    'html.zcur-idle #zcur-pet.on{opacity:.16!important;transition:opacity .55s ease}',
    'html.zcur-idle #zcur-cv{opacity:.15!important}',
    '#zcur-fab{position:fixed;right:14px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:85;width:42px;height:42px;padding:0;border-radius:14px;border:1px solid rgba(196,181,253,.45);background:linear-gradient(145deg,rgba(30,27,68,.9),rgba(15,18,42,.92));backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);color:#eef0ff;display:grid;place-items:center;cursor:pointer;box-shadow:0 10px 26px rgba(15,10,40,.48),inset 0 1px 0 rgba(255,255,255,.22);opacity:0;pointer-events:none;transform:scale(.76) translateY(6px);transition:opacity .22s ease,transform .22s cubic-bezier(.34,1.5,.64,1),border-color .2s,box-shadow .2s}',
    '#zcur-fab.peek{opacity:.94;pointer-events:auto;transform:scale(1) translateY(0)}',
    '#zcur-fab.peek:hover{opacity:1;transform:scale(1.09) rotate(-4deg);border-color:#f9a8d4;box-shadow:0 12px 28px rgba(168,85,247,.45),inset 0 1px 0 rgba(255,255,255,.35)}',
    '#zcur-fab svg{width:28px;height:28px;display:block;overflow:visible;filter:drop-shadow(0 2px 5px rgba(0,0,0,.3))}',
    'html.zcur-idle #zcur-fab:not(.open){opacity:0!important;pointer-events:none!important;transform:scale(.76) translateY(6px)!important}',
    '#zcur-pop{position:fixed;right:16px;bottom:calc(64px + env(safe-area-inset-bottom,0px));z-index:2147483500;width:min(94vw,356px);max-height:min(80vh,560px);overflow-y:auto;overscroll-behavior:contain;padding:14px 15px 16px;border-radius:22px;background:linear-gradient(160deg,rgba(20,24,52,.97),rgba(10,12,28,.98));border:1px solid rgba(167,139,250,.42);box-shadow:0 26px 64px rgba(0,0,0,.68),0 0 32px rgba(124,58,237,.22);color:#eef0ff;font:500 12.5px/1.45 Inter,system-ui,-apple-system,sans-serif;display:none;backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)}',
    '#zcur-pop::-webkit-scrollbar{width:5px}#zcur-pop::-webkit-scrollbar-thumb{background:rgba(167,139,250,.35);border-radius:99px}',
    '#zcur-pop.show{display:block;animation:zcurPop .24s cubic-bezier(.22,1,.36,1) both}',
    '@keyframes zcurPop{from{opacity:0;transform:translateY(10px) scale(.95)}to{opacity:1;transform:none}}',
    '.zcur-hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;font-weight:800;font-size:14px}',
    '.zcur-x{border:0;background:rgba(255,255,255,.09);color:#cfd3f5;width:27px;height:27px;border-radius:50%;cursor:pointer;font-size:13px;transition:background .15s}',
    '.zcur-x:hover{background:rgba(244,63,94,.28);color:#fff}',
    /* Thanh chuyển 2 Menu: Cài đặt chuột | GUI bài làm */
    '.zcur-tabs{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:4px;border-radius:13px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);margin-bottom:11px}',
    '.zcur-tabs button{border:0;background:transparent;color:#a5aedc;border-radius:9px;padding:8px 8px;font:700 12.5px inherit;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;transition:all .18s}',
    '.zcur-tabs button.on{background:linear-gradient(135deg,#7c3aed,#06b6d4);color:#fff;box-shadow:0 4px 14px rgba(124,58,237,.42)}',
    '.zcur-pane{display:none}.zcur-pane.on{display:block;animation:zcurFade .18s ease}',
    '@keyframes zcurFade{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}',
    /* Ô xem trước trực tiếp Thú linh kết hợp */
    '.zcur-preview{display:flex;align-items:center;gap:12px;padding:9px 12px;border-radius:14px;background:radial-gradient(circle at 22% 50%,rgba(167,139,250,.22),rgba(15,23,42,.55));border:1px solid rgba(196,181,253,.24);margin-bottom:8px}',
    '.zcur-pv-box{width:54px;height:48px;display:grid;place-items:center;flex-shrink:0;animation:zcurFloat 2.6s ease-in-out infinite}',
    '@keyframes zcurFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-3.5px)}}',
    '.zcur-pv-meta b{display:block;font-size:13px;color:#fff}',
    '.zcur-pv-meta span{display:block;font-size:11.5px;color:#a5b4fc;margin-top:1px}',
    '.zcur-lbl{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#9aa2d8;margin:10px 0 6px}',
    '.zcur-seg{display:grid;grid-template-columns:repeat(4,1fr);gap:5px}',
    '.zcur-seg button,.zcur-grid button,.zcur-pals button,.zcur-chips button{border:1px solid rgba(255,255,255,.11);background:rgba(255,255,255,.045);color:#dfe3ff;border-radius:10px;padding:6.5px 4px;font:600 11.5px inherit;cursor:pointer;transition:all .16s}',
    '.zcur-seg button:hover,.zcur-grid button:hover,.zcur-pals button:hover,.zcur-chips button:hover{border-color:rgba(167,139,250,.5);background:rgba(124,58,237,.13)}',
    '.zcur-seg button.on,.zcur-grid button.on,.zcur-pals button.on,.zcur-chips button.on{background:linear-gradient(135deg,#7c3aed,#06b6d4);border-color:transparent;color:#fff;box-shadow:0 4px 14px rgba(124,58,237,.38)}',
    '.zcur-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}',
    '.zcur-grid button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:6px 3px;font-size:10.5px;line-height:1.15;text-align:center}',
    '.zcur-grid button i{font-style:normal;font-size:18px;line-height:1;display:grid;place-items:center;min-height:28px}',
    '.zcur-chips{display:grid;grid-template-columns:repeat(4,1fr);gap:5px}',
    '.zcur-chips button{display:flex;align-items:center;justify-content:center;gap:4px;padding:6px 4px;font-size:11px;white-space:nowrap}',
    '.zcur-pals{display:flex;gap:5px;flex-wrap:wrap}',
    '.zcur-pals button{flex:1;min-width:54px;padding:6px 6px;font-size:11px}',
    '.zcur-rng{width:100%;accent-color:#8b5cf6;margin-top:2px}',
    '.zcur-gui-themes{display:grid;grid-template-columns:repeat(2,1fr);gap:6px}',
    '.zcur-gui-themes button{border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.045);color:#eef0ff;border-radius:12px;padding:8px 9px;text-align:left;cursor:pointer;display:flex;align-items:center;gap:8px;transition:all .16s;font:inherit}',
    '.zcur-gui-themes button:hover{border-color:rgba(167,139,250,.5)}',
    '.zcur-gui-themes button.on{background:linear-gradient(135deg,rgba(124,58,237,.42),rgba(6,182,212,.32));border-color:#67e8f9;box-shadow:0 4px 14px rgba(6,182,212,.25)}',
    '.zcur-gui-themes button em{font-style:normal;font-size:19px;flex-shrink:0}',
    '.zcur-gui-themes button b{display:block;font-size:12px;font-weight:700;color:#fff}',
    '.zcur-gui-themes button small{display:block;font-size:10.5px;color:#b4bce8;line-height:1.2}',
    '.zcur-tog{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:11px;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.1);margin-top:7px;cursor:pointer;width:100%;color:#eef0ff;font:600 12px inherit;text-align:left}',
    '.zcur-tog i{width:34px;height:19px;border-radius:99px;background:rgba(255,255,255,.18);position:relative;flex-shrink:0;transition:background .18s}',
    '.zcur-tog i::after{content:"";position:absolute;top:2px;left:2px;width:15px;height:15px;border-radius:50%;background:#fff;transition:transform .18s}',
    '.zcur-tog.on i{background:linear-gradient(90deg,#8b5cf6,#06b6d4)}',
    '.zcur-tog.on i::after{transform:translateX(15px)}',
    '.zcur-note{margin-top:9px;padding:7px 10px;border-radius:10px;background:rgba(124,58,237,.13);border:1px solid rgba(167,139,250,.25);font-size:11px;color:#cbd5ff}',
    /* Hiệu ứng tint nhẹ cho cả bên Giải Đề Cương khi đổi chủ đề GUI */
    'html[data-zgui-theme="frost"] .fold{border-color:rgba(56,189,248,.32)}',
    'html[data-zgui-theme="sakura"] .fold{border-color:rgba(244,114,182,.32)}',
    'html[data-zgui-theme="kitsune"] .fold{border-color:rgba(251,146,60,.32)}',
    'html[data-zgui-theme="emerald"] .fold{border-color:rgba(16,185,129,.32)}',
    'html.zls-lite #zcur-pet{filter:none}'
  ].join('\n');

  var cv, ctx, petEl, petIn, tipEl, fabEl, popEl, pvBox, pvMetaTitle, pvMetaSub;
  var dpr = 1, vw = 0, vh = 0;
  var mx = -200, my = -200, tx = -200, ty = -200, px = -200, py = -200;
  var vx = 0, vy = 0, facing = 1, hoverInteractive = false, overText = false, isDown = false, clickUntil = 0;
  var visible = false, rafId = 0, hueTick = 250, lastMoveAt = 0, lastPawAt = 0, idleFadeT = 0;
  var trail = [];
  var particles = [];

  function armIdleFade() {
    if (coarse) return;
    document.documentElement.classList.remove('zcur-idle');
    clearTimeout(idleFadeT);
    if (cfg.mode === 'off') return;
    idleFadeT = setTimeout(function () {
      if (!isDown) document.documentElement.classList.add('zcur-idle');
    }, 2000);
  }

  function updateTipVisual() {
    if (!tipEl || coarse) return;
    var ptr = cfg.pointer || 'frost';
    tipEl.style.setProperty('--zcs', String(cfg.size));
    if (ptr === 'dot' || !POINTER_SVGS[ptr]) {
      if (tipEl.dataset.zp !== 'dot') {
        tipEl.dataset.zp = 'dot';
        tipEl.className = 'is-dot' + (tipEl.classList.contains('on') ? ' on' : '') + (hoverInteractive ? ' hover' : '');
        tipEl.textContent = '';
      }
      return;
    }
    var stKey = ptr + ':' + (hoverInteractive ? 'hover' : 'normal');
    if (tipEl.dataset.zp !== stKey) {
      tipEl.dataset.zp = stKey;
      tipEl.classList.remove('is-dot');
      tipEl.classList.add('is-svg');
      tipEl.innerHTML = hoverInteractive ? POINTER_SVGS[ptr].hover : POINTER_SVGS[ptr].normal;
    }
    tipEl.classList.toggle('down', isDown);
  }

  function resize() {
    if (!cv) return;
    dpr = Math.min(window.devicePixelRatio || 1, isLite() ? 1 : 1.75);
    vw = window.innerWidth;
    vh = window.innerHeight;
    cv.width = Math.max(1, Math.floor(vw * dpr));
    cv.height = Math.max(1, Math.floor(vh * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function currentHue(offset) {
    var pal = getPalette();
    if (!pal.hues) return (hueTick + (offset || 0)) % 360;
    var t = ((hueTick * 0.025) + (offset || 0) * 0.01) % pal.hues.length;
    var i = Math.floor(t), nxt = (i + 1) % pal.hues.length, f = t - i;
    return pal.hues[i] + (pal.hues[nxt] - pal.hues[i]) * f;
  }

  var FAB_CUTE_SVG =
    '<svg viewBox="0 0 36 36" aria-hidden="true">' +
      '<g transform="translate(16.5,19.5) rotate(-14)">' +
        '<circle cx="0" cy="0" r="11.2" fill="#fdf2f8" stroke="#4c1d95" stroke-width="1.6"/>' +
        '<ellipse cx="0" cy="3.2" rx="5.4" ry="4" fill="#f472b6"/>' +
        '<circle cx="-5.4" cy="-3.2" r="2.3" fill="#f472b6"/><circle cx="-1.8" cy="-5.6" r="2.3" fill="#f472b6"/>' +
        '<circle cx="2" cy="-5.6" r="2.3" fill="#f472b6"/><circle cx="5.4" cy="-3.2" r="2.3" fill="#f472b6"/>' +
      '</g>' +
      '<path d="M27.5 4.5 L29.1 8.5 L33.1 10.1 L29.1 11.7 L27.5 15.7 L25.9 11.7 L21.9 10.1 L25.9 8.5 Z" fill="#fef08a" stroke="#7e22ce" stroke-width="1.1" stroke-linejoin="round"/>' +
      '<circle cx="8" cy="8.5" r="1.8" fill="#67e8f9"/>' +
    '</svg>';

  function applyModeClasses() {
    if (coarse) return;
    disableLegacyCursor();
    var active = cfg.mode !== 'off';
    var showAnimal = cfg.mode === 'animal' || cfg.mode === 'both';
    document.documentElement.classList.toggle('zcur-hide-native', active && !overText);
    if (cv) cv.style.display = active ? 'block' : 'none';
    if (petEl) {
      petEl.style.setProperty('--zcs', String(cfg.size));
      petEl.classList.toggle('on', active && showAnimal && visible && !overText);
    }
    if (tipEl) {
      tipEl.classList.toggle('on', active && visible && !overText);
      updateTipVisual();
    }
    if (fabEl && !fabEl.dataset.zfab) {
      fabEl.dataset.zfab = '1';
      fabEl.innerHTML = FAB_CUTE_SVG;
    }
  }

  function spawnClickBurst(x, y) {
    if (coarse || cfg.mode === 'off' || reduce) return;
    var lite = isLite();
    var an = getAnimal();
    var showAnimal = cfg.mode === 'animal' || cfg.mode === 'both';
    var n = lite ? 5 : 10;
    for (var i = 0; i < n; i++) {
      var ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.35;
      var spd = 1.6 + Math.random() * 2.8;
      var useEmoji = showAnimal && i % 3 === 0;
      particles.push({
        x: x, y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (useEmoji ? 0.8 : 0),
        life: 1,
        decay: useEmoji ? 0.026 : 0.038,
        sz: useEmoji ? (13 * cfg.size) : (3 + Math.random() * 3),
        hue: currentHue(i * 18),
        txt: useEmoji ? an.burst[i % an.burst.length] : '',
        rot: (Math.random() - 0.5) * 0.5
      });
    }
    if (particles.length > 70) particles.splice(0, particles.length - 70);
  }

  function spawnMoveStep(x, y, speed) {
    if (coarse) return;
    var lite = isLite();
    if (cfg.mode === 'trail' || cfg.mode === 'both') {
      trail.push({ x: x, y: y, life: 1, hue: currentHue(0) });
      var cap = lite ? 12 : (reduce ? 6 : 22);
      if (trail.length > cap) trail.shift();
    }
    var now = performance.now();
    if (!lite && !reduce && speed > 5 && now - lastPawAt > 95) {
      lastPawAt = now;
      var an = getAnimal();
      var showAnimal = cfg.mode === 'animal' || cfg.mode === 'both';
      particles.push({
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 0.5,
        vy: -0.35 - Math.random() * 0.45,
        life: 0.9,
        decay: 0.032,
        sz: showAnimal && an.paw ? 10 : 2.6,
        hue: currentHue(20),
        txt: showAnimal && an.paw ? '🐾' : '',
        rot: Math.atan2(vy, vx)
      });
      if (particles.length > 60) particles.shift();
    }
  }

  function startLoop() {
    if (!coarse && !rafId && cfg.mode !== 'off' && !document.hidden) {
      rafId = requestAnimationFrame(frame);
    }
  }

  function setPetVisual(an, state) {
    if (!petIn) return;
    var key = an.id + ':' + (cfg.tail || 'auto') + ':' + (cfg.gear || 'auto') + ':' + state;
    if (petIn.dataset.zv !== key) {
      petIn.dataset.zv = key;
      petIn.innerHTML = renderPetSVG({ animal: an.id, tail: cfg.tail, gear: cfg.gear, state: state, size: 42 });
    }
  }

  function frame(now) {
    rafId = 0;
    if (coarse || cfg.mode === 'off' || document.hidden) return;

    hueTick = (hueTick + 1.1) % 360;
    tx += (mx - tx) * 0.28;
    ty += (my - ty) * 0.28;
    px += (mx - px) * 0.19;
    py += (my - py) * 0.19;

    var dx = mx - px, dy = my - py;
    var speed = Math.hypot(dx, dy);
    if (Math.abs(dx) > 1.2) facing = dx < 0 ? -1 : 1;

    ctx.clearRect(0, 0, vw, vh);

    var showTrail = (cfg.mode === 'trail' || cfg.mode === 'both') && !overText;
    if (showTrail && visible) {
      if (trail.length > 1) {
        for (var i = 1; i < trail.length; i++) {
          var p0 = trail[i - 1], p1 = trail[i];
          var alpha = Math.max(0, p1.life * (i / trail.length) * 0.62);
          if (alpha <= 0.01) continue;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.strokeStyle = 'hsla(' + Math.round(p1.hue) + ', 95%, 68%, ' + alpha.toFixed(3) + ')';
          ctx.lineWidth = (i / trail.length) * 6.5 * cfg.size;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      }
      if ((cfg.pointer || 'frost') === 'dot') {
        var ringR = (hoverInteractive ? 22 : (isDown ? 11 : 15)) * cfg.size;
        var h = Math.round(currentHue(0));
        ctx.beginPath();
        ctx.arc(tx, ty, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = 'hsla(' + h + ', 95%, 70%, ' + (hoverInteractive ? '0.85' : '0.52') + ')';
        ctx.lineWidth = hoverInteractive ? 2 : 1.5;
        ctx.stroke();
        if (hoverInteractive && !isLite()) {
          ctx.fillStyle = 'hsla(' + h + ', 95%, 65%, 0.10)';
          ctx.fill();
        }
      }
    }

    for (var tIdx = trail.length - 1; tIdx >= 0; tIdx--) {
      trail[tIdx].life -= 0.065;
      if (trail[tIdx].life <= 0) trail.splice(tIdx, 1);
    }

    if (particles.length) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var k = particles.length - 1; k >= 0; k--) {
        var pt = particles[k];
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.vy += 0.04;
        pt.life -= pt.decay;
        if (pt.life <= 0) { particles.splice(k, 1); continue; }
        if (pt.txt) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, pt.life));
          ctx.translate(pt.x, pt.y);
          if (pt.rot) ctx.rotate(pt.rot * 0.35);
          ctx.font = Math.round(pt.sz) + 'px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
          ctx.fillText(pt.txt, 0, 0);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.sz * pt.life, 0, Math.PI * 2);
          ctx.fillStyle = 'hsla(' + Math.round(pt.hue) + ', 95%, 70%, ' + Math.max(0, pt.life * 0.85).toFixed(3) + ')';
          ctx.fill();
        }
      }
    }

    var showAnimal = cfg.mode === 'animal' || cfg.mode === 'both';
    if (showAnimal && petEl && visible && !overText) {
      var an = getAnimal();
      var moving = (now - lastMoveAt < 130) && speed > 1.6;
      var clicking = isDown || now < clickUntil;
      var state = clicking ? 'click' : (moving ? 'move' : 'idle');
      setPetVisual(an, state);

      var tilt = moving ? Math.max(-18, Math.min(18, dx * 0.9)) : 0;
      var hop = moving && !reduce ? Math.sin(now * 0.028) * 3.5 : 0;
      var sqX = clicking ? 1.15 : 1;
      var sqY = clicking ? 0.86 : 1;
      var offX = 12 * cfg.size;
      var offY = (11 * cfg.size) + hop;
      petEl.style.transform = 'translate3d(' + (px + offX).toFixed(1) + 'px,' + (py + offY).toFixed(1) + 'px,0)';
      petIn.style.transform = 'scaleX(' + (facing * sqX).toFixed(2) + ') scaleY(' + sqY.toFixed(2) + ') rotate(' + tilt.toFixed(1) + 'deg)';
    }

    if (tipEl && visible && !overText) {
      tipEl.style.transform = 'translate3d(' + mx.toFixed(1) + 'px,' + my.toFixed(1) + 'px,0)';
    }

    var settled = Math.hypot(mx - px, my - py) < 0.35 && trail.length === 0 && particles.length === 0 && now >= clickUntil && (now - lastMoveAt > 180);
    if (!settled) {
      rafId = requestAnimationFrame(frame);
    }
  }

  function classifyTarget(t) {
    if (!t || !t.closest) { hoverInteractive = false; overText = false; return; }
    overText = !!t.closest('input:not([type=button]):not([type=checkbox]):not([type=radio]):not([type=range]),textarea,[contenteditable="true"],.rte-field');
    hoverInteractive = !overText && !!t.closest('a,button,.opt,.btn,.item,.fh,.tab,.ltab,.log-tab,[role="button"],summary,label');
    if (petEl) petEl.classList.toggle('hover', hoverInteractive);
    if (tipEl) { tipEl.classList.toggle('hover', hoverInteractive); updateTipVisual(); }
    applyModeClasses();
  }

  function switchTab(tabId) {
    activeTab = tabId === 'gui' ? 'gui' : 'cursor';
    if (!popEl) return;
    popEl.querySelectorAll('[data-ztab]').forEach(function (b) { b.classList.toggle('on', b.dataset.ztab === activeTab); });
    popEl.querySelectorAll('[data-zpane]').forEach(function (p) { p.classList.toggle('on', p.dataset.zpane === activeTab); });
  }

  function mkLabel(text) {
    var d = document.createElement('div');
    d.className = 'zcur-lbl';
    d.textContent = text;
    return d;
  }

  function buildDOM() {
    var st = document.createElement('style');
    st.id = 'zcur-style';
    st.textContent = CSS;
    document.head.appendChild(st);

    if (!coarse) {
      cv = document.createElement('canvas');
      cv.id = 'zcur-cv';
      cv.setAttribute('aria-hidden', 'true');
      ctx = cv.getContext('2d');

      petEl = document.createElement('div');
      petEl.id = 'zcur-pet';
      petEl.setAttribute('aria-hidden', 'true');
      petIn = document.createElement('span');
      petIn.id = 'zcur-pet-in';
      setPetVisual(getAnimal(), 'idle');
      petEl.appendChild(petIn);

      tipEl = document.createElement('div');
      tipEl.id = 'zcur-tip-dot';
      tipEl.setAttribute('aria-hidden', 'true');

      fabEl = document.createElement('button');
      fabEl.type = 'button';
      fabEl.id = 'zcur-fab';
      fabEl.title = 'Cài đặt chuột & GUI bài làm';
      fabEl.setAttribute('aria-label', 'Cài đặt chuột và GUI bài làm');
    }

    popEl = document.createElement('section');
    popEl.id = 'zcur-pop';
    popEl.setAttribute('role', 'dialog');
    popEl.setAttribute('aria-label', 'Cài đặt chuột và GUI bài làm');

    var hd = document.createElement('div');
    hd.className = 'zcur-hd';
    var ttl = document.createElement('span');
    ttl.textContent = '✨ Cài đặt Chuột & GUI';
    var clsBtn = document.createElement('button');
    clsBtn.type = 'button';
    clsBtn.className = 'zcur-x';
    clsBtn.textContent = '✕';
    clsBtn.addEventListener('click', function () {
      popEl.classList.remove('show');
      if (fabEl) fabEl.classList.remove('open', 'peek');
    });
    hd.appendChild(ttl);
    hd.appendChild(clsBtn);
    popEl.appendChild(hd);

    /* Thanh chuyển 2 Menu */
    var tabs = document.createElement('div');
    tabs.className = 'zcur-tabs';
    [
      { id: 'cursor', label: '🖱️ Cài đặt chuột' },
      { id: 'gui',    label: '🎨 GUI bài làm' }
    ].forEach(function (tb) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.ztab = tb.id;
      b.textContent = tb.label;
      b.addEventListener('click', function () { switchTab(tb.id); });
      tabs.appendChild(b);
    });
    popEl.appendChild(tabs);

    /* ── NGĂN 1: CÀI ĐẶT CHUỘT & THÚ LINH KẾT HỢP ── */
    var paneCur = document.createElement('div');
    paneCur.className = 'zcur-pane on';
    paneCur.dataset.zpane = 'cursor';

    /* Khung Xem Trước Thú Linh Kết Hợp */
    var pv = document.createElement('div');
    pv.className = 'zcur-preview';
    pvBox = document.createElement('div');
    pvBox.className = 'zcur-pv-box';
    var pvMeta = document.createElement('div');
    pvMeta.className = 'zcur-pv-meta';
    pvMetaTitle = document.createElement('b');
    pvMetaSub = document.createElement('span');
    pvMeta.appendChild(pvMetaTitle);
    pvMeta.appendChild(pvMetaSub);
    pv.appendChild(pvBox);
    pv.appendChild(pvMeta);
    paneCur.appendChild(pv);

    if (!coarse) {
      paneCur.appendChild(mkLabel('Chế độ hiển thị chuột'));
      var seg = document.createElement('div');
      seg.className = 'zcur-seg';
      [
        { id: 'both', label: 'Đầy đủ' },
        { id: 'animal', label: 'Thú linh' },
        { id: 'trail', label: 'Sao băng' },
        { id: 'off', label: 'Mặc định' }
      ].forEach(function (m) {
        var b = document.createElement('button');
        b.type = 'button';
        b.dataset.mode = m.id;
        b.textContent = m.label;
        b.addEventListener('click', function () { setCfg({ mode: m.id }); });
        seg.appendChild(b);
      });
      paneCur.appendChild(seg);

      paneCur.appendChild(mkLabel('Mẫu mũi con trỏ (Tự mờ sau 2s nghỉ)'));
      var ptrGrid = document.createElement('div');
      ptrGrid.className = 'zcur-grid';
      ptrGrid.style.gridTemplateColumns = 'repeat(3,1fr)';
      POINTERS.forEach(function (pt) {
        var b = document.createElement('button');
        b.type = 'button';
        b.dataset.pointer = pt.id;
        var ic = document.createElement('i'); ic.textContent = pt.icon;
        var sp = document.createElement('span'); sp.textContent = pt.name;
        b.appendChild(ic); b.appendChild(sp);
        b.addEventListener('click', function () {
          setCfg({ pointer: pt.id, mode: cfg.mode === 'off' ? 'both' : cfg.mode });
        });
        ptrGrid.appendChild(b);
      });
      paneCur.appendChild(ptrGrid);
    }

    paneCur.appendChild(mkLabel('Model thú linh đồng hành (Chuột & Khung bài)'));
    var grid = document.createElement('div');
    grid.className = 'zcur-grid';
    ANIMALS.forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.animal = a.id;
      var ic = document.createElement('i');
      ic.innerHTML = renderPetSVG({ animal: a.id, tail: a.defTail, gear: 'auto', state: 'idle', size: 30 });
      var sp = document.createElement('span');
      sp.textContent = a.name;
      b.appendChild(ic); b.appendChild(sp);
      b.addEventListener('click', function () {
        setCfg({ animal: a.id, mode: (!coarse && (cfg.mode === 'off' || cfg.mode === 'trail')) ? 'both' : cfg.mode });
      });
      grid.appendChild(b);
    });
    paneCur.appendChild(grid);

    paneCur.appendChild(mkLabel('Kết hợp hiệu ứng đuôi nguyên tố'));
    var tailChips = document.createElement('div');
    tailChips.className = 'zcur-chips';
    TAILS.forEach(function (tl) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.tail = tl.id;
      b.textContent = tl.icon + ' ' + tl.name;
      b.addEventListener('click', function () { setCfg({ tail: tl.id }); });
      tailChips.appendChild(b);
    });
    paneCur.appendChild(tailChips);

    paneCur.appendChild(mkLabel('Kết hợp trang bị & phụ kiện'));
    var gearChips = document.createElement('div');
    gearChips.className = 'zcur-chips';
    GEARS.forEach(function (gr) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.gear = gr.id;
      b.textContent = gr.icon + ' ' + gr.name;
      b.addEventListener('click', function () { setCfg({ gear: gr.id }); });
      gearChips.appendChild(b);
    });
    paneCur.appendChild(gearChips);

    if (!coarse) {
      paneCur.appendChild(mkLabel('Màu vệt sao băng'));
      var pals = document.createElement('div');
      pals.className = 'zcur-pals';
      PALETTES.forEach(function (p) {
        var b = document.createElement('button');
        b.type = 'button';
        b.dataset.palette = p.id;
        b.textContent = p.name;
        b.addEventListener('click', function () { setCfg({ palette: p.id }); });
        pals.appendChild(b);
      });
      paneCur.appendChild(pals);

      paneCur.appendChild(mkLabel('Kích thước con trỏ & thú linh'));
      var rng = document.createElement('input');
      rng.type = 'range'; rng.className = 'zcur-rng'; rng.min = '0.8'; rng.max = '1.4'; rng.step = '0.05'; rng.value = String(cfg.size);
      rng.addEventListener('input', function () { setCfg({ size: parseFloat(rng.value) || 1 }); });
      paneCur.appendChild(rng);
    }

    popEl.appendChild(paneCur);

    /* ── NGĂN 2: GUI BÀI LÀM ── */
    var paneGui = document.createElement('div');
    paneGui.className = 'zcur-pane';
    paneGui.dataset.zpane = 'gui';

    paneGui.appendChild(mkLabel('Chủ đề khung bài làm (Card Theme)'));
    var thGrid = document.createElement('div');
    thGrid.className = 'zcur-gui-themes';
    GUI_THEMES.forEach(function (th) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.gtheme = th.id;
      b.innerHTML = '<em>' + th.icon + '</em><div><b>' + th.name + '</b><small>' + th.desc + '</small></div>';
      b.addEventListener('click', function () { setGuiCfg({ theme: th.id }); });
      thGrid.appendChild(b);
    });
    paneGui.appendChild(thGrid);

    paneGui.appendChild(mkLabel('Kiểu ô chọn đáp án'));
    var optGrid = document.createElement('div');
    optGrid.className = 'zcur-chips';
    GUI_OPTS.forEach(function (op) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.gopt = op.id;
      b.textContent = op.icon + ' ' + op.name;
      b.addEventListener('click', function () { setGuiCfg({ optStyle: op.id }); });
      optGrid.appendChild(b);
    });
    paneGui.appendChild(optGrid);

    paneGui.appendChild(mkLabel('Thanh tiến độ câu hỏi'));
    var barGrid = document.createElement('div');
    barGrid.className = 'zcur-chips';
    barGrid.style.gridTemplateColumns = 'repeat(3,1fr)';
    GUI_BARS.forEach(function (br) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.gbar = br.id;
      b.textContent = br.icon + ' ' + br.name;
      b.addEventListener('click', function () { setGuiCfg({ barStyle: br.id }); });
      barGrid.appendChild(b);
    });
    paneGui.appendChild(barGrid);

    paneGui.appendChild(mkLabel('Tương tác trên khung làm bài'));
    var togPet = document.createElement('button');
    togPet.type = 'button';
    togPet.className = 'zcur-tog';
    togPet.dataset.gtog = 'petOnCard';
    togPet.innerHTML = '<span>🐾 Thú linh đi vòng quanh khung GUI bài làm</span><i></i>';
    togPet.addEventListener('click', function () { setGuiCfg({ petOnCard: !guiCfg.petOnCard }); });
    paneGui.appendChild(togPet);

    var togSfx = document.createElement('button');
    togSfx.type = 'button';
    togSfx.className = 'zcur-tog';
    togSfx.dataset.gtog = 'streakFx';
    togSfx.innerHTML = '<span>🔥 Hiệu ứng Ô Chuỗi đa cấp &amp; lời an ủi</span><i></i>';
    togSfx.addEventListener('click', function () { setGuiCfg({ streakFx: !guiCfg.streakFx }); });
    paneGui.appendChild(togSfx);

    var guiNote = document.createElement('div');
    guiNote.className = 'zcur-note';
    guiNote.innerHTML = '💡 Thú linh sẽ lon ton <b>đi dạo vòng quanh 4 cạnh khung GUI bài làm</b> với đúng <b>loài + đuôi nguyên tố + trang bị</b> bạn kết hợp bên tab <b>🖱️ Cài đặt chuột</b>!';
    paneGui.appendChild(guiNote);

    popEl.appendChild(paneGui);

    if (fabEl) {
      fabEl.addEventListener('click', function (e) {
        e.stopPropagation();
        var isOpen = popEl.classList.toggle('show');
        fabEl.classList.toggle('open', isOpen);
      });
    }
    document.addEventListener('pointerdown', function (e) {
      if (popEl.classList.contains('show') && !popEl.contains(e.target) && e.target !== fabEl && !(e.target.closest && e.target.closest('[data-zcur-open]'))) {
        popEl.classList.remove('show');
        if (fabEl) fabEl.classList.remove('open');
      }
    }, { passive: true });

    if (!coarse) {
      document.body.appendChild(cv);
      document.body.appendChild(petEl);
      document.body.appendChild(tipEl);
      document.body.appendChild(fabEl);
    }
    document.body.appendChild(popEl);

    resize();
    syncPanelUI();
    applyModeClasses();
  }

  function syncPanelUI() {
    if (!popEl) return;
    var spec = getAnimal();
    var tailObj = TAILS.filter(function (t) { return t.id === (cfg.tail || 'auto'); })[0] || TAILS[0];
    var gearObj = GEARS.filter(function (g) { return g.id === (cfg.gear || 'auto'); })[0] || GEARS[0];
    if (pvBox) pvBox.innerHTML = renderPetSVG({ animal: spec.id, tail: cfg.tail, gear: cfg.gear, state: 'idle', size: 48 });
    if (pvMetaTitle) pvMetaTitle.textContent = spec.name;
    if (pvMetaSub) pvMetaSub.textContent = 'Đuôi: ' + tailObj.name + ' · Trang bị: ' + gearObj.name;

    popEl.querySelectorAll('[data-mode]').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === cfg.mode); });
    popEl.querySelectorAll('[data-pointer]').forEach(function (b) { b.classList.toggle('on', b.dataset.pointer === (cfg.pointer || 'frost')); });
    popEl.querySelectorAll('[data-animal]').forEach(function (b) { b.classList.toggle('on', b.dataset.animal === spec.id); });
    popEl.querySelectorAll('[data-tail]').forEach(function (b) { b.classList.toggle('on', b.dataset.tail === (cfg.tail || 'auto')); });
    popEl.querySelectorAll('[data-gear]').forEach(function (b) { b.classList.toggle('on', b.dataset.gear === (cfg.gear || 'auto')); });
    popEl.querySelectorAll('[data-palette]').forEach(function (b) { b.classList.toggle('on', b.dataset.palette === cfg.palette); });

    popEl.querySelectorAll('[data-gtheme]').forEach(function (b) { b.classList.toggle('on', b.dataset.gtheme === guiCfg.theme); });
    popEl.querySelectorAll('[data-gopt]').forEach(function (b) { b.classList.toggle('on', b.dataset.gopt === guiCfg.optStyle); });
    popEl.querySelectorAll('[data-gbar]').forEach(function (b) { b.classList.toggle('on', b.dataset.gbar === guiCfg.barStyle); });
    popEl.querySelectorAll('[data-gtog]').forEach(function (b) { b.classList.toggle('on', !!guiCfg[b.dataset.gtog]); });

    setPetVisual(spec, 'idle');
    updateTipVisual();
  }

  function setCfg(patch) {
    if (patch && patch.animal) patch.animal = ANIMAL_ALIAS[patch.animal] || patch.animal;
    Object.assign(cfg, patch || {});
    saveCfg(cfg);
    syncPanelUI();
    applyModeClasses();
    emitGuiChange();
    if (!coarse) {
      if (cfg.mode === 'off' && ctx) ctx.clearRect(0, 0, vw, vh);
      else startLoop();
    }
  }

  function setGuiCfg(patch) {
    Object.assign(guiCfg, patch || {});
    saveGuiCfg(guiCfg);
    syncPanelUI();
    emitGuiChange();
  }

  function bindEvents() {
    if (coarse) return;
    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      var first = !visible;
      visible = true;
      vx = e.clientX - mx;
      vy = e.clientY - my;
      mx = e.clientX;
      my = e.clientY;
      if (first) { tx = px = mx; ty = py = my; }
      lastMoveAt = performance.now();
      armIdleFade();
      if (fabEl) {
        var inCorner = (mx >= (vw || window.innerWidth) - 68) && (my >= (vh || window.innerHeight) - 68);
        var popShown = !!(popEl && popEl.classList.contains('show'));
        fabEl.classList.toggle('peek', inCorner || popShown);
        fabEl.classList.toggle('open', popShown);
      }
      classifyTarget(e.target);
      if (!overText) spawnMoveStep(mx, my, Math.hypot(vx, vy));
      startLoop();
    }, { passive: true });

    window.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'touch') return;
      isDown = true;
      armIdleFade();
      updateTipVisual();
      clickUntil = performance.now() + 260;
      mx = e.clientX; my = e.clientY;
      if (!overText) spawnClickBurst(mx, my);
      startLoop();
    }, { passive: true });

    window.addEventListener('pointerup', function () {
      isDown = false;
      armIdleFade();
      updateTipVisual();
      startLoop();
    }, { passive: true });

    window.addEventListener('wheel', armIdleFade, { passive: true });
    window.addEventListener('keydown', function (e) {
      armIdleFade();
      if (e.altKey && e.shiftKey && (e.key === 'C' || e.key === 'c')) {
        e.preventDefault();
        if (popEl) {
          var s = popEl.classList.toggle('show');
          if (fabEl) { fabEl.classList.toggle('open', s); fabEl.classList.toggle('peek', s); }
        }
      }
    });

    document.addEventListener('mouseleave', function () {
      visible = false;
      if (fabEl && !(popEl && popEl.classList.contains('show'))) fabEl.classList.remove('peek');
      applyModeClasses();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      else if (!document.hidden && visible) startLoop();
    });
  }

  function init() {
    disableLegacyCursor();
    buildDOM();
    bindEvents();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.ZCursor = {
    open: function (tab) {
      if (tab) switchTab(tab);
      if (popEl) popEl.classList.add('show');
      if (fabEl) fabEl.classList.add('open', 'peek');
    },
    close: function () {
      if (popEl) popEl.classList.remove('show');
      if (fabEl) fabEl.classList.remove('open', 'peek');
    },
    get: function () { return Object.assign({}, cfg); },
    set: setCfg,
    getGui: function () { return Object.assign({}, guiCfg); },
    setGui: setGuiCfg,
    renderPetSVG: renderPetSVG,
    getAnimalSpec: getAnimal,
    off: coarse
  };
})();
