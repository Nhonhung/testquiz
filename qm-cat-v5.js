/*! qm-cat-v5.js — Đại tu Mèo Ảo v5 cho Quizgame 11A1
 *  • Model SVG đổ bóng 3D dễ thương & chân thực + bàn chân măng cụt hồng + hiệu ứng thở/chớp mắt
 *  • Âm thanh WebAudio tổng hợp chân thực (meow ngọt, mew mèo con, trill rung lưỡi, purr, nhai giòn)
 *  • Bỏ đói ~3 ngày (72h đói lả thực tế) mèo sẽ chết thật; hồi sinh bằng làm Quiz hoặc Thử thách Học bài 5 câu + Nổ Totem Hoàng Kim
 *  • Đồ ăn SVG đẹp mắt, HỮU HẠN — phải học bài & trả lời đúng mới kiếm được thêm (chống farm lặp câu)
 *  • Tự nhận biết tên người dùng (VD: Vinh) để trò chuyện thân mật + 5 hành động mới (knead, roll, groom, laser, yarn)
 */
(function () {
  'use strict';
  if (typeof CAT === 'undefined' || window.__qmCatV5) return;
  window.__qmCatV5 = true;

  var INV_KEY = 'qm_cat_inv_v5';
  var VISIT_KEY = 'qm_cat_last_visit_v5';
  var STARVE_DEATH_MIN = 72 * 60; // 72 giờ (3 ngày) bỏ đói ở mức 0% -> mèo chết thật

  /* ── 1. TÊN NGƯỜI DÙNG TỪ HỆ THỐNG ĐỊNH DANH ZLS ── */
  function userGivenName() {
    try {
      if (window.ZLS && typeof ZLS.givenName === 'function') {
        var g = ZLS.givenName();
        if (g && g !== 'bạn') return g;
      }
      var raw = (window.ZLS && typeof ZLS.name === 'function' ? ZLS.name() : '') || localStorage.getItem('zls_name') || '';
      raw = String(raw).replace(/11\s*a1/ig, ' ').replace(/\b\d{1,2}\s*[\/\-.]\s*\d{1,2}\b/g, ' ').replace(/\s+/g, ' ').trim();
      if (!raw) return '';
      var p = raw.split(' ');
      return p[p.length - 1] || '';
    } catch (e) { return ''; }
  }
  function uCall() {
    var n = userGivenName();
    return n || 'bạn';
  }
  function cName() {
    return (CAT && CAT.name ? String(CAT.name).trim() : '') || 'Nyan';
  }

  /* ── 2. KHO ĐỒ ĂN HỮU HẠN (KIẾM BẰNG VIỆC HỌC BÀI) ── */
  var DEFAULT_INV = { fish: 2, milk: 2, banana: 1, cake: 1, chicken: 0, apple: 0, correctCount: 0 };
  function loadInv() {
    var inv = Object.assign({}, DEFAULT_INV);
    try {
      var raw = localStorage.getItem(INV_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          Object.keys(DEFAULT_INV).forEach(function (k) {
            var v = Math.floor(Number(p[k]));
            if (isFinite(v) && v >= 0) inv[k] = Math.min(k === 'correctCount' ? 999999 : 99, v);
          });
        }
      } else {
        localStorage.setItem(INV_KEY, JSON.stringify(inv));
      }
    } catch (e) {}
    return inv;
  }
  var INV = loadInv();
  function saveInv() {
    try { localStorage.setItem(INV_KEY, JSON.stringify(INV)); } catch (e) {}
  }
  function totalFoodCount() {
    return (INV.fish || 0) + (INV.milk || 0) + (INV.banana || 0) + (INV.cake || 0) + (INV.chicken || 0) + (INV.apple || 0);
  }

  /* ── 3. ĐỒ ĂN PIXEL-ART CHUẨN MINECRAFT 16×16 (Trừ Táo vàng giữ nguyên mcApple) ── */
  function mcPixelSVG(rows, pal) {
    var rects = '';
    for (var y = 0; y < rows.length; y++) {
      var r = rows[y];
      var x = 0;
      while (x < r.length) {
        var ch = r[x];
        if (ch === '.' || !pal[ch]) { x++; continue; }
        var w = 1;
        while (x + w < r.length && r[x + w] === ch) w++;
        rects += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="1" fill="' + pal[ch] + '"/>';
        x += w;
      }
    }
    return '<svg class="v5-fd-svg mc-px-svg" width="34" height="34" viewBox="0 0 16 16" shape-rendering="crispEdges">' + rects + '</svg>';
  }

  var FOOD_SVGS = {
    /* Cá hồi chín Minecraft (Cooked Salmon) */
    fish: mcPixelSVG([
      '................',
      '..........kk....',
      '........kkddkk..',
      '......kkddssddk.',
      '....kkdsssswddk.',
      '...kdsslsdsssskk',
      '..kdsslssdssdk..',
      '..kdsdsssdskk..k',
      '..kkddssddk..kkk',
      '....kkddkk..kttk',
      '......kk....kttk',
      '.............kk.',
      '................',
      '................',
      '................',
      '................'
    ], { k: '#2d160e', d: '#9e361b', s: '#df5f35', l: '#f79c6e', w: '#fff3e6', t: '#6b3826' }),

    /* Xô sữa Minecraft (Milk Bucket) */
    milk: mcPixelSVG([
      '................',
      '....kkkkkkkk....',
      '...kwwwwwwwwk...',
      '..kwwwwwwwwwwk..',
      '..kksssssssskk..',
      '..kiiiiiiiiiik..',
      '..kiihiiiiiiik..',
      '..kiihiiiiidkk..',
      '...kiihiiiidk...',
      '...kiihiiiidk...',
      '....kiiiiiidk...',
      '....kiiddddk....',
      '.....kkkkkk.....',
      '................',
      '................',
      '................'
    ], { k: '#1e293b', w: '#ffffff', s: '#e2e8f0', i: '#94a3b8', h: '#cbd5e1', d: '#64748b' }),

    /* Đùi gà quay Minecraft (Cooked Chicken) */
    chicken: mcPixelSVG([
      '................',
      '.....kkkkk......',
      '...kkhsssskk....',
      '..khssssssssk...',
      '..khssssssddk...',
      '..kssssssdddk...',
      '...kssssddddk...',
      '....kkddddkk....',
      '......kkkkbbkk..',
      '.........kbbbbk.',
      '..........kkbbwk',
      '...........kbwwk',
      '............kkkk',
      '................',
      '................',
      '................'
    ], { k: '#3b1d0a', h: '#f5b971', s: '#d97724', d: '#9c4511', b: '#e7e5e4', w: '#ffffff' }),

    /* Bánh kem dâu Minecraft (Minecraft Cake) */
    cake: mcPixelSVG([
      '................',
      '................',
      '....kkkkkkkk....',
      '..kkwwwwwwwwkk..',
      '.kwwrwwwwrwwwwk.',
      '.kwwwwwwrwwwwwk.',
      '.kwwrwwwwwwrwwk.',
      '.kkwwwwwwwwwwkk.',
      '.kwwkkkkkkkkwwk.',
      '.kcccssssssccck.',
      '.kccccsssscccck.',
      '.kddddccccddddk.',
      '..kkkkkkkkkkkk..',
      '................',
      '................',
      '................'
    ], { k: '#3e1f14', w: '#ffffff', r: '#dc2626', c: '#d97706', s: '#f59e0b', d: '#92400e' }),

    /* Súp nấm / Súp thưởng Minecraft (Mushroom Stew) */
    banana: mcPixelSVG([
      '................',
      '................',
      '................',
      '....kkkkkkkk....',
      '..kksssssssskk..',
      '.kssrrssssmmssk.',
      '.kssssmmssrrssk.',
      '.kksssssssssskk.',
      '.kbbkkkkkkkkbbk.',
      '..kbbbbbbbbddk..',
      '...kbbbbbbddk...',
      '....kkkkkkkk....',
      '................',
      '................',
      '................'
    ], { k: '#2c1810', s: '#e08e6d', r: '#ef4444', m: '#b45309', b: '#92400e', d: '#652b0e' })
  };

  FOODS.fish.n = 'Cá hồi'; FOODS.fish.f = 24; FOODS.fish.xp = 10;
  FOODS.milk.n = 'Sữa ấm'; FOODS.milk.f = 16; FOODS.milk.xp = 6;
  FOODS.chicken.n = 'Đùi gà'; FOODS.chicken.f = 36; FOODS.chicken.xp = 16;
  FOODS.cake.n = 'Bánh dâu'; FOODS.cake.f = 28; FOODS.cake.xp = 12;
  FOODS.banana.n = 'Súp thưởng'; FOODS.banana.f = 20; FOODS.banana.xp = 8;
  FOODS.apple.n = 'Táo vàng'; FOODS.apple.f = 60; FOODS.apple.xp = 45;

  window.foodIcon = function (F, px, cls) {
    if (F.ench) return mcApple(px, cls);
    for (var k in FOODS) {
      if (FOODS[k] === F && FOOD_SVGS[k]) return FOOD_SVGS[k];
    }
    return '<span>' + F.e + '</span>';
  };

  /* ── 4. BỔ SUNG HÀNH ĐỘNG HỌC TẬP NYAN, CHÀO ĐÓN KHI QUAY LẠI & LỜI THOẠI CÁ NHÂN HÓA ── */
  if (typeof FX !== 'undefined') {
    FX.sakura = ['🌸', '💮', '✨', '💕'];
    FX.paw = ['🐾', '💜', '🌸'];
  }
  Object.assign(ACTS, {
    study:     { dur: 3600, say: function () { return cName() + ' mở sách ôn bài cùng ' + uCall() + ' nè~ 📖🌸'; }, v: 'mew', fx: ['sakura', 4] },
    laptop:    { dur: 3400, say: function () { return 'Lạch cạch… ' + cName() + ' đang giải đề phụ ' + uCall() + ' đó nha! 💻🐾'; }, v: 'chirp', fx: ['star', 4] },
    boba:      { dur: 3200, say: function () { return 'Rột rột~ Mời ' + uCall() + ' một ngụm trà sữa trân châu đường đen nè! 🧋💕'; }, v: 'meow', fx: ['heart', 4] },
    box:       { dur: 3200, say: function () { return catPick(['Ú òa!! Chui vô hộp giấy ấm lắm luôn á 📦🌸', 'Hộp bí mật của ' + cName() + ' nè, tìm thấy mình rồi hả? 📦✨']); }, v: 'trill', fx: ['paw', 3] },
    butterfly: { dur: 3000, say: function () { return catPick(['Oa~ Có bé bướm vàng đậu gần ' + cName() + ' kìa! 🦋🌸', 'Bay đi đâu thế bướm nhỏ ơi~ 🦋✨']); }, v: 'mew', fx: ['sakura', 5] },
    headphone: { dur: 3600, say: function () { return catPick(['Đeo tai nghe chill nhạc cùng ' + uCall() + ' thích mê luôn~ 🎧🎶', 'Giai điệu êm quá đi mất~ 🎧✨']); }, v: 'trill', fx: ['note', 4] },
    knead:     { dur: 2800, say: function () { return 'Nhào bột làm bánh Sakura tặng ' + uCall() + ' nè~ 🐾🌸'; }, v: 'trill', fx: ['sakura', 4] },
    roll:      { dur: 1450, say: function () { return 'Lăn một vòng khoe bộ lông trắng bông với ' + uCall() + ' nè~ 🌸'; }, v: 'mew', fx: ['star', 5] },
    groom:     { dur: 2400, say: ['Chải lại khăn choàng cho xinh rồi học tiếp nha~ 🌸', 'Vuốt ria chải lông trắng tinh tươm nè 🐾'], v: 'mew' },
    laser:     { dur: 2300, say: ['Á!! Đốm sáng đỏ kìa, bắt lấy nó!! 🔴🐾', 'Nhanh quá vậy nè!! 🔴'], v: 'trill', fx: ['exc', 2] },
    yarn:      { dur: 2300, say: function () { return catPick(['Cuộn len yêu thích của ' + cName() + ' nè! 🧶💜', 'Bụp bụp! Vờn cuộn len vui ghê~ 🧶']); }, v: 'meow', fx: ['paw', 3] }
  });

  [
    ['study', 'Đọc sách', '📖'], ['laptop', 'Gõ Laptop', '💻'], ['boba', 'Uống trà sữa', '🧋'],
    ['box', 'Chui hộp', '📦'], ['butterfly', 'Vờn bướm', '🦋'], ['headphone', 'Đeo tai nghe', '🎧'],
    ['knead', 'Nhào bột', '🐾'], ['roll', 'Lăn bông', '🌸'], ['groom', 'Chải lông', '🧼'], ['yarn', 'Vờn len', '🧶']
  ].forEach(function (item) {
    if (!ACTS_UI.some(function (x) { return x[0] === item[0]; })) ACTS_UI.unshift(item);
    AUTO_ACTS.push(item[0]);
  });

  function formatAwayText(mins) {
    if (mins < 60) return mins + ' phút';
    var h = Math.floor(mins / 60), m = mins % 60;
    if (h < 24) return h + ' tiếng' + (m > 0 ? ' ' + m + ' phút' : '');
    var d = Math.floor(h / 24), rh = h % 24;
    return d + ' ngày' + (rh > 0 ? ' ' + rh + ' tiếng' : '');
  }

  function buildAwayGreeting(mins) {
    var u = uCall(), n = CAT.name || 'Nyan', dur = formatAwayText(mins);
    if (mins < 5) return 'Meo~ ' + u + ' vừa ra ngoài ' + dur + ' đó! Mừng ' + u + ' quay lại học tiếp cùng ' + n + ' nha~ 🌸🐾';
    if (mins < 30) return 'Á, ' + u + ' quay lại rồi!! Bạn đi vắng ' + dur + ' làm ' + n + ' ôm sách ngồi đợi mãi luôn nè~ 📖💕';
    if (mins < 180) return 'Oa~ ' + u + ' đi đâu tận ' + dur + ' mới về vậy?! ' + n + ' pha sẵn trà sữa trân châu đợi bạn học tiếp nè! 🧋🌸';
    return 'Nhớ ' + u + ' muốn xỉu luôn á!! Bạn vắng mặt ' + dur + ' rồi đó, vào ôn bài cùng ' + n + ' ngay thôi~ 🌸💖';
  }

  /* Theo dõi chính xác thời gian người dùng rời tab / ẩn cửa sổ -> khi quay lại Nyan vẫy tay chào ngay! */
  var awaySince = 0, lastGreetAt = 0, studyStart = Date.now(), lastMilestone = 0;
  function markLeaving() {
    if (!awaySince) {
      awaySince = Date.now();
      try { localStorage.setItem(VISIT_KEY, String(awaySince)); } catch (e) {}
    }
  }
  function checkReturnGreeting() {
    var now = Date.now();
    var leftAt = awaySince;
    awaySince = 0;
    try { localStorage.setItem(VISIT_KEY, String(now)); } catch (e) {}
    if (!leftAt || now - lastGreetAt < 25000) return;
    var mins = Math.floor((now - leftAt) / 60000);
    if (mins < 1 || CAT.dead || !catStage()) return;
    lastGreetAt = now;
    setTimeout(function () {
      if (!catStage() || CAT.dead) return;
      if (CAT.mood === 'sleep' || CAT.mood === 'sleepy') catSetMood('idle', { silent: true });
      catAct(mins >= 15 ? 'boba' : 'wave', true, true);
      catVoice('trill');
      if (typeof catFx === 'function') { catFx('sakura', 5); catFx('heart', 3); }
      catSay(buildAwayGreeting(mins), 7200);
    }, 420);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) markLeaving(); else checkReturnGreeting();
  });
  window.addEventListener('blur', markLeaving);
  window.addEventListener('focus', checkReturnGreeting);

  /* Đồng bộ tai nghe nhạc, khăn quàng, trạng thái đói / sắp chết đói & cổ vũ mốc học tập 15 phút */
  function syncCatEquipmentAndHunger() {
    var st = catStage();
    if (!st) return;
    var scarfOff = (CAT.scarfOn === false) || (CAT.accessory === 'none');
    st.classList.toggle('hide-scarf', scarfOff);
    var playing = !!(window.ZMusic && window.ZMusic.playing);
    var showHp = !CAT.dead && ((CAT.hpOn !== false && playing) || CAT.accessory === 'headphone');
    st.classList.toggle('nyan-music', showHp);

    var hState = 'ok';
    if (CAT.dead) hState = 'dead';
    else if (CAT.full <= 15) hState = 'critical';
    else if (CAT.full <= 35) hState = 'hungry';
    else if (CAT.full >= 85) hState = 'full';
    st.setAttribute('data-hunger', hState);

    var box = st.closest('.cat-box');
    if (box) {
      var badge = box.querySelector('.v5-hunger-alert');
      if (!CAT.dead && hState === 'critical') {
        if (!badge) {
          badge = document.createElement('div');
          badge.className = 'v5-hunger-alert critical';
          var tag = box.querySelector('.cat-tag');
          if (tag && tag.nextSibling) box.insertBefore(badge, tag.nextSibling);
          else box.appendChild(badge);
        }
        badge.className = 'v5-hunger-alert critical';
        badge.textContent = '⚠️ ' + cName() + ' sắp chết đói (' + Math.round(CAT.full) + '%)! Cho ' + cName() + ' ăn ngay!';
      } else if (!CAT.dead && hState === 'hungry') {
        if (!badge) {
          badge = document.createElement('div');
          badge.className = 'v5-hunger-alert hungry';
          var tag2 = box.querySelector('.cat-tag');
          if (tag2 && tag2.nextSibling) box.insertBefore(badge, tag2.nextSibling);
          else box.appendChild(badge);
        }
        badge.className = 'v5-hunger-alert hungry';
        badge.textContent = '🍽️ Bụng ' + cName() + ' đang đói (' + Math.round(CAT.full) + '%) · Học bài lấy đồ ăn nha!';
      } else if (badge) {
        badge.remove();
      }
    }
  }

  setInterval(function () {
    var st = catStage();
    if (!st || document.hidden) return;
    syncCatEquipmentAndHunger();
    if (CAT.dead) return;
    if (CAT.full <= 15 && Math.random() < 0.35 && typeof catFx === 'function') {
      catFx('drop', 1);
    }
    var focusMin = Math.floor((Date.now() - studyStart) / 60000);
    if (focusMin >= 15 && focusMin % 15 === 0 && focusMin !== lastMilestone) {
      lastMilestone = focusMin;
      if (typeof catFx === 'function') catFx('sakura', 6);
      catVoice('mew');
      catSay('Oa~ ' + uCall() + ' đã kiên trì học ' + focusMin + ' phút liên tục rồi đó! ' + cName() + ' tự hào về bạn lắm luôn~ 🌸✨', 6500);
    }
  }, 2200);

  window.catHello = function () {
    var p = catPart()[0], u = uCall();
    return p === 'khuya' ? ('Khuya rồi đó ' + u + ' ơi, ' + cName() + ' chào ' + u + ' nha! 🌌🌸') : ('Meo~ Chào buổi ' + p + ' nha ' + u + '! 🌸🐾');
  };

  window.catGreeting = function () {
    var p = catPart()[0], n = CAT.name || 'Nyan', u = uCall();
    var lastV = parseInt(localStorage.getItem(VISIT_KEY) || '0', 10);
    try { localStorage.setItem(VISIT_KEY, String(Date.now())); } catch (e) {}
    if (lastV && Date.now() - lastV >= 60000) {
      var mins = Math.floor((Date.now() - lastV) / 60000);
      lastGreetAt = Date.now();
      return { t: buildAwayGreeting(mins), m: 'happy' };
    }
    if (p === 'sáng') return { t: 'Nyan~ Chào buổi sáng ' + u + '! 🌸 ' + n + ' quàng khăn hoa anh đào đợi bạn ôn bài nè~', m: 'happy' };
    if (p === 'trưa') return { t: 'Trưa rồi đó ' + u + ' ơi! 🧋 Nghỉ mắt uống ngụm nước mát cùng ' + n + ' nha~', m: 'idle' };
    if (p === 'chiều') return { t: 'Chiều dịu dàng nè ' + u + '! 🌸 Làm vài câu quiz kiếm cá hồi cho ' + n + ' đi~', m: 'happy' };
    if (p === 'tối') return { t: 'Buổi tối vui vẻ nha ' + u + '! 🌙💜 Cùng ' + n + ' chinh phục đề cương 11A1 nào!', m: 'idle' };
    return { t: 'Khuya lắm rồi đó ' + u + ' ơi… 🌌 Ôn nốt vài câu rồi đi ngủ sớm nha, ' + n + ' thương~', m: 'sleepy' };
  };

  window.catHungerNotes = function () {
    var u = uCall();
    return [
      'Ọt ọt… ' + u + ' ơi, bụng ' + CAT.name + ' đói meo rồi nè 🐟',
      u + ' làm vài câu quiz đúng để kiếm cá hồi cho mình ăn với~ 😿',
      'Thèm súp thưởng với sữa ấm quá ' + u + ' ơi! 🥛'
    ];
  };

  // Khi ZLS xác thực xong tên (VD: Vinh) -> mèo mừng rỡ chào đích danh ngay lập tức!
  window.addEventListener('zls:name', function () {
    var g = userGivenName();
    if (!g || CAT.dead || !catStage()) return;
    setTimeout(function () {
      if (!CAT.dead && catStage()) {
        catAct('wave', true, true);
        catVoice('trill');
        catSay('Meo~ Hóa ra là ' + g + '! Chào ' + g + ' nha, hôm nay học bài lấy đồ ăn nuôi ' + CAT.name + ' nhé! 💖🐾', 6200);
      }
    }, 900);
  });

  /* ── 5. ÂM THANH MÈO TỔNG HỢP CHÂN THỰC & DỄ THƯƠNG HƠN ── */
  // Tắt phụ thuộc myinstants.com (hay lỗi mạng / âm meme chói tai), ưu tiên tổng hợp formant mượt ấm áp
  CAT_VOICES.meow = {
    dur: 0.56, vol: 0.52, vib: 0.018, breath: 0.06,
    f: [[0, 460], [0.07, 620], [0.18, 790], [0.34, 720], [0.56, 470]],
    F1: [[0, 340], [0.08, 620], [0.24, 720], [0.56, 460]],
    F2: [[0, 1300], [0.09, 2350], [0.26, 2480], [0.56, 1120]],
    a: [[0, 0.0001], [0.035, 0.35], [0.12, 0.95], [0.32, 0.88], [0.56, 0.0001]]
  };
  CAT_VOICES.mew = {
    dur: 0.34, vol: 1.45, vib: 0.014, breath: 0.05,
    f: [[0, 680], [0.06, 920], [0.15, 1120], [0.34, 780]],
    F1: [[0, 400], [0.08, 680], [0.34, 540]],
    F2: [[0, 1750], [0.08, 2700], [0.34, 2050]],
    a: [[0, 0.0001], [0.03, 0.45], [0.11, 1], [0.24, 0.76], [0.34, 0.0001]]
  };
  CAT_VOICES.chirp = {
    dur: 0.14, vol: 1.15, vib: 0.035, breath: 0.03,
    f: [[0, 560], [0.06, 890], [0.14, 980]],
    F1: [[0, 450], [0.14, 620]],
    F2: [[0, 1800], [0.14, 2500]],
    a: [[0, 0.0001], [0.02, 0.95], [0.09, 0.82], [0.14, 0.0001]]
  };

  if (typeof catProbeLocal === 'function') catProbeLocal._d = true;
  window.catProbeLocal = function () {};
  window.catPreload = function () {};
  window.catLocalPlay = function () { return false; };
  window.catVoice = function (k) {
    if (!CAT.sound || window._zlsBlocked) return;
    if (k === 'die') { catSynth('soul'); return; }
    if (k === 'revive') { catSynth('totem'); setTimeout(function () { catMeow('trill'); }, 520); return; }
    if (k === 'hiss') { catSynth('hiss'); return; }
    if (k === 'grumble') { catMeow('sad'); return; }
    catSynth(k === 'touch' ? 'trill' : k);
  };

  /* ── 6. MODEL MÈO NYAN SAKURA ANIME (LÔNG TRẮNG TUYẾT XÙ MỀM, ĐUÔI BÔNG SÓC, KHĂN TÍM HOA ANH ĐÀO 🌸) ── */
  /* Icon mặt mèo Nyan mini dễ thương cho thanh Tên/Lv (.cat-tag-e) & đầu bảng Cài đặt (#cp-av) */
  window.nyanAvatarSVG = function (sz) {
    var s = sz || 20;
    var fur = (CAT && CAT.fur) || '#ffffff';
    var eye = (CAT && CAT.eye) || '#7c3aed';
    var acc = (CAT && CAT.acc) || '#f7e6da';
    var scarfPart = (CAT && (CAT.scarfOn === false || CAT.accessory === 'none')) ? '' :
      ('<path d="M12 33.5 C17 36 31 36 36 33.5 C37 37.2 34 39.8 24 39.8 C14 39.8 11 37.2 12 33.5 Z" fill="' + acc + '" stroke="#3b2854" stroke-width="1.9" stroke-linejoin="round"/>' +
       '<circle cx="24" cy="36.6" r="2.7" fill="#fbcfe8" stroke="#3b2854" stroke-width="1"/><circle cx="24" cy="36.6" r="1" fill="#fde047"/>');
    return '<svg class="nyan-mini-ic" width="' + s + '" height="' + s + '" viewBox="0 0 48 44" aria-hidden="true" style="display:block;overflow:visible">' +
      '<path d="M10 19 C7.5 11.5 8.5 6.5 12 6 C15 5.5 19 9.5 21 13 Z" fill="' + fur + '" stroke="#3b2854" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M11.5 16.5 C10 12 10.6 8.8 12.6 8.5 C14.5 8.2 17.2 10.8 18.5 13.2 Z" fill="#fbcfe8"/>' +
      '<path d="M38 19 C40.5 11.5 39.5 6.5 36 6 C33 5.5 29 9.5 27 13 Z" fill="' + fur + '" stroke="#3b2854" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M36.5 16.5 C38 12 37.4 8.8 35.4 8.5 C33.5 8.2 30.8 10.8 29.5 13.2 Z" fill="#fbcfe8"/>' +
      '<path d="M9 22 C4.8 23.2 4.8 27 8.5 28 C5.8 29.6 7 32.8 11.8 32.8 C15.5 35.6 32.5 35.6 36.2 32.8 C41 32.8 42.2 29.6 39.5 28 C43.2 27 43.2 23.2 39 22 C37.8 13.8 29.5 10.5 24 10.5 C18.5 10.5 10.2 13.8 9 22 Z" fill="' + fur + '" stroke="#3b2854" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M20.5 11.2 Q22.2 7.8 24 10.4 Q25.8 7.8 27.5 11.2" fill="' + fur + '" stroke="#3b2854" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<ellipse cx="17.6" cy="23.2" rx="3.1" ry="3.5" fill="#3b1d6e"/><ellipse cx="17.6" cy="23.8" rx="2.2" ry="2.4" fill="' + eye + '"/><circle cx="16.5" cy="21.8" r="1.15" fill="#fff"/>' +
      '<ellipse cx="30.4" cy="23.2" rx="3.1" ry="3.5" fill="#3b1d6e"/><ellipse cx="30.4" cy="23.8" rx="2.2" ry="2.4" fill="' + eye + '"/><circle cx="29.3" cy="21.8" r="1.15" fill="#fff"/>' +
      '<ellipse cx="12.8" cy="27" rx="2.8" ry="1.5" fill="#f9a8d4" opacity=".9"/>' +
      '<ellipse cx="35.2" cy="27" rx="2.8" ry="1.5" fill="#f9a8d4" opacity=".9"/>' +
      '<path d="M21.4 26.4 Q24 28.9 24 26.4 Q24 28.9 26.6 26.4" fill="none" stroke="#3b2854" stroke-width="1.8" stroke-linecap="round"/>' +
      scarfPart +
    '</svg>';
  };

  function sakuraPinSVG(cx, cy, sc) {
    var p = '';
    for (var i = 0; i < 5; i++) {
      var a = i * 72 - 18;
      p += '<path transform="translate(' + cx + ',' + cy + ') rotate(' + a + ') scale(' + sc + ')" d="M0 0 C-4.5 -5 -5.5 -12 -1.8 -14.5 L0 -12.2 L1.8 -14.5 C5.5 -12 4.5 -5 0 0 Z" fill="#fbcfe8" stroke="#9d174d" stroke-width="0.9"/>';
    }
    return '<g class="nyan-sakura-pin">' + p +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (2.7 * sc) + '" fill="#fde047" stroke="#ca8a04" stroke-width="0.8"/>' +
    '</g>';
  }

  window.__nyanSVG = window.catSVG = function () {
    var eyeOpen = function (cx, isRight) {
      var sx = isRight ? -1 : 1;
      return '<g class="eye">' +
        '<ellipse cx="' + cx + '" cy="84.5" rx="12.6" ry="14.2" fill="#3b2854"/>' +
        '<ellipse cx="' + cx + '" cy="85.2" rx="11.2" ry="12.8" fill="#ffffff"/>' +
        '<g class="pupil-g">' +
          '<ellipse cx="' + cx + '" cy="86" rx="9.5" ry="11.3" fill="url(#v5NyanIris)"/>' +
          '<ellipse class="pupil" cx="' + cx + '" cy="86" rx="4.8" ry="7.2" fill="#2e1065"/>' +
          '<path d="M' + (cx - 6.8) + ' 91.8 A7.6 5.4 0 0 0 ' + (cx + 6.8) + ' 91.8 A8.4 6.5 0 0 1 ' + (cx - 6.8) + ' 91.8 Z" fill="#ede9fe" opacity=".78"/>' +
          '<ellipse cx="' + (cx - 3.6 * sx) + '" cy="79.2" rx="3.9" ry="4.4" transform="rotate(' + (-15 * sx) + ' ' + (cx - 3.6 * sx) + ' 79.2)" fill="#ffffff"/>' +
          '<circle cx="' + (cx + 3.8 * sx) + '" cy="91.2" r="2.0" fill="#ffffff" opacity=".95"/>' +
        '</g>' +
        '<path d="M' + (cx - 13.2) + ' 79.2 Q' + cx + ' 67 ' + (cx + 13.2) + ' 79.2" fill="none" stroke="#3b2854" stroke-width="3" stroke-linecap="round"/>' +
        '<path d="M' + (cx + 11.4 * (isRight ? 1 : -1)) + ' 78 L' + (cx + 15.8 * (isRight ? 1 : -1)) + ' 74.8" fill="none" stroke="#3b2854" stroke-width="2.3" stroke-linecap="round"/>' +
      '</g>';
    };
    /* Tai nhọn thanh thoát + chùm lông tai mềm */
    var earL = 'M46 66 C37 45 38 18 48 14 C57 11 75 26 88 43 Z';
    var earR = 'M154 66 C163 45 162 18 152 14 C143 11 125 26 112 43 Z';
    /* Khuôn mặt Nyan có 3 chỏm lông đỉnh đầu & 3 tầng lông má xù mềm mại 2 bên (chuẩn 100% ảnh gốc!) */
    var headPath = 'M90 36 L95 27 L100 34 L106 26 L110 36 ' +
      'C132 38 149 51 153 71 L165 76 L157 83 L169 91 L157 97 L164 105 L149 108 ' +
      'C140 120 122 125 100 125 C78 125 60 120 51 108 ' +
      'L36 105 L43 97 L31 91 L43 83 L35 76 L47 71 C51 51 68 38 90 36 Z';
    /* Thân ngồi bông xù + 2 đùi sau tròn mềm liền khối */
    var bodyPath = 'M68 117 C53 128 45 147 49 166 C51 177 62 183 78 182 L122 182 C138 183 149 177 151 166 C155 147 147 128 132 117 Z';
    /* Đuôi bông sóc lớn đặc trưng của Nyan (xóa bỏ hoàn toàn đuôi sâu đo cũ!) */
    var plumeTail = 'M132 168 C152 174 176 164 184 143 L191 141 L185 132 C191 118 187 101 176 94 L180 87 L170 88 C160 80 145 83 139 95 L134 92 L136 102 C131 115 135 132 143 144 C139 152 134 159 132 168 Z';

    return '<svg class="cat-v5-svg" viewBox="0 -22 204 214" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Nyan Learning Buddy">' +
      '<defs>' +
        /* Đã xóa stop-opacity gây vệt đen giữa trán -> Lông đầu 100% trắng mịn trong trẻo! */
        '<radialGradient id="v5FurHead" cx="50%" cy="38%" r="68%">' +
          '<stop offset="0%" stop-color="var(--fur, #ffffff)"/>' +
          '<stop offset="72%" stop-color="var(--fur, #ffffff)"/>' +
          '<stop offset="100%" stop-color="color-mix(in srgb, var(--fur, #ffffff) 90%, #e2d9f3)"/>' +
        '</radialGradient>' +
        '<linearGradient id="v5FurBody" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="var(--fur, #ffffff)"/>' +
          '<stop offset="76%" stop-color="var(--fur, #ffffff)"/>' +
          '<stop offset="100%" stop-color="color-mix(in srgb, var(--fur, #ffffff) 88%, #ddd6fe)"/>' +
        '</linearGradient>' +
        '<radialGradient id="v5Belly" cx="50%" cy="40%" r="58%">' +
          '<stop offset="0%" stop-color="#ffffff"/>' +
          '<stop offset="100%" stop-color="color-mix(in srgb, var(--fur, #ffffff) 92%, #ede9fe)"/>' +
        '</radialGradient>' +
        '<linearGradient id="v5EarIn" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="#fce7f3"/>' +
          '<stop offset="100%" stop-color="#f9a8d4"/>' +
        '</linearGradient>' +
        '<linearGradient id="v5NyanIris" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="#3b0764"/>' +
          '<stop offset="48%" stop-color="var(--eye, #7c3aed)"/>' +
          '<stop offset="100%" stop-color="#ddd6fe"/>' +
        '</linearGradient>' +
        /* Khăn choàng & Tai nghe mặc định màu Trắng pha Da Ấm (#f7e6da) có thể đổi tuỳ ý */
        '<linearGradient id="v5NyanScarf" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0%" stop-color="color-mix(in srgb, var(--acc, #f7e6da) 75%, #ffffff)"/>' +
          '<stop offset="55%" stop-color="var(--acc, #f7e6da)"/>' +
          '<stop offset="100%" stop-color="color-mix(in srgb, var(--acc, #f7e6da) 82%, #c29b82)"/>' +
        '</linearGradient>' +
        '<clipPath id="catClipH"><path d="' + headPath + '"/></clipPath>' +
        '<clipPath id="catClipB"><path d="' + bodyPath + '"/></clipPath>' +
      '</defs>' +
      /* Bóng đổ nền tím lavender dịu đúng chuẩn Nyan Sheet */
      '<ellipse cx="100" cy="185" rx="58" ry="7" fill="rgba(124, 92, 191, 0.24)"/>' +
      /* Đuôi bông xù lớn Nyan */
      '<g class="cat-tail nyan-tail">' +
        '<path class="k-furs-3d" d="' + plumeTail + '"/>' +
        '<path class="k-shade" d="M134 166 C152 170 171 159 178 141 C169 149 152 155 137 153 Z" opacity=".75"/>' +
      '</g>' +
      '<g class="g-all">' +
        /* Thân ngồi bông xù + đổ bóng cel-shading lavender */
        '<path class="k-furs-3d body-e" d="' + bodyPath + '"/>' +
        '<path class="k-shade" clip-path="url(#catClipB)" d="M48 164 Q100 178 152 164 L154 185 L46 185 Z" opacity=".65"/>' +
        '<g class="pat-tabby"><path class="k-stripe" d="M55 139 L69 142 M53 151 L68 153 M145 139 L131 142 M147 151 L132 153"/></g>' +
        '<g class="pat-patch" clip-path="url(#catClipB)"><ellipse class="k-patch" cx="134" cy="152" rx="19" ry="23"/></g>' +
        /* Chùm lông ngực mềm mại dưới cổ (không bị cắt ngang bởi tay) */
        '<path d="M87 129 Q92 138 96 133 Q100 141 104 133 Q108 138 113 129" fill="url(#v5Belly)" stroke="#3b2854" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>' +
        /* Hai bàn chân sau tròn mũm hai bên */
        '<ellipse class="k-furs-3d" cx="62" cy="178" rx="13.5" ry="7.4"/><ellipse class="k-furs-3d" cx="138" cy="178" rx="13.5" ry="7.4"/>' +
        '<path d="M58 178.5 L58 182.5 M63.5 179 L63.5 183.5 M136.5 179 L136.5 183.5 M142 178.5 L142 182.5" stroke="#3b2854" stroke-width="1.5" stroke-linecap="round"/>' +
        /* Hai tay / chân trước bo tròn liền ngực tự nhiên (KHÔNG còn nét cắt vuông góc xấu khi tắt khăn hay vẫy tay!) */
        '<g class="arm-l">' +
          '<path d="M77 141 C77 132 94 132 94 141 C95 157 96.5 172 93.2 178.2 C90.2 183.2 79.8 183.2 76.8 178.2 C73.5 172 75.5 157 77 141 Z" fill="url(#v5FurBody)"/>' +
          '<path d="M76.5 147 C74.8 160 73.8 172.5 76.8 178.2 C79.8 183.2 90.2 183.2 93.2 178.2 C95.8 173.5 95.2 162 94 150" fill="none" stroke="#3b2854" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' +
          '<ellipse cx="85" cy="176.5" rx="4.6" ry="2.2" fill="#fbcfe8" opacity=".55"/>' +
          '<path d="M82 178.2 L82 182 M88 178.2 L88 182" stroke="#3b2854" stroke-width="1.5" stroke-linecap="round"/>' +
        '</g>' +
        '<g class="arm-r">' +
          '<path d="M106 141 C106 132 123 132 123 141 C124.5 157 126.5 172 123.2 178.2 C120.2 183.2 109.8 183.2 106.8 178.2 C103.5 172 105 157 106 141 Z" fill="url(#v5FurBody)"/>' +
          '<path d="M106 150 C104.8 162 104.2 173.5 106.8 178.2 C109.8 183.2 120.2 183.2 123.2 178.2 C126.2 172.5 125.2 160 123.5 147" fill="none" stroke="#3b2854" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' +
          '<ellipse cx="115" cy="176.5" rx="4.6" ry="2.2" fill="#fbcfe8" opacity=".55"/>' +
          '<path d="M112 178.2 L112 182 M118 178.2 L118 182" stroke="#3b2854" stroke-width="1.5" stroke-linecap="round"/>' +
        '</g>' +
        /* KHĂN CHOÀNG TÍM ĐÍNH HOA ANH ĐÀO 5 CÁNH ĐẶC TRƯNG CỦA NYAN */
        '<g class="nyan-scarf-base">' +
          '<path d="M122 128 L146 158 L131 166 L112 136 Z" fill="url(#v5NyanScarf)" stroke="#3b2854" stroke-width="2.1" stroke-linejoin="round"/>' +
          '<path d="M57 115 Q100 132 143 115 C147 124 145 134 136 138 Q100 150 64 138 C55 134 53 124 57 115 Z" fill="url(#v5NyanScarf)" stroke="#3b2854" stroke-width="2.2" stroke-linejoin="round"/>' +
          '<path d="M65 125 Q100 138 135 125" fill="none" stroke="rgba(255,255,255,.32)" stroke-width="2" stroke-linecap="round"/>' +
          sakuraPinSVG(114, 132, 0.78) +
        '</g>' +
        /* Đầu Nyan lông xù mềm mại */
        '<g class="head-follow"><g class="cat-head">' +
          '<g class="ear-fl"><g class="cat-ear-l">' +
            '<path class="k-furs-3d" d="' + earL + '"/>' +
            '<path class="pat-patch k-patch" d="' + earL + '"/>' +
            '<path class="k-ear-in" d="M52 57 C46 43 46 25 52 22 C58 20 71 31 80 44 Z"/>' +
            '<path d="M53 56 L59 49 L62 55 L69 49" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>' +
          '</g></g>' +
          '<g class="ear-fr"><g class="cat-ear-r">' +
            '<path class="k-furs-3d" d="' + earR + '"/>' +
            '<path class="k-ear-in" d="M148 57 C154 43 154 25 148 22 C142 20 129 31 120 44 Z"/>' +
            '<path d="M147 56 L141 49 L138 55 L131 49" fill="none" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>' +
          '</g></g>' +
          '<path class="k-head-3d" d="' + headPath + '"/>' +
          '<path class="k-shade" clip-path="url(#catClipH)" d="M35 103 Q100 122 165 103 L165 128 L35 128 Z" opacity=".55"/>' +
          '<g class="pat-patch" clip-path="url(#catClipH)"><ellipse class="k-patch" cx="60" cy="58" rx="28" ry="26"/></g>' +
          '<g class="pat-tabby"><path class="k-stripe" d="M100 38 L100 50 M90 40 L93 50 M110 40 L107 50"/></g>' +
          /* Tai nghe đồng bộ màu Trắng pha Da Ấm var(--acc) (có thể bật/tắt & đổi màu trong Cài đặt mèo) */
          '<g class="nyan-prop prop-headphone">' +
            '<path d="M44 78 C44 34 156 34 156 78" fill="none" stroke="var(--acc, #f7e6da)" stroke-width="7" stroke-linecap="round"/>' +
            '<path d="M44 78 C44 34 156 34 156 78" fill="none" stroke="#3b2854" stroke-width="1.6" stroke-linecap="round" opacity=".55"/>' +
            '<path d="M48 75 C48 39 152 39 152 75" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" opacity=".8"/>' +
            '<rect x="33" y="67" width="15" height="27" rx="7.5" fill="url(#v5NyanScarf)" stroke="#3b2854" stroke-width="2"/>' +
            '<rect x="152" y="67" width="15" height="27" rx="7.5" fill="url(#v5NyanScarf)" stroke="#3b2854" stroke-width="2"/>' +
            '<circle cx="40.5" cy="80.5" r="3.4" fill="#fbcfe8" stroke="#9d174d" stroke-width="0.7"/><circle cx="159.5" cy="80.5" r="3.4" fill="#fbcfe8" stroke="#9d174d" stroke-width="0.7"/>' +
          '</g>' +
          /* Má hồng phớt + 3 nét gạch hồng anime /// */
          '<ellipse class="cheek" cx="56" cy="98" rx="10.5" ry="6" fill="#fda4af" opacity=".55"/>' +
          '<ellipse class="cheek" cx="144" cy="98" rx="10.5" ry="6" fill="#fda4af" opacity=".55"/>' +
          '<path d="M51 99 L54 96 M56 100 L59 97 M61 99 L64 96 M136 96 L139 99 M141 97 L144 100 M146 96 L149 99" stroke="#f43f5e" stroke-width="1.35" stroke-linecap="round" opacity=".68"/>' +
          /* Hệ thống biểu cảm mắt Nyan */
          '<g class="e-open">' + eyeOpen(73, false) + eyeOpen(127, true) + '</g>' +
          '<g class="e-happy"><path d="M60 88 Q73 71 86 88" fill="none" stroke="#3b2854" stroke-width="3.8" stroke-linecap="round"/><path d="M114 88 Q127 71 140 88" fill="none" stroke="#3b2854" stroke-width="3.8" stroke-linecap="round"/></g>' +
          '<g class="e-closed"><path d="M61 84 Q73 93 85 84" fill="none" stroke="#3b2854" stroke-width="3.2" stroke-linecap="round"/><path d="M115 84 Q127 93 139 84" fill="none" stroke="#3b2854" stroke-width="3.2" stroke-linecap="round"/></g>' +
          '<g class="e-dead"><path class="k-ink" d="M63 76 L83 93 M83 76 L63 93"/><path class="k-ink" d="M117 76 L137 93 M137 76 L117 93"/></g>' +
          '<g class="halo"><ellipse cx="100" cy="4" rx="28" ry="6.5" fill="none" stroke="#fde047" stroke-width="4"/></g>' +
          '<g class="e-love"><g class="beat"><path d="' + _heart(73, 85, 1.1) + '" fill="#f43f5e"/><circle cx="67" cy="80" r="2.2" fill="#fff" opacity=".9"/></g><g class="beat"><path d="' + _heart(127, 85, 1.1) + '" fill="#f43f5e"/><circle cx="121" cy="80" r="2.2" fill="#fff" opacity=".9"/></g></g>' +
          '<g class="e-dizzy"><circle cx="73" cy="85" r="13" fill="#fff" stroke="#3b2854" stroke-width="2"/><path class="spiral" d="' + _spiral(73, 85, 10.5) + '" fill="none" stroke="#6d28d9" stroke-width="2"/><circle cx="127" cy="85" r="13" fill="#fff" stroke="#3b2854" stroke-width="2"/><path class="spiral" d="' + _spiral(127, 85, 10.5) + '" fill="none" stroke="#6d28d9" stroke-width="2"/></g>' +
          '<g class="brow-angry"><path d="M58 66 L87 76 M142 66 L113 76" fill="none" stroke="#3b2854" stroke-width="4.2" stroke-linecap="round"/></g>' +
          '<g class="brow-sad"><path d="M60 76 L85 66 M140 76 L115 66" fill="none" stroke="#3b2854" stroke-width="3.2" stroke-linecap="round"/></g>' +
          '<g class="tear"><path class="tear-d" d="M62 96 Q56 109 62 115 Q68 109 62 96Z" fill="#60a5fa"/><path class="tear-d t2" d="M138 96 Q132 109 138 115 Q144 109 138 96Z" fill="#60a5fa"/></g>' +
          /* Ký hiệu cảm xúc Anime Nyan (💢, !!, ?) */
          '<g class="nyan-angry-mark"><path d="M132 45 Q138 51 132 57 M144 45 Q138 51 144 57 M131 44 Q138 50 145 44 M131 58 Q138 52 145 58" fill="none" stroke="#ef4444" stroke-width="2.6" stroke-linecap="round"/></g>' +
          '<g class="nyan-shock-mark"><text x="156" y="54" font-size="22" font-weight="900" fill="#a855f7">!!</text></g>' +
          '<g class="nyan-q-mark"><text x="156" y="56" font-size="24" font-weight="900" fill="#8b5cf6">?</text></g>' +
          /* Mũi hồng tam giác nhỏ & Miệng mèo Nyan */
          '<path d="M97 93.5 Q100 91 103 93.5 Q101.8 96.8 100 97.8 Q98.2 96.8 97 93.5 Z" fill="#f472b6"/>' +
          '<path class="m-smile k-mouth" d="M92 101.5 Q96 106.5 100 100.5 Q104 106.5 108 101.5" stroke="#3b2854" stroke-width="2.2"/>' +
          '<g class="m-open"><path d="M90.5 100.5 Q100 121 109.5 100.5 Q100 103.5 90.5 100.5 Z" fill="#9f1239" stroke="#3b2854" stroke-width="2" stroke-linejoin="round"/><path d="M93.5 107 Q100 118.5 106.5 107 Q100 104.5 93.5 107Z" fill="#fda4af"/></g>' +
          '<g class="m-frown"><path class="k-mouth" d="M92 108 Q100 102 108 108"/><path d="M94.5 106.5 L96 111 L98 105.5 Z M105.5 106.5 L104 111 L102 105.5 Z" fill="#fff"/></g>' +
          '<path class="m-sad k-mouth" d="M92 108 Q100 102.5 108 108"/>' +
          '<ellipse class="m-o" cx="100" cy="105.5" rx="4.2" ry="5.5" fill="#fda4af" stroke="#3b2854" stroke-width="1.8"/>' +
          '<g class="m-yawn"><ellipse cx="100" cy="108" rx="9.5" ry="12" fill="#9f1239" stroke="#3b2854" stroke-width="1.8"/><ellipse cx="100" cy="114.5" rx="6.2" ry="3.8" fill="#fda4af"/></g>' +
          '<path class="m-wave k-mouth" d="M91 106 Q95.5 102 100 106 T109 106"/>' +
          '<path class="m-flat k-mouth" d="M93 105.5 L107 105.5"/>' +
          '<g class="m-grin"><path d="M86 100 Q100 121 114 100 Q100 105 86 100 Z" fill="#9f1239" stroke="#3b2854" stroke-width="2" stroke-linejoin="round"/><path d="M91 107 Q100 118 109 107 Z" fill="#fda4af"/></g>' +
          /* Phụ kiện tuỳ chọn */
          '<g class="shades"><path d="M54 79 L146 79" stroke="#1e1b4b" stroke-width="3.2" stroke-linecap="round"/><rect x="55" y="76" width="37" height="22" rx="8" fill="#1e1b4b" stroke="#818cf8" stroke-width="1.6"/><rect x="108" y="76" width="37" height="22" rx="8" fill="#1e1b4b" stroke="#818cf8" stroke-width="1.6"/><path d="M62 82 L72 82 M115 82 L125 82" stroke="#e0e7ff" stroke-width="2.2" stroke-linecap="round" opacity=".8"/></g>' +
          '<g class="acc acc-glasses"><circle cx="73" cy="85" r="16.5" fill="rgba(224,231,255,.18)" stroke="#5b21b6" stroke-width="2.4"/><circle cx="127" cy="85" r="16.5" fill="rgba(224,231,255,.18)" stroke="#5b21b6" stroke-width="2.4"/><path d="M89.5 84 Q100 79 110.5 84" fill="none" stroke="#5b21b6" stroke-width="2.4"/></g>' +
          '<g class="acc acc-bow"><path class="k-accs" d="M138 43 L119 31 Q115 43 119 55 Z"/><path class="k-accs" d="M138 43 L157 31 Q161 43 157 55 Z"/><circle class="k-accs" cx="138" cy="43" r="6"/></g>' +
          '<g class="acc acc-hat" style="transform:rotate(-8deg);transform-origin:100px 42px"><path d="M62 42 Q100 50 138 42 L124 22 L100 -10 L78 24 Z" fill="#6d28d9" stroke="#3b2854" stroke-width="2.2" stroke-linejoin="round"/><ellipse cx="100" cy="42" rx="38" ry="7" fill="#7c3aed" stroke="#3b2854" stroke-width="2.2"/>' + sakuraPinSVG(84, 38, 0.55) + '</g>' +
          '<g class="acc acc-crown"><path d="M75 43 L73 19 L88 30 L100 13 L112 30 L127 19 L125 43 Z" fill="#fde047" stroke="#b45309" stroke-width="2.2" stroke-linejoin="round"/><circle cx="100" cy="32" r="3.6" fill="#f472b6"/></g>' +
        '</g></g>' +
        /* ── ĐẠO CỤ HỌC TẬP & DỄ THƯƠNG CỦA NYAN (từ 6 bảng thiết kế!) ── */
        /* 1. Sách tím Hoa Anh Đào 📖 */
        '<g class="nyan-prop prop-book">' +
          '<path d="M62 152 L100 160 L138 152 L134 182 L100 188 L66 182 Z" fill="#7c3aed" stroke="#3b2854" stroke-width="2.2" stroke-linejoin="round"/>' +
          '<path d="M66 149 Q83 146 100 156 Q117 146 134 149 L131 178 Q116 175 100 184 Q84 175 69 178 Z" fill="#fffbeb" stroke="#3b2854" stroke-width="1.8"/>' +
          '<path d="M100 156 L100 184 M74 158 L93 162 M74 166 L93 170 M107 162 L126 158 M107 170 L126 166" stroke="#a78bfa" stroke-width="1.6" stroke-linecap="round"/>' +
        '</g>' +
        /* 2. Laptop tím Pastel 💻 */
        '<g class="nyan-prop prop-laptop">' +
          '<rect x="64" y="146" width="72" height="40" rx="6" fill="#c4b5fd" stroke="#3b2854" stroke-width="2.2"/>' +
          '<circle cx="100" cy="166" r="5" fill="#f8fafc"/><circle cx="95" cy="159" r="2.2" fill="#f8fafc"/><circle cx="100" cy="157.5" r="2.2" fill="#f8fafc"/><circle cx="105" cy="159" r="2.2" fill="#f8fafc"/>' +
          '<path d="M54 184 L146 184 L140 190 L60 190 Z" fill="#a78bfa" stroke="#3b2854" stroke-width="2"/>' +
        '</g>' +
        /* 3. Ly Trà Sữa Trân Châu 🧋 */
        '<g class="nyan-prop prop-boba">' +
          '<path d="M103 116 L112 152" stroke="#f472b6" stroke-width="4.2" stroke-linecap="round"/>' +
          '<path d="M98 144 L126 144 L122 183 C121 186 103 186 102 183 Z" fill="#fde68a" stroke="#3b2854" stroke-width="2"/>' +
          '<ellipse cx="112" cy="144" rx="15" ry="4" fill="#fff" stroke="#3b2854" stroke-width="1.8"/>' +
          '<circle cx="107" cy="177" r="2.8" fill="#451a03"/><circle cx="114" cy="179" r="2.8" fill="#451a03"/><circle cx="118" cy="174" r="2.8" fill="#451a03"/><circle cx="109" cy="171" r="2.6" fill="#451a03"/>' +
        '</g>' +
        /* 4. Thùng Giấy Nyan 📦 */
        '<g class="nyan-prop prop-box">' +
          '<path d="M46 128 L154 128 L150 186 L50 186 Z" fill="#e6b88a" stroke="#5c3a21" stroke-width="2.3" stroke-linejoin="round"/>' +
          '<path d="M46 128 L34 144 L88 146 L100 128 Z" fill="#f3cfa4" stroke="#5c3a21" stroke-width="2" stroke-linejoin="round"/>' +
          '<path d="M154 128 L166 144 L112 146 L100 128 Z" fill="#f3cfa4" stroke="#5c3a21" stroke-width="2" stroke-linejoin="round"/>' +
          '<circle cx="100" cy="166" r="6" fill="#c084fc" opacity=".65"/><circle cx="94" cy="158" r="2.5" fill="#c084fc" opacity=".65"/><circle cx="100" cy="156" r="2.5" fill="#c084fc" opacity=".65"/><circle cx="106" cy="158" r="2.5" fill="#c084fc" opacity=".65"/>' +
        '</g>' +
        /* 5. Bướm Vàng Lung Linh 🦋 */
        '<g class="nyan-prop prop-bfly">' +
          '<path d="M156 56 C144 42 136 54 150 61 C138 66 146 76 156 63 C166 76 174 66 162 61 C176 54 168 42 156 56 Z" fill="#fde047" stroke="#b45309" stroke-width="1.6"/>' +
        '</g>' +
        /* Đạo cụ tương tác cũ: Cuộn len tím & Tia laser */
        '<g class="v5-yarn"><circle cx="100" cy="176" r="13" fill="#a855f7" stroke="#4c1d95" stroke-width="1.8"/><path d="M90 171 Q100 165 110 173 M89 178 Q101 172 111 180 M94 165 Q104 176 96 188" fill="none" stroke="#e9d5ff" stroke-width="1.6"/></g>' +
        '<circle class="v5-laser-dot" cx="100" cy="182" r="4.2"/>' +
      '</g>' +
    '</svg>';
  };

  /* ── 7. MENU ĐỒ ĂN HỮU HẠN + CHO ĂN TRỪ TỒN KHO ── */
  window.catMenu = function (open, view) {
    var st = catStage();
    if (!st) return;
    var m = st.querySelector('.cat-menu');
    clearTimeout(CAT._menuT);
    if (!open) {
      CAT._menuOn = false;
      if (m) { m.classList.remove('show'); setTimeout(function () { m.remove(); }, 200); }
      return;
    }
    if (!m) {
      m = document.createElement('div');
      m.className = 'cat-menu';
      m.setAttribute('role', 'menu');
      m.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
      m.addEventListener('click', function (e) {
        var b = e.target.closest('[data-m]');
        if (!b) return;
        e.stopPropagation();
        CAT._last = Date.now();
        var act = b.dataset.m;
        if (act === 'feed') window.catMenu(true, 'food');
        else if (act === 'sub') window.catMenu(true, 'sub');
        else if (act === 'back') window.catMenu(true, 'main');
        else if (act === 'poke') { window.catMenu(false); catPoke(); }
        else if (act === 'play') { window.catMenu(false); catAct(catPick(['study', 'laptop', 'boba', 'box', 'butterfly', 'headphone', 'knead', 'roll']), true); }
        else if (act === 'studyact') { window.catMenu(false); catAct(catPick(['study', 'laptop', 'boba']), true); }
        else if (act === 'revive') { window.catMenu(false); openReviveChallenge(); }
        else if (act === 'food') window.catFeedFood(b.dataset.v);
      });
      m.addEventListener('contextmenu', function (e) { e.preventDefault(); e.stopPropagation(); });
      st.appendChild(m);
    }
    if (CAT.dead) {
      m.innerHTML =
        '<div class="cat-menu-t">💀 ' + esc(CAT.name) + ' đang chờ hồi sinh (' + CAT.revive + '/' + CAT_REVIVE_NEED + ')</div>' +
        '<button type="button" data-m="revive"><span>⚡</span>Thử thách Học bài Hồi sinh</button>';
    } else if (view === 'food') {
      var cards = Object.keys(FOODS).map(function (k) {
        var F = FOODS[k], qty = INV[k] || 0;
        var onCd = F.cd && Date.now() - (CAT.appleAt || 0) < F.cd;
        return '<button type="button" class="fd' + (qty <= 0 ? ' empty' : '') + (onCd ? ' cd' : '') + '" data-m="food" data-v="' + k + '">' +
          '<span class="v5-fd-qty' + (qty <= 0 ? ' zero' : '') + '">×' + qty + '</span>' +
          window.foodIcon(F, 32, 'neg') +
          '<span>' + esc(F.n) + '</span>' +
          '<small class="v5-fd-sub">+' + F.f + '% no</small>' +
        '</button>';
      }).join('');
      m.innerHTML =
        '<div class="cat-menu-t">🍽️ Độ no ' + Math.round(CAT.full) + '% · Kho đồ ăn (' + totalFoodCount() + ')</div>' +
        '<div class="fg">' + cards + '</div>' +
        '<div class="v5-earn-hint">📚 Trả lời đúng câu hỏi Quiz để nhận thêm đồ ăn!</div>' +
        '<button type="button" class="bk" data-m="back">‹ Quay lại</button>';
    } else if (view === 'sub') {
      var nmSub = esc(cName());
      m.innerHTML =
        '<div class="cat-menu-t">🌸 Menu ' + nmSub + '</div>' +
        '<button type="button" data-m="studyact"><span>📖</span>Học bài cùng ' + nmSub + '</button>' +
        '<button type="button" data-m="play"><span>🌸</span>Chơi đùa cùng ' + nmSub + '</button>' +
        '<button type="button" data-m="poke"><span>🐾</span>Nựng má ' + nmSub + '</button>' +
        '<button type="button" class="bk" data-m="back">‹ Quay lại</button>';
    } else {
      var nm = esc(cName());
      m.innerHTML =
        '<button type="button" data-m="feed"><span>🍖</span>Cho ' + nm + ' ăn (' + totalFoodCount() + ')</button>' +
        '<button type="button" data-m="sub"><span>🌸</span>Menu ' + nm + '</button>';
    }
    void m.offsetWidth;
    m.classList.add('show');
    CAT._menuOn = true;
    CAT._menuT = setTimeout(function () { window.catMenu(false); }, 9500);
  };

  window.catFeedFood = function (k) {
    var F = FOODS[k];
    if (!F || !catStage() || CAT._eating) return;
    if (CAT.dead) {
      openReviveChallenge();
      return;
    }
    var qty = INV[k] || 0;
    if (qty <= 0) {
      window.catMenu(false);
      catAct('tilt', true, true);
      catVoice('sad');
      catSay('Hết ' + F.n + ' mất rồi ' + uCall() + ' ơi! 📚 Vào làm Quiz trả lời đúng 2 câu là có thêm đồ ăn cho mình ngay nha~', 5200);
      return;
    }
    if (F.cd && Date.now() - (CAT.appleAt || 0) < F.cd) {
      var h = Math.ceil((F.cd - (Date.now() - (CAT.appleAt || 0))) / 3600000);
      catSay(F.n + ' phù phép còn hồi chiêu ~' + h + ' giờ nữa nha ✨', 3800);
      catVoice('sad');
      return;
    }
    if (CAT.full >= 94) {
      window.catMenu(false);
      catAct('no', true, true);
      catSay('Bụng ' + CAT.name + ' no căng tròn rồi ' + uCall() + ' ơi, để dành thức ăn lát nữa nha! 🤰💕', 3600);
      catVoice('mew');
      return;
    }
    // Trừ 1 món trong kho đồ ăn hữu hạn
    INV[k] = Math.max(0, qty - 1);
    saveInv();
    window.catMenu(false);
    CAT._last = Date.now();
    if (CAT.mood === 'sleep' || CAT.mood === 'sleepy') catSetMood('idle', { silent: true });
    if (CAT.mood === 'sad' && CAT._starveSaid) { CAT._starveSaid = false; catSetMood('idle', { silent: true }); }
    CAT._eating = true;
    catAct('eat', true, true);
    catSay('Ngon quá ' + uCall() + ' ơi!! ' + catPick(F.say), 2800);
    catFoodFly(F);
    setTimeout(function () { catEatDone(k); }, 2750);
  };

  /* ── 8. CHẾT ĐÓI CHÂN THỰC (~3 NGÀY BỎ ĐÓI) & HIỆU ỨNG TOTEM HOÀNG KIM ── */
  window.catAdvance = function (min, offline) {
    if (CAT.dead || !(min > 0)) return;
    if (min > 60 * 24 * 30) min = 60 * 24 * 30; // kẹp tối đa 30 ngày tránh lệch đồng hồ
    if (CAT.full > 0) {
      var use = Math.min(CAT.full / CAT_DECAY, min);
      CAT.full = Math.max(0, CAT.full - use * CAT_DECAY);
      min -= use;
    }
    if (CAT.full <= 0 && min > 0) {
      CAT.zmin += min;
      // Bỏ đói quá 72 giờ (3 ngày) liên tục ở mức 0% -> mèo chết thật kể cả khi offline!
      if (CAT.zmin >= STARVE_DEATH_MIN) {
        catDie();
        return;
      }
      var hrs = Math.floor(CAT.zmin / 60);
      while (CAT.zroll < hrs) {
        CAT.zroll++;
        if (!offline && Math.random() < catDeathChance(CAT.zroll, CAT.miss >= CAT_WEAK_MISS)) {
          catDie();
          break;
        }
      }
    }
  };

  // Kiểm tra lại nếu trước đó vừa tải trang mà zmin đã vượt ngưỡng 72 giờ
  if (!CAT.dead && CAT.full <= 0 && CAT.zmin >= STARVE_DEATH_MIN) {
    CAT.dead = true;
    CAT.mood = 'dead';
    catSave();
  }

  window.catReviveFx = function () {
    mcTitle('revive');
    if (document.getElementById('v5-totem-layer')) return;

    var layer = document.createElement('div');
    layer.id = 'v5-totem-layer';
    layer.setAttribute('aria-hidden', 'true');
    layer.innerHTML =
      '<div class="v5-totem-flash"></div>' +
      '<div class="v5-totem-shock"></div>' +
      '<div class="v5-totem-shock s2"></div>' +
      '<svg class="v5-totem-emblem" viewBox="0 0 120 120">' +
        '<defs><linearGradient id="totGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="50%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#b45309"/></linearGradient></defs>' +
        '<polygon points="60,8 78,28 108,24 94,54 112,78 82,82 60,112 38,82 8,78 26,54 12,24 42,28" fill="url(#totGold)" stroke="#fef9c3" stroke-width="2.5"/>' +
        '<path d="M36 52 L32 28 L50 40 Q60 36 70 40 L88 28 L84 52 A26 24 0 1 1 36 52 Z" fill="#fde047" stroke="#78350f" stroke-width="2.4"/>' +
        '<circle cx="49" cy="56" r="5" fill="#10b981"/><circle cx="71" cy="56" r="5" fill="#10b981"/>' +
        '<circle cx="50.5" cy="54.5" r="1.8" fill="#ecfdf5"/><circle cx="72.5" cy="54.5" r="1.8" fill="#ecfdf5"/>' +
        '<polygon points="60,64 55,70 65,70" fill="#f43f5e"/>' +
      '</svg>';
    document.body.appendChild(layer);
    setTimeout(function () { layer.remove(); }, 2200);

    try {
      mcFx('totem', { n: 56, x: window.innerWidth / 2, y: window.innerHeight * 0.48, col: ['#fde047', '#34d399', '#6ee7b7', '#38bdf8', '#ffffff'] });
      setTimeout(function () { mcFx('totem', { n: 45, fy: 0.45 }); }, 360);
    } catch (e) {}
  };

  /* ── 9. THƯỞNG ĐỒ ĂN KHI TRẢ LỜI ĐÚNG QUIZ (CHỐNG FARM LẶP CÂU) + HỒI SINH ── */
  var answeredHashes = new Set();
  function currentQuestionSig() {
    try {
      if (typeof S !== 'undefined' && S.qs && S.qs[S.idx]) {
        return 'q:' + String(S.qs[S.idx].q || S.idx).slice(0, 80);
      }
      if (typeof PR !== 'undefined' && PR && PR.q) {
        return 'p:' + String(PR.q.q || Math.random()).slice(0, 80);
      }
    } catch (e) {}
    return 't:' + Math.floor(Date.now() / 1500);
  }

  function rewardFoodOnStudy() {
    INV.correctCount = (INV.correctCount || 0) + 1;
    // Cứ mỗi 2 câu đúng khác nhau -> thưởng 1 món ăn ngon; chuỗi cao có cơ hội rơi Đùi gà / Táo vàng!
    if (INV.correctCount % 2 === 0) {
      var r = Math.random();
      var streak = (typeof S !== 'undefined' && S.streak) ? S.streak : 0;
      var pickKey = 'fish';
      if (r < (streak >= 8 ? 0.12 : 0.04)) pickKey = 'apple';
      else if (r < 0.26) pickKey = 'chicken';
      else if (r < 0.48) pickKey = 'cake';
      else if (r < 0.72) pickKey = 'banana';
      else if (r < 0.86) pickKey = 'milk';
      else pickKey = 'fish';

      INV[pickKey] = Math.min(99, (INV[pickKey] || 0) + 1);
      saveInv();
      uiToast('🍖 +1 ' + FOODS[pickKey].n + ' cho ' + CAT.name + ' (thưởng học bài)!', 2800);
    } else {
      saveInv();
    }
  }

  window.catOnCorrect = function (fromChallenge) {
    if (!fromChallenge) {
      var sig = currentQuestionSig();
      if (answeredHashes.has(sig)) return; // chống farm bấm đi bấm lại 1 câu
      answeredHashes.add(sig);
      if (answeredHashes.size > 400) answeredHashes.clear();
    }

    rewardFoodOnStudy();

    if (!CAT.dead) {
      if (catStage() && Math.random() < 0.35) {
        catSay('Giỏi quá ' + uCall() + ' ơi!! Cứ đà này kho đồ ăn đầy ắp luôn~ 🔥🐾', 3200);
      }
      return;
    }
    CAT.revive = (CAT.revive || 0) + 1;
    if (CAT.revive >= CAT_REVIVE_NEED) {
      catRevive();
      if (INV.fish < 2) { INV.fish = 2; saveInv(); }
      catSay(uCall() + ' cứu sống ' + CAT.name + ' rồi!! Thương ' + uCall() + ' nhất trên đời 😭💖', 6500);
      return;
    }
    catSave();
    uiToast('🕯️ Hồi sinh ' + CAT.name + ': ' + CAT.revive + '/' + CAT_REVIVE_NEED + ' câu đúng');
  };

  /* ── 10. THỬ THÁCH HỌC BÀI HỒI SINH TRỰC TIẾP (5 CÂU HỎI LỚP 11) ── */
  var FALLBACK_11A1_BANK = [
    { q: '[Vật lí 11] Đơn vị của tần số góc ω trong dao động điều hòa là gì?', opts: ['rad/s', 'Hz', 'm/s', 's'], a: 0 },
    { q: '[Hóa học 11] Trong phân tử N₂, liên kết giữa hai nguyên tử nitrogen là liên kết gì?', opts: ['Liên kết ba cộng hóa trị không cực', 'Liên kết đôi cộng hóa trị', 'Liên kết ion', 'Liên kết cho nhận'], a: 0 },
    { q: '[Sinh học 11] Bào quan nào thực hiện quá trình quang hợp ở thực vật?', opts: ['Lục lạp', 'Ti thể', 'Ribosome', 'Bộ máy Golgi'], a: 0 },
    { q: '[Toán 11] Hàm số y = sin(x) tuần hoàn với chu kì cơ sở bằng bao nhiêu?', opts: ['2π', 'π', 'π/2', '4π'], a: 0 },
    { q: '[Lịch sử 11] Cách mạng tư sản Pháp cuối thế kỉ XVIII bùng nổ vào năm nào?', opts: ['1789', '1776', '1640', '1871'], a: 0 },
    { q: '[Tin học 11] Hệ quản trị cơ sở dữ liệu quan hệ lưu trữ dữ liệu chủ yếu dưới dạng nào?', opts: ['Các bảng (Table) gồm hàng và cột', 'Cây thư mục', 'Tệp văn bản thuần', 'Đồ thị vô hướng'], a: 0 },
    { q: '[Tiếng Anh 11] Choose the correct form: "She suggested ___ to the library after class."', opts: ['going', 'to go', 'go', 'went'], a: 0 },
    { q: '[Vật lí 11] Bước sóng λ là quãng đường sóng truyền được trong khoảng thời gian nào?', opts: ['Một chu kì T', 'Nửa chu kì T/2', 'Một giây', 'Hai chu kì 2T'], a: 0 },
    { q: '[Hóa học 11] Dung dịch có pH < 7 làm quỳ tím chuyển sang màu gì?', opts: ['Màu đỏ / hồng', 'Màu xanh', 'Không đổi màu', 'Màu vàng'], a: 0 },
    { q: '[Toán 11] Dãy số (uₙ) là cấp số cộng khi hiệu uₙ₊₁ − uₙ bằng:', opts: ['Hằng số d không đổi', 'Tỉ số q không đổi', 'n', '0 với mọi n'], a: 0 }
  ];

  function buildRevivePool(count) {
    var pool = [];
    try {
      var src = (typeof DEFAULT_QS !== 'undefined' && Array.isArray(DEFAULT_QS) && DEFAULT_QS.length) ? DEFAULT_QS : [];
      src.forEach(function (item) {
        if (item && item.q && Array.isArray(item.opts) && item.opts.length >= 2 && typeof item.ans === 'number') {
          pool.push({ q: String(item.q).replace(/<[^>]*>/g, ''), opts: item.opts.map(function (o) { return String(o).replace(/<[^>]*>/g, ''); }), a: item.ans });
        }
      });
    } catch (e) {}
    if (pool.length < count) pool = pool.concat(FALLBACK_11A1_BANK);
    // Trộn câu & trộn vị trí đáp án
    var shuffled = pool.slice().sort(function () { return Math.random() - 0.5; }).slice(0, count);
    return shuffled.map(function (it) {
      var pairs = it.opts.map(function (txt, idx) { return { txt: txt, ok: idx === it.a }; }).sort(function () { return Math.random() - 0.5; });
      return { q: it.q, pairs: pairs };
    });
  }

  window.openReviveChallenge = function () {
    if (!CAT.dead || document.getElementById('v5-revive-ov')) return;
    var NEED = Math.max(1, Math.min(5, CAT_REVIVE_NEED - (CAT.revive || 0)));
    var questions = buildRevivePool(Math.max(NEED + 3, 7));
    var qIdx = 0, solved = 0, locked = false;

    var ov = document.createElement('section');
    ov.id = 'v5-revive-ov';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');

    var card = document.createElement('div');
    card.className = 'v5-rev-card';

    var hd = document.createElement('div');
    hd.className = 'v5-rev-hd';
    var h3 = document.createElement('h3');
    h3.textContent = '🕯️ Thử thách Học bài Hồi sinh ' + CAT.name;
    var clsB = document.createElement('button');
    clsB.type = 'button'; clsB.className = 'btn btn-ghost btn-xs'; clsB.textContent = '✕';
    clsB.onclick = function () { ov.remove(); };
    hd.appendChild(h3); hd.appendChild(clsB);

    var prog = document.createElement('div'); prog.className = 'v5-rev-prog';
    var bar = document.createElement('i'); bar.style.width = '0%';
    prog.appendChild(bar);

    var qBox = document.createElement('div'); qBox.className = 'v5-rev-q';
    var optsBox = document.createElement('div'); optsBox.className = 'v5-rev-opts';
    var msgBox = document.createElement('div'); msgBox.className = 'v5-rev-msg';

    card.appendChild(hd); card.appendChild(prog); card.appendChild(qBox); card.appendChild(optsBox); card.appendChild(msgBox);
    ov.appendChild(card);
    document.body.appendChild(ov);

    function drawStep() {
      var cur = questions[qIdx % questions.length];
      bar.style.width = Math.round((solved / NEED) * 100) + '%';
      qBox.textContent = 'Câu ' + (solved + 1) + '/' + NEED + ': ' + cur.q;
      optsBox.textContent = '';
      msgBox.textContent = 'Trả lời đúng đủ ' + NEED + ' câu để kích hoạt Thánh vật Totem hồi sinh ' + CAT.name + '!';
      cur.pairs.forEach(function (p, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'v5-rev-opt';
        b.textContent = String.fromCharCode(65 + i) + '. ' + p.txt;
        b.addEventListener('click', function () {
          if (locked) return;
          locked = true;
          if (p.ok) {
            b.classList.add('ok');
            try { SFX.correct(); } catch (e) {}
            solved++;
            CAT.revive = Math.min(CAT_REVIVE_NEED, (CAT.revive || 0) + 1);
            catSave();
            if (solved >= NEED || CAT.revive >= CAT_REVIVE_NEED) {
              bar.style.width = '100%';
              setTimeout(function () {
                ov.remove();
                if (INV.fish < 2) { INV.fish = 2; saveInv(); }
                catRevive();
                catSay(uCall() + ' vượt qua thử thách rồi!! ' + CAT.name + ' đội ơn ' + uCall() + ' nhiều lắm 💖✨', 6500);
              }, 420);
              return;
            }
            qIdx++;
            setTimeout(function () { locked = false; drawStep(); }, 550);
          } else {
            b.classList.add('bad');
            try { SFX.wrong(); } catch (e) {}
            var waitSec = 3;
            msgBox.textContent = '❌ Sai mất rồi! Đọc kỹ lại kiến thức nhé — mở câu kế sau ' + waitSec + 's…';
            qIdx++;
            setTimeout(function () {
              // Đảo lại bộ mới nếu hết câu
              if (qIdx >= questions.length) questions = buildRevivePool(NEED + 4);
              locked = false;
              drawStep();
            }, waitSec * 1000);
          }
        });
        optsBox.appendChild(b);
      });
    }
    drawStep();
  };

  /* Chuột trái = Chọc mèo · Chuột phải = Mở Menu 2 mục (Cho ăn + Menu <tên mèo>) · Cài đặt chỉ mở khi bấm ⚙️ */
  window.catClick = function () {
    CAT._last = Date.now();
    if (CAT.dead) {
      openReviveChallenge();
      return;
    }
    if (CAT._menuOn) {
      window.catMenu(false);
      return;
    }
    if (CAT.mood === 'sleep' || CAT.mood === 'sleepy') {
      var auto = CAT._autoSlept;
      catTemp('surprised', 1200);
      if (auto) CAT._prev = 'idle';
      catSay('Hả?! Meo! 🙀 Giật cả mình!');
      return;
    }
    catPoke();
  };

  window.catCtx = function (e) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    if (CAT._holding) return false;
    CAT._last = Date.now();
    if (CAT.dead) {
      openReviveChallenge();
      return false;
    }
    if (CAT._menuOn) {
      window.catMenu(false);
      return false;
    }
    window.catMenu(true, 'main');
    catAct('earperk', false, true);
    catVoice('touch');
    catSay(catPick(['Meo~ ' + uCall() + ' muốn cho ' + cName() + ' ăn hay mở menu nè? 🐾', 'Chọn món cho ' + cName() + ' nha~ 🌸']), 3000);
    return false;
  };

  var origDsRowHTML = window.dsRowHTML;
  window.dsRowHTML = function () {
    var html = origDsRowHTML ? origDsRowHTML() : '';
    if (CAT.dead) {
      html = html.replace('onclick="catPanel(true)"', 'onclick="openReviveChallenge()"');
    }
    return html;
  };

  /* ── 10b. ĐỒNG BỘ BẢNG CÀI ĐẶT MÈO (#cat-panel) + CHẶN LÁCH HỒI SINH ── */
  var origCatLiveHTML = window.catLiveHTML;
  window.catLiveHTML = function () {
    var base = origCatLiveHTML ? origCatLiveHTML() : '';
    var invBar = '<div class="cp-lv" style="margin-top:6px"><b>🍣 Kho đồ ăn học bài</b><span>' + totalFoodCount() + ' món (đúng ' + (INV.correctCount || 0) + ' câu)</span></div>';
    base = base.replace('</div><div class="cp-lv" style="margin-top:6px"><b>Vật phẩm</b>', '</div>' + invBar + '<div class="cp-lv" style="margin-top:6px"><b>Vật phẩm</b>');
    if (CAT.dead) {
      base += '<button type="button" class="btn btn-violet btn-full btn-sm" onclick="catPanel(false);openReviveChallenge()" style="margin-top:8px">🕯️ Mở Thử thách Học bài Hồi sinh ngay</button>';
    }
    return base;
  };

  var origCatPanelSync = window.catPanelSync;
  window.catPanelSync = function () {
    if (origCatPanelSync) origCatPanelSync();
    var cp = document.getElementById('cat-panel');
    if (!cp) return;
    cp.querySelectorAll('[data-a="feed"]').forEach(function (b) {
      var k = b.dataset.v, F = FOODS[k];
      if (!F) return;
      var q = INV[k] || 0;
      var ce = b.querySelector('.cp-ce');
      if (ce && FOOD_SVGS[k]) ce.innerHTML = FOOD_SVGS[k];
      var lbl = b.querySelector('span:last-child');
      if (lbl) lbl.textContent = F.n + ' (×' + q + ')';
      b.style.opacity = q <= 0 ? '0.45' : '1';
    });
  };

  var origCatReset = window.catReset;
  window.catReset = function () {
    if (CAT.dead) {
      ['fur', 'eye', 'acc', 'pat', 'accessory', 'gender', 'name', 'auto', 'sound', 'notes'].forEach(function (k) { CAT[k] = CAT_DEF[k]; });
      CAT.mood = 'dead';
      catSave(); catApply();
      uiToast('↺ Đã đặt lại ngoại hình mèo (hãy học bài để hồi sinh mèo nhé!).');
      return;
    }
    if (origCatReset) origCatReset();
  };

  var origCatResetGrow = window.catResetGrow;
  window.catResetGrow = function () {
    if (CAT.dead) {
      catPanel(false);
      openReviveChallenge();
      return;
    }
    if (origCatResetGrow) origCatResetGrow();
  };

  /* ── 11. CẦU NỐI CON TRỎ TRONG CÀI ĐẶT MÈO -> ZCursor ── */
  if (window.ZCursor) {
    window.qmCursor = {
      fine: !window.ZCursor.off,
      get: function () {
        var m = window.ZCursor.get().mode;
        return m === 'off' ? 'system' : (m === 'trail' ? 'lite' : (m === 'animal' ? 'ring' : 'normal'));
      },
      set: function (m) {
        if (m === 'system') window.ZCursor.set({ mode: 'off' });
        else if (m === 'lite') window.ZCursor.set({ mode: 'trail' });
        else if (m === 'ring') window.ZCursor.set({ mode: 'animal' });
        else window.ZCursor.set({ mode: 'both' });
        return m;
      }
    };
  }

  /* Hiệu ứng dấu + hồi phục màu xanh ngọc bích & hào quang no bụng sau khi ăn xong! */
  function spawnHealRecoveryFx(gainPct) {
    var st = catStage();
    if (!st) return;
    var aura = document.createElement('div');
    aura.className = 'v5-heal-aura';
    st.appendChild(aura);
    setTimeout(function () { if (aura.parentNode) aura.remove(); }, 1250);

    for (var i = 0; i < 8; i++) {
      var p = document.createElement('span');
      p.className = 'v5-heal-plus';
      p.textContent = i % 2 === 0 ? '✚' : '+';
      p.style.left = (24 + Math.random() * 52).toFixed(1) + '%';
      p.style.top = (36 + Math.random() * 34).toFixed(1) + '%';
      p.style.setProperty('--hx', ((Math.random() - 0.5) * 34).toFixed(0) + 'px');
      p.style.setProperty('--hy', (-38 - Math.random() * 34).toFixed(0) + 'px');
      p.style.animationDelay = (i * 75) + 'ms';
      st.appendChild(p);
      setTimeout(function (el) { if (el.parentNode) el.remove(); }, 1350, p);
    }

    var badge = document.createElement('div');
    badge.className = 'v5-heal-badge';
    badge.textContent = '+' + Math.round(gainPct || 20) + '% NO · ' + Math.round(CAT.full) + '% 💚';
    st.appendChild(badge);
    setTimeout(function () { if (badge.parentNode) badge.remove(); }, 1650);

    var flBar = document.getElementById('cp-full');
    if (flBar) {
      flBar.classList.add('v5-bar-heal');
      setTimeout(function () { flBar.classList.remove('v5-bar-heal'); }, 1100);
    }
  }

  var origCatEatDone = window.catEatDone;
  if (typeof origCatEatDone === 'function') {
    window.catEatDone = function (k) {
      var beforeFull = CAT.full || 0;
      var res = origCatEatDone.apply(this, arguments);
      if (!CAT.dead) {
        var gained = Math.max(1, Math.round((CAT.full || 0) - beforeFull));
        spawnHealRecoveryFx(gained);
        syncCatEquipmentAndHunger();
      }
      return res;
    };
  }

  var origCatApply = window.catApply;
  if (typeof origCatApply === 'function') {
    window.catApply = function () {
      var r = origCatApply.apply(this, arguments);
      syncCatEquipmentAndHunger();
      return r;
    };
  }

  // Làm mới giao diện mèo ngay khi nạp xong module v5 + giữ trạng thái trang bị khi chuyển màn hình
  var origCatHTML = window.catHTML;
  if (typeof origCatHTML === 'function') {
    window.catHTML = function () {
      var h = origCatHTML.apply(this, arguments);
      var extraCls = [];
      if ((CAT.scarfOn === false) || (CAT.accessory === 'none')) extraCls.push('hide-scarf');
      var playing = !!(window.ZMusic && window.ZMusic.playing);
      if (!CAT.dead && ((CAT.hpOn !== false && playing) || CAT.accessory === 'headphone')) extraCls.push('nyan-music');
      if (extraCls.length) h = h.replace('class="cat-stage"', 'class="cat-stage ' + extraCls.join(' ') + '"');
      return h;
    };
  }
  var stageNow = document.querySelector('.cat-stage');
  if (stageNow) {
    var jumper = stageNow.querySelector('.cat-jumper');
    if (jumper) jumper.innerHTML = window.catSVG();
    catApply();
  }
})();
