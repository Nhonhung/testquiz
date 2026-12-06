// tests/v5.test.js — Kiểm thử toàn diện v5: Bền ID khi đổi mạng · Chống auto-ban oan · Liên kết tối đa 3 thiết bị bằng mã 6 số · Chống brute-force · OP Web/Discord (/thietbi) · Đồng bộ 2 web · Nhạc OP (/nhac)
'use strict';
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(process.argv[2] || '.');
process.env.NAME_BYPASS_IPS = '';
process.env.SUPABASE_URL = 'http://sb.test';
process.env.SUPABASE_SERVICE_KEY = 'k';
process.env.DISCORD_ADMIN_WEBHOOK = '';
process.env.DISCORD_LOG_WEBHOOK = '';
process.env.DEVICE_SECRET = 'v5-super-secret-key-2026';
process.env.LOG_PASS = 'op-secret-pw';
process.env.DISCORD_ADMIN_IDS = 'admin1';
process.env.DISCORD_APP_ID = 'app';

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
process.env.DISCORD_PUBLIC_KEY = publicKey.export({ format: 'der', type: 'spki' }).slice(-32).toString('hex');

const T = {};
const tbl = n => (T[n] = T[n] || []);
let autoId = 1;

const cond = (row, col, e) => {
  const v = row[col];
  const i = e.indexOf('.'), op = e.slice(0, i), val = e.slice(i + 1);
  if (op === 'eq') return String(v) === val;
  if (op === 'neq') return String(v) !== val;
  if (op === 'ilike') return new RegExp('^' + val.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i').test(String(v == null ? '' : v));
  if (op === 'is') return val === 'null' ? v == null : v != null;
  if (op === 'gt') return v != null && new Date(v) > new Date(val);
  if (op === 'in') return val.replace(/^\(|\)$/g, '').split(',').map(decodeURIComponent).indexOf(String(v)) >= 0;
  return false;
};
const orMatch = (row, s) => s.replace(/^\(|\)$/g, '').split(',').some(p => { const j = p.indexOf('.'); return cond(row, p.slice(0, j), p.slice(j + 1)); });

global.fetch = async (url, o = {}) => {
  const u = new URL(url);
  if (u.hostname !== 'sb.test') {
    return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
  }
  const table = u.pathname.split('/').pop();
  const rows = tbl(table);
  const q = u.searchParams;
  const filt = r => {
    for (const [k, v] of q) {
      if (['select', 'limit', 'order', 'on_conflict', 'offset'].includes(k)) continue;
      if (k === 'or') { if (!orMatch(r, v)) return false; }
      else if (!cond(r, k, v)) return false;
    }
    return true;
  };
  const m = (o.method || 'GET').toUpperCase();
  const res = (s, b) => ({ ok: s < 300, status: s, json: async () => b, text: async () => JSON.stringify(b), headers: { get: () => '0/0' } });
  if (m === 'HEAD') { const n = rows.filter(filt).length; const rr = res(200, []); rr.headers = { get: () => '0-0/' + n }; return rr; }
  if (m === 'GET') {
    let r = rows.filter(filt);
    const ord = q.get('order') || '';
    if (ord === 'id.desc') r = r.slice().sort((a, b) => (b.id || 0) - (a.id || 0));
    const lim = +q.get('limit');
    if (lim) r = r.slice(0, lim);
    return res(200, JSON.parse(JSON.stringify(r)));
  }
  if (m === 'POST') {
    const b = JSON.parse(o.body);
    if (b.id == null && (table === 'music_push' || table === 'announcements' || table === 'access_logs')) b.id = autoId++;
    if (!b.created_at) b.created_at = new Date().toISOString();
    const keys = (q.get('on_conflict') || '').split(',').filter(Boolean);
    let saved = b;
    if (keys.length) {
      const ex = rows.find(r => keys.every(k => r[k] === b[k]));
      if (ex) { Object.assign(ex, b); saved = ex; } else rows.push(b);
    } else rows.push(b);
    return res(201, [saved]);
  }
  if (m === 'DELETE') { T[table] = rows.filter(r => !filt(r)); return res(204, []); }
  if (m === 'PATCH') { rows.filter(filt).forEach(r => Object.assign(r, JSON.parse(o.body))); return res(204, []); }
  return res(405, {});
};

const G = require(path.join(ROOT, 'api/_lib/guard'));
const PFX = G.CONFIG.cmd || '';

class SimBrowser {
  constructor(fp, hwfp) {
    this.fp = fp;
    this.hwfp = hwfp || fp;
    this.jar = '';
    this.vid = '';
  }
  _vid() {
    if (!this.vid) this.vid = ('c' + crypto.randomBytes(12).toString('hex')).slice(0, 22);
    return this.vid;
  }
  async call(file, method, ip, { body, query, headers } = {}) {
    const h = require(path.join(ROOT, 'api', file));
    const req = {
      method,
      headers: Object.assign({ 'x-forwarded-for': ip, 'x-forwarded-proto': 'https', cookie: this.jar }, headers || {}),
      body: body ? JSON.stringify(body) : undefined,
      query: query || {},
      socket: {}
    };
    let out;
    const res = {
      _h: {},
      setHeader(k, v) { this._h[k] = v; },
      status(c) { this.code = c; return this; },
      json(b) { out = { code: this.code || 200, body: b }; return this; },
      end() { out = out || { code: this.code || 200 }; return this; },
      send(b) { out = { code: this.code || 200, body: b }; return this; }
    };
    await h(req, res);
    await new Promise(r => setTimeout(r, 5));
    const sc = res._h['Set-Cookie'];
    if (sc) {
      this.jar = String(sc).split(';')[0];
      const vTok = this.jar.split('=')[1];
      if (vTok) this.vid = vTok;
    }
    return out || { code: res.code };
  }
  status(ip) { return this.call('status.js', 'GET', ip, { query: { vid: this._vid(), fp: this.fp, hwfp: this.hwfp } }); }
  check(ip, name, linkCode) {
    return this.call('status.js', 'POST', ip, { body: { action: 'checkname', vid: this._vid(), fp: this.fp, hwfp: this.hwfp, name, link_code: linkCode } });
  }
  sync(ip, syncToken) {
    return this.call('status.js', 'POST', ip, { body: { action: 'sync', vid: this._vid(), fp: this.fp, hwfp: this.hwfp, sync_token: syncToken } });
  }
}

async function botRaw(payload) {
  const raw = JSON.stringify(payload);
  const ts = String(Date.now());
  const sig = crypto.sign(null, Buffer.from(ts + raw), privateKey).toString('hex');
  let out;
  const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { out = b; return this; }, send(b) { out = b; return this; }, end() { return this; } };
  await require(path.join(ROOT, 'api/discord.js'))({ method: 'POST', headers: { 'x-signature-ed25519': sig, 'x-signature-timestamp': ts }, body: raw }, res);
  return out;
}

async function botSub(cmdBase, subName, opts, uid) {
  return botRaw({
    type: 2,
    member: { user: { id: uid || 'admin1', username: 'adm' } },
    token: 'tok',
    application_id: 'app',
    data: {
      name: PFX + cmdBase,
      options: [{
        type: 1,
        name: subName,
        options: Object.entries(opts || {}).map(([k, v]) => ({ name: k, type: typeof v === 'boolean' ? 5 : 3, value: v }))
      }]
    }
  });
}

const reset = () => Object.keys(T).forEach(k => delete T[k]);
const out = [];
const t = (name, ok, info) => out.push((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' <- ' + info));

(async () => {
  const FP1 = '1'.repeat(32), FP2 = '2'.repeat(32), FP3 = '3'.repeat(32), FP4 = '4'.repeat(32), FP5 = '5'.repeat(32);

  // V5-1: Đổi mạng (Wi-Fi <-> 4G) & mất localStorage nhưng còn vid -> tự khôi phục tên, không hỏi lại, không ban
  reset();
  {
    const b1 = new SimBrowser(FP1);
    await b1.status('14.161.1.1');
    const c1 = await b1.check('14.161.1.1', 'Vũ Thành Vinh 11A1');
    t('V5-1a Liên kết lần đầu (máy 1/3) trả first_link=true + mã xác nhận 6 số + sync_token',
      c1.body.ok === true && c1.body.first_link === true && /^\d{6}$/.test(c1.body.link_code) && /^v5\./.test(c1.body.sync_token),
      JSON.stringify(c1.body));

    // Đổi mạng hoàn toàn sang IP 4G mới
    const stAfterNetChange = await b1.status('171.244.99.88');
    t('V5-1b Đổi mạng sang IP mới: mã thiết bị giữ nguyên, linked=true, tự trả owner_name từ server (kể cả khi mất localStorage)',
      stAfterNetChange.body.linked === true && stAfterNetChange.body.owner_name === 'Vũ Thành Vinh 11A1' && stAfterNetChange.body.vid === c1.body.vid,
      JSON.stringify(stAfterNetChange.body));

    // V5-2: Quên gõ lớp 11A1 với tên thật trong lớp -> nhắc noclass, KHÔNG auto-ban!
    const bForget = new SimBrowser(FP2);
    await bForget.status('27.72.1.2');
    const cf = await bForget.check('27.72.1.2', 'Doãn Hoài Quốc');
    t('V5-2 Quên nhập 11A1 cho tên học sinh thật -> nhắc thêm 11A1 (noclass), KHÔNG auto-ban oan',
      cf.body.ok === false && cf.body.code === 'noclass' && tbl('blocked_devices').length === 0,
      JSON.stringify(cf.body));

    // V5-3: Liên kết thiết bị 2/3 và 3/3 bằng Mã xác nhận 6 số; chặn máy thứ 4
    const code6 = c1.body.link_code;
    const b2 = new SimBrowser(FP2);
    await b2.status('113.161.2.2');
    const noCode = await b2.check('113.161.2.2', 'Vinh 11A1');
    t('V5-3a Máy thứ 2 nhập tên chưa kèm mã -> taken + need_link_code=true (1/3), KHÔNG ban',
      noCode.body.ok === false && noCode.body.code === 'taken' && noCode.body.need_link_code === true && noCode.body.device_count === 1 && tbl('blocked_devices').length === 0,
      JSON.stringify(noCode.body));

    const wrongCode = await b2.check('113.161.2.2', 'Vinh 11A1', '000000');
    t('V5-3b Nhập sai mã xác nhận 6 số -> bad_code, chưa cho liên kết',
      wrongCode.body.ok === false && wrongCode.body.code === 'bad_code',
      JSON.stringify(wrongCode.body));

    const ok2 = await b2.check('113.161.2.2', 'Vinh 11A1', code6);
    t('V5-3c Nhập đúng mã xác nhận 6 số -> liên kết thành công máy 2/3 (kể cả sau khi vừa bị taken ở trên!)',
      ok2.body.ok === true && ok2.body.linked === true && ok2.body.device_count === 2 && !ok2.body.first_link,
      JSON.stringify(ok2.body));

    const b3 = new SimBrowser(FP3);
    await b3.status('113.161.3.3');
    const ok3 = await b3.check('113.161.3.3', 'Vũ Thành Vinh 11A1', code6.slice(0, 3) + '-' + code6.slice(3));
    t('V5-3d Liên kết máy 3/3 (chấp nhận cả định dạng XXX-XXX) thành công',
      ok3.body.ok === true && ok3.body.device_count === 3,
      JSON.stringify(ok3.body));

    const b4 = new SimBrowser(FP4);
    await b4.status('113.161.4.4');
    const deny4 = await b4.check('113.161.4.4', 'Vũ Thành Vinh 11A1', code6);
    t('V5-3e Máy thứ 4 bị từ chối (max_devices = 3/3) dù có đúng mã xác nhận -> bắt buộc qua Admin OP',
      deny4.body.ok === false && deny4.body.code === 'max_devices' && deny4.body.op_required === true,
      JSON.stringify(deny4.body));

    // V5-3f: Đã liên kết trên máy b2 thì không thể tự ý đổi sang tên bạn khác khi chưa có lệnh OP
    const trySwitch = await b2.check('113.161.2.2', 'Doãn Hoài Quốc 11A1');
    t('V5-3f Máy đã liên kết không tự ý đổi sang tên học sinh khác được (already_linked)',
      trySwitch.body.ok === false && trySwitch.body.code === 'already_linked',
      JSON.stringify(trySwitch.body));

    // V5-3g: 3 máy của Vinh chỉ chiếm ĐÚNG 1 suất học sinh trong lớp (bạn khác vào bình thường)
    const bQuoc = new SimBrowser(FP5);
    await bQuoc.status('1.2.3.4');
    const okQuoc = await bQuoc.check('1.2.3.4', 'Doãn Hoài Quốc 11A1');
    t('V5-3g 3 thiết bị của Vinh chỉ tính 1 chỗ trong lớp -> bạn khác vẫn đăng ký bình thường',
      okQuoc.body.ok === true && okQuoc.body.device_count === 1,
      JSON.stringify(okQuoc.body));

    // V5-4: Quản trị OP qua Discord (/thietbi | /qthietbi) + bảo mật quyền
    const nonAdm = await botSub('thietbi', 'xem', { ten: 'Vinh' }, 'hacker999');
    t('V5-4a Người thường không dùng được /thietbi (chặn quyền OP)',
      JSON.stringify(nonAdm).includes('Không có quyền'),
      JSON.stringify(nonAdm));

    const admXem = await botSub('thietbi', 'xem', { ten: 'Vinh' });
    t('V5-4b OP xem thiết bị: trả ephemeral (flags=64, không lộ mã ra kênh công khai) + thấy 3/3 máy',
      admXem.data && admXem.data.flags === 64 && JSON.stringify(admXem).includes('3/3 máy'),
      JSON.stringify(admXem).slice(0, 300));

    // OP đổi thiết bị (gỡ máy 3, thay bằng máy 4)
    const rawVid3 = String(b3.vid).split('_')[0];
    const rawVid4 = String(b4.vid).split('_')[0];
    const admDoi = await botSub('thietbi', 'doi', { ten: 'Vũ Thành Vinh', cu: rawVid3, moi: rawVid4 });
    const st4After = await b4.status('113.161.4.4');
    const st3After = await b3.status('113.161.3.3');
    t('V5-4c OP đổi thiết bị (/thietbi doi): máy 4 vào thẳng (linked=true), máy 3 bị gỡ & bật cờ rename',
      JSON.stringify(admDoi).includes('Đã đổi thiết bị') && st4After.body.linked === true && st3After.body.rename === true,
      JSON.stringify([admDoi, st4After.body, st3After.body]).slice(0, 350));

    // OP cấp mã mới -> mã cũ hết hiệu lực ngay
    await botSub('thietbi', 'xoa', { vid: rawVid4 });
    const rot = await botSub('thietbi', 'capma', { ten: 'Vũ Thành Vinh' });
    const bNew = new SimBrowser('6'.repeat(32));
    await bNew.status('8.8.4.4');
    const tryOldCode = await bNew.check('8.8.4.4', 'Vinh 11A1', code6);
    t('V5-4d OP cấp mã mới (/thietbi capma) -> mã 6 số cũ lập tức vô hiệu',
      rot.data && rot.data.flags === 64 && tryOldCode.body.ok === false && tryOldCode.body.code === 'bad_code',
      JSON.stringify([rot, tryOldCode.body]).slice(0, 300));
  }

  // V5-5: Chống dò mã xác nhận (Rate-limit 5 lần sai / 15 phút)
  reset();
  {
    const owner = new SimBrowser(FP1);
    await owner.status('1.1.1.1');
    const c1 = await owner.check('1.1.1.1', 'Lê Minh Tiến 11A1');
    const realCode = c1.body.link_code;
    const attacker = new SimBrowser(FP2);
    await attacker.status('9.9.9.9');
    for (let i = 0; i < 5; i++) {
      await attacker.check('9.9.9.9', 'Lê Minh Tiến 11A1', String(100000 + i));
    }
    const sixthTryEvenRight = await attacker.check('9.9.9.9', 'Lê Minh Tiến 11A1', realCode);
    t('V5-5 Chống brute-force: sai 5 lần liên tiếp -> lần thứ 6 bị khóa rate_limited kể cả đoán đúng mã',
      sixthTryEvenRight.body.ok === false && sixthTryEvenRight.body.code === 'rate_limited',
      JSON.stringify(sixthTryEvenRight.body));
  }

  // V5-6: Đồng bộ đăng nhập 2 Web (Cross-Site Sync Token) & chống giả mạo chữ ký
  reset();
  {
    const siteA = new SimBrowser(FP1);
    await siteA.status('1.1.1.1');
    const loginA = await siteA.check('1.1.1.1', 'Trần Đăng Quân 11A1');
    const syncTok = loginA.body.sync_token;

    // Reset DB mô phỏng sang DB riêng của Web thứ 2 (cùng DEVICE_SECRET)
    reset();
    const siteB = new SimBrowser(FP1);
    await siteB.status('1.1.1.1');
    const forged = await siteB.sync('1.1.1.1', syncTok.slice(0, -4) + 'ffff');
    t('V5-6a Chữ ký sync_token bị sửa 1 ký tự -> từ chối hoàn toàn (bad_sync)',
      forged.body.ok === false && forged.body.code === 'bad_sync' && tbl('name_owners').length === 0,
      JSON.stringify(forged.body));

    const validSync = await siteB.sync('1.1.1.1', syncTok);
    const stB = await siteB.status('1.1.1.1');
    t('V5-6b Đồng bộ sang Web thứ 2 (DB riêng) bằng sync_token hợp lệ -> tự động ghim tên & linked=true',
      validSync.body.ok === true && validSync.body.owner_name === 'Trần Đăng Quân 11A1' && stB.body.linked === true,
      JSON.stringify([validSync.body, stB.body]));
  }

  // V5-7: Web OP API (/api/bans?op=links) kiểm tra mật khẩu + Nhạc OP (/nhac) qua /api/status
  reset();
  {
    const b = new SimBrowser(FP1);
    const unauth = await b.call('bans.js', 'GET', '1.1.1.1', { query: { op: 'links' }, headers: { 'x-log-pass': 'wrong' } });
    const authOk = await b.call('bans.js', 'GET', '1.1.1.1', { query: { op: 'links' }, headers: { 'x-log-pass': 'op-secret-pw' } });
    t('V5-7a Web OP /api/bans?op=links chặn sai mật khẩu (401) và trả đủ 44 học sinh khi đúng mật khẩu',
      unauth.code === 401 && authOk.code === 200 && Array.isArray(authOk.body.items) && authOk.body.items.length === 44,
      JSON.stringify([unauth.code, authOk.code, authOk.body && authOk.body.items && authOk.body.items.length]));

    const badMusic = await botSub('nhac', 'phat', { url: 'javascript:alert(1)' });
    const okMusic = await botSub('nhac', 'phat', { url: 'https://youtu.be/dQw4w9WgXcQ', ten: 'Nhạc Lớp 11A1', loi: 'Rick Astley - Never Gonna Give You Up' });
    const stWithMusic = await b.status('1.1.1.1');
    await botSub('nhac', 'dung', {});
    const stAfterStop = await b.status('1.1.1.1');
    t('V5-7b /nhac chặn link độc hại (javascript:), phát link YouTube tới mọi client qua /api/status, và gỡ sạch khi /nhac dung',
      !JSON.stringify(badMusic).includes('Đã gắn') &&
      stWithMusic.body.music && stWithMusic.body.music.title === 'Nhạc Lớp 11A1' &&
      stAfterStop.body.music === null,
      JSON.stringify([badMusic, stWithMusic.body.music, stAfterStop.body.music]).slice(0, 350));

    // V5-8: Nút tương tác Discord (tb:*), lệnh /thietbi reset + dongbo, Autocomplete & Schema Discord API v10
    const bVinh = new SimBrowser(FP2);
    await bVinh.status('5.5.5.5');
    await bVinh.check('5.5.5.5', 'Vũ Thành Vinh 11A1');
    const denyBtn = await botRaw({ type: 3, member: { user: { id: 'intruder', username: 'bad' } }, data: { custom_id: 'tb:rot:vu thanh vinh' } });
    const lockBtn = await botRaw({ type: 3, member: { user: { id: 'admin1', username: 'adm' } }, data: { custom_id: 'tb:lck:vu thanh vinh' } });
    const rstBtn = await botRaw({ type: 3, member: { user: { id: 'admin1', username: 'adm' } }, data: { custom_id: 'tb:rst:vu thanh vinh' } });
    const syncCmd = await botSub('thietbi', 'dongbo', { ten: 'Vũ Thành Vinh' });
    const acTb = await botRaw({ type: 4, member: { user: { id: 'admin1', username: 'adm' } }, data: { name: PFX + 'thietbi', options: [{ type: 1, name: 'xem', options: [{ name: 'ten', type: 3, value: 'vinh', focused: true }] }] } });
    t('V5-8a Nút bấm Discord tb:* chặn người thường, hỗ trợ Khóa/Reset 1 chạm (type=7), /thietbi dongbo & autocomplete hoạt động mượt',
      JSON.stringify(denyBtn).includes('Không có quyền') &&
      lockBtn.type === 7 && JSON.stringify(lockBtn).includes('Đã bật khóa bảo vệ') &&
      rstBtn.type === 7 && JSON.stringify(rstBtn).includes('0/3 máy') &&
      syncCmd.data && syncCmd.data.flags === 64 && JSON.stringify(syncCmd).includes('v5.') &&
      acTb.type === 8 && acTb.data.choices.some(c => c.value === 'vu thanh vinh'),
      JSON.stringify([denyBtn, lockBtn && lockBtn.type, rstBtn && rstBtn.type, acTb]).slice(0, 350));

    const fs = require('fs');
    const regPath = fs.existsSync(path.join(ROOT, 'scripts/register-commands.js'))
      ? path.join(ROOT, 'scripts/register-commands.js')
      : path.join(ROOT, 'api/register-commands.js');
    const { commands } = require(regPath);
    const badSchema = [];
    const checkOpt = (o, ctx) => {
      if (!/^[a-z0-9_-]{1,32}$/.test(o.name || '')) badSchema.push(ctx + ':name=' + o.name);
      if (!o.description || o.description.length > 100) badSchema.push(ctx + ':desc_len=' + (o.description || '').length);
      if (o.options) {
        if (o.options.length > 25) badSchema.push(ctx + ':opts>' + o.options.length);
        o.options.forEach(sub => checkOpt(sub, ctx + '.' + o.name));
      }
    };
    commands.forEach(c => checkOpt(c, 'root'));
    t('V5-8b Schema toàn bộ ' + commands.length + ' lệnh Discord chuẩn API v10 (tên hợp lệ, mô tả <=100 ký tự, <=25 options)',
      commands.length >= 20 && badSchema.length === 0,
      JSON.stringify(badSchema));
  }

  console.log(out.join('\n'));
  const fails = out.filter(x => x.startsWith('FAIL')).length;
  console.log('\nv5 (' + path.basename(ROOT) + '): ' + (out.length - fails) + ' PASS / ' + fails + ' FAIL');
  process.exit(fails ? 1 : 0);
})();
