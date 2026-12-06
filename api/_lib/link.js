// api/_lib/link.js — Liên kết tối đa 3 thiết bị / 1 học sinh bằng Mã xác nhận 6 số + Đồng bộ đăng nhập 2 web + Quản trị OP (Web & Discord)
'use strict';
const crypto = require('crypto');

const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAIL_PER_VID = 5;
const MAX_FAIL_PER_PERSON = 8;

function defaultMaxDevices() {
  const n = parseInt(process.env.MAX_LINKED_DEVICES, 10);
  return Number.isFinite(n) && n >= 1 && n <= 5 ? n : 3;
}

function syncSecret() {
  return String(process.env.SYNC_SECRET || process.env.DEVICE_SECRET || '');
}

function codeSecret() {
  return syncSecret() || 'zls-local-dev-link-v5';
}

function cleanLinkCode(raw) {
  const s = String(raw == null ? '' : raw).replace(/[\s\-·._]/g, '').trim();
  return /^\d{6}$/.test(s) ? s : '';
}

function formatLinkCode(code) {
  const c = cleanLinkCode(code);
  return c ? c.slice(0, 3) + '-' + c.slice(3) : '';
}

function deriveLinkCode(personId, salt) {
  const s = Number.isFinite(+salt) && +salt >= 1 ? Math.floor(+salt) : 1;
  const h = crypto.createHmac('sha256', codeSecret())
    .update('zls-linkcode-v5|' + String(personId || '') + '|' + s)
    .digest();
  const num = (h.readUInt32BE(0) % 900000) + 100000;
  return String(num);
}

function safeEqStr(a, b) {
  const ha = crypto.createHash('sha256').update(String(a || '')).digest();
  const hb = crypto.createHash('sha256').update(String(b || '')).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// Đọc cấu hình liên kết của 1 học sinh (ưu tiên bảng account_links; nếu chưa chạy SQL thì fallback sang whitelist kind='linkcfg')
async function getLinkConfig(G, c, personId) {
  const def = { person_id: personId, code_salt: 1, max_devices: defaultMaxDevices(), locked: false, updated_by: '', updated_at: null };
  if (!personId || !c) return def;
  const enc = encodeURIComponent(personId);
  try {
    const rows = await G.sget(c, 'account_links?select=*&person_id=eq.' + enc + '&limit=1');
    if (rows && rows[0]) {
      const r = rows[0];
      return {
        person_id: personId,
        code_salt: Math.max(1, parseInt(r.code_salt, 10) || 1),
        max_devices: Math.max(1, Math.min(5, parseInt(r.max_devices, 10) || defaultMaxDevices())),
        locked: !!r.locked,
        updated_by: r.updated_by || '',
        updated_at: r.updated_at || null
      };
    }
  } catch (e) {
    // Fallback nếu chưa chạy supabase_link_sync.sql
    try {
      const w = await G.sget(c, 'whitelist?select=note&kind=eq.linkcfg&value=eq.' + enc + '&limit=1');
      if (w && w[0] && w[0].note) {
        const j = JSON.parse(w[0].note);
        return {
          person_id: personId,
          code_salt: Math.max(1, parseInt(j.code_salt, 10) || 1),
          max_devices: Math.max(1, Math.min(5, parseInt(j.max_devices, 10) || defaultMaxDevices())),
          locked: !!j.locked,
          updated_by: j.updated_by || '',
          updated_at: j.updated_at || null
        };
      }
    } catch (e2) {}
  }
  return def;
}

async function saveLinkConfig(G, c, cfg) {
  const row = {
    person_id: String(cfg.person_id),
    code_salt: Math.max(1, parseInt(cfg.code_salt, 10) || 1),
    max_devices: Math.max(1, Math.min(5, parseInt(cfg.max_devices, 10) || defaultMaxDevices())),
    locked: !!cfg.locked,
    updated_by: G.cut(cfg.updated_by || 'admin', 60),
    updated_at: c.nowIso || new Date().toISOString()
  };
  try {
    await G.supsert(c, 'account_links', 'person_id', row);
    return { ok: true, row };
  } catch (e) {
    await G.supsert(c, 'whitelist', 'kind,value', {
      kind: 'linkcfg',
      value: row.person_id,
      label: 'linkcfg',
      note: JSON.stringify(row),
      added_by: row.updated_by,
      created_at: row.updated_at
    });
    return { ok: true, row, fallback: true };
  }
}

async function getCodeForPerson(G, c, personId) {
  const cfg = await getLinkConfig(G, c, personId);
  const code = deriveLinkCode(personId, cfg.code_salt);
  return { code, formatted: formatLinkCode(code), cfg };
}

// Gom các thiết bị đã liên kết cùng 1 người thành 1 slot duy nhất trong phép ghép cặp danh sách lớp (canAssign)
function singlePersonId(o) {
  const cs = String((o && o.cands) || '').split(';').filter(Boolean);
  return cs.length === 1 ? cs[0] : '';
}

function collapseOwnersForAssign(others) {
  const seenSingle = new Set();
  const out = [];
  for (const o of (others || [])) {
    const raw = String((o && o.cands) || '');
    if (!raw) continue;
    const cs = raw.split(';').filter(Boolean);
    if (!cs.length) continue;
    if (cs.length === 1) {
      if (seenSingle.has(cs[0])) continue;
      seenSingle.add(cs[0]);
    }
    out.push(cs);
  }
  return out;
}

function ownersOfPerson(rows, personId) {
  if (!personId) return [];
  return (rows || []).filter(o => {
    const cs = String(o.cands || '').split(';').filter(Boolean);
    return cs.length === 1 && cs[0] === personId;
  });
}

// Chống dò mã xác nhận 6 số (lưu vào name_rejects để bền vững qua mọi serverless instance)
async function checkCodeRateLimit(G, c, vid, personId) {
  const cutoff = Date.now() - RATE_WINDOW_MS;
  const enc = encodeURIComponent;
  try {
    const [byVid, byPerson] = await Promise.all([
      G.sget(c, 'name_rejects?select=name_key,created_at&vid=eq.' + enc(vid) + '&name_key=ilike.' + enc('lcf|*') + '&limit=30').catch(() => []),
      personId ? G.sget(c, 'name_rejects?select=vid,created_at&name_key=ilike.' + enc('lcf|' + personId + '|*') + '&limit=40').catch(() => []) : Promise.resolve([])
    ]);
    const recentVid = byVid.filter(r => r.created_at && new Date(r.created_at).getTime() > cutoff);
    const recentPerson = byPerson.filter(r => r.created_at && new Date(r.created_at).getTime() > cutoff);
    if (recentVid.length >= MAX_FAIL_PER_VID || recentPerson.length >= MAX_FAIL_PER_PERSON) {
      return { blocked: true, retryMinutes: 15 };
    }
  } catch (e) {}
  return { blocked: false };
}

async function recordFailedCode(G, c, vid, personId) {
  const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const key = ('lcf|' + String(personId || 'unknown').slice(0, 36) + '|' + stamp).slice(0, 64);
  try {
    await G.supsert(c, 'name_rejects', 'vid,name_key', { vid, name_key: key, created_at: c.nowIso || new Date().toISOString() });
  } catch (e) {}
}

async function clearCodeFailures(G, c, vid, personId) {
  const enc = encodeURIComponent;
  try {
    await G.sdel(c, 'name_rejects', 'vid=eq.' + enc(vid) + '&name_key=ilike.' + enc('lcf|*'));
  } catch (e) {}
  if (personId) {
    try {
      const rj = await G.sget(c, 'name_rejects?select=vid,name_key&vid=eq.' + enc(vid) + '&limit=100');
      for (const r of rj) {
        if (String(r.name_key).indexOf(':') >= 0 || String(r.name_key).indexOf('lcf|') === 0) continue;
        const ra = G.analyzeName(r.name_key + ' 11a1');
        if (ra.ok && ra.cands.includes(personId)) {
          await G.sdel(c, 'name_rejects', 'vid=eq.' + enc(vid) + '&name_key=eq.' + enc(r.name_key)).catch(() => {});
        }
      }
    } catch (e) {}
  }
}

/* ================= CROSS-SITE SYNC TOKEN (ĐỒNG BỘ 2 WEB) ================= */
function b64uEnc(str) {
  return Buffer.from(str, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function b64uDec(b64) {
  const pad = b64.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(pad + '==='.slice((pad.length + 3) % 4), 'base64').toString('utf8');
}
function signSyncPayload(b64) {
  const sec = syncSecret();
  if (!sec) return '';
  return crypto.createHmac('sha256', sec).update('zls-sync-v5.' + b64).digest('hex').slice(0, 32);
}

function makeSyncToken(G, { personId, visitorName, vid, ttlSec }) {
  if (!syncSecret() || !visitorName) return '';
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    v: 5,
    p: String(personId || ''),
    n: G.cut(visitorName, 60),
    d: String(vid || '').slice(0, 12),
    iat: now,
    exp: now + (ttlSec || 30 * 86400)
  };
  const b64 = b64uEnc(JSON.stringify(payload));
  const sig = signSyncPayload(b64);
  return sig ? 'v5.' + b64 + '.' + sig : '';
}

function verifySyncToken(G, token) {
  const sec = syncSecret();
  if (!sec || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'v5') return null;
  const [, b64, sig] = parts;
  if (!/^[A-Za-z0-9_-]{8,600}$/.test(b64) || !/^[0-9a-f]{32}$/.test(sig)) return null;
  const expected = signSyncPayload(b64);
  if (!expected) return null;
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig, 'utf8'), Buffer.from(expected, 'utf8'))) return null;
    const data = JSON.parse(b64uDec(b64));
    const now = Math.floor(Date.now() / 1000);
    if (!data || data.v !== 5 || !data.exp || data.exp < now || !data.n) return null;
    if (data.p && !/^b:/.test(data.p) && !G.ROSTER_BY_ID.has(data.p)) return null;
    if (!/^b:/.test(data.p || '')) {
      const a = G.analyzeName(data.n);
      if (!a.ok || a.cands.length !== 1 || (data.p && a.cands[0] !== data.p)) return null;
      data.p = a.cands[0];
      data.key = a.key;
    } else {
      data.key = data.p;
    }
    return data;
  } catch (e) {
    return null;
  }
}

// Đổi Sync Token từ web kia thành phiên đăng nhập đã ghim trên web này (tuân thủ ban + giới hạn 3 thiết bị + dấu released)
async function redeemSyncToken(G, c, { vid, fp, ip, syncToken }) {
  const st = await G.banStatus(c, vid, fp, ip);
  if (st.blocked) return { ok: false, code: 'banned', until: st.until || null, message: st.reason || '' };
  const parsed = verifySyncToken(G, syncToken);
  if (!parsed) return { ok: false, code: 'bad_sync', message: 'Mã đồng bộ không hợp lệ hoặc đã hết hạn.' };

  const enc = encodeURIComponent;
  const personId = parsed.p;
  const name = parsed.n;
  const key = parsed.key;

  if (await G.isReleased(c, vid, key)) {
    return { ok: false, code: 'released', message: G.MSG.released };
  }

  let allOwners = [];
  try {
    allOwners = await G.sget(c, 'name_owners?select=*&limit=1000');
  } catch (e) {
    return { ok: false, code: 'db', message: 'Không kết nối được cơ sở dữ liệu.' };
  }

  const mine = allOwners.find(o => o.vid === vid);
  if (mine) {
    const a = G.analyzeName(name);
    if (G.pinHit(mine, name, a) || (personId && singlePersonId(mine) === personId)) {
      const linked = personId && !/^b:/.test(personId) ? ownersOfPerson(allOwners, personId) : [mine];
      return {
        ok: true,
        already: true,
        owner_name: mine.visitor_name || name,
        person_id: personId,
        device_count: linked.length,
        max_devices: defaultMaxDevices(),
        sync_token: makeSyncToken(G, { personId, visitorName: mine.visitor_name || name, vid })
      };
    }
    return { ok: false, code: 'other_owner', message: 'Thiết bị này đã liên kết với tên "' + (mine.visitor_name || mine.name_key) + '". Cần quyền OP của Admin để đổi.' };
  }

  if (/^b:/.test(personId)) {
    await G.supsert(c, 'name_owners', 'vid', { vid, name_key: key, visitor_name: name, cands: '', created_at: c.nowIso, via: 'sync' });
    await G.touchDevice(c, vid, fp, ip, name, st);
    return {
      ok: true,
      synced: true,
      owner_name: name,
      person_id: personId,
      device_count: 1,
      max_devices: defaultMaxDevices(),
      sync_token: makeSyncToken(G, { personId, visitorName: name, vid })
    };
  }

  const { cfg } = await getCodeForPerson(G, c, personId);
  const existing = ownersOfPerson(allOwners, personId);
  if (existing.length >= cfg.max_devices) {
    return {
      ok: false,
      code: 'max_devices',
      device_count: existing.length,
      max_devices: cfg.max_devices,
      device: vid,
      message: 'Tài khoản "' + G.rosterLabel(personId) + '" đã đạt giới hạn ' + existing.length + '/' + cfg.max_devices + ' thiết bị trên trang này. Liên hệ Admin (OP) để gỡ bớt hoặc đổi thiết bị.'
    };
  }

  const others = allOwners.filter(o => o.vid !== vid);
  const lists = [[personId]].concat(collapseOwnersForAssign(others).filter(cs => !(cs.length === 1 && cs[0] === personId)));
  if (!G.canAssign(lists)) {
    return { ok: false, code: 'taken', device: vid, message: G.MSG.taken };
  }

  await G.supsert(c, 'name_owners', 'vid', {
    vid,
    name_key: key,
    visitor_name: name,
    cands: personId,
    created_at: c.nowIso,
    via: existing.length ? 'sync-link' : 'sync'
  });
  await clearCodeFailures(G, c, vid, personId);
  try { await G.sdel(c, 'rename_flags', 'visitor_id=eq.' + enc(vid)); } catch (e) {}
  await G.touchDevice(c, vid, fp, ip, name, st);

  G.webhook({
    title: G.CONFIG.prefix + '🔄 Đồng bộ đăng nhập liên web (' + (existing.length + 1) + '/' + cfg.max_devices + ' thiết bị)',
    color: 0x06b6d4,
    timestamp: c.nowIso,
    fields: [
      { name: '👤 Học sinh', value: G.rosterLabel(personId) + ' (' + name + ')', inline: true },
      { name: '📱 Thiết bị', value: (existing.length + 1) + '/' + cfg.max_devices, inline: true },
      { name: '🌐 IP', value: G.code(ip), inline: true },
      { name: '🔑 Mã máy', value: G.code(vid) }
    ]
  });

  return {
    ok: true,
    synced: true,
    owner_name: name,
    person_id: personId,
    device_count: existing.length + 1,
    max_devices: cfg.max_devices,
    sync_token: makeSyncToken(G, { personId, visitorName: name, vid })
  };
}

/* ================= QUẢN TRỊ OP (DÙNG CHUNG CHO WEB OP & DISCORD BOT) ================= */
function resolveRosterPerson(G, query) {
  const q = String(query || '').trim();
  if (!q) return { matches: [] };
  if (G.ROSTER_BY_ID.has(q)) return { matches: [G.ROSTER_BY_ID.get(q)] };
  const withCls = /11\s*a1/i.test(q) ? q : q + ' 11a1';
  const a = G.analyzeName(withCls);
  if (a.ok) return { matches: a.cands.map(id => G.ROSTER_BY_ID.get(id)).filter(Boolean) };
  if (a.code === 'needtag' && Array.isArray(a.tags)) {
    const nq = G.norm(q.replace(/11\s*a1/ig, ''));
    return { matches: G.ROSTER.filter(r => r.tag && (r.norm.includes(nq) || nq.includes(G.norm(r.given)))) };
  }
  const nq = G.norm(q.replace(/11\s*a1/ig, ''));
  if (!nq) return { matches: [] };
  const exact = G.ROSTER.filter(r => r.id === nq || r.norm === nq);
  if (exact.length) return { matches: exact };
  const sub = G.ROSTER.filter(r => r.norm.includes(nq) || G.norm(r.label).includes(nq));
  return { matches: sub };
}

async function buildAccountsOverview(G, c, filterQuery) {
  const [owners, devs] = await Promise.all([
    G.sget(c, 'name_owners?select=*&order=created_at.asc&limit=1000').catch(() => []),
    G.sget(c, 'devices?select=vid,visitor_name,last_ip,last_at,fp,hwfp&order=last_at.desc&limit=2000').catch(() => [])
  ]);
  const devMap = new Map(devs.map(d => [d.vid, d]));
  let linkRows = [];
  try { linkRows = await G.sget(c, 'account_links?select=*&limit=500'); } catch (e) {
    try {
      const wl = await G.sget(c, 'whitelist?select=value,note&kind=eq.linkcfg&limit=500');
      linkRows = wl.map(w => { try { return JSON.parse(w.note); } catch (e2) { return null; } }).filter(Boolean);
    } catch (e3) {}
  }
  const cfgMap = new Map(linkRows.filter(Boolean).map(r => [r.person_id, r]));

  const targetList = filterQuery ? resolveRosterPerson(G, filterQuery).matches : G.ROSTER;
  const items = targetList.map(r => {
    const rawCfg = cfgMap.get(r.id) || {};
    const salt = Math.max(1, parseInt(rawCfg.code_salt, 10) || 1);
    const maxD = Math.max(1, Math.min(5, parseInt(rawCfg.max_devices, 10) || defaultMaxDevices()));
    const locked = !!rawCfg.locked;
    const code = deriveLinkCode(r.id, salt);
    const myOwners = ownersOfPerson(owners, r.id);
    const devices = myOwners.map(o => {
      const d = devMap.get(o.vid) || {};
      return {
        vid: o.vid,
        visitor_name: o.visitor_name || r.label,
        via: o.via || 'pin',
        created_at: o.created_at || null,
        last_ip: d.last_ip || '',
        last_at: d.last_at || ''
      };
    });
    return {
      person_id: r.id,
      label: r.label,
      full_input: r.full + (r.tag ? ' ' + r.tag : '') + ' 11A1',
      code,
      code_fmt: formatLinkCode(code),
      locked,
      device_count: devices.length,
      max_devices: maxD,
      devices
    };
  });
  return { items, total_owners: owners.length };
}

async function opRotateCode(G, c, personId, byAdmin) {
  const r = G.ROSTER_BY_ID.get(personId);
  if (!r) return { ok: false, message: 'Không tìm thấy học sinh trong danh sách lớp.' };
  const cur = await getLinkConfig(G, c, personId);
  const nextSalt = cur.code_salt + 1;
  await saveLinkConfig(G, c, Object.assign({}, cur, { code_salt: nextSalt, updated_by: byAdmin || 'admin' }));
  const code = deriveLinkCode(personId, nextSalt);
  G.webhook({
    title: G.CONFIG.prefix + '🔑 OP cấp mã xác nhận liên kết mới',
    color: 0x8b5cf6,
    timestamp: c.nowIso,
    fields: [
      { name: '👤 Học sinh', value: r.label, inline: true },
      { name: '🔢 Mã mới (6 số)', value: G.code(formatLinkCode(code)), inline: true },
      { name: '👮 Bởi', value: String(byAdmin || 'OP Web'), inline: true }
    ]
  });
  return { ok: true, person_id: personId, label: r.label, code, code_fmt: formatLinkCode(code) };
}

async function opSetLock(G, c, personId, locked, byAdmin) {
  const r = G.ROSTER_BY_ID.get(personId);
  if (!r) return { ok: false, message: 'Không tìm thấy học sinh trong danh sách lớp.' };
  const cur = await getLinkConfig(G, c, personId);
  await saveLinkConfig(G, c, Object.assign({}, cur, { locked: !!locked, updated_by: byAdmin || 'admin' }));
  return { ok: true, person_id: personId, label: r.label, locked: !!locked };
}

async function resolveDevicePrefix(G, c, rawVid) {
  const q = String(rawVid || '').trim();
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(q)) return { error: 'Mã thiết bị không hợp lệ (cần ít nhất 6 ký tự).' };
  const clean = q.includes('_') && G.parseToken(q) ? G.parseToken(q) : q;
  const pre = encodeURIComponent(clean.toLowerCase()) + '*';
  const [devs, owners] = await Promise.all([
    G.sget(c, 'devices?select=vid,visitor_name,last_ip,last_at&vid=ilike.' + pre + '&limit=10').catch(() => []),
    G.sget(c, 'name_owners?select=vid,visitor_name,cands&vid=ilike.' + pre + '&limit=10').catch(() => [])
  ]);
  const set = new Map();
  devs.forEach(d => set.set(d.vid, d));
  owners.forEach(o => { if (!set.has(o.vid)) set.set(o.vid, { vid: o.vid, visitor_name: o.visitor_name }); });
  if (!set.size) {
    if (clean.length >= 16) return { vid: clean };
    return { error: 'Không tìm thấy thiết bị bắt đầu bằng `' + clean + '`. Máy mới cần mở trang ít nhất 1 lần.' };
  }
  if (set.size > 1) {
    const exact = Array.from(set.keys()).find(v => v.toLowerCase() === clean.toLowerCase());
    if (exact) return { vid: exact };
    return { error: 'Có ' + set.size + ' thiết bị khớp tiền tố `' + clean + '`, hãy dán mã đầy đủ.', ambiguous: Array.from(set.keys()) };
  }
  return { vid: Array.from(set.keys())[0] };
}

async function opAddDevice(G, c, { personId, targetVid, replaceVid, byAdmin }) {
  const r = G.ROSTER_BY_ID.get(personId);
  if (!r) return { ok: false, message: 'Không tìm thấy học sinh trong danh sách lớp.' };
  const devRes = await resolveDevicePrefix(G, c, targetVid);
  if (devRes.error) return { ok: false, message: devRes.error };
  const vid = devRes.vid;

  const owners = await G.sget(c, 'name_owners?select=*&limit=1000');
  const { cfg } = await getCodeForPerson(G, c, personId);
  let myOwners = ownersOfPerson(owners, personId);

  if (replaceVid) {
    const oldRes = await resolveDevicePrefix(G, c, replaceVid);
    if (oldRes.error) return { ok: false, message: 'Máy cũ: ' + oldRes.error };
    const oldRow = owners.find(o => o.vid === oldRes.vid);
    if (!oldRow) return { ok: false, message: 'Máy cũ `' + oldRes.vid + '` hiện không giữ tên nào.' };
    await G.releaseOwner(c, oldRow);
    myOwners = myOwners.filter(o => o.vid !== oldRes.vid);
  }

  if (myOwners.some(o => o.vid === vid)) {
    return { ok: true, already: true, vid, label: r.label, device_count: myOwners.length, max_devices: cfg.max_devices };
  }
  if (myOwners.length >= cfg.max_devices) {
    return { ok: false, message: r.label + ' đã liên kết tối đa ' + myOwners.length + '/' + cfg.max_devices + ' thiết bị. Hãy gỡ bớt 1 máy cũ hoặc dùng chức năng Đổi thiết bị.' };
  }

  const fullDisplay = r.full + (r.tag ? ' ' + r.tag : '') + ' 11A1';
  const a = G.analyzeName(fullDisplay);
  const enc = encodeURIComponent;
  await G.supsert(c, 'name_owners', 'vid', {
    vid,
    name_key: a.key,
    visitor_name: fullDisplay,
    cands: r.id,
    created_at: c.nowIso,
    via: 'admin'
  });
  try { await G.sdel(c, 'name_released', 'vid=eq.' + enc(vid) + '&name_key=eq.' + enc(a.key)); } catch (e) {}
  try { await G.sdel(c, 'rename_flags', 'visitor_id=eq.' + enc(vid)); } catch (e) {}
  await clearCodeFailures(G, c, vid, r.id);

  G.webhook({
    title: G.CONFIG.prefix + (replaceVid ? '🔄 OP đổi thiết bị liên kết' : '➕ OP thêm thiết bị liên kết'),
    color: 0x10b981,
    timestamp: c.nowIso,
    fields: [
      { name: '👤 Học sinh', value: r.label, inline: true },
      { name: '📱 Số thiết bị', value: (myOwners.length + 1) + '/' + cfg.max_devices, inline: true },
      { name: '👮 Bởi', value: String(byAdmin || 'OP'), inline: true },
      { name: '🔑 Thiết bị mới', value: G.code(vid) }
    ]
  });

  return { ok: true, vid, label: r.label, device_count: myOwners.length + 1, max_devices: cfg.max_devices };
}

async function opRemoveDevice(G, c, rawVid, byAdmin) {
  const devRes = await resolveDevicePrefix(G, c, rawVid);
  if (devRes.error) return { ok: false, message: devRes.error };
  const rows = await G.sget(c, 'name_owners?select=*&vid=eq.' + encodeURIComponent(devRes.vid) + '&limit=1');
  if (!rows.length) return { ok: false, message: 'Thiết bị `' + devRes.vid + '` hiện không giữ tên nào.' };
  await G.releaseOwner(c, rows[0]);
  G.webhook({
    title: G.CONFIG.prefix + '🗑 OP gỡ thiết bị khỏi tên',
    color: 0xf59e0b,
    timestamp: c.nowIso,
    fields: [
      { name: '🪪 Tên đã gỡ', value: rows[0].visitor_name || rows[0].name_key || '—', inline: true },
      { name: '👮 Bởi', value: String(byAdmin || 'OP'), inline: true },
      { name: '🔑 Mã thiết bị', value: G.code(devRes.vid) }
    ]
  });
  return { ok: true, vid: devRes.vid, removed_name: rows[0].visitor_name || rows[0].name_key };
}

async function opResetPerson(G, c, personId, byAdmin) {
  const r = G.ROSTER_BY_ID.get(personId);
  if (!r) return { ok: false, message: 'Không tìm thấy học sinh trong danh sách lớp.' };
  const owners = await G.sget(c, 'name_owners?select=*&limit=1000');
  const myOwners = ownersOfPerson(owners, personId);
  for (const o of myOwners) {
    await G.releaseOwner(c, o);
  }
  const cur = await getLinkConfig(G, c, personId);
  const nextSalt = cur.code_salt + 1;
  await saveLinkConfig(G, c, Object.assign({}, cur, { code_salt: nextSalt, updated_by: byAdmin || 'OP' }));
  const code = deriveLinkCode(personId, nextSalt);
  G.webhook({
    title: G.CONFIG.prefix + '🧹 OP reset toàn bộ thiết bị & cấp mã mới',
    color: 0xf59e0b,
    timestamp: c.nowIso,
    fields: [
      { name: '👤 Học sinh', value: r.label, inline: true },
      { name: '🗑 Đã gỡ', value: myOwners.length + ' thiết bị', inline: true },
      { name: '🔢 Mã mới (6 số)', value: G.code(formatLinkCode(code)), inline: true },
      { name: '👮 Bởi', value: String(byAdmin || 'OP'), inline: true }
    ]
  });
  return { ok: true, person_id: personId, label: r.label, removed: myOwners.length, code, code_fmt: formatLinkCode(code) };
}

function slotBar(cnt, max) {
  const m = Math.max(1, max || 3), n = Math.max(0, Math.min(m, cnt || 0));
  const bar = '▪'.repeat(n) + '▫'.repeat(m - n);
  const dot = n === 0 ? '⚪' : (n >= m ? '🟠' : (n === 1 ? '🟢' : '🟡'));
  return dot + ' `' + bar + '` (**' + n + '/' + m + ' máy**' + (n >= m ? ' · ĐẦY' : '') + ')';
}

function viaLabel(via) {
  if (via === 'link') return '🔑 Mã 6 số';
  if (via === 'sync' || via === 'sync-link') return '🔄 Đồng bộ 2 web';
  if (via === 'admin') return '👮 OP gắn';
  if (via === 'bypass') return '🛡 Whitelist';
  return '✨ Lần đầu';
}

function relTs(iso) {
  if (!iso) return '';
  const s = Math.floor(new Date(iso).getTime() / 1000);
  return Number.isFinite(s) && s > 0 ? '<t:' + s + ':R>' : '';
}

function commandSpec(cmdName) {
  const personOpt = (req) => ({ name: 'ten', description: 'Họ tên học sinh trong lớp (gõ để xem gợi ý)', type: 3, required: req !== false, max_length: 80, autocomplete: true });
  return {
    name: cmdName,
    description: '[OP] Quản lý liên kết tối đa 3 thiết bị / 1 tên, mã 6 số & đồng bộ 2 web',
    options: [
      { type: 1, name: 'xem', description: 'Xem trực quan thiết bị đã liên kết (x/3), mã 6 số & nút thao tác nhanh', options: [personOpt(false)] },
      { type: 1, name: 'capma', description: 'Cấp / đổi mã xác nhận 6 số mới cho học sinh (vô hiệu hóa mã cũ)', options: [personOpt(true)] },
      { type: 1, name: 'them', description: 'OP gắn trực tiếp 1 thiết bị mới vào học sinh (tối đa 3 máy)', options: [
        personOpt(true),
        { name: 'vid', description: 'Mã thiết bị cần gắn (8 ký tự đầu hoặc đầy đủ)', type: 3, required: true, max_length: 64, autocomplete: true }
      ] },
      { type: 1, name: 'doi', description: 'OP thay thế thiết bị cũ bằng thiết bị mới cho học sinh', options: [
        personOpt(true),
        { name: 'cu', description: 'Mã thiết bị cũ cần gỡ', type: 3, required: true, max_length: 64, autocomplete: true },
        { name: 'moi', description: 'Mã thiết bị mới nhận liên kết', type: 3, required: true, max_length: 64, autocomplete: true }
      ] },
      { type: 1, name: 'xoa', description: 'OP gỡ 1 thiết bị khỏi tên (bắt máy đó xác thực lại)', options: [
        { name: 'vid', description: 'Mã thiết bị cần gỡ', type: 3, required: true, max_length: 64, autocomplete: true }
      ] },
      { type: 1, name: 'reset', description: 'OP gỡ TẤT CẢ thiết bị cũ của học sinh + cấp ngay mã 6 số mới', options: [personOpt(true)] },
      { type: 1, name: 'khoa', description: 'Khóa hoặc mở quyền tự nhập mã xác nhận 6 số cho học sinh', options: [
        personOpt(true),
        { name: 'bat', description: 'true = khóa chỉ OP mới sửa được · false = mở lại mã xác nhận', type: 5, required: true }
      ] },
      { type: 1, name: 'dongbo', description: 'Tạo mã đồng bộ đăng nhập sang web kia (Giải Đề Cương <-> Quizgame)', options: [personOpt(true)] }
    ]
  };
}

function forDiscord(G, H) {
  const { reply, eph, errEmbed, okEmbed, warnEmbed, checkAdmin, denyMsg, C } = H;
  const cOf = () => G.makeCtx({ headers: {} });
  const whoOf = (it) => (it.member && it.member.user && it.member.user.username) || (it.user && it.user.username) || 'OP Discord';

  function subOf(it) {
    const top = (it.data && it.data.options) || [];
    const sub = top[0] && top[0].type === 1 ? top[0] : { name: 'xem', options: top };
    const map = {};
    (sub.options || []).forEach(o => { map[o.name] = o.value; });
    return { sub: sub.name, opts: map, rawOpts: sub.options || [] };
  }

  function pickSinglePerson(query) {
    const { matches } = resolveRosterPerson(G, query);
    if (!matches.length) return { error: 'Không tìm thấy học sinh nào khớp `' + query + '` trong danh sách lớp 11A1.' };
    if (matches.length > 1) {
      return {
        ambiguous: true,
        error: 'Có **' + matches.length + '** học sinh khớp `' + query + '` — hãy chọn rõ họ tên đầy đủ:\n' +
          matches.slice(0, 10).map(r => '• `' + r.label + '`').join('\n')
      };
    }
    return { person: matches[0] };
  }

  function buildSinglePersonCard(itRow, bannerNote) {
    const devLines = itRow.devices.length
      ? itRow.devices.map((d, idx) =>
        '`#' + (idx + 1) + '` ' + G.code(d.vid) + '\n' +
        '   ╰ ' + viaLabel(d.via) + (d.last_ip ? ' · IP `' + d.last_ip + '`' : '') + (d.last_at ? ' · hoạt động ' + relTs(d.last_at) : '')
      ).join('\n')
      : '_(Chưa có thiết bị nào liên kết — học sinh vào web nhập tên lần đầu sẽ tự gắn máy #1)_';

    const embed = {
      title: '👤 Hồ sơ Thiết bị: ' + itRow.label,
      color: itRow.locked ? 0xf43f5e : (itRow.device_count >= itRow.max_devices ? 0xf59e0b : 0x06b6d4),
      description: (bannerNote ? ('> ' + bannerNote + '\n\n') : '') +
        '**📱 Mức sử dụng:** ' + slotBar(itRow.device_count, itRow.max_devices) + '\n' +
        '**🔑 Mã xác nhận 6 số:** **`' + itRow.code_fmt + '`** (`' + itRow.code + '`)\n' +
        '**🛡️ Tự liên kết bằng mã:** ' + (itRow.locked ? '🔒 **Đang khóa (Chỉ OP được sửa)**' : '🔓 **Đang mở (Tối đa ' + itRow.max_devices + ' máy)**') + '\n\n' +
        '**💻 Danh sách thiết bị đang giữ tên:**\n' + devLines,
      footer: { text: '🔒 Tin nhắn ẩn riêng cho OP · Bấm nút bên dưới để thao tác 1 chạm' },
      timestamp: new Date().toISOString()
    };

    const components = [{
      type: 1,
      components: [
        { type: 2, style: 1, label: 'Đổi mã 6 số', emoji: { name: '🎲' }, custom_id: 'tb:rot:' + itRow.person_id },
        { type: 2, style: itRow.locked ? 3 : 2, label: itRow.locked ? 'Mở khóa mã' : 'Khóa chỉ OP', emoji: { name: itRow.locked ? '🔓' : '🔒' }, custom_id: 'tb:lck:' + itRow.person_id },
        { type: 2, style: 4, label: 'Reset hết máy', emoji: { name: '🧹' }, custom_id: 'tb:rst:' + itRow.person_id },
        { type: 2, style: 2, label: 'Làm mới', emoji: { name: '🔄' }, custom_id: 'tb:ref:' + itRow.person_id }
      ]
    }];

    return { embeds: [embed], components };
  }

  async function autocomplete(it) {
    const a = checkAdmin(it);
    if (!a.ok) return { type: 8, data: { choices: [] } };
    const { rawOpts } = subOf(it);
    const focused = rawOpts.find(o => o.focused) || {};
    const q = String(focused.value || '').trim();
    const ch = (label, value) => ({ name: String(label).slice(0, 100), value: String(value).slice(0, 100) });
    const c = cOf();
    let choices = [];
    try {
      if (focused.name === 'ten') {
        const nq = G.norm(q);
        choices = G.ROSTER
          .filter(r => !nq || r.norm.includes(nq) || G.norm(r.label).includes(nq))
          .slice(0, 25)
          .map(r => ch(r.label, r.id));
      } else if (focused.name === 'cu' || (focused.name === 'vid' && subOf(it).sub === 'xoa')) {
        const owners = c ? await G.sget(c, 'name_owners?select=vid,visitor_name,cands&order=created_at.desc&limit=200').catch(() => []) : [];
        const lq = q.toLowerCase();
        choices = owners
          .filter(o => !lq || String(o.vid).toLowerCase().includes(lq) || G.norm(o.visitor_name).includes(G.norm(q)))
          .slice(0, 25)
          .map(o => ch((o.visitor_name || '—') + ' · ' + String(o.vid).slice(0, 10), o.vid));
      } else if (focused.name === 'vid' || focused.name === 'moi') {
        const devs = c ? await G.sget(c, 'devices?select=vid,visitor_name,last_ip&order=last_at.desc&limit=200').catch(() => []) : [];
        const lq = q.toLowerCase();
        choices = devs
          .filter(d => !lq || String(d.vid).toLowerCase().includes(lq) || G.norm(d.visitor_name).includes(G.norm(q)))
          .slice(0, 25)
          .map(d => ch((d.visitor_name || '(máy mới)') + ' · ' + String(d.vid).slice(0, 10) + ' · ' + (d.last_ip || '—'), d.vid));
      }
    } catch (e) {}
    return { type: 8, data: { choices: choices.slice(0, 25) } };
  }

  async function cmd(it) {
    const a = checkAdmin(it);
    if (!a.ok) return denyMsg(a, 'lệnh quản lý thiết bị');
    const c = cOf();
    if (!c) return eph('', { embeds: [errEmbed('⚙️ Thiếu cấu hình', 'Chưa cấu hình SUPABASE_URL / SUPABASE_SERVICE_KEY.')] });
    const { sub, opts } = subOf(it);
    const by = whoOf(it);

    if (sub === 'xem') {
      const q = String(opts.ten || '').trim();
      const ov = await buildAccountsOverview(G, c, q);
      if (q && ov.items.length === 1) {
        const card = buildSinglePersonCard(ov.items[0]);
        return eph('', card);
      }
      const list = q ? ov.items : ov.items.filter(x => x.device_count > 0 || x.locked);
      if (!list.length) {
        return eph('', { embeds: [{
          title: '🔗 Tổng quan Liên kết Thiết bị Lớp 11A1',
          color: 0x06b6d4,
          description: q
            ? ('Không tìm thấy học sinh khớp `' + q + '`.')
            : ('⚪ Hiện chưa có học sinh nào liên kết thiết bị (`0/' + G.ROSTER.length + '` học sinh).\n\n💡 **Mẹo nhanh:** Gõ `' + C('thietbi') + ' xem ten:<tên>` (có gợi ý tự động) để xem mã 6 số & bảng nút điều khiển của từng bạn!')
        }] });
      }
      const linkedPeople = ov.items.filter(x => x.device_count > 0).length;
      const fullPeople = ov.items.filter(x => x.device_count >= x.max_devices).length;
      const header = '📊 Đã liên kết: **' + linkedPeople + '/' + G.ROSTER.length + ' học sinh** · Chạm trần 3/3 máy: **' + fullPeople + '**\n──────────────\n';
      const desc = header + list.slice(0, 14).map(itRow => {
        const devStr = itRow.devices.length
          ? itRow.devices.map((d, idx) => '   `#' + (idx + 1) + '` ' + G.code(d.vid) + ' · ' + viaLabel(d.via) + (d.last_at ? ' · ' + relTs(d.last_at) : '')).join('\n')
          : '   _(chưa gắn máy nào)_';
        return '👤 **' + itRow.label + '** — ' + slotBar(itRow.device_count, itRow.max_devices) +
          (itRow.locked ? ' · 🔒 **Khóa OP**' : '') +
          ' · Mã: **`' + itRow.code_fmt + '`**\n' + devStr;
      }).join('\n\n');
      return eph('', { embeds: [{
        title: '🔗 Thiết bị liên kết & Mã xác nhận (' + list.length + (list.length > 14 ? ', hiện 14 đầu' : '') + ')',
        color: 0x06b6d4,
        description: desc.slice(0, 3950),
        footer: { text: '🔒 Chỉ hiện riêng cho OP · Chọn 1 học sinh cụ thể để hiện nút bấm thao tác nhanh!' }
      }] });
    }

    if (sub === 'capma') {
      const p = pickSinglePerson(opts.ten);
      if (p.error) return eph('', { embeds: [p.ambiguous ? warnEmbed('⚠️ Trùng nhiều học sinh', p.error) : errEmbed('❌ Không tìm thấy', p.error)] });
      const r = await opRotateCode(G, c, p.person.id, by);
      if (!r.ok) return eph('', { embeds: [errEmbed('❌ Lỗi', r.message)] });
      return eph('', { embeds: [okEmbed('🔑 Đã cấp Mã xác nhận 6 số mới', [
        { name: '👤 Học sinh', value: r.label, inline: true },
        { name: '🔢 Mã mới (6 số)', value: '**`' + r.code_fmt + '`** (`' + r.code + '`)', inline: true }
      ], '✅ Mã cũ đã bị vô hiệu hóa ngay lập tức. Hãy gửi riêng mã này cho học sinh để liên kết thiết bị 2–3.')] });
    }

    if (sub === 'them') {
      const p = pickSinglePerson(opts.ten);
      if (p.error) return eph('', { embeds: [p.ambiguous ? warnEmbed('⚠️ Trùng nhiều học sinh', p.error) : errEmbed('❌ Không tìm thấy', p.error)] });
      const r = await opAddDevice(G, c, { personId: p.person.id, targetVid: opts.vid, byAdmin: by });
      if (!r.ok) return eph('', { embeds: [errEmbed('❌ Không thể gắn thiết bị', r.message)] });
      return reply('', { embeds: [okEmbed('➕ Đã gắn thiết bị cho ' + r.label, [
        { name: '🔑 Mã thiết bị', value: G.code(r.vid), inline: true },
        { name: '📱 Mức sử dụng', value: slotBar(r.device_count, r.max_devices), inline: true }
      ], '✅ Thiết bị này sẽ tự động vào thẳng trang mà không cần nhập lại tên hay mã xác nhận.')] });
    }

    if (sub === 'doi') {
      const p = pickSinglePerson(opts.ten);
      if (p.error) return eph('', { embeds: [p.ambiguous ? warnEmbed('⚠️ Trùng nhiều học sinh', p.error) : errEmbed('❌ Không tìm thấy', p.error)] });
      const r = await opAddDevice(G, c, { personId: p.person.id, targetVid: opts.moi, replaceVid: opts.cu, byAdmin: by });
      if (!r.ok) return eph('', { embeds: [errEmbed('❌ Không thể đổi thiết bị', r.message)] });
      return reply('', { embeds: [okEmbed('🔄 Đã đổi thiết bị cho ' + r.label, [
        { name: '🔑 Máy mới nhận tên', value: G.code(r.vid), inline: true },
        { name: '📱 Mức sử dụng', value: slotBar(r.device_count, r.max_devices), inline: true }
      ], '✅ Máy cũ đã bị gỡ liên kết và máy mới nhận quyền truy cập ngay lập tức.')] });
    }

    if (sub === 'xoa') {
      const r = await opRemoveDevice(G, c, opts.vid, by);
      if (!r.ok) return eph('', { embeds: [errEmbed('❌ Không thể gỡ thiết bị', r.message)] });
      return reply('', { embeds: [okEmbed('🗑 Đã gỡ thiết bị khỏi tên', [
        { name: '🔑 Mã thiết bị', value: G.code(r.vid), inline: true },
        { name: '🪪 Tên đã gỡ', value: r.removed_name || '—', inline: true }
      ], '✏️ Thiết bị vừa gỡ sẽ được yêu cầu xác thực lại ở lần mở trang tiếp theo.')] });
    }

    if (sub === 'reset') {
      const p = pickSinglePerson(opts.ten);
      if (p.error) return eph('', { embeds: [p.ambiguous ? warnEmbed('⚠️ Trùng nhiều học sinh', p.error) : errEmbed('❌ Không tìm thấy', p.error)] });
      const r = await opResetPerson(G, c, p.person.id, by);
      if (!r.ok) return eph('', { embeds: [errEmbed('❌ Lỗi', r.message)] });
      return eph('', { embeds: [okEmbed('🧹 Đã reset toàn bộ thiết bị của ' + r.label, [
        { name: '🗑 Thiết bị đã gỡ', value: String(r.removed) + ' máy', inline: true },
        { name: '🔢 Mã 6 số MỚI', value: '**`' + r.code_fmt + '`** (`' + r.code + '`)', inline: true }
      ], '✅ Toàn bộ máy cũ đã được nhả sạch và mã 6 số mới đã sẵn sàng.')] });
    }

    if (sub === 'khoa') {
      const p = pickSinglePerson(opts.ten);
      if (p.error) return eph('', { embeds: [p.ambiguous ? warnEmbed('⚠️ Trùng nhiều học sinh', p.error) : errEmbed('❌ Không tìm thấy', p.error)] });
      const locked = opts.bat === true || String(opts.bat) === 'true';
      const r = await opSetLock(G, c, p.person.id, locked, by);
      if (!r.ok) return eph('', { embeds: [errEmbed('❌ Lỗi', r.message)] });
      return reply('', { embeds: [okEmbed(locked ? '🔒 Đã khóa tự liên kết' : '🔓 Đã mở tự liên kết', [
        { name: '👤 Học sinh', value: r.label, inline: true },
        { name: '📌 Trạng thái', value: locked ? 'Chỉ OP mới thêm/đổi thiết bị được' : 'Cho phép dùng mã xác nhận 6 số (tối đa 3 máy)', inline: true }
      ])] });
    }

    if (sub === 'dongbo') {
      const p = pickSinglePerson(opts.ten);
      if (p.error) return eph('', { embeds: [p.ambiguous ? warnEmbed('⚠️ Trùng nhiều học sinh', p.error) : errEmbed('❌ Không tìm thấy', p.error)] });
      if (!syncSecret()) {
        return eph('', { embeds: [errEmbed('⚙️ Thiếu DEVICE_SECRET / SYNC_SECRET', 'Hãy đặt cùng 1 giá trị `DEVICE_SECRET` (hoặc `SYNC_SECRET`) trên Vercel của cả 2 web để dùng tính năng mã đồng bộ.')] });
      }
      const r = p.person;
      const fullDisplay = r.full + (r.tag ? ' ' + r.tag : '') + ' 11A1';
      const tok = makeSyncToken(G, { personId: r.id, visitorName: fullDisplay, vid: 'op-issued', ttlSec: 7 * 86400 });
      return eph('', { embeds: [okEmbed('🔄 Đã tạo Mã đồng bộ 2 Web (hạn 7 ngày)', [
        { name: '👤 Học sinh', value: r.label, inline: true },
        { name: '📋 Mã đồng bộ (bấm sao chép)', value: '`' + tok + '`', inline: false }
      ], 'Học sinh bấm **"🔄 Đồng bộ từ web kia"** ở màn hình vào trang và dán mã này để đăng nhập ngay không cần gõ lại.')] });
    }

    return eph('', { embeds: [errEmbed('❓ Lệnh con không hợp lệ', 'Dùng `xem`, `capma`, `them`, `doi`, `xoa`, `reset`, `khoa`, hoặc `dongbo`.')] });
  }

  // Xử lý các nút bấm tương tác trực tiếp trên thẻ /thietbi xem ten:<tên>
  async function component(body) {
    const a = checkAdmin(body);
    if (!a.ok) return denyMsg(a, 'nút quản lý thiết bị');
    const c = cOf();
    if (!c) return eph('', { embeds: [errEmbed('⚙️ Thiếu cấu hình', 'Chưa cấu hình Database.')] });
    const rawId = String((body.data && body.data.custom_id) || '');
    const parts = rawId.split(':');
    const act = parts[1] || '';
    const personId = parts.slice(2).join(':');
    if (!G.ROSTER_BY_ID.has(personId)) {
      return eph('', { embeds: [errEmbed('❓ Không tìm thấy học sinh', 'Dữ liệu nút không hợp lệ.')] });
    }
    const by = whoOf(body);
    let banner = '';
    if (act === 'rot') {
      const r = await opRotateCode(G, c, personId, by);
      banner = '🎲 **Đã đổi sang mã 6 số mới:** **`' + r.code_fmt + '`** _(mã cũ đã hủy)_';
    } else if (act === 'lck') {
      const cur = await getLinkConfig(G, c, personId);
      const next = !cur.locked;
      await opSetLock(G, c, personId, next, by);
      banner = next ? '🔒 **Đã bật khóa bảo vệ:** chỉ OP mới thêm/đổi thiết bị được.' : '🔓 **Đã mở khóa:** học sinh có thể dùng mã 6 số.';
    } else if (act === 'rst') {
      const r = await opResetPerson(G, c, personId, by);
      banner = '🧹 **Đã gỡ ' + r.removed + ' thiết bị cũ & cấp mã mới:** **`' + r.code_fmt + '`**';
    } else {
      banner = '✅ Đã làm mới dữ liệu lúc ' + G.fmtVN(new Date().toISOString());
    }
    const ov = await buildAccountsOverview(G, c, personId);
    const item = ov.items.find(x => x.person_id === personId) || ov.items[0];
    const card = buildSinglePersonCard(item, banner);
    return { type: 7, data: { content: '', embeds: card.embeds, components: card.components } };
  }

  return { cmd, autocomplete, component };
}

module.exports = {
  defaultMaxDevices,
  syncSecret,
  cleanLinkCode,
  formatLinkCode,
  deriveLinkCode,
  safeEqStr,
  getLinkConfig,
  saveLinkConfig,
  getCodeForPerson,
  singlePersonId,
  collapseOwnersForAssign,
  ownersOfPerson,
  checkCodeRateLimit,
  recordFailedCode,
  clearCodeFailures,
  makeSyncToken,
  verifySyncToken,
  redeemSyncToken,
  resolveRosterPerson,
  buildAccountsOverview,
  opRotateCode,
  opSetLock,
  opAddDevice,
  opRemoveDevice,
  opResetPerson,
  commandSpec,
  forDiscord
};
