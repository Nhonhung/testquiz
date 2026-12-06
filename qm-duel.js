/* QUIZGAME — THI ĐẤU (client): Duel 1v1 · Đấu 4 người · Đấu tùy chỉnh
   Chỉ chạy khi người dùng bấm nút "Thi đấu" ở menu. Học bình thường KHÔNG gọi mạng, KHÔNG poll.
   Tối ưu v2:
   • Khóa single-flight + trạng thái bận tức thì (.is-busy, aria-busy, spinner) cho MỌI nút bấm, tự mở khóa an toàn (AbortController timeout).
   • Bỏ qua poll nền khi tab ẩn (document.hidden), tự nối lại ngay khi mở tab.
   • Diff/patch DOM từng vùng theo khóa (hub, find, wait, fin, HUD) — giữ nguyên hover/focus/click, không giật hay mất cú bấm khi poll.
   • Không ép reflow (bỏ offsetWidth trong vòng lặp, ResizeObserver gom theo rAF).
   Phụ thuộc biến toàn cục của trang chính: S, QS, DEFAULT_QS, startGame, setScreen, qmShuffle, qmShuffleOpts, qmPrepPool, esc, uiToast, uiConfirm, SFX, launchConfetti, $app. */
(function () {
'use strict';
var API = '/api/duel';
var MODES = {
  duel:   { ic: '⚔️', name: 'Duel 1v1',       cap: 2, cls: 'qd-m1', desc: 'Đấu tay đôi — đúng nhiều và nhanh hơn sẽ thắng' },
  four:   { ic: '👥', name: 'Đấu 4 người',    cap: 4, cls: 'qd-m2', desc: 'Tối đa 4 người cùng làm, xem tiến trình từng người' },
  custom: { ic: '🛠️', name: 'Đấu tùy chỉnh', cap: 30, cls: 'qd-m3', desc: 'Tự chọn số người chơi (tới 10000), công khai hoặc riêng tư' }
};
var D = {
  view: 'hub', mountedView: '', mode: 'duel', me: '', room: null, players: [], off: 0, loopId: 0, pollT: 0, sampT: 0, cdT: 0,
  lastPost: 0, lastHb: 0, sent: { n: -1, s: -1, k: -1 }, progFlight: false, progQueued: false,
  started: false, finishing: false, starting: false, cur: null, myFile: null, qs: null, startAt: 0,
  rooms: [], invites: [], declined: {}, active: null, filter: '', sig: '', subSig: {},
  hudIds: '', hudPrev: {}, hudMin: false, hudMode: 'top5', hudRoom: '', hudRO: null, maxCap: 10000,
  resOpen: false, resQ: '', busy: false, refBusy: false, navBusy: false, savedRoom: '', findErr: '',
  setup: { how: 'quick', same: true, fileId: 'default', count: 10, time: 20, shQ: true, shOpt: true, cap: 4, pub: true, invite: '' }
};
var $ = function (id) { return document.getElementById(id); };
var fmtSec = window.qmFmtSec || function (n) {
  n = Math.max(0, Math.round(+n || 0)); if (n < 60) return n + 's';
  var h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), x = n % 60, p2 = function (v) { return (v < 10 ? '0' : '') + v; };
  return h ? h + 'g' + p2(m) + 'p' + (x ? p2(x) + 's' : '') : m + 'p' + (x ? p2(x) + 's' : '');
};
var E = function (s) { return typeof esc === 'function' ? esc(s) : String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
var toast = function (m) { try { uiToast(m); } catch (e) {} };
var tm = function (s) { return s ? new Date(s).getTime() : 0; };
var srv = function () { return Date.now() + D.off; };
var sfx = function (n) { try { SFX[n](); } catch (e) {} };
var vid = function () { try { return ZLS.vid(); } catch (e) { return ''; } };
var fpf = function () { try { return ZLS.fp(); } catch (e) { return ''; } };
function log(sub) { try { if (window.ZLS) ZLS.log('Quizgame · Thi đấu · ' + sub); } catch (e) {} }
function hue(n) { var h = 0; n = String(n || '?'); for (var i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) % 360; return h; }
function av(name, extra) {
  var h = hue(name), c = (String(name || '?').trim().split(/\s+/)[0] || '?').charAt(0).toUpperCase();
  return '<div class="qd-av ' + (extra || '') + '" style="background:linear-gradient(135deg,hsl(' + h + ' 70% 56%),hsl(' + ((h + 45) % 360) + ' 72% 44%))">' + E(c) + '</div>';
}
function dispName(n) { return String(n || '').replace(/\s*\d{1,2}\s*[a-zA-Z]\s*\d{1,2}\s*$/, '') || n; }
function fmtT(s) { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
function shuffle(a) { try { return qmShuffle(a); } catch (e) { return a.slice().sort(function () { return Math.random() - .5; }); } }
function hist() { try { return JSON.parse(localStorage.getItem('qd_hist') || '[]') || []; } catch (e) { return []; } }
function saveHist(h) { try { localStorage.setItem('qd_hist', JSON.stringify(h.slice(0, 40))); } catch (e) {} }

/* ---------- khóa nút bấm single-flight + spinner tức thì ---------- */
function lockBtn(btn, label) {
  if (!btn || btn.nodeType !== 1) return null;
  if (btn._qdOrig == null) btn._qdOrig = btn.innerHTML;
  btn.disabled = true;
  btn.classList.add('is-busy');
  btn.setAttribute('aria-busy', 'true');
  if (label) btn.innerHTML = '<span class="qd-bspin" aria-hidden="true"></span><span>' + E(label) + '</span>';
  return btn;
}
function unlockBtn(btn) {
  if (!btn || btn.nodeType !== 1) return;
  btn.disabled = false;
  btn.classList.remove('is-busy');
  btn.removeAttribute('aria-busy');
  if (btn._qdOrig != null) {
    if (btn.isConnected) btn.innerHTML = btn._qdOrig;
    delete btn._qdOrig;
  }
}
async function runAct(btn, label, fn) {
  if (D.busy) return;
  D.busy = true;
  lockBtn(btn, label);
  try {
    return await fn();
  } finally {
    D.busy = false;
    unlockBtn(btn);
  }
}

/* ---------- mạng (có AbortController chống treo UI vĩnh viễn) ---------- */
async function net(method, data, timeoutMs) {
  var ctl = new AbortController(), to = setTimeout(function () { ctl.abort(); }, timeoutMs || 8500);
  try {
    var url = API, opt = { method: method, cache: 'no-store', signal: ctl.signal, credentials: 'same-origin', headers: {} };
    var all = Object.assign({ vid: vid(), fp: fpf() }, data || {});
    if (method === 'GET') url += '?' + new URLSearchParams(all).toString();
    else { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(all); }
    var r = await fetch(url, opt), j = {};
    try { j = await r.json(); } catch (e) {}
    j._code = r.status; if (j.now) D.off = j.now - Date.now();
    var mc = (j.room && j.room.maxcap) || (j.rooms && j.rooms[0] && j.rooms[0].maxcap); if (mc) D.maxCap = Math.min(10000, Math.max(2, mc | 0));
    return j;
  } catch (e) {
    return { _code: 0, error: e && e.name === 'AbortError' ? 'timeout' : 'net' };
  } finally { clearTimeout(to); }
}
var ERR = {
  noname: 'Cần nhập tên hợp lệ trước khi thi đấu.',
  banned: 'Thiết bị đang bị chặn.',
  net: 'Mất kết nối mạng, thử lại nhé.',
  timeout: 'Phản hồi quá lâu (mạng chậm), vui lòng thử lại.',
  db: 'Máy chủ bận, thử lại sau.',
  noroom: 'Không tìm thấy phòng.',
  full: 'Phòng đã đủ người.',
  started: 'Trận đã bắt đầu.',
  inroom: 'Bạn đang trong một trận chưa kết thúc.',
  private: 'Đây là phòng riêng, bạn không được mời.',
  toobig: 'Bộ đề quá nặng (nhiều ảnh).',
  self: 'Không thể thách đấu chính mình.'
};
function fail(r) {
  toast((r && r.message) || ERR[r && r.error] || 'Có lỗi, thử lại nhé.');
  if (r && r.error === 'inroom' && r.room) { D.active = { id: r.room, status: 'playing' }; if (D.view !== 'hub') go('hub'); else patchHub(); }
}
function applyRoom(j) {
  if (!j || !j.room || typeof j.room !== 'object') return;
  var same = D.room && D.room.id === j.room.id;
  if (!same) { D.players = []; D.hudPrev = {}; D.hudIds = ''; }
  D.room = Object.assign({}, same ? D.room : {}, j.room);
  if (j.players) { D.players = j.players; D.pn = j.players_n || 0; D.meRank = j.me_rank || 0; }
  if (j.me) D.me = j.me;
}
var live = function () { return D.view === 'play' && !!D.room && !D.finishing; };

function roomClosed(j) {
  if (!D.room || !j) return false;
  var st = j.room && j.room.status, gone = st === 'cancelled' || j._code === 404 || (j._code === 403 && j.error === 'notin');
  if (!gone || D.view === 'result' || (st === 'done')) return false;
  var rm = (j.room && j.room.status === 'cancelled') ? j.room : D.room;
  var byOp = rm.end_reason === 'op_cancel', byDec = rm.end_reason === 'declined';
  toast(byOp ? ('Trận đã bị hủy' + (rm.cancelled_by ? ' bởi ' + rm.cancelled_by : '') + (rm.cancel_reason ? ': ' + rm.cancel_reason : '') + '. Bạn đã được đưa ra khỏi trận.')
      : byDec ? ('📨 ' + (rm.cancel_reason || 'Đối thủ đã từ chối lời thách đấu.'))
      : 'Phòng đã đóng.');
  D.finishing = true; try { clearInterval(S.timerID); } catch (e) {} clearInterval(D.sampT); cdHide(); hudHide();
  D.room = null; D.players = []; D.started = false; D.starting = false; D.active = null; D.finishing = false;
  go('hub'); return true;
}

/* ---------- đề / file ---------- */
function files() {
  var a = [];
  try { a.push({ id: 'default', name: 'Bộ câu hỏi có sẵn', qs: DEFAULT_QS }); } catch (e) {}
  try { QS.getAll().forEach(function (s) { if (s && s.questions && s.questions.length) a.push({ id: s.id, name: s.name || 'Bộ đề', qs: s.questions }); }); } catch (e) {}
  return a;
}
function fileById(id) { var a = files(); for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return a[0] || { id: 'default', name: 'Bộ đề', qs: [] }; }
function myFileObj() { var f = D.myFile ? fileById(D.myFile.id) : fileById(D.setup.fileId); D.myFile = { id: f.id, name: f.name, qs: f.qs }; return D.myFile; }

/* ---------- điều hướng & vòng poll tiết kiệm ---------- */
function go(v) {
  D.view = v; D.sig = ''; D.mountedView = ''; D.subSig = {};
  stopLoop(); if (v !== 'play') hudHide(); if (v !== 'count') cdHide();
  log({ hub: 'Sảnh', setup: 'Thiết lập · ' + MODES[D.mode].name, find: 'Tìm phòng', wait: 'Phòng chờ · ' + MODES[D.mode].name, play: 'Đang đấu · ' + MODES[D.mode].name, fin: 'Chờ kết quả', result: 'Kết quả' }[v] || v);
  if (S.screen === 'duel') QMD.render(); else setScreen('duel');
}
function stopLoop() { D.loopId++; clearTimeout(D.pollT); D.pollT = 0; }
function startLoop() {
  stopLoop();
  var id = D.loopId, v = D.view, skip = D.skipFirst; D.skipFirst = false;
  if (['hub', 'find', 'wait', 'fin', 'play'].indexOf(v) < 0) return;
  if (document.hidden && v !== 'wait' && v !== 'play') return;   // tab ẩn: dừng hẳn poll cho sảnh / tìm phòng / chờ kết quả
  (function step(first) {
    if (id !== D.loopId) return;
    var shouldSkipHidden = document.hidden && (v !== 'wait' && v !== 'play' || (Date.now() - D.lastHb < 26000 && Date.now() - D.lastPost < 26000));
    var run = (first && !skip && !shouldSkipHidden) ? tick() : Promise.resolve();
    run.then(function () {
      if (id !== D.loopId) return;
      if (document.hidden && v !== 'wait' && v !== 'play') return;
      var base = { hub: 8000, find: 4000, wait: 1000, fin: 2000, play: 1600 }[v] * (v === 'wait' || v === 'fin' || v === 'play' ? rscale() : 1);
      if (document.hidden) base = Math.max(base * 4, 15000);   // đang trong phòng mà ẩn tab: chỉ giữ nhịp tối thiểu để không bị coi mất kết nối
      D.pollT = setTimeout(function () {
        if (id !== D.loopId) return;
        if (document.hidden && v !== 'wait' && v !== 'play') return;
        var skipTick = document.hidden && Date.now() - D.lastHb < 25000 && Date.now() - D.lastPost < 25000;
        (skipTick ? Promise.resolve() : tick()).then(function () { step(false); });
      }, base);
    });
  })(true);
}
function rscale() { return Math.max(1, (D.room && +D.room.scale) || 1); }
function amHost() { return D.players.some(function (p) { return p.pid === D.me && p.host; }); }
async function tick() {
  var v = D.view;
  try {
    if (v === 'hub') await loadHub();
    else if (v === 'find') await loadList();
    else if (v === 'wait') await pollWait();
    else if (v === 'fin') await pollFin();
    else if (v === 'play') await pollPlay();
  } catch (e) {}
}
document.addEventListener('visibilitychange', function () {
  if (!document.hidden) {
    if (S.screen === 'duel' && D.view !== 'result' && D.view !== 'setup' && D.view !== 'count') startLoop();
    if (live()) hudUpdate();
    if (A.on && A.tab === 'live') aLoad();
  } else {
    if (D.view === 'hub' || D.view === 'find' || D.view === 'fin') stopLoop();
    if (A.t) { clearTimeout(A.t); A.t = 0; }
  }
});
window.addEventListener('pagehide', function () {
  if (D.room && D.view === 'wait') { try { navigator.sendBeacon(API, new Blob([JSON.stringify({ action: 'leave', room: D.room.id, vid: vid(), fp: fpf() })], { type: 'application/json' })); } catch (e) {} }
});

/* ---------- khung chung ---------- */
function head(title, sub, back, rightHtml) {
  return '<div class="qd-head qd-in"><button type="button" class="qd-back" onclick="' + back + '" aria-label="Quay lại">←</button><div style="flex:1;min-width:0"><div class="qd-title">' + title + '</div><div class="qd-sub">' + sub + '</div></div>' + (rightHtml || '') + '</div>';
}
function sw(on, js, t, s, id) {
  return '<div class="md-row" ' + (id ? 'id="' + id + '" ' : '') + 'onclick="' + js + '" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();' + js + '}" role="switch" aria-checked="' + (on ? 'true' : 'false') + '" tabindex="0"><div><div class="md-t">' + t + '</div><div class="md-s">' + s + '</div></div><span class="sw' + (on ? ' on' : '') + '"><i></i></span></div>';
}
function seg(cur, list, js, cls) {
  return '<div class="qd-seg ' + (cls || '') + '">' + list.map(function (o) { return '<button type="button" class="' + (String(o[0]) === String(cur) ? 'on' : '') + '" onclick="' + js + '\'' + o[0] + '\',this)">' + o[1] + '</button>'; }).join('') + '</div>';
}
function chips(rm) {
  var st = rm.settings || {};
  return '<span class="qd-chip">' + MODES[rm.mode].ic + ' ' + MODES[rm.mode].name + '</span><span class="qd-chip y">📝 ' + (st.count || '?') + ' câu</span><span class="qd-chip y">⏱ ' + fmtSec(st.timePerQ || 20) + '</span><span class="qd-chip g">' + (rm.same_file ? '📚 Cùng file' : '🗂 Mỗi người 1 file') + '</span>' + (st.shuffleQ ? '<span class="qd-chip">🔀 Xáo câu</span>' : '') + (st.shuffleOpt ? '<span class="qd-chip">🔀 Xáo trộn ý</span>' : '');
}

function qdRoot() { return $app && $app.querySelector('.screen.qd'); }

function paint(forceFull) {
  if (D.view === 'play') return;
  if (!forceFull && D.mountedView === D.view && qdRoot()) {
    if (D.view === 'hub') return patchHub();
    if (D.view === 'find') return patchFind();
    if (D.view === 'wait' || D.view === 'count') return patchWait();
    if (D.view === 'fin') return patchFin();
  }
  var h = '';
  switch (D.view) {
    case 'hub': h = vHub(); break;
    case 'setup': h = vSetup(); break;
    case 'find': h = vFind(); break;
    case 'wait': case 'count': h = vWait(); break;
    case 'fin': h = vFin(); break;
    case 'result': h = vResult(); break;
    default: h = vHub();
  }
  $app.innerHTML = '<div class="screen qd qd-view-' + D.view + '" style="max-width:560px">' + h + '</div>';
  D.mountedView = D.view;
  D.subSig = {};
  if (D.view === 'hub') syncHubSigs();
  else if (D.view === 'find') D.subSig.find = JSON.stringify(D.rooms.map(function (r) { return [r.id, r.players, r.capacity]; }));
  else if (D.view === 'wait' || D.view === 'count') D.subSig.wait = waitSig();
  else if (D.view === 'fin') D.subSig.fin = finSig();
  D.sig = sigOf();
}
function sigOf() {
  return JSON.stringify([D.view, D.room && D.room.status, (D.players || []).map(function (p) { return [p.pid, p.idx, p.score, p.streak, p.ready, p.finished, p.online, p.left, p.total, p.file_name, p.host]; }), D.rooms.map(function (r) { return [r.id, r.players]; }), D.invites.map(function (i) { return i.id; }), D.active && D.active.id]);
}
function repaintIfChanged() {
  var s = sigOf();
  if (s !== D.sig) { D.sig = s; paint(false); }
}

/* ================= HUB ================= */
function hubActHTML() {
  if (!D.active) return '';
  return '<div class="qd-banner qd-in"><span style="font-size:22px">🎮</span><div class="grow" style="flex:1"><div style="font-weight:700;font-size:13px">Bạn đang có phòng ' + E(D.active.id) + (D.active.status === 'playing' ? ' đang đấu' : ' đang chờ') + '</div></div><button type="button" class="btn btn-violet btn-sm" onclick="QMD.resume(this)">Vào lại</button><button type="button" class="btn btn-ghost btn-sm" onclick="QMD.dropActive(this)">Rời</button></div>';
}
function visibleInvites() {
  return (D.invites || []).filter(function (i) { return i && !D.declined[i.id]; });
}
function hubInvItemHTML(i) {
  return '<div class="qd-item qd-invite" data-inv="' + E(i.id) + '"><span style="font-size:22px">' + (MODES[i.mode] ? MODES[i.mode].ic : '⚔️') + '</span><div class="grow"><div class="t">' + E(dispName(i.host_name)) + ' thách đấu bạn!</div><div class="s">' + ((MODES[i.mode] || {}).name || '') + ' · ' + ((i.settings || {}).count || '?') + ' câu · ' + fmtSec((i.settings || {}).timePerQ || 20) + (i.same_file ? '' : ' · mỗi người 1 file') + '</div></div><div class="qd-inv-acts"><button type="button" class="btn btn-emerald btn-sm" onclick="QMD.join(\'' + E(i.id) + '\',this)">Chấp nhận</button><button type="button" class="btn btn-ghost btn-xs qd-inv-no" onclick="QMD.decline(\'' + E(i.id) + '\',this)" title="Từ chối lời mời">✕</button></div></div>';
}
function hubInvHTML() {
  var list = visibleInvites();
  if (!list.length) return '';
  return '<div class="qd-card qd-in"><span class="qd-lbl">📨 Lời thách đấu (' + list.length + ')</span><div class="qd-list" id="qd-inv-list">' + list.map(hubInvItemHTML).join('') + '</div></div>';
}
function hubAchHTML() {
  var h = hist(), win = h.filter(function (r) { return r.rank === 1; }).length;
  var rows = h.slice(0, 5).map(function (r, ri) {
    return '<div class="qd-item" data-ach="' + E(r.room || ri) + '"><span style="font-size:20px">' + (r.rank === 1 ? '🏆' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : '🎯') + '</span><div class="grow"><div class="t">Hạng ' + r.rank + '/' + r.n + ' · ' + r.score + '/' + r.total + ' đúng</div><div class="s">' + E((MODES[r.mode] || {}).name || '') + ' · ' + E((r.opp || []).slice(0, 3).map(dispName).join(', ')) + ' · ' + new Date(r.t).toLocaleDateString('vi-VN') + '</div></div><button type="button" class="qd-x" title="Xóa thành tích này" aria-label="Xóa thành tích này" onclick="QMD.delAch(' + ri + ',this)">🗑</button></div>';
  }).join('');
  return '<span class="qd-lbl">🏅 Thành tích · thắng ' + win + '/' + h.length + ' trận' + (h.length ? '<button type="button" class="qd-x all" onclick="QMD.delAchAll(this)">🗑 Xóa hết</button>' : '') + '</span>' + (rows ? '<div class="qd-list">' + rows + '</div>' : '<div class="qd-empty">Chưa có trận nào. Thử ngay một trận Duel!</div>');
}
function syncHubSigs() {
  D.subSig.act = JSON.stringify(D.active || null);
  D.subSig.inv = JSON.stringify(visibleInvites().map(function (i) { return [i.id, i.host_name, i.mode]; }));
  D.subSig.ach = JSON.stringify(hist().slice(0, 5).map(function (r) { return [r.room, r.t, r.rank]; })) + ':' + hist().length;
}
function patchHub() {
  var actBox = $('qd-hub-act'), invBox = $('qd-hub-inv'), achBox = $('qd-hub-ach');
  if (!actBox || !invBox || !achBox) return paint(true);
  var sa = JSON.stringify(D.active || null);
  if (sa !== D.subSig.act && !actBox.querySelector('.is-busy')) { D.subSig.act = sa; actBox.innerHTML = hubActHTML(); }
  var invs = visibleInvites(), si = JSON.stringify(invs.map(function (i) { return [i.id, i.host_name, i.mode]; }));
  if (si !== D.subSig.inv && !invBox.querySelector('.is-busy')) {
    D.subSig.inv = si;
    var listEl = $('qd-inv-list');
    if (!invs.length || !listEl) {
      invBox.innerHTML = hubInvHTML();
    } else {
      var lbl = invBox.querySelector('.qd-lbl');
      if (lbl) lbl.textContent = '📨 Lời thách đấu (' + invs.length + ')';
      var map = {};
      [].forEach.call(listEl.children, function (el) { map[el.getAttribute('data-inv')] = el; });
      var want = {};
      invs.forEach(function (iv) {
        want[iv.id] = 1;
        if (!map[iv.id]) listEl.insertAdjacentHTML('beforeend', hubInvItemHTML(iv));
      });
      Object.keys(map).forEach(function (k) { if (!want[k]) map[k].remove(); });
    }
  }
  var sh = JSON.stringify(hist().slice(0, 5).map(function (r) { return [r.room, r.t, r.rank]; })) + ':' + hist().length;
  if (sh !== D.subSig.ach && !achBox.querySelector('.is-busy')) { D.subSig.ach = sh; achBox.innerHTML = hubAchHTML(); }
}
function vHub() {
  return head('⚔️ Thi đấu', 'Đấu online với bạn bè · xem tiến trình đối thủ trực tiếp', 'QMD.exit(this)') +
    '<div id="qd-hub-act">' + hubActHTML() + '</div>' +
    '<div id="qd-hub-inv">' + hubInvHTML() + '</div>' +
    '<div class="qd-modes qd-in" style="margin-bottom:12px">' + Object.keys(MODES).map(function (k) {
      var m = MODES[k]; return '<button type="button" class="qd-mode ' + m.cls + '" onclick="QMD.pick(\'' + k + '\',this)"><span class="ic">' + m.ic + '</span><div><b>' + m.name + '</b><small>' + m.desc + '</small></div><span class="go">›</span></button>';
    }).join('') + '</div>' +
    '<div class="qd-row2 qd-in" style="margin-bottom:12px"><button type="button" class="btn btn-ghost" onclick="QMD.find(this)">🔎 Tìm phòng / nhập mã</button><button type="button" class="btn btn-ghost" id="qd-hub-ref" onclick="QMD.refresh(this)">🔄 Làm mới</button></div>' +
    '<div class="qd-card qd-in" id="qd-hub-ach">' + hubAchHTML() + '</div>';
}
async function loadHub() {
  var ab = await Promise.all([net('GET', { action: 'me' }), net('GET', { action: 'invites' }), net('GET', { action: 'ach' })]), a = ab[0], b = ab[1], c = ab[2];
  if (D.view !== 'hub') return;
  if (a._code === 200) D.active = a.active || null;
  if (b._code === 200) D.invites = b.invites || [];
  if (c && c.hidden && c.hidden.length) {
    var hs = hist(), keep = hs.filter(function (r) { return c.hidden.indexOf(r.room) < 0; });
    if (keep.length !== hs.length) saveHist(keep);
  }
  repaintIfChanged();
}

/* ================= SETUP ================= */
function vSetup() {
  var s = D.setup, m = MODES[D.mode], fl = files(), f = fileById(s.fileId), mx = f.qs.length;
  var how = [['quick', '🌐 Ghép online<small>Tự tìm đối thủ</small>'], ['room', '🏠 Tạo phòng<small>Chia sẻ mã</small>'], ['invite', '👤 Mời theo tên<small>Thách đấu bạn</small>']];
  var ctaLbl = s.how === 'quick' ? '🔎 Ghép trận ngay' : s.how === 'invite' ? '📨 Gửi lời thách đấu' : '🏠 Tạo phòng';
  return head(m.ic + ' ' + m.name, m.desc, 'QMD.go(\'hub\',this)') +
    '<div class="qd-card qd-in"><span class="qd-lbl">Cách tìm đối thủ</span>' + seg(s.how, how, 'QMD.set(\'how\',', 'col3') +
    (s.how === 'invite' ? '<input class="inp" id="qd-inv" placeholder="Nhập tên người muốn thách đấu (vd: Huy 11a1)" value="' + E(s.invite) + '" maxlength="60" style="margin-top:10px" autocomplete="off" onkeydown="if(event.key===\'Enter\')QMD.create($(\'qd-go\'))">' : '') +
    (s.how === 'room' ? '<div style="margin-top:6px">' + sw(s.pub, 'QMD.tg(\'pub\')', '📢 Hiện trong danh sách phòng', 'Tắt = chỉ ai có mã mới vào được', 'qd-sw-pub') + '</div>' : '') + '</div>' +
    '<div class="qd-card qd-in"><span class="qd-lbl">Đề thi</span>' + seg(s.same ? '1' : '0', [['1', '📚 Cùng một file'], ['0', '🗂 Mỗi người một file']], 'QMD.setSame(') +
    '<div class="md-s" style="margin:8px 2px 10px">' + (s.same ? 'Chủ phòng chọn bộ đề, mọi người làm đúng các câu giống nhau.' : 'Mỗi người tự chọn file của mình; số câu = như cài đặt phòng.') + '</div>' +
    '<label class="qd-lbl" for="qd-file">' + (s.same ? 'Bộ đề thi đấu' : 'File của bạn') + '</label><select class="qd-sel" id="qd-file" onchange="QMD.set(\'fileId\',this.value)">' +
    fl.map(function (x) { return '<option value="' + E(x.id) + '"' + (x.id === f.id ? ' selected' : '') + '>' + E(x.name) + ' (' + x.qs.length + ' câu)</option>'; }).join('') + '</select></div>' +
    '<div class="qd-card qd-in"><div class="qd-grid2"><div><label class="qd-lbl" for="qd-cnt">Số câu (tối đa ' + mx + ')</label><input class="inp" type="number" id="qd-cnt" min="1" max="' + mx + '" value="' + Math.min(s.count, mx) + '"></div><div><label class="qd-lbl" for="qd-time">Giây / câu (tối thiểu 5)</label><input class="inp" type="number" id="qd-time" min="5" value="' + s.time + '"></div></div>' +
    '<div class="md-shuf" style="margin:12px 0 0">' + sw(s.shQ, 'QMD.tg(\'shQ\')', '🔀 Xáo thứ tự câu', 'Tắt = đúng thứ tự trong file', 'qd-sw-shQ') + sw(s.shOpt, 'QMD.tg(\'shOpt\')', '🔀 Xáo trộn các ý của câu hỏi', 'Đáp án đúng tự đổi theo; câu “tất cả/cả A và B…” được giữ nguyên', 'qd-sw-shOpt') + '</div>' +
    (D.mode === 'custom' ? '<label class="qd-lbl" style="margin-top:12px">Số người tối đa</label>' + seg(s.cap, [[2, '2'], [3, '3'], [4, '4'], [6, '6'], [8, '8']], 'QMD.set(\'cap\',') + '<div style="display:flex;align-items:center;gap:8px;margin-top:8px"><span class="md-s" style="margin:0">Hoặc nhập số khác (2–' + D.maxCap + '):</span><input class="inp" type="number" id="qd-cap" min="2" max="' + D.maxCap + '" value="' + s.cap + '" style="width:104px;text-align:center" onchange="QMD.set(\'cap\',this.value)"></div>' : '') + '</div>' +
    '<button type="button" class="btn qd-cta qd-in" id="qd-go" onclick="QMD.create(this)">' + ctaLbl + '</button>';
}
function syncInputs() {
  var s = D.setup, g = function (id) { return $(id); };
  if (g('qd-cnt')) s.count = Math.max(1, parseInt(g('qd-cnt').value, 10) || s.count);
  if (g('qd-time')) s.time = Math.min(1000000, Math.max(5, parseInt(g('qd-time').value, 10) || s.time));
  if (g('qd-inv')) s.invite = g('qd-inv').value;
  if (g('qd-cap')) s.cap = Math.min(D.maxCap, Math.max(2, parseInt(g('qd-cap').value, 10) || s.cap));
}
async function create(btn) {
  if (D.busy) return;
  syncInputs();
  var s = D.setup, f = fileById(s.fileId);
  if (!f.qs.length) return toast('Bộ đề này chưa có câu hỏi.');
  if (s.how === 'invite' && !String(s.invite).trim()) { var iv = $('qd-inv'); if (iv) iv.focus(); return toast('Nhập tên người muốn thách đấu.'); }
  var b = btn || $('qd-go');
  var busyText = s.how === 'quick' ? '⏳ Đang ghép trận…' : s.how === 'invite' ? '⏳ Đang gửi lời mời…' : '⏳ Đang tạo phòng…';
  await runAct(b, busyText, async function () {
    var n = Math.max(1, Math.min(f.qs.length, s.count));
    D.myFile = { id: f.id, name: f.name, qs: f.qs };
    var body = { mode: D.mode, same_file: s.same, total: f.qs.length, file_name: f.name, settings: { count: n, timePerQ: s.time, shuffleOpt: s.shOpt, shuffleQ: s.shQ, fileName: f.name } };
    if (D.mode === 'custom') body.capacity = s.cap;
    var qs = null; if (s.same) { qs = (s.shQ ? shuffle(f.qs) : f.qs.slice()).slice(0, n); }
    var r;
    if (s.how === 'quick') {
      var small = false; try { small = !!qs && JSON.stringify(qs).length < 350000; } catch (e) {}
      r = await net('POST', Object.assign({ action: 'quick' }, small ? { questions: qs } : {}, body), 10000);
      if (r.need === 'questions') r = await net('POST', Object.assign({ action: 'quick', questions: qs }, body), 12000);
    } else {
      body.action = 'create'; body.public = s.how === 'room' ? !!s.pub : false;
      if (s.how === 'invite') body.invite = String(s.invite).trim();
      if (qs) body.questions = qs;
      r = await net('POST', body, 12000);
    }
    if (r._code !== 200 || r.error) return fail(r);
    D.me = r.me || D.me; sfx('whoosh');
    if (r.snap && r.snap.room) { D.room = r.snap.room; D.players = r.snap.players || []; afterJoin(true); }
    else if (typeof r.room === 'string') { await enterById(r.room); }
    else { D.room = r.room; D.players = r.players || []; afterJoin(r.created === true || r.joined === true); }
  });
}
async function enterById(id) {
  var j = await net('GET', { room: id }); if (j._code !== 200) return fail(j);
  D.room = j.room; D.players = j.players || []; afterJoin();
}
function afterJoin(serverReady) {
  D.lastHb = Date.now(); D.started = false; D.finishing = false; D.starting = false; D.savedRoom = '';
  D.skipFirst = true;
  go('wait');
  if (!D.room.same_file && !serverReady) sendReady(true);
}

/* ================= FIND / JOIN ================= */
function findRowSub(r) {
  return MODES[r.mode].name + ' · ' + r.players + '/' + r.capacity + ' người · ' + ((r.settings || {}).count || '?') + ' câu · ' + fmtSec((r.settings || {}).timePerQ || 20) + (r.same_file ? '' : ' · mỗi người 1 file');
}
function findRowHTML(r) {
  return '<div class="qd-item" data-rid="' + E(r.id) + '"><span style="font-size:22px">' + MODES[r.mode].ic + '</span><div class="grow"><div class="t">' + E(dispName(r.host_name)) + '</div><div class="s">' + findRowSub(r) + '</div></div><button type="button" class="btn btn-emerald btn-sm" onclick="QMD.join(\'' + E(r.id) + '\',this)">Vào</button></div>';
}
function findBodyHTML() {
  if (!D.rooms.length) return '<div class="qd-empty" id="qd-find-emp">Chưa có phòng nào đang chờ.<br>Hãy tạo phòng hoặc bấm “Ghép online”.</div>';
  return '<div class="qd-list" id="qd-find-list">' + D.rooms.map(findRowHTML).join('') + '</div>';
}
function patchFind() {
  var wrap = $('qd-find-wrap');
  if (!wrap) return paint(true);
  if (wrap.querySelector('.is-busy')) return;   // đang bấm Vào → giữ nguyên nút
  var sf = JSON.stringify(D.rooms.map(function (r) { return [r.id, r.players, r.capacity]; }));
  if (sf === D.subSig.find) return;
  D.subSig.find = sf;
  var listEl = $('qd-find-list');
  if (!D.rooms.length || !listEl) { wrap.innerHTML = findBodyHTML(); return; }
  var map = {};
  [].forEach.call(listEl.children, function (el) { map[el.getAttribute('data-rid')] = el; });
  var want = {};
  D.rooms.forEach(function (r) {
    want[r.id] = 1;
    var ex = map[r.id];
    if (ex) {
      var sEl = ex.querySelector('.s'), sub = findRowSub(r);
      if (sEl && sEl.textContent !== sub) sEl.textContent = sub;
    } else {
      listEl.insertAdjacentHTML('beforeend', findRowHTML(r));
    }
  });
  Object.keys(map).forEach(function (k) { if (!want[k]) map[k].remove(); });
}
function vFind() {
  return head('🔎 Tìm phòng', 'Nhập mã hoặc chọn phòng đang chờ', 'QMD.go(\'hub\',this)', '<button type="button" class="btn btn-ghost btn-sm" id="qd-find-ref" onclick="QMD.refreshList(this)">🔄 Làm mới</button>') +
    '<div class="qd-card qd-in"><span class="qd-lbl">Có mã phòng?</span><div style="display:flex;gap:8px"><input class="inp qd-code-in" id="qd-code" maxlength="8" placeholder="ABC123" autocomplete="off" onkeydown="if(event.key===\'Enter\')QMD.joinCode($(\'qd-code-btn\'))"><button type="button" class="btn btn-violet" id="qd-code-btn" onclick="QMD.joinCode(this)">Vào</button></div></div>' +
    '<div class="qd-card qd-in"><span class="qd-lbl">Phòng đang chờ</span>' + seg(D.filter, [['', 'Tất cả'], ['duel', '⚔️ Duel'], ['four', '👥 4 người'], ['custom', '🛠️ Tùy chỉnh']], 'QMD.filt(') + '<div style="height:10px"></div><div id="qd-find-wrap">' + findBodyHTML() + '</div></div>';
}
async function loadList() {
  var j = await net('GET', D.filter ? { action: 'list', mode: D.filter } : { action: 'list' });
  if (D.view !== 'find' || j._code !== 200) return;
  D.rooms = (j.rooms || []).filter(function (r) { return MODES[r.mode]; });
  repaintIfChanged();
}
async function join(id, btn) {
  var isInv = !!(btn && btn.closest && btn.closest('.qd-invite'));
  await runAct(btn, isInv ? '⏳ Đang nhận…' : '⏳ Đang vào…', async function () {
    var r = await net('POST', { action: 'join', room: id });
    if (r._code !== 200 || r.error) return fail(r);
    D.me = r.me; D.room = r.room; D.players = r.players || []; D.invites = []; sfx('whoosh');
    if (r.room.status === 'playing') return resumeFrom(r);
    if (r.room.status === 'done') return showResult();
    afterJoin();
  });
}
async function decline(id, btn) {
  await runAct(btn, '⏳', async function () {
    D.declined[id] = 1;
    sfx('click');
    await net('POST', { action: 'decline', room: id }, 5000);
    D.invites = (D.invites || []).filter(function (i) { return i.id !== id; });
    if (D.view === 'hub') patchHub();
    toast('Đã từ chối lời thách đấu.');
  });
}

/* ================= PHÒNG CHỜ ================= */
function waitSlotHTML(p, rm, me) {
  var onDot = '<span class="dot' + (p.online === false && p.pid !== me ? ' off' : '') + '"></span>';
  var avHtml = av(p.name, '').replace('</div>', onDot + '</div>');
  return '<div class="qd-p' + (p.pid === me ? ' me' : '') + '" data-pid="' + E(p.pid) + '">' + avHtml +
    '<div style="min-width:0;flex:1"><div class="qd-pn" title="' + E(p.name) + '">' + E(dispName(p.name)) + (p.pid === me ? ' <span class="qd-chip">Bạn</span>' : '') + '</div>' +
    '<div class="qd-ps">' + (p.host ? '👑 Chủ phòng' : 'Người chơi') + (rm.same_file ? '' : (p.file_name ? ' · 🗂 ' + E(p.file_name) + ' (' + p.total + ')' : ' · chưa chọn file')) + '</div></div>' +
    (p.ready ? '<span class="qd-chip g qd-rdy">✓ Sẵn sàng</span>' : '<span class="qd-chip r qd-rdy">Chưa sẵn sàng</span>') + '</div>';
}
function waitEmptySlotsCount(plLen, cap) {
  return Math.max(0, Math.min(cap, 12) - plLen);   // phòng 10000 người: không dựng 9999 ô trống làm đơ DOM!
}
function waitSig() {
  var rm = D.room || {}, pl = (D.players || []).filter(function (p) { return !p.left; });
  return JSON.stringify([rm.id, rm.capacity, rm.same_file, pl.map(function (p) { return [p.pid, p.ready, p.online, p.host, p.file_name, p.total]; })]);
}
function waitFootHTML(host, can, plLen) {
  if (host) return '<button type="button" class="btn qd-cta" id="qd-start-btn" onclick="QMD.start(this)" ' + (can ? '' : 'disabled') + '>' + (can ? '🚀 Bắt đầu trận đấu' : plLen < 2 ? '⏳ Cần ít nhất 2 người' : '⏳ Chờ mọi người chọn file…') + '</button>';
  return '<div class="qd-card qd-empty" id="qd-wait-guest">⏳ Đang chờ chủ phòng bắt đầu…</div>';
}
function patchWait() {
  var rm = D.room; if (!rm) return;
  var plBox = $('qd-wait-pl'), cntEl = $('qd-wait-cnt'), foot = $('qd-wait-foot');
  if (!plBox || !cntEl || !foot) return paint(true);
  var sw0 = waitSig(); if (sw0 === D.subSig.wait) return; D.subSig.wait = sw0;
  var me = D.me, pl = D.players.filter(function (p) { return !p.left; }), cap = rm.capacity;
  var meP = pl.filter(function (p) { return p.pid === me; })[0] || {}, host = !!meP.host;
  var can = pl.length >= 2 && (rm.same_file || pl.every(function (p) { return p.ready; }));
  cntEl.textContent = 'Người chơi ' + (D.pn || pl.length) + '/' + cap;

  /* cập nhật từng hàng người chơi, giữ nguyên node đã có để không chớp lại qdPop */
  var existing = {};
  [].forEach.call(plBox.querySelectorAll('.qd-p[data-pid]'), function (el) { existing[el.getAttribute('data-pid')] = el; });
  [].forEach.call(plBox.querySelectorAll('.qd-p.empty,.qd-more-hint'), function (el) { el.remove(); });
  var want = {};
  pl.forEach(function (p) {
    want[p.pid] = 1;
    var ex = existing[p.pid];
    if (ex) {
      ex.className = 'qd-p' + (p.pid === me ? ' me' : '');
      var dot = ex.querySelector('.qd-av .dot');
      if (dot) dot.className = 'dot' + (p.online === false && p.pid !== me ? ' off' : '');
      var ps = ex.querySelector('.qd-ps');
      var psTxt = (p.host ? '👑 Chủ phòng' : 'Người chơi') + (rm.same_file ? '' : (p.file_name ? ' · 🗂 ' + p.file_name + ' (' + p.total + ')' : ' · chưa chọn file'));
      if (ps && ps.textContent !== psTxt) ps.textContent = psTxt;
      var rdy = ex.querySelector('.qd-rdy');
      if (rdy) { rdy.className = 'qd-chip ' + (p.ready ? 'g' : 'r') + ' qd-rdy'; rdy.textContent = p.ready ? '✓ Sẵn sàng' : 'Chưa sẵn sàng'; }
      plBox.appendChild(ex);
    } else {
      plBox.insertAdjacentHTML('beforeend', waitSlotHTML(p, rm, me));
    }
  });
  Object.keys(existing).forEach(function (k) { if (!want[k]) existing[k].remove(); });
  var empN = waitEmptySlotsCount(pl.length, cap);
  for (var i = 0; i < empN; i++) plBox.insertAdjacentHTML('beforeend', '<div class="qd-p empty"><div class="qd-av" style="background:rgba(255,255,255,.1)">?</div><div class="qd-ps">Đang chờ người chơi…</div></div>');
  if (cap > 12 && pl.length < cap) plBox.insertAdjacentHTML('beforeend', '<div class="qd-ps qd-more-hint" style="text-align:center;padding:4px 0">+ ' + (cap - Math.max(pl.length, 12)) + ' chỗ trống khác</div>');

  /* cập nhật nút bắt đầu mà KHÔNG hủy node nếu đang là chủ phòng */
  var startBtn = $('qd-start-btn');
  if (host && startBtn) {
    if (!startBtn.classList.contains('is-busy')) {
      startBtn.disabled = !can;
      startBtn.textContent = can ? '🚀 Bắt đầu trận đấu' : pl.length < 2 ? '⏳ Cần ít nhất 2 người' : '⏳ Chờ mọi người chọn file…';
    }
  } else if (!host && $('qd-wait-guest')) {
    /* giữ nguyên */
  } else {
    foot.innerHTML = waitFootHTML(host, can, pl.length);
  }
}
function vWait() {
  var rm = D.room, st = rm.settings || {}, me = D.me, pl = D.players.filter(function (p) { return !p.left; }), cap = rm.capacity;
  var meP = pl.filter(function (p) { return p.pid === me; })[0] || {}, host = !!meP.host;
  var slots = pl.map(function (p) { return waitSlotHTML(p, rm, me); });
  var empN = waitEmptySlotsCount(pl.length, cap);
  for (var i = 0; i < empN; i++) slots.push('<div class="qd-p empty"><div class="qd-av" style="background:rgba(255,255,255,.1)">?</div><div class="qd-ps">Đang chờ người chơi…</div></div>');
  if (cap > 12 && pl.length < cap) slots.push('<div class="qd-ps qd-more-hint" style="text-align:center;padding:4px 0">+ ' + (cap - Math.max(pl.length, 12)) + ' chỗ trống khác</div>');
  var can = pl.length >= 2 && (rm.same_file || pl.every(function (p) { return p.ready; }));
  var filePick = '';
  if (!rm.same_file) {
    var f = myFileObj();
    filePick = '<div class="qd-card qd-in"><span class="qd-lbl" id="qd-file-lbl">🗂 File của bạn (cần ≥ ' + st.count + ' câu)</span><select class="qd-sel" id="qd-wait-sel" onchange="QMD.pickFile(this.value,this)">' + files().map(function (x) { return '<option value="' + E(x.id) + '"' + (x.id === f.id ? ' selected' : '') + '>' + E(x.name) + ' (' + x.qs.length + ' câu)</option>'; }).join('') + '</select></div>';
  }
  var inv = rm.invite_name ? '<div class="qd-sub" style="text-align:center;margin-top:6px">📨 Phòng riêng · đã mời <b>' + E(rm.invite_name) + '</b></div>' : '';
  return head(MODES[rm.mode].ic + ' ' + MODES[rm.mode].name, 'Phòng chờ', 'QMD.leave(false,this)') +
    '<div class="qd-card qd-in" style="text-align:center"><div class="qd-radar"><i></i><i></i><i></i><span></span></div><div class="qd-sub">Mã phòng</div><div class="qd-code"><b>' + E(rm.id) + '</b><button type="button" class="btn btn-ghost btn-sm" id="qd-copy-btn" onclick="QMD.copy(this)">📋 Chép</button></div><div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center">' + chips(rm) + '</div>' + inv + '</div>' +
    '<div class="qd-card qd-in"><span class="qd-lbl" id="qd-wait-cnt">Người chơi ' + (D.pn || pl.length) + '/' + cap + '</span><div class="qd-players" id="qd-wait-pl">' + slots.join('') + '</div></div>' + filePick +
    '<div id="qd-wait-foot" class="qd-in">' + waitFootHTML(host, can, pl.length) + '</div>';
}
async function sendReady(quiet) {
  if (!D.room) return;
  var st = D.room.settings || {}, tot = 0, nm = '', ok = true;
  if (D.room.same_file) { tot = st.count || 0; }
  else { var f = myFileObj(); tot = f.qs.length; nm = f.name; ok = tot >= (st.count || 1); }
  var r = await net('POST', { action: 'ready', room: D.room.id, total: tot, file_name: nm, ready: ok });
  if (r._code === 200) applyRoom(r); else if (!quiet) { if (r.error === 'toofew') toast(r.message); else fail(r); }
  if (r.error === 'toofew' && quiet) toast(r.message);
}
async function pollWait() {
  if (!D.room) return;
  var j = await net('GET', { pid: D.me || '', room: D.room.id, q: '1' }); if (D.view !== 'wait') return;
  if (roomClosed(j)) return;
  if (j._code !== 200) return;
  applyRoom(j);
  if (!D.players.some(function (p) { return p.pid === D.me && !p.left; })) { toast('Bạn không còn trong phòng.'); D.room = null; return go('hub'); }
  if (j.room.status === 'playing') return onStarted(j);
  if (Date.now() - D.lastHb > 20000 * (amHost() ? 1 : rscale())) { D.lastHb = Date.now(); sendReady(true); }
  repaintIfChanged();
}
async function start(btn) {
  var cta = btn || $('qd-start-btn') || document.querySelector('.qd-cta');
  await runAct(cta, '⏳ Đang bắt đầu…', async function () {
    if (!D.room) return;
    var r = await net('POST', { action: 'start', room: D.room.id });
    if (r._code !== 200 || r.error) return fail(r);
    applyRoom(r);
    await onStarted(r);
  });
}
async function onStarted(pre) {
  if (D.starting) return; D.starting = true;
  try {
    var j = pre && pre.room && (!pre.room.same_file || (pre.room.questions && pre.room.questions.length)) ? pre : null;
    if (!j) { j = await net('GET', { pid: D.me || '', room: D.room.id, q: '1' }, 10000); if (j._code !== 200) { D.starting = false; return fail(j); } }
    applyRoom(j); var rm = D.room, st = rm.settings || {}, qs;
    if (rm.same_file) { qs = (rm.questions || []).slice(); if (st.shuffleOpt) qs = qs.map(function (q) { try { return qmShuffleOpts(q); } catch (e) { return q; } }); }
    else { var f = myFileObj(); qs = qmPrepPool(f.qs, st.count || 10, st.shuffleQ !== false, !!st.shuffleOpt, null); }
    if (!qs || !qs.length) { toast('Không tải được đề thi.'); D.starting = false; return QMD.leave(true); }
    D.qs = qs; D.startAt = tm(rm.started_at); countdown();
  } catch (e) { D.starting = false; }
}

/* ---------- đếm ngược 3-2-1 + VS Banner ---------- */
function cdHide() { clearInterval(D.cdT); D.cdT = 0; var e = $('qd-count'); if (e) { e.classList.add('out'); setTimeout(function () { if (e.parentNode) e.remove(); }, 260); } }
function countdown() {
  D.view = 'count'; stopLoop();
  var old = $('qd-count'); if (old) old.remove(); clearInterval(D.cdT);
  var rm = D.room, pl = D.players.filter(function (p) { return !p.left; });
  var el = document.createElement('div'); el.className = 'qd-count'; el.id = 'qd-count';
  var vsHtml = pl.slice(0, 8).map(function (p, i) {
    var sideCls = pl.length === 2 ? (i === 0 ? 'qd-vs-l' : 'qd-vs-r') : 'qd-vs-c';
    return (i ? '<span class="x">' + (pl.length === 2 ? '⚔️' : '·') + '</span>' : '') +
      '<div class="qd-vs-p ' + sideCls + '" style="animation-delay:' + (i * 0.06).toFixed(2) + 's">' + av(p.name) + '<div class="nm">' + E(dispName(p.name)) + '</div></div>';
  }).join('');
  el.innerHTML = '<div class="qd-vs-badge">TRẬN ĐẤU BẮT ĐẦU</div><div class="vs">' + vsHtml + '</div><div class="qd-num-wrap"><div id="qd-cn" class="qd-num"></div><div id="qd-cring" class="qd-cring"></div></div><div class="qd-cd-meta">' + MODES[rm.mode].name + ' · ' + (rm.settings.count) + ' câu · ' + fmtSec(rm.settings.timePerQ) + '/câu</div>';
  document.body.appendChild(el);
  var last = -1, alt = false;
  D.cdT = setInterval(function () {
    var rem = Math.min(3000 + 1000 * rscale() + 1000, D.startAt - srv());
    if (rem > 0) {
      var n = Math.ceil(rem / 1000);
      if (n !== last) {
        last = n; alt = !alt;
        var c = $('qd-cn'), rg = $('qd-cring');
        if (c) { c.textContent = n; c.className = 'qd-num ' + (alt ? 'p1' : 'p2'); }
        if (rg) { rg.className = 'qd-cring ' + (alt ? 'r1' : 'r2'); }
        sfx('tick');
      }
    } else {
      clearInterval(D.cdT); D.cdT = 0;
      var c2 = $('qd-cn'), rg2 = $('qd-cring');
      if (c2) { c2.className = 'qd-go'; c2.textContent = 'CHIẾN!'; }
      if (rg2) { rg2.className = 'qd-cring go'; }
      sfx('streak'); begin(); setTimeout(cdHide, 580);
    }
  }, 70);
}

/* ================= TRONG TRẬN ================= */
function doneCnt() { var t = S.questions ? S.questions.length : 0; return Math.min(t, Math.max(S.results ? S.results.length : 0, S.idx + (S.answered ? 1 : 0))); }
function begin(resume) {
  var rm = D.room, st = rm.settings || {};
  D.started = true; D.finishing = false; D.view = 'play'; D.mountedView = '';
  D.sent = { n: -1, s: -1, k: -1 }; D.progFlight = false; D.progQueued = false;
  D.lastPost = Date.now(); D.hudPrev = {}; D.hudIds = '';
  startGame(D.qs, { timePerQ: st.timePerQ || 20, hints: 1, hintLimit: true, name: '⚔️ ' + MODES[rm.mode].name, count: D.qs.length, duel: true, shuffleQ: false, shuffleOpt: false });
  if (resume) {
    S.idx = resume.idx; S.score = resume.score; S.streak = resume.streak;
    S.results = new Array(resume.idx).fill({ q: '', correct: false, skipped: true, answer: '' });
    S.startTime = Date.now() - Math.max(0, srv() - tm(rm.started_at));
    D.hudPrev[D.me] = { idx: resume.idx, score: resume.score };
  } else {
    D.hudPrev[D.me] = { idx: 0, score: 0 };
  }
  log('Đang đấu · ' + MODES[rm.mode].name);
  document.documentElement.classList.add('qd-play');
  hudShow(); clearInterval(D.sampT); D.sampT = setInterval(samp, 700); startLoop();
}
function resumeFrom(r) {
  D.room = r.room; D.players = r.players || [];
  var me = D.players.filter(function (p) { return p.pid === D.me; })[0] || {}, st = D.room.settings || {};
  if (!D.room.same_file || !D.room.questions || !D.room.questions.length) { toast('Không thể vào lại trận “mỗi người một file”.'); return QMD.leave(true); }
  var qs = D.room.questions.slice(); if (st.shuffleOpt) qs = qs.map(function (q) { try { return qmShuffleOpts(q); } catch (e) { return q; } });
  D.qs = qs; D.starting = true; D.startAt = tm(D.room.started_at);
  if (srv() < D.startAt) return countdown();
  if (me.finished) { D.finishing = true; D.cur = { idx: me.total, score: me.score, elapsed: me.elapsed }; return go('fin'); }
  begin({ idx: me.idx || 0, score: me.score || 0, streak: me.streak || 0 });
}

/* bắt sự kiện nộp đáp án ngay trong frame kế tiếp để HUD nhảy điểm tức thì (0ms trễ) + khóa bấm đúp */
document.addEventListener('click', function (ev) {
  if (!live() || !ev.target || !ev.target.closest) return;
  var subBtn = ev.target.closest('.opt, .sa-send, button[onclick*="tfSubmit"], button[onclick*="gameSkip"]');
  if (!subBtn) return;
  requestAnimationFrame(function () {
    if (!live()) return;
    hudUpdate();
    var n = doneCnt();
    if (n !== D.sent.n || S.score !== D.sent.s || S.streak !== D.sent.k) {
      if (Date.now() - D.lastPost > 450) sendProgress();
    }
  });
}, false);
document.addEventListener('keydown', function (ev) {
  if (ev.key === 'Enter' && live() && ev.target && ev.target.id === 'sa-field') {
    requestAnimationFrame(function () { if (live()) { hudUpdate(); if (Date.now() - D.lastPost > 450) sendProgress(); } });
  }
}, false);

function samp() {
  if (document.hidden || !live() || !S.config || !S.config.duel) return;
  var n = doneCnt(), ch = n !== D.sent.n || S.score !== D.sent.s || S.streak !== D.sent.k;
  hudUpdate();
  if (ch && Date.now() - D.lastPost > 1100) sendProgress();
}
async function sendProgress() {
  if (!live()) return;
  if (D.progFlight) { D.progQueued = true; return; }   // single-flight cho progress POST
  D.progFlight = true;
  try {
    var n = doneCnt(), s = S.score, k = S.streak;
    D.sent = { n: n, s: s, k: k }; D.lastPost = Date.now();
    var j = await net('POST', { action: 'progress', room: D.room.id, idx: n, score: s, streak: k });
    onPlayResp(j);
  } finally {
    D.progFlight = false;
    if (D.progQueued && live()) { D.progQueued = false; samp(); }
  }
}
function onPlayResp(j) {
  if (!live()) return; if (roomClosed(j)) return; if (j._code !== 200) return;
  applyRoom(j); if (!document.hidden) hudUpdate();
  if (j.room && j.room.status === 'done') forceDone();
}
async function pollPlay() {
  if (!live()) return;
  if (Date.now() - D.lastPost > 18000 * rscale()) return sendProgress();
  if (Date.now() - D.lastPost < 1400 || D.progFlight) return;
  onPlayResp(await net('GET', { pid: D.me || '', room: D.room.id }));
}
function forceDone() {
  if (D.finishing) return; D.finishing = true; clearInterval(S.timerID); clearInterval(D.sampT); showResult();
}
function onEnd() {
  if (!D.room) return false; if (D.finishing) return true;
  D.finishing = true; clearInterval(S.timerID); clearInterval(D.sampT);
  var el = Math.max(0, Math.round((Date.now() - S.startTime) / 1000)), tot = S.questions.length;
  var roomId = D.room.id, sc = S.score, sk = S.streak;
  D.cur = { idx: tot, score: sc, streak: sk, elapsed: el };
  go('fin');
  (function post(t) {
    if (!D.room || D.room.id !== roomId) return;
    net('POST', { action: 'finish', room: roomId, idx: tot, score: sc, streak: sk, elapsed: el }).then(function (j) {
      if (roomClosed(j)) return;
      if (j._code === 200) { applyRoom(j); if (j.room.status === 'done') showResult(); else if (D.view === 'fin') repaintIfChanged(); }
      else if (t < 4 && D.room && D.room.id === roomId) setTimeout(function () { post(t + 1); }, 1500);
    });
  })(0);
  return true;
}
function quit() {
  uiConfirm('Bỏ cuộc trận đấu này?\nBạn sẽ bị xếp cuối bảng.', function () {
    if (D.busy) return;
    var id = D.room && D.room.id; D.finishing = true; clearInterval(S.timerID); clearInterval(D.sampT);
    if (id) net('POST', { action: 'leave', room: id }, 5000);
    D.room = null; D.started = false; D.active = null; go('hub');
  });
}

/* ---------- HUD tiến trình (không ép reflow, có score delta pop) ---------- */
var HUD_MODES = { top5: ['🏆', 'Top 5'], me: ['👤', 'Chỉ mình bạn'], all: ['⛶', 'Mở rộng'] };
function hudShow() {
  var e = $('qd-hud'); if (!e) { e = document.createElement('div'); e.id = 'qd-hud'; e.className = 'qd-hud'; document.body.appendChild(e); }
  var rid = D.room && D.room.id;
  if (D.hudRoom !== rid) { D.hudRoom = rid; D.hudMode = 'top5'; D.hudPrev = {}; }
  D.hudIds = ''; D.hudApplied = ''; hudUpdate(); hudWatch(e);
}
function hudWatch(e) {
  if (D.hudRO) { try { D.hudRO.disconnect(); } catch (x) {} D.hudRO = null; }
  var raf = 0, lastH = 0;
  var applyH = function (h) {
    h = Math.round(h || 0);
    if (h > 0 && h !== lastH) { lastH = h; document.documentElement.style.setProperty('--qd-h', h + 'px'); }
  };
  requestAnimationFrame(function () { if (e.isConnected) applyH(e.offsetHeight); });
  if (window.ResizeObserver) {
    D.hudRO = new ResizeObserver(function (entries) {
      var ent = entries && entries[0];
      var bh = ent && ent.borderBoxSize && ent.borderBoxSize[0] ? ent.borderBoxSize[0].blockSize : 0;
      if (bh) applyH(bh);
      else if (!raf) raf = requestAnimationFrame(function () { raf = 0; if (e.isConnected) applyH(e.offsetHeight); });
    });
    D.hudRO.observe(e);
  }
}
function hudHide() {
  var e = $('qd-hud'); if (e) e.remove();
  document.documentElement.classList.remove('qd-play');
  clearInterval(D.sampT); D.sampT = 0;
  if (D.hudRO) { try { D.hudRO.disconnect(); } catch (x) {} D.hudRO = null; }
  D.hudPrev = {}; D.hudIds = ''; D.hudApplied = '';
}
function spawnScorePop(hudEl, text, good) {
  if (!hudEl || document.hidden) return;
  try {
    if (window.ZPerf && window.ZPerf.lite) return;
    var b = document.createElement('span');
    b.className = 'qd-pop-delta ' + (good ? 'ok' : 'bad');
    b.textContent = text;
    hudEl.appendChild(b);
    setTimeout(function () { if (b.parentNode) b.remove(); }, 920);
  } catch (e) {}
}
function mineLive(p) { return (p.pid === D.me && live() && S.config && S.config.duel) ? Object.assign({}, p, { idx: doneCnt(), score: S.score, streak: S.streak }) : p; }
function ranked(ps) { return ps.slice().sort(function (a, b) { return (a.left - b.left) || (b.score - a.score) || (b.idx - a.idx); }); }
function liveState(p) {
  if (p.left) return ['left', 'Bỏ cuộc'];
  if (p.finished) return ['fin', 'Đã xong'];
  if (!p.online && p.pid !== D.me) return ['off', 'Offline'];
  if (!p.idx) return ['idle', 'Chưa làm'];
  return ['play', 'Đang thi'];
}
function hudRow(p) {
  return '<div class="qd-hr' + (p.pid === D.me ? ' me' : '') + '" data-p="' + p.pid + '"><span class="rk"></span><span class="nm" title="' + E(p.name) + '">' + E(dispName(p.name)) + (p.pid === D.me ? '<span class="you"> (Bạn)</span>' : '') + '</span><div class="qd-bar"><b></b></div><span class="st"></span>' +
    '<span class="c sc"></span><span class="c ok"></span><span class="c dn"></span><span class="c sk"></span><span class="c ss"></span></div>';
}
function hudFrame(ps) {
  var segH = Object.keys(HUD_MODES).map(function (m) { return '<button type="button" data-m="' + m + '" onclick="QMD.hudMode(\'' + m + '\')" title="' + HUD_MODES[m][1] + '" aria-label="' + HUD_MODES[m][1] + '"><i>' + HUD_MODES[m][0] + '</i><span>' + HUD_MODES[m][1] + '</span></button>'; }).join('');
  return '<div class="qd-hud-top"><span class="ttl">⚔️ ' + E(MODES[D.room.mode].name) + ' · ' + (D.room.settings.count) + ' câu</span><div class="qd-hseg" role="group" aria-label="Chế độ bảng xếp hạng">' + segH + '</div></div><div class="qd-hsum"></div>' +
    '<div class="qd-hs"><div class="qd-ht"><div class="qd-hh"><span class="rk">Hạng</span><span class="nm">Người chơi</span><span class="c bar">Tiến độ</span><span class="st"></span><span class="c sc">Điểm</span><span class="c ok">Đúng</span><span class="c dn">Đã làm</span><span class="c sk">Chuỗi</span><span class="c ss">Trạng thái</span></div>' + ps.map(hudRow).join('') + '</div></div>';
}
function hudUpdate() {
  var e = $('qd-hud'); if (!e || !D.room) return;
  var ps = D.players.map(mineLive), ids = ps.map(function (p) { return p.pid; }).join();
  if (ids !== D.hudIds && !D.hudDrag) {
    var sc = e.querySelector('.qd-hs'), sl = sc ? sc.scrollLeft : 0, st0 = sc ? sc.scrollTop : 0;
    D.hudIds = ids; D.hudApplied = ''; e.innerHTML = hudFrame(ps);
    var ns = e.querySelector('.qd-hs'); if (ns) { ns.scrollLeft = sl; ns.scrollTop = st0; }
  }
  var sorted = ranked(ps), pos = {}, rankOf = {}, mePresent = false, cnt = { play: 0, fin: 0, idle: 0, off: 0, left: 0 }, alive = 0;
  sorted.forEach(function (p, i) { pos[p.pid] = i; rankOf[p.pid] = p.left ? 0 : i + 1; if (p.pid === D.me) mePresent = true; });
  if (D.pn && D.meRank && rankOf[D.me]) rankOf[D.me] = D.meRank;
  var mode = (D.hudMode === 'me' && !mePresent) ? 'top5' : D.hudMode;
  var applied = mode + '|' + mePresent;
  if (applied !== D.hudApplied) {
    D.hudApplied = applied; e.setAttribute('data-mode', mode);
    [].forEach.call(e.querySelectorAll('.qd-hseg button'), function (b) { var on = b.getAttribute('data-m') === mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); if (b.getAttribute('data-m') === 'me') b.disabled = !mePresent; });
    ps.forEach(function (p) { var r = e.querySelector('[data-p="' + p.pid + '"]'); if (r) { r._k = ''; r._v = null; } });
  }
  ps.forEach(function (p) {
    var r = e.querySelector('[data-p="' + p.pid + '"]'); if (!r) return;
    var i = pos[p.pid], rk = rankOf[p.pid], s2 = liveState(p), tot = p.total || 1;
    if (!p.left) alive++; cnt[s2[0]]++;
    var vis = mode === 'all' ? true : mode === 'me' ? p.pid === D.me : i < 5;
    if (r._v !== vis) { r._v = vis; r.classList.toggle('hid', !vis); }
    if (r._o !== i) { r._o = i; r.style.order = i; }
    var key = p.idx + ':' + p.score + ':' + p.finished + ':' + p.online + ':' + p.left + ':' + p.streak + ':' + rk + ':' + tot + ':' + mode;
    var pv = D.hudPrev[p.pid];
    if (r._k !== key) {
      r._k = key;
      r.querySelector('.rk').textContent = p.left ? '–' : (['🥇', '🥈', '🥉'][rk - 1] || rk);
      var pct = Math.min(1, p.idx / tot);
      r.querySelector('.qd-bar b').style.transform = 'scaleX(' + pct.toFixed(3) + ')';
      r.querySelector('.st').innerHTML = p.left ? 'bỏ cuộc' : p.finished ? '🏁 <em>' + p.score + '</em>/' + tot : p.idx + '/' + tot + ' · <em>✓' + p.score + '</em>' + (p.streak >= (mode === 'me' ? 1 : 3) ? ' 🔥' + p.streak : '');
      r.querySelector('.sc').textContent = p.score;
      r.querySelector('.ok').textContent = p.idx ? Math.min(100, Math.round(p.score / p.idx * 100)) + '%' : '–';
      r.querySelector('.dn').textContent = p.idx + '/' + tot;
      r.querySelector('.sk').textContent = p.streak > 0 ? '🔥' + p.streak : '–';
      var ss = r.querySelector('.ss'); ss.textContent = s2[1]; ss.className = 'c ss s-' + s2[0];
      r.classList.toggle('fin', s2[0] === 'fin'); r.classList.toggle('off', s2[0] === 'off' || s2[0] === 'left'); r.classList.toggle('idle', s2[0] === 'idle');
      if (pv && (p.idx > pv.idx || p.score > pv.score)) {
        var up = p.score > pv.score;
        /* đổi luân phiên lớp flash a/b để chạy lại animation mà KHÔNG cần void r.offsetWidth (tránh layout thrashing) */
        var fa = !r._fa; r._fa = fa;
        r.classList.remove('up', 'up2', 'dn2', 'dn3');
        r.classList.add(up ? (fa ? 'up' : 'up2') : (fa ? 'dn2' : 'dn3'));
        if (p.pid === D.me) {
          var ds = p.score - pv.score;
          if (ds > 0) spawnScorePop(e, '+' + ds + ' ✓' + (p.streak >= 3 ? ' · 🔥×' + p.streak : ''), true);
          else if (p.idx > pv.idx) spawnScorePop(e, 'Câu ' + p.idx + '/' + tot, false);
        }
      }
      D.hudPrev[p.pid] = { idx: p.idx, score: p.score };
    } else if (!pv) {
      D.hudPrev[p.pid] = { idx: p.idx, score: p.score };
    }
  });
  var me = ps.filter(function (p) { return p.pid === D.me; })[0], cap = (D.room && D.room.capacity) || ps.length;
  var sum = (D.pn || alive) + '/' + cap + ' người · ' + (D.pn ? 'Top ' + ps.length + ' · ' : '') + '🏃' + cnt.play + ' · 🏁' + cnt.fin + (cnt.idle ? ' · ⏳' + cnt.idle : '') + (cnt.off ? ' · 📴' + cnt.off : '') + (me && !me.left ? ' · Bạn #' + rankOf[me.pid] : '');
  var se = e.querySelector('.qd-hsum'); if (se && se._t !== sum) { se._t = sum; se.textContent = sum; }
}

/* kéo ngang/dọc bằng chuột cho mọi vùng .qd-hs */
(function () {
  var dr = null;
  document.addEventListener('pointerdown', function (ev) {
    if (ev.pointerType !== 'mouse' || ev.button !== 0 || !ev.target.closest) return;
    var el = ev.target.closest('.qd-hs'); if (!el || (el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight) || ev.target.closest('input,button,select,a')) return;
    dr = { el: el, x: ev.clientX, y: ev.clientY, l: el.scrollLeft, t: el.scrollTop, on: false, id: ev.pointerId };
  }, true);
  document.addEventListener('pointermove', function (ev) {
    if (!dr) return; var dx = ev.clientX - dr.x, dy = ev.clientY - dr.y;
    if (!dr.on) { if (Math.abs(dx) + Math.abs(dy) < 5) return; dr.on = true; D.hudDrag = true; dr.el.classList.add('drag'); try { dr.el.setPointerCapture(dr.id); } catch (x) {} }
    dr.el.scrollLeft = dr.l - dx; dr.el.scrollTop = dr.t - dy; ev.preventDefault();
  }, { passive: false });
  function end() { if (dr) { dr.el.classList.remove('drag'); dr = null; D.hudDrag = false; } }
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
})();

/* ================= CHỜ KẾT QUẢ + KẾT QUẢ ================= */
function finSig() {
  var ps = ranked(D.players.map(mineLive));
  return JSON.stringify(ps.map(function (p) { return [p.pid, p.idx, p.score, p.finished, p.left, p.total]; }));
}
function finRowHTML(p) {
  var tot = p.total || 1, pct = Math.min(1, p.idx / tot).toFixed(3);
  return '<div class="qd-item" data-fpid="' + E(p.pid) + '">' + av(p.name) + '<div class="grow"><div class="t">' + E(dispName(p.name)) + (p.pid === D.me ? ' (Bạn)' : '') + '</div><div class="qd-bar" style="margin-top:5px"><b style="transform:scaleX(' + pct + ')"></b></div></div><div class="qd-ps" style="text-align:right">' + (p.left ? 'bỏ cuộc' : p.finished ? '🏁 ' + p.score + '/' + tot : p.idx + '/' + tot) + '</div></div>';
}
function patchFin() {
  var leftEl = $('qd-fin-left'), listEl = $('qd-fin-list');
  if (!leftEl || !listEl) return paint(true);
  var sf = finSig(); if (sf === D.subSig.fin) return; D.subSig.fin = sf;
  var ps = ranked(D.players.map(mineLive)), left = ps.filter(function (p) { return !p.finished && !p.left; }).length;
  leftEl.textContent = left ? 'Còn ' + left + ' người đang làm…' : 'Đang tổng hợp bảng xếp hạng…';
  var map = {};
  [].forEach.call(listEl.children, function (el) { map[el.getAttribute('data-fpid')] = el; });
  var want = {};
  ps.forEach(function (p) {
    want[p.pid] = 1;
    var tot = p.total || 1, ex = map[p.pid];
    if (ex) {
      var bar = ex.querySelector('.qd-bar b'), psTxt = ex.querySelector('.qd-ps');
      if (bar) bar.style.transform = 'scaleX(' + Math.min(1, p.idx / tot).toFixed(3) + ')';
      var txt = p.left ? 'bỏ cuộc' : p.finished ? '🏁 ' + p.score + '/' + tot : p.idx + '/' + tot;
      if (psTxt && psTxt.textContent !== txt) psTxt.textContent = txt;
      listEl.appendChild(ex);
    } else {
      listEl.insertAdjacentHTML('beforeend', finRowHTML(p));
    }
  });
  Object.keys(map).forEach(function (k) { if (!want[k]) map[k].remove(); });
}
function vFin() {
  var ps = ranked(D.players.map(mineLive)), left = ps.filter(function (p) { return !p.finished && !p.left; }).length, c = D.cur || {};
  return head('🏁 Bạn đã hoàn thành!', 'Chờ những người còn lại', 'QMD.go(\'hub\',this)') +
    '<div class="qd-card qd-in qd-wait-card"><div class="qd-spin"></div><div style="font-size:18px;font-weight:800">' + (c.score || 0) + '/' + (c.idx || 0) + ' câu đúng · ' + fmtT(c.elapsed) + '</div><div class="qd-sub" id="qd-fin-left" style="margin-top:4px">' + (left ? 'Còn ' + left + ' người đang làm…' : 'Đang tổng hợp bảng xếp hạng…') + '</div></div>' +
    '<div class="qd-card qd-in"><span class="qd-lbl">Tiến trình trực tiếp</span><div class="qd-list" id="qd-fin-list">' + ps.map(finRowHTML).join('') + '</div></div>';
}
async function pollFin() {
  if (!D.room) return;
  var j = await net('GET', { pid: D.me || '', room: D.room.id }); if (D.view !== 'fin') return; if (roomClosed(j)) return; if (j._code !== 200) return;
  applyRoom(j); if (j.room.status === 'done') return showResult(); repaintIfChanged();
}
function showResult() {
  var rm = D.room, res = rm.result;
  if (!res) res = ranked(D.players.map(mineLive)).map(function (p, i) { return { pid: p.pid, name: p.name, score: p.score, total: p.total, idx: p.idx, streak: p.streak || 0, elapsed: p.elapsed, finished: p.finished, forfeit: !!p.left, rank: i + 1 }; });
  D.res = res; var mine = res.filter(function (r) { return r.pid === D.me; })[0] || {};
  var others = res.filter(function (r) { return r.pid !== D.me; });
  D.verdict = { rank: mine.rank || res.length, n: (res[0] && res[0].n) || res.length, win: mine.rank === 1, free: mine.rank === 1 && others.length && others.every(function (r) { return r.forfeit; }) };
  if (D.savedRoom !== rm.id) {
    D.savedRoom = rm.id; var h = hist();
    h.unshift({ t: Date.now(), room: rm.id, mode: rm.mode, rank: D.verdict.rank, n: res.length, score: mine.score || 0, total: mine.total || (rm.settings || {}).count || 0, opp: others.map(function (r) { return r.name; }), same: !!rm.same_file });
    saveHist(h);
    if (D.verdict.win && !D.verdict.free) setTimeout(function () { try { launchConfetti(); } catch (e) {} sfx('end'); }, 350);
    else if (D.verdict.win) sfx('end'); else sfx('streak');
  }
  D.resOpen = false; D.resQ = ''; D.started = false; D.finishing = true; clearInterval(S.timerID); clearInterval(D.sampT); go('result');
}
function podiumOf(res) { return (res || []).filter(function (r) { return !r.forfeit; }).slice(0, 4); }
function normQ(x) { return String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase().trim(); }
function resShow(i, isMe, q, nm) { return q ? nm.indexOf(q) >= 0 : (D.resOpen || i < 5 || isMe); }
function resRows(rest) {
  var q = normQ(D.resQ); if (rest.length > 200) rest = rest.slice(0, 200);
  return rest.map(function (r, i) {
    var nm = normQ(r.name), me = r.pid === D.me, tot = r.total || 0, pct = r.idx ? Math.min(100, Math.round(r.score / r.idx * 100)) : 0;
    var stt = r.forfeit ? '<span class="qd-chip r">Bỏ cuộc</span>' : r.finished ? '<span class="qd-chip g">Hoàn thành</span>' : '<span class="qd-chip y">Chưa xong</span>';
    return '<div class="qd-rr' + (me ? ' me' : '') + (resShow(i, me, q, nm) ? '' : ' hid') + '" data-n="' + E(nm) + '" data-i="' + i + '"><span class="rk">' + r.rank + '</span><span class="nm" title="' + E(r.name) + '">' + E(dispName(r.name)) + (me ? ' (Bạn)' : '') + '</span>' +
      '<span class="c">' + r.score + '</span><span class="c">' + r.score + (r.idx ? ' (' + pct + '%)' : '') + '</span><span class="c">' + (r.idx != null ? r.idx : 0) + '/' + tot + '</span><span class="c">' + (r.streak > 0 ? '🔥' + r.streak : '–') + '</span><span class="c">' + (r.elapsed != null && !r.forfeit ? fmtT(r.elapsed) : '–') + '</span><span class="c">' + stt + '</span></div>';
  }).join('');
}
function resFoundPaint() {
  var box = $('qd-rl-found'); if (!box) return;
  var f = (D.resFound || []).filter(function (r) { return !(D.res || []).some(function (x) { return x.pid === r.pid; }); });
  box.innerHTML = f.length ? '<div class="qd-ps" style="margin:10px 0 4px">🔎 Tìm thấy trong toàn phòng (ngoài Top hiển thị)</div><div class="qd-rt">' + resRows(f) + '</div>' : '';
  var emp = document.querySelector('#qd-rl .qd-rl-emp'); if (emp && f.length) emp.style.display = 'none';
}
function resFind() {
  clearTimeout(D.findT); D.resFound = null; resFoundPaint();
  var q = String(D.resQ || '').trim(), v = D.verdict || {};
  if (q.length < 2 || !D.room || !((v.n || 0) > (D.res || []).length)) return;
  var mine = q; D.findT = setTimeout(async function () {
    var j = await net('GET', { room: D.room.id, pid: D.me || '', find: mine });
    if (j._code === 200 && String(D.resQ || '').trim() === mine) { D.resFound = j.found || []; resFoundPaint(); }
  }, 350);
}
function resApply() {
  var box = $('qd-rl'); if (!box) return; var q = normQ(D.resQ), n = 0, tot = 0;
  [].forEach.call(box.querySelectorAll('.qd-rr[data-i]'), function (r) {
    var sh = resShow(+r.getAttribute('data-i'), r.classList.contains('me'), q, r.getAttribute('data-n')); r.classList.toggle('hid', !sh); tot++; if (sh) n++;
  });
  var emp = box.querySelector('.qd-rl-emp'); if (emp) emp.style.display = n ? 'none' : 'block';
  var bt = box.querySelector('.qd-rl-tg'); if (bt) bt.textContent = D.resOpen ? '▴ Thu gọn' : '▾ Xem tất cả (' + tot + ')';
  var sc = box.querySelector('.qd-hs'); if (sc) sc.classList.toggle('open', !!D.resOpen || !!q);
}
function vResult() {
  var res = D.res || [], v = D.verdict || {}, top = podiumOf(res);
  var ord = top.length >= 4 ? [top[1], top[0], top[2], top[3]] : top.length === 3 ? [top[1], top[0], top[2]] : top.length === 2 ? [top[1], top[0]] : top;
  var inPod = {}; top.forEach(function (r) { inPod[r.pid] = 1; });
  var rest = res.filter(function (r) { return !inPod[r.pid]; });
  var title = v.free ? '🏆 Đối thủ bỏ cuộc — bạn thắng!' : v.win ? '🏆 CHIẾN THẮNG!' : v.rank === 2 ? '🥈 Á quân xuất sắc!' : v.rank === 3 ? '🥉 Hạng ba!' : '💪 Hạng ' + v.rank + '/' + v.n;
  var vCls = v.win ? 'qd-verdict win' : v.rank <= 3 ? 'qd-verdict top3' : 'qd-verdict';
  var list = '';
  if (rest.length) {
    list = '<div class="qd-card qd-in" id="qd-rl"><div class="qd-rl-top"><span class="qd-lbl" style="margin:0">Bảng xếp hạng · ' + Math.max(rest.length, (v.n || 0) - top.length) + ' người' + ((v.n || 0) > res.length ? ' (hiển thị Top ' + res.length + ' + bạn)' : '') + '</span>' +
      (rest.length > 10 ? '<input class="inp qd-rl-q" type="search" placeholder="🔎 Tìm người chơi" value="' + E(D.resQ) + '" oninput="QMD.resSearch(this.value)" autocomplete="off">' : '') +
      (rest.length > 5 ? '<button type="button" class="qd-rl-tg" onclick="QMD.resToggle()">' + (D.resOpen ? '▴ Thu gọn' : '▾ Xem tất cả (' + rest.length + ')') + '</button>' : '') + '</div>' +
      '<div class="qd-hs qd-rs' + (D.resOpen || D.resQ ? ' open' : '') + '"><div class="qd-rt"><div class="qd-rr qd-hh"><span class="rk">Hạng</span><span class="nm">Người chơi</span><span class="c">Điểm</span><span class="c">Đúng</span><span class="c">Đã làm</span><span class="c">Chuỗi</span><span class="c">Thời gian</span><span class="c">Trạng thái</span></div>' + resRows(rest) + '</div></div><div id="qd-rl-found"></div>' +
      '<div class="qd-rl-emp qd-ps" style="display:none;text-align:center;padding:10px">Không tìm thấy người chơi.</div></div>';
  }
  return head('Kết quả trận đấu', MODES[D.room.mode].name + ' · phòng ' + E(D.room.id), 'QMD.go(\'hub\',this)') +
    '<div class="' + vCls + '">' + title + '</div>' +
    '<div class="qd-card qd-in qd-pod-card"><div class="qd-podium n' + ord.length + '">' + (ord.length ? ord.map(function (r) {
      var k = top.indexOf(r) + 1;
      return '<div class="qd-pod p' + k + (r.pid === D.me ? ' is-me' : '') + '" style="position:relative">' + (k === 1 ? '<span class="qd-crown">👑</span>' : '') + av(r.name, 'av') + '<div class="nm" title="' + E(r.name) + '">' + E(dispName(r.name)) + (r.pid === D.me ? ' (Bạn)' : '') + '</div><div class="sc">' + r.score + '/' + r.total + ' · ' + fmtT(r.elapsed) + '</div><div class="blk"><span>' + r.rank + '</span></div></div>';
    }).join('') : '<div class="qd-ps">Không có người về đích.</div>') + '</div></div>' + list +
    '<div class="qd-row2 qd-in"><button type="button" class="btn qd-cta" onclick="QMD.again(this)" style="margin:0">🔁 Đấu lại</button><button type="button" class="btn btn-ghost" onclick="QMD.go(\'hub\',this)" style="margin:0;padding:14px">🏠 Về sảnh</button></div>';
}

/* ================= API CHO TRANG CHÍNH ================= */
var QMD = window.QMD = {
  delAch: function (i, btn) {
    if (D.busy) return;
    var h = hist(), r = h[i]; if (!r) return; sfx('click');
    uiConfirm('Xóa thành tích này?\nHạng ' + r.rank + '/' + r.n + ' · ' + r.score + '/' + r.total + ' đúng', function () {
      runAct(btn, '⏳', async function () {
        var h2 = hist(); h2.splice(i, 1); saveHist(h2); patchHub();
        var j = await net('POST', { action: 'ach_del', room: r.room }, 6000);
        if (j && j._code && j._code !== 200) toast('Đã xóa trên máy này, nhưng chưa đồng bộ được với máy chủ.');
      });
    });
  },
  delAchAll: function (btn) {
    if (D.busy) return;
    var h = hist(); if (!h.length) return; sfx('click');
    uiConfirm('Xóa TẤT CẢ thành tích của bạn?\nKhông thể hoàn tác.', function () {
      runAct(btn, '⏳ Đang xóa…', async function () {
        saveHist([]); patchHub();
        var j = await net('POST', { action: 'ach_del' }, 6000);
        if (j && j._code && j._code !== 200) toast('Đã xóa trên máy này, nhưng chưa đồng bộ được với máy chủ.');
      });
    });
  },
  open: function (btn) {
    if (D.navBusy || S.screen === 'duel') return;
    D.navBusy = true;
    sfx('click');
    var b = (btn && btn.nodeType === 1) ? btn : document.querySelector('[data-tour="duel"]');
    if (b) { b.classList.add('is-busy'); b.setAttribute('aria-busy', 'true'); b.disabled = true; }
    setTimeout(function () { D.navBusy = false; if (b && b.isConnected) { b.classList.remove('is-busy'); b.removeAttribute('aria-busy'); b.disabled = false; } }, 360);
    if (D.room && D.view === 'wait') return setScreen('duel');
    D.view = 'hub'; D.mountedView = ''; D.room = null; setScreen('duel');
  },
  render: function () { D.navBusy = false; paint(true); startLoop(); },
  live: function () { return live(); },
  onEnd: onEnd,
  quit: quit,
  rematch: function () { D.room = null; go('setup'); },
  exit: function (btn) {
    if (D.navBusy || D.busy) return;
    D.navBusy = true; setTimeout(function () { D.navBusy = false; }, 340);
    if (btn) lockBtn(btn, '');
    sfx('click'); stopLoop(); D.mountedView = ''; setScreen('menu');
  },
  go: function (v, btn) {
    if (D.busy || D.navBusy) return;
    sfx('click');
    if (btn) lockBtn(btn, '');
    if (v === 'hub') { D.room = D.view === 'result' ? null : D.room; D.finishing = false; }
    go(v);
  },
  pick: function (m, btn) {
    if (D.busy || D.navBusy || !MODES[m]) return;
    sfx('click');
    if (btn) btn.classList.add('is-busy');
    D.mode = m; D.setup.cap = MODES[m].cap; if (m === 'custom') D.setup.cap = 4;
    go('setup');
  },
  set: function (k, v) {
    if (D.busy) return;
    syncInputs();
    D.setup[k] = (k === 'cap') ? Math.min(D.maxCap, Math.max(2, parseInt(v, 10) || D.setup.cap)) : v;
    if (k === 'fileId') D.setup.count = Math.min(D.setup.count, fileById(v).qs.length);
    paint(true);
  },
  setSame: function (v) { if (D.busy) return; syncInputs(); D.setup.same = v === '1'; paint(true); },
  tg: function (k) {
    if (D.busy) return;
    syncInputs(); D.setup[k] = !D.setup[k]; sfx('click');
    var o = D.setup[k], row = $('qd-sw-' + k);
    if (row) {
      row.setAttribute('aria-checked', o ? 'true' : 'false');
      var swEl = row.querySelector('.sw'); if (swEl) swEl.classList.toggle('on', o);
      return o;
    }
    paint(true); return o;
  },
  create: create,
  join: join,
  decline: decline,
  start: start,
  find: function (btn) {
    if (D.busy || D.navBusy) return;
    sfx('click'); if (btn) lockBtn(btn, '⏳ Đang mở…');
    D.rooms = []; go('find');
  },
  filt: function (m, btn) {
    if (D.busy || D.refBusy) return;
    sfx('click');
    D.filter = m; D.rooms = [];
    if (btn && btn.parentNode) {
      [].forEach.call(btn.parentNode.querySelectorAll('button'), function (x) { x.classList.toggle('on', x === btn); });
    }
    var wrap = $('qd-find-wrap');
    if (wrap) { wrap.innerHTML = '<div class="qd-empty"><span class="qd-bspin" style="margin-right:6px"></span>Đang lọc phòng…</div>'; D.subSig.find = 'loading'; }
    else paint(true);
    D.refBusy = true;
    loadList().finally(function () { D.refBusy = false; if (D.view === 'find') patchFind(); });
  },
  joinCode: function (btn) {
    if (D.busy) return;
    var i = $('qd-code'), c = i ? i.value.toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    if (c.length < 4) { if (i) i.focus(); return toast('Nhập mã phòng (6 ký tự).'); }
    join(c, btn || $('qd-code-btn'));
  },
  refresh: async function (btn) {
    if (D.refBusy || D.busy) return;
    D.refBusy = true; sfx('click');
    var b = btn || $('qd-hub-ref');
    lockBtn(b, '⏳ Đang tải…');
    try { await loadHub(); } finally { D.refBusy = false; unlockBtn(b); }
  },
  refreshList: async function (btn) {
    if (D.refBusy || D.busy) return;
    D.refBusy = true; sfx('click');
    var b = btn || $('qd-find-ref');
    lockBtn(b, '⏳ Đang tải…');
    try { await loadList(); } finally { D.refBusy = false; unlockBtn(b); }
  },
  copy: function (btn) {
    if (!D.room) return;
    var t = D.room.id, b = btn || $('qd-copy-btn');
    sfx('click');
    try { navigator.clipboard.writeText(t); toast('Đã chép mã phòng ' + t); } catch (e) { toast('Mã phòng: ' + t); }
    if (b && !b._copied) {
      b._copied = 1; var orig = b.innerHTML; b.innerHTML = '✓ Đã chép';
      setTimeout(function () { b._copied = 0; if (b.isConnected) b.innerHTML = orig; }, 1400);
    }
  },
  pickFile: async function (id, sel) {
    if (D.busy) return;
    D.busy = true;
    var sEl = sel || $('qd-wait-sel'), lbl = $('qd-file-lbl'), origLbl = lbl ? lbl.textContent : '';
    if (sEl) sEl.disabled = true;
    if (lbl) lbl.textContent = '⏳ Đang cập nhật bộ đề…';
    try {
      D.myFile = null; D.setup.fileId = id;
      await sendReady(false);
    } finally {
      D.busy = false;
      if (sEl && sEl.isConnected) sEl.disabled = false;
      if (lbl && lbl.isConnected) lbl.textContent = origLbl;
      if (D.view === 'wait') patchWait();
    }
  },
  resume: async function (btn) {
    if (!D.active) return;
    await join(D.active.id, btn);
  },
  dropActive: async function (btn) {
    if (!D.active) return;
    await runAct(btn, '⏳ Đang rời…', async function () {
      var a = D.active; D.active = null;
      if (a) await net('POST', { action: 'leave', room: a.id }, 6000);
      if (D.view === 'hub') patchHub();
    });
  },
  leave: async function (silent, btn) {
    if (D.busy) return;
    await runAct(btn, '⏳', async function () {
      var id = D.room && D.room.id; D.room = null; D.starting = false;
      if (!silent) sfx('click');
      if (id) await net('POST', { action: 'leave', room: id }, 4500);
      go('hub');
    });
  },
  again: function (btn) {
    if (D.busy || D.navBusy) return;
    sfx('click');
    if (btn) lockBtn(btn, '⏳ Chuẩn bị…');
    QMD.rematch();
  },
  hudMode: function (m) { if (!HUD_MODES[m]) return; sfx('click'); D.hudMode = m; hudUpdate(); },
  hudToggle: function () { QMD.hudMode(D.hudMode === 'me' ? 'top5' : 'me'); },
  resSearch: function (v) { D.resQ = v; resApply(); resFind(); },
  resToggle: function () { sfx('click'); D.resOpen = !D.resOpen; resApply(); }
};

/* ================= TAB OP: quản trị trận (🔴 Trực tiếp · 📋 Quản lý · 📜 Sự kiện · 📈 Thống kê) ================= */
var A = { el: null, pass: null, tab: 'live', t: 0, dt: 0, sig: '', on: false, busy: false, q: '', st: '', mode: '', del: '', off: 0, ev: { room: '', action: '', role: '', source: '', result: '', off: 0 } };
var QL = 25;
var STV = { waiting: 'Đang chờ', playing: 'Đang chơi', done: 'Hoàn thành', cancelled: 'Đã hủy', expired: 'Hết hạn', failed: 'Lỗi', deleted: 'Đã xóa' };
var STC = { waiting: 'g', playing: 'r', done: '', cancelled: 'r', expired: 'y', failed: 'r', deleted: '' };
var PSV = { playing: '🏃 đang chơi', finished: '🏁 xong', waiting: '⏳ chờ', ready: '✅ sẵn sàng', offline: '📴 mất kết nối', left: '🚪 đã rời' };
var EVA = ['room_create', 'room_start', 'room_complete', 'room_timeout', 'room_expired', 'room_stuck', 'player_join', 'player_leave', 'player_finish', 'player_progress', 'player_offline', 'player_reconnect', 'op_view', 'op_spectate', 'op_cancel', 'op_finish', 'op_delete', 'op_purge', 'op_sync', 'op_export', 'discord_message_created', 'discord_status_updated', 'discord_error', 'discord_rate_limited', 'discord_denied', 'broadcast', 'alert', 'auth_denied'];
function dtf(s) { return s ? new Date(s).toLocaleString('vi-VN') : '—'; }
function chip(v) { return '<span class="qd-chip ' + (STC[v] || '') + '">' + E(STV[v] || v) + '</span>'; }
async function aReq(method, qs, body, extra) {
  var ctl = new AbortController(), to = setTimeout(function () { ctl.abort(); }, 10000);
  var h = { 'x-log-pass': A.pass() }; for (var k in (extra || {})) h[k] = extra[k]; if (body) h['Content-Type'] = 'application/json';
  try {
    var r = await fetch(API + (qs ? '?' + qs : ''), { method: method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store', signal: ctl.signal });
    var j = {}; try { j = await r.json(); } catch (e) {}
    return { code: r.status, j: j, r: r };
  } catch (e) {
    return { code: 0, j: { message: e && e.name === 'AbortError' ? 'Quá thời gian phản hồi' : 'Mất kết nối' } };
  } finally { clearTimeout(to); }
}
var qsOf = function (o) { return Object.keys(o).filter(function (k) { return o[k] !== '' && o[k] != null; }).map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&'); };
function aBtn(a, id, label, extra) { return '<button type="button" class="btn btn-ghost btn-sm" data-a="' + a + '" data-id="' + E(id) + '" ' + (extra || '') + '>' + label + '</button>'; }
function aBtns(id, v, n, del) {
  var live0 = v === 'waiting' || v === 'playing', ended = !live0 && v !== 'deleted' && !del;
  return aBtn('detail', id, 'Chi tiết') + aBtn('hist', id, 'Lịch sử') + (live0 ? aBtn('join', id, '👁 Vào xem (OP)') : '') + (v === 'playing' ? aBtn('finish', id, 'Kết thúc trận') : '') +
    (live0 ? aBtn('cancel', id, 'Hủy trận', 'data-n="' + (n || 0) + '" style="color:var(--rose)"') : '') + (ended ? aBtn('del', id, 'Xóa trận', 'style="color:var(--rose)"') : '') +
    (del ? aBtn('purge', id, 'Xóa vĩnh viễn', 'style="color:var(--rose)"') : '') + aBtn('sync', id, 'Đồng bộ Discord');
}
function aShell() {
  var tool = A.el.querySelector('#qa-tool'), t = A.tab, sel = function (k, v, opts) { return '<select class="qd-inp" data-f="' + k + '">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === v ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>'; };
  if (t === 'manage') tool.innerHTML = '<div class="qa-bar"><input class="qd-inp" data-f="q" placeholder="🔍 Mã trận / chủ phòng / người chơi" value="' + E(A.q) + '" style="min-width:210px">' + sel('st', A.st, [['', 'Mọi trạng thái'], ['waiting', 'Đang chờ'], ['playing', 'Đang chơi'], ['done', 'Hoàn thành'], ['cancelled', 'Đã hủy'], ['expired', 'Hết hạn'], ['failed', 'Lỗi']]) + sel('mode', A.mode, [['', 'Mọi chế độ'], ['duel', 'Duel 1v1'], ['four', 'Đấu 4 người'], ['custom', 'Tùy chỉnh']]) + sel('del', A.del, [['', 'Ẩn trận đã xóa'], ['1', 'Gồm cả đã xóa'], ['only', 'Chỉ trận đã xóa']]) + '</div>';
  else if (t === 'events') tool.innerHTML = '<div class="qa-bar"><input class="qd-inp" data-f="e.room" placeholder="Mã trận" value="' + E(A.ev.room) + '" style="width:110px"><input class="qd-inp" data-f="e.actor" placeholder="Người thực hiện / OP" value="' + E(A.ev.actor || '') + '" style="width:150px">' +
    sel('e.action', A.ev.action, [['', 'Mọi sự kiện']].concat(EVA.map(function (x) { return [x, x]; }))) + sel('e.role', A.ev.role, [['', 'Mọi vai trò'], ['player', 'player'], ['op', 'op'], ['system', 'system'], ['bot', 'bot']]) + sel('e.source', A.ev.source, [['', 'Mọi nguồn'], ['web', 'web'], ['discord', 'discord'], ['api', 'api'], ['system', 'system']]) + sel('e.result', A.ev.result, [['', 'Mọi kết quả'], ['ok', 'ok'], ['denied', 'denied'], ['error', 'error'], ['noop', 'noop']]) +
    '<span class="sp"></span><button type="button" class="btn btn-ghost btn-sm" data-a="export" data-fmt="csv">⬇ CSV</button><button type="button" class="btn btn-ghost btn-sm" data-a="export" data-fmt="json">⬇ JSON</button></div>';
  else tool.innerHTML = '';
  A.sig = ''; aLoad();
}
function aPager(more, off) { return '<div class="qa-bar" style="justify-content:center"><button type="button" class="btn btn-ghost btn-sm" data-a="page" data-d="-1"' + (off <= 0 ? ' disabled' : '') + '>◀ Trước</button><span class="qd-sub">Trang ' + (Math.floor(off / QL) + 1) + '</span><button type="button" class="btn btn-ghost btn-sm" data-a="page" data-d="1"' + (more ? '' : ' disabled') + '>Sau ▶</button></div>'; }
async function aLoad() {
  clearTimeout(A.t); A.t = 0; if (!A.on || !A.el) return;
  var body = A.el.querySelector('#qa-body'), tab = A.tab, r;
  if (tab === 'live') r = await aReq('GET', 'action=live');
  else if (tab === 'manage') r = await aReq('GET', qsOf({ action: 'rooms', q: A.q, status: A.st, mode: A.mode, deleted: A.del, limit: QL, offset: A.off }));
  else if (tab === 'events') r = await aReq('GET', qsOf({ action: 'events', room: A.ev.room, actor: A.ev.actor, event: A.ev.action, role: A.ev.role, source: A.ev.source, result: A.ev.result, limit: QL, offset: A.ev.off }));
  else r = await aReq('GET', 'action=stats');
  if (A.tab !== tab || !A.on) return;
  if (r.code === 401) body.innerHTML = '<div class="qd-empty">Sai mật khẩu log.</div>';
  else if (r.code === 429) body.innerHTML = '<div class="qd-empty">Thử sai quá nhiều lần, đợi ~1 phút.</div>';
  else if (r.code !== 200) body.innerHTML = '<div class="qd-empty">' + (r.code ? 'Lỗi tải dữ liệu (' + r.code + ').' : 'Mất kết nối.') + '</div>';
  else if (!body.querySelector('.is-busy')) {
    var j = r.j, sig = JSON.stringify(j.rooms ? j.rooms.map(function (x) { return [x.id, x.status, x.view, x.counts, x.players && x.players.map(function (p) { return [p.idx, p.score, p.finished, p.online, p.left, p.ready]; })]; }) : (j.events ? j.events.map(function (x) { return x.id; }) : j)) + tab + A.off + A.ev.off;
    if (sig !== A.sig) { A.sig = sig; body.innerHTML = tab === 'live' ? aLive(j) : tab === 'manage' ? aManage(j) : tab === 'events' ? aEvents(j) : aStats(j); }
  }
  if (A.on && tab === 'live' && !document.hidden) A.t = setTimeout(aLoad, 2500);
}
function aBar(p) { var tot = p.total || 1; return '<div class="qd-bar"><b style="transform:scaleX(' + Math.min(1, p.idx / tot).toFixed(3) + ');transition:none' + (p.finished ? ';background:linear-gradient(90deg,#10b981,#34d399)' : '') + '"></b></div>'; }
function aLive(j) {
  if (!j.rooms.length) return '<div class="qd-empty">Hiện không có phòng nào đang chờ / đang đấu.</div>';
  return j.rooms.map(function (r) {
    var st = r.status === 'playing' ? (tm(r.started_at) > j.now ? '<span class="qd-chip y">⏳ đếm ngược</span>' : '<span class="qd-chip r"><span class="qa-pulse"></span>&nbsp;đang đấu ' + fmtT((j.now - tm(r.started_at)) / 1000) + '</span>') : '<span class="qd-chip g">chờ người</span>';
    var alive = r.players.filter(function (p) { return !p.left; });
    return '<div class="qa-room live"><div class="qa-rh"><b>' + E(r.id) + '</b>' + st + '<span class="qd-chip">' + MODES[r.mode].ic + ' ' + MODES[r.mode].name + '</span><span class="qd-chip">' + (r.same_file ? '📚 cùng file' : '🗂 khác file') + '</span><span class="qd-chip y">' + ((r.settings || {}).count || '?') + ' câu · ' + fmtSec((r.settings || {}).timePerQ || 20) + '</span>' + (r.public ? '' : '<span class="qd-chip">🔒 riêng</span>') + (r.stuck ? '<span class="qd-chip r">⚠️ nghi treo</span>' : '') + (r.discord ? '<span class="qd-chip">📡 Discord</span>' : '') + '<span class="qd-sub">' + alive.length + '/' + r.capacity + ' người</span></div>' +
      alive.map(function (p) { return '<div class="qa-pl' + (p.online || p.finished ? '' : ' off') + '"><span class="qa-dot' + (p.online ? '' : ' off') + '"></span><span class="nm" title="' + E(p.name) + '">' + (p.host ? '👑 ' : '') + E(p.name) + '</span>' + aBar(p) + '<span class="st">' + (r.status === 'waiting' ? (p.ready ? '✓ sẵn sàng' : 'chưa sẵn sàng') : (p.finished ? '🏁 ' : '') + p.idx + '/' + (p.total || '?') + ' · ✓' + p.score + (p.streak >= 3 ? ' 🔥' + p.streak : '')) + (r.same_file ? '' : ' · ' + E(p.file_name || '')) + '</span></div>'; }).join('') +
      '<div class="qa-act">' + aBtns(r.id, r.status, alive.length) + '</div></div>';
  }).join('');
}
function aManage(j) {
  if (!j.rooms.length) return '<div class="qd-empty">Không có trận nào khớp.</div>' + aPager(false, A.off);
  return j.rooms.map(function (r) {
    var c = r.counts || {}, md = MODES[r.mode] || { ic: '', name: r.mode };
    return '<div class="qa-room' + (r.deleted_at ? ' del' : '') + '"><div class="qa-rh"><b>' + E(r.id) + '</b>' + chip(r.view) + '<span class="qd-chip">' + md.ic + ' ' + E(md.name) + '</span>' + (r.stuck ? '<span class="qd-chip r">⚠️ nghi treo</span>' : '') + (r.discord ? '<span class="qd-chip">📡</span>' : '') + '<span class="qd-sub" style="margin-left:auto">👑 ' + E(r.host_name || '—') + '</span></div>' +
      '<div class="qa-grid"><span>👥 ' + (c.total || 0) + '/' + r.capacity + '</span><span>🏁 xong ' + (c.finished || 0) + '</span><span>🏃 chơi ' + (c.playing || 0) + '</span><span>⏳ chờ ' + (c.waiting || 0) + '</span><span>🚪 rời ' + (c.left || 0) + '</span><span>🏆 ' + E(r.winner || '—') + '</span><span>⏱ ' + fmtT(r.duration) + '</span><span>Bắt đầu: ' + dtf(r.started_at) + '</span><span>Kết thúc: ' + dtf(r.ended_at) + '</span></div>' +
      (r.cancel_reason ? '<div class="qd-sub">Hủy bởi ' + E(r.cancelled_by || '') + ': ' + E(r.cancel_reason) + '</div>' : '') + '<div class="qa-act">' + aBtns(r.id, r.view, c.total, !!r.deleted_at) + '</div></div>';
  }).join('') + aPager(j.more, A.off);
}
function aEvLine(e, withRoom) {
  var bad = e.result !== 'ok' ? ' <span class="qd-chip ' + (e.result === 'noop' ? 'y' : 'r') + '">' + E(e.result) + '</span>' : '';
  return '<div class="qa-ev"><span class="t">' + dtf(e.created_at) + '</span><b>' + E(e.action) + '</b>' + bad + '<span class="qd-chip">' + E(e.actor_role) + '·' + E(e.source) + '</span><span class="who">' + E(e.actor_name || e.actor_id || '') + '</span>' + (withRoom && e.room_id !== '—' ? '<span class="qd-chip">' + E(e.room_id) + '</span>' : '') + '<span class="d">' + E(e.description || '') + '</span></div>';
}
function aEvents(j) { return (j.events.length ? j.events.map(function (e) { return aEvLine(e, true); }).join('') : '<div class="qd-empty">Không có sự kiện nào.</div>') + aPager(j.more, A.ev.off); }
function aStats(s) {
  var k = function (l, v) { return '<div class="qa-stat"><b>' + E(v) + '</b><span>' + l + '</span></div>'; };
  return '<div class="qa-statg">' + k('Tổng trận (30 ngày)', s.total) + k('Hoàn thành', s.by.done) + k('Đã hủy', s.by.cancelled) + k('Hết hạn', s.by.expired) + k('Đang chờ', s.by.waiting) + k('Đang chơi', s.by.playing) + k('Tổng lượt chơi', s.plays) + k('Người chơi', s.active_players) + k('Tỷ lệ hoàn thành', s.completion_rate == null ? '—' : s.completion_rate + '%') + k('Thời gian TB', s.avg_duration == null ? '—' : fmtT(s.avg_duration)) + k('Trận đông nhất', s.busiest ? s.busiest.room + ' (' + s.busiest.players + ')' : '—') + '</div>' +
    '<div class="qa-room' + ((s.alerts || []).length ? ' live' : '') + '"><div class="qa-rh"><b>🚨 Cảnh báo hệ thống (24 giờ)</b></div>' + ((s.alerts || []).map(function (a) { return '<div class="qa-ev"><span class="t">' + dtf(a.at) + '</span><b>' + E(a.title || '') + '</b><span class="d">' + E(a.detail || '') + '</span></div>'; }).join('') || '<div class="qd-sub">🟢 Không có cảnh báo.</div>') + '</div>' +
    '<div class="qa-room"><div class="qa-rh"><b>Chơi nhiều nhất</b></div>' + (s.top_players.map(function (p, i) { return '<div class="qa-ev"><b>' + (i + 1) + '.</b><span class="who">' + E(p.name) + '</span><span class="d">' + p.rooms + ' trận</span></div>'; }).join('') || '—') + '</div>' +
    '<div class="qa-room"><div class="qa-rh"><b>Theo ngày</b></div>' + (s.per_day.map(function (d) { return '<div class="qa-ev"><span class="t">' + E(d.day) + '</span><span class="d">' + d.rooms + ' trận</span></div>'; }).join('') || '—') + '</div>';
}
function aModal(html) {
  aClose(); var m = document.createElement('div'); m.className = 'qa-modal'; m.innerHTML = '<div class="qa-card">' + html + '</div>';
  m.addEventListener('click', function (e) { if (e.target === m) aClose(); else aClick(e); }); m.addEventListener('input', aInput);
  document.body.appendChild(m); A.modal = m; return m;
}
function aClose() { if (A.modal && A.modal.parentNode) A.modal.parentNode.removeChild(A.modal); A.modal = null; }
async function aDetail(id) {
  var m = aModal('<div class="qd-empty"><span class="qd-bspin" style="margin-right:6px"></span>Đang tải…</div>'), r = await aReq('GET', 'action=detail&id=' + encodeURIComponent(id));
  if (A.modal !== m) return; if (r.code !== 200) { m.firstChild.innerHTML = '<div class="qd-empty">' + E(r.j.message || 'Không tải được (' + r.code + ')') + '</div><div class="qa-act"><button type="button" class="btn btn-ghost btn-sm" data-a="close">Đóng</button></div>'; return; }
  var d = r.j, x = d.room, c = x.counts || {};
  var pl = d.players.map(function (p) { return '<tr><td>' + (p.rank || '—') + '</td><td>' + (p.host ? '👑 ' : '') + E(p.name) + '</td><td><code>' + E(p.vid_short) + '</code></td><td>' + (PSV[p.state] || p.state) + '</td><td>' + p.score + '</td><td>' + p.idx + '/' + (p.total || '?') + ' (' + p.progress + '%)</td><td>' + p.streak + '</td><td>' + (p.elapsed == null ? '—' : fmtT(p.elapsed)) + '</td><td>' + dtf(p.joined_at) + '</td><td style="white-space:nowrap"><button type="button" class="btn btn-ghost btn-sm" data-a="ach-one" data-id="' + E(d.room.id) + '" data-n="' + E(p.name) + '" title="Xóa thành tích của người này ở trận này">🗑 trận</button> <button type="button" class="btn btn-ghost btn-sm" data-a="ach-all" data-id="' + E(d.room.id) + '" data-n="' + E(p.name) + '" title="Xóa TOÀN BỘ thành tích của người này">🗑 tất cả</button></td></tr>'; }).join('');
  m.firstChild.innerHTML = '<div class="qa-rh"><b>Trận ' + E(x.id) + '</b>' + chip(x.view) + '<span class="qd-sub" style="margin-left:auto"><button type="button" class="btn btn-ghost btn-sm" data-a="close">✕ Đóng</button></span></div>' +
    '<div class="qa-grid"><span>👑 ' + E(x.host_name || '—') + '</span><span>' + E((MODES[x.mode] || {}).name || x.mode) + '</span><span>👥 ' + (c.total || 0) + '/' + x.capacity + '</span><span>🏁 xong ' + (c.finished || 0) + ' · 🏃 ' + (c.playing || 0) + ' · ⏳ ' + (c.waiting || 0) + ' · 🚪 ' + (c.left || 0) + '</span><span>Tạo: ' + dtf(x.created_at) + '</span><span>Bắt đầu: ' + dtf(x.started_at) + '</span><span>Kết thúc: ' + dtf(x.ended_at) + '</span><span>⏱ ' + fmtT(x.duration) + '</span><span>🏆 ' + E(x.winner || '—') + '</span><span>' + ((x.settings || {}).count || '?') + ' câu · ' + fmtSec((x.settings || {}).timePerQ || 20) + '</span></div>' +
    (x.cancel_reason ? '<div class="qd-sub">Hủy bởi ' + E(x.cancelled_by || '') + ': ' + E(x.cancel_reason) + '</div>' : '') + (x.delete_reason ? '<div class="qd-sub">Xóa bởi ' + E(x.deleted_by || '') + ': ' + E(x.delete_reason) + '</div>' : '') +
    '<div class="qa-act">' + aBtns(x.id, x.view, c.total, !!x.deleted_at) + '</div>' +
    '<div class="qa-tw"><table class="qa-tbl"><tr><th>#</th><th>Tên</th><th>ID</th><th>Trạng thái</th><th>Điểm</th><th>Tiến độ</th><th>Chuỗi</th><th>Thời gian</th><th>Vào lúc</th><th>Thành tích</th></tr>' + (pl || '<tr><td colspan="10">Chưa có người chơi</td></tr>') + '</table></div>' +
    (d.spectators.length ? '<div class="qa-rh" style="margin-top:8px">' + d.spectators.map(function (s) { return '<span class="qd-chip y">OP/SPECTATOR · ' + E(s.name || '') + ' (' + E(s.source) + ')</span>'; }).join('') + '</div>' : '') +
    '<div class="qa-bar" style="margin-top:10px"><b>📜 Lịch sử sự kiện</b><span class="sp"></span><input class="qd-inp" data-d="actor" placeholder="Lọc người thực hiện" style="width:140px"><select class="qd-inp" data-d="action"><option value="">Mọi sự kiện</option>' + EVA.map(function (a) { return '<option>' + a + '</option>'; }).join('') + '</select></div><div id="qa-dev"></div>';
  A.dv = { id: x.id, off: 0, actor: '', action: '' }; aDevLoad(true);
}
async function aDevLoad(reset) {
  var box = A.modal && A.modal.querySelector('#qa-dev'); if (!box || !A.dv) return; if (reset) { A.dv.off = 0; box.innerHTML = ''; }
  var r = await aReq('GET', qsOf({ action: 'events', room: A.dv.id, actor: A.dv.actor, event: A.dv.action, limit: 30, offset: A.dv.off })); if (!A.modal || !A.modal.contains(box)) return;
  var old = box.querySelector('[data-a="more"]'); if (old) old.parentNode.removeChild(old);
  if (r.code !== 200) { box.insertAdjacentHTML('beforeend', '<div class="qd-empty">Lỗi tải sự kiện (' + r.code + ')</div>'); return; }
  box.insertAdjacentHTML('beforeend', (r.j.events.length || A.dv.off ? r.j.events.map(function (e) { return aEvLine(e, false); }).join('') : '<div class="qd-empty">Chưa có sự kiện.</div>') + (r.j.more ? '<div class="qa-bar" style="justify-content:center"><button type="button" class="btn btn-ghost btn-sm" data-a="more">Tải thêm</button></div>' : ''));
  A.dv.off += r.j.events.length;
}
function aCancelBox(id, n) {
  aModal('<h3 style="margin:0 0 8px">Hủy trận <code>' + E(id) + '</code></h3><div class="qd-sub">Đang có <b>' + (+n || 0) + '</b> người tham gia. Người chơi sẽ bị chặn gửi tiến độ, không có người thắng, Discord cập nhật “ĐÃ HỦY”.</div><textarea class="qd-inp" data-d="reason" rows="3" maxlength="200" placeholder="Lý do hủy (khuyến nghị)" style="width:100%;margin:10px 0"></textarea><div class="qa-act"><button type="button" class="btn btn-ghost btn-sm" data-a="close">Đóng</button><button type="button" class="btn btn-sm" data-a="cancel-go" data-id="' + E(id) + '" style="background:var(--rose);color:#fff">Xác nhận hủy</button></div>');
}
function aDeleteBox(id) {
  aModal('<h3 style="margin:0 0 8px">Xóa trận <code>' + E(id) + '</code></h3><div class="qd-sub">Xóa MỀM: trận biến khỏi danh sách người chơi nhưng dữ liệu và Event Log vẫn được giữ. Gõ lại đúng mã trận để xác nhận.</div><input class="qd-inp" data-d="confirm" placeholder="Nhập ' + E(id) + '" style="width:100%;margin:10px 0 6px"><textarea class="qd-inp" data-d="reason" rows="2" maxlength="200" placeholder="Lý do xóa" style="width:100%;margin-bottom:10px"></textarea><div class="qa-act"><button type="button" class="btn btn-ghost btn-sm" data-a="close">Đóng</button><button type="button" class="btn btn-sm" data-a="del-go" data-id="' + E(id) + '" disabled style="background:var(--rose);color:#fff">Xóa trận</button></div>');
}
function aInput(e) {
  var t = e.target, f = t.dataset && t.dataset.f, d = t.dataset && t.dataset.d;
  if (d && A.modal) {
    if (d === 'confirm') { var goBtn = A.modal.querySelector('[data-a="del-go"]'); if (goBtn) goBtn.disabled = t.value.trim().toUpperCase() !== goBtn.dataset.id; }
    else if ((d === 'actor' || d === 'action') && A.dv) { clearTimeout(A.dt); A.dt = setTimeout(function () { A.dv[d] = t.value.trim(); aDevLoad(true); }, d === 'actor' ? 400 : 0); }
    return;
  }
  if (!f) return;
  var apply = function () {
    if (f === 'q') A.q = t.value.trim(); else if (f === 'st') A.st = t.value; else if (f === 'mode') A.mode = t.value; else if (f === 'del') A.del = t.value; else if (f.indexOf('e.') === 0) A.ev[f.slice(2)] = t.value.trim();
    A.off = 0; A.ev.off = 0; A.sig = ''; aLoad();
  };
  clearTimeout(A.dt); if (f === 'q' || f === 'e.room' || f === 'e.actor') A.dt = setTimeout(apply, 400); else apply();
}
async function aAct(label, p) { var r = await p; if (r.code === 200 || r.code === 204) toast('✔ ' + label + (r.j && r.j.already ? ' (đã thực hiện trước đó)' : '')); else toast('⛔ ' + (r.j.message || r.j.error || 'Lỗi ' + r.code)); A.sig = ''; return r; }
async function aRunBtn(b, label, fn) {
  if (A.busy) return;
  A.busy = true; lockBtn(b, label);
  try { await fn(); } finally { A.busy = false; unlockBtn(b); }
}
async function aClick(e) {
  var b = e.target.closest('button'); if (!b || b.disabled || A.busy) return;
  var a = b.dataset.a, id = b.dataset.id || '';
  if (b.dataset.t) { A.tab = b.dataset.t; [].forEach.call(A.el.querySelectorAll('[data-t]'), function (x) { x.classList.toggle('on', x === b); }); A.off = 0; A.ev.off = 0; clearTimeout(A.t); return aShell(); }
  if (!a) return;
  if (a === 'reload') return aRunBtn(b, '⏳ Đang tải…', function () { A.sig = ''; return aLoad(); });
  if (a === 'close') return aClose();
  if (a === 'detail') return aDetail(id);
  if (a === 'hist') { A.tab = 'events'; A.ev = { room: id, action: '', role: '', source: '', result: '', actor: '', off: 0 }; aClose(); [].forEach.call(A.el.querySelectorAll('[data-t]'), function (x) { x.classList.toggle('on', x.dataset.t === 'events'); }); return aShell(); }
  if (a === 'more') return aRunBtn(b, '⏳ Đang tải…', function () { return aDevLoad(false); });
  if (a === 'page') return aRunBtn(b, '⏳', function () { var dd = +b.dataset.d; if (A.tab === 'events') A.ev.off = Math.max(0, A.ev.off + dd * QL); else A.off = Math.max(0, A.off + dd * QL); A.sig = ''; return aLoad(); });
  if (a === 'join') return aRunBtn(b, '⏳ Đang vào…', async function () { var r0 = await aReq('POST', '', { action: 'op_join', room: id }); if (r0.code === 200) { toast('👁 Đã vào xem với tư cách OP/SPECTATOR (không chiếm slot)'); return aDetail(id); } toast('⛔ ' + (r0.j.message || 'Không vào được')); });
  if (a === 'sync') return aRunBtn(b, '⏳ Đồng bộ…', async function () { await aAct('Đã đồng bộ Discord', aReq('POST', '', { action: 'op_sync', room: id })); return aLoad(); });
  if (a === 'finish') { if (!confirm('Kết thúc trận ' + id + '? Kết quả được chốt ở server (khác với Hủy).')) return; return aRunBtn(b, '⏳ Đang chốt…', async function () { await aAct('Đã kết thúc trận', aReq('POST', '', { action: 'op_finish', room: id })); aClose(); return aLoad(); }); }
  if (a === 'cancel') return aCancelBox(id, b.dataset.n);
  if (a === 'cancel-go') {
    if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Bấm lần nữa để HỦY HẲN'; setTimeout(function () { if (b.isConnected && !b.classList.contains('is-busy')) { delete b.dataset.armed; b.textContent = 'Xác nhận hủy'; } }, 4000); return; }
    var rs = A.modal.querySelector('[data-d="reason"]').value;
    return aRunBtn(b, '⏳ Đang hủy…', async function () { await aAct('Đã hủy trận', aReq('POST', '', { action: 'op_cancel', room: id, reason: rs })); aClose(); return aLoad(); });
  }
  if (a === 'ach-one' || a === 'ach-all') {
    var nmx = b.dataset.n || '', all = a === 'ach-all';
    if (!confirm(all ? 'Xóa TOÀN BỘ thành tích của "' + nmx + '" ở mọi trận?' : 'Xóa thành tích của "' + nmx + '" ở trận ' + id + '?')) return;
    return aRunBtn(b, '⏳ Đang xóa…', async function () {
      var rr = await aAct('Đã xóa thành tích của ' + nmx, aReq('POST', '', all ? { action: 'op_ach_delete', name: nmx } : { action: 'op_ach_delete', room: id, name: nmx }));
      if (rr.code === 200) toast('🗑 Đã ẩn ' + (rr.j.count || 0) + ' thành tích của ' + nmx);
    });
  }
  if (a === 'del') return aDeleteBox(id);
  if (a === 'del-go') { var rs2 = A.modal.querySelector('[data-d="reason"]').value; return aRunBtn(b, '⏳ Đang xóa…', async function () { await aAct('Đã xóa (mềm) trận — log vẫn được giữ', aReq('DELETE', 'id=' + encodeURIComponent(id) + '&reason=' + encodeURIComponent(rs2 || 'xóa từ trang Log'))); aClose(); return aLoad(); }); }
  if (a === 'purge') { var sp = prompt('XÓA VĨNH VIỄN dữ liệu trận ' + id + ' (Event Log vẫn được giữ).\nNhập mật khẩu quyền cao:'); if (!sp) return; return aRunBtn(b, '⏳ Đang xóa…', async function () { await aAct('Đã xóa vĩnh viễn', aReq('DELETE', 'id=' + encodeURIComponent(id) + '&permanent=1', null, { 'x-super-pass': sp })); aClose(); return aLoad(); }); }
  if (a === 'export') {
    return aRunBtn(b, '⏳ Xuất…', async function () {
      var r2 = await aReq('GET', qsOf({ action: 'export', room: A.ev.room, actor: A.ev.actor, event: A.ev.action, role: A.ev.role, source: A.ev.source, format: b.dataset.fmt }));
      if (r2.code !== 200) return toast('⛔ Không xuất được (' + r2.code + ')');
      var blob = b.dataset.fmt === 'csv' ? await r2.r.blob() : new Blob([JSON.stringify(r2.j, null, 1)], { type: 'application/json' }), u = URL.createObjectURL(blob), an = document.createElement('a');
      an.href = u; an.download = 'duel-events.' + b.dataset.fmt; document.body.appendChild(an); an.click(); setTimeout(function () { URL.revokeObjectURL(u); an.remove(); }, 500);
    });
  }
}
QMD.mountAdmin = function (el, getPass) {
  A.el = el; A.pass = getPass;
  el.innerHTML = '<div class="qa-bar"><div class="qd-seg" style="min-width:320px">' + [['live', '🔴 Trực tiếp'], ['manage', '📋 Quản lý'], ['events', '📜 Sự kiện'], ['stats', '📈 Thống kê']].map(function (t, i) { return '<button type="button" class="' + (i ? '' : 'on') + '" data-t="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div><span class="sp"></span><button type="button" class="btn btn-ghost btn-sm" data-a="reload">🔄 Làm mới</button></div><div id="qa-tool"></div><div id="qa-body"></div>';
  el.addEventListener('click', aClick); el.addEventListener('input', aInput); el.addEventListener('change', aInput);
};
QMD.adminOpen = function () { A.on = true; aShell(); };
QMD.adminClose = function () { A.on = false; clearTimeout(A.t); clearTimeout(A.dt); aClose(); };
})();
