// GET  /api/status?vid=...&fp=...&hwfp=...  -> { blocked, reason, until, rename, bypass, vid, device, linked, owner_name, sync_token, ann, music }
// POST /api/status {action:'checkname', vid, fp, hwfp, name, link_code?} -> kiểm tra tên + liên kết tối đa 3 thiết bị/tên bằng mã xác nhận 6 số
// POST /api/status {action:'sync', vid, fp, sync_token}                  -> đồng bộ phiên đăng nhập liên web (gitdc <-> quizgame)
// POST /api/status {vid, ack:true, new_name, link_code?}                 -> xóa cờ "bắt nhập lại tên" khi tên mới hợp lệ
const G = require('./_lib/guard');
const A = require('./_lib/announce');
let M = null;
try { M = require('./_lib/music'); } catch (e) { M = null; }

function getMusic(c) {
  if (!M) { try { M = require('./_lib/music'); } catch (e) { return Promise.resolve(null); } }
  return M && typeof M.current === 'function' ? M.current(c).catch(() => null) : Promise.resolve(null);
}

function isPinnedRowValid(mine) {
  if (!mine) return false;
  const priv = /^b:/.test(String(mine.name_key || '')) || mine.via === 'bypass' || mine.via === 'admin';
  if (priv) return true;
  const a = G.analyzeName(mine.visitor_name || '');
  if (a.ok) return true;
  if (a.code === 'needtag' && String(mine.cands || '').split(';').some(x => (G.ROSTER_BY_ID.has(x) && G.ROSTER_BY_ID.get(x).tag) || (!G.ROSTER_BY_ID.has(x) && G.ROSTER.some(r => r.tag && r.norm === x)))) return true;
  return false;
}

module.exports = G.withFlush(async (req, res) => {
  const c = G.makeCtx(req);
  if (!c) { console.error('[status] THIẾU ENV → DATABASE_URL=' + (process.env.DATABASE_URL ? 'có' : 'KHÔNG') + ', NEON_URL=' + (process.env.NEON_URL ? 'có' : 'không') + ', NEON_SERVICE_KEY=' + (process.env.NEON_SERVICE_KEY ? 'có' : 'không') + '. Hãy đặt DATABASE_URL (Neon, Production) rồi Redeploy'); return res.status(500).json({ error: 'missing env', need: ['DATABASE_URL'] }); }
  res.setHeader('Cache-Control', 'no-store');
  const ip = c.ip || '';

  try {
    if (req.method === 'GET') {
      const q = req.query || {};
      const vid = await G.resolveVid(c, req, res, q.vid);
      const fp = G.cleanFp(q.fp);
      const hwfp = G.cleanFp(q.hwfp);
      const enc = encodeURIComponent;
      const [st, rr, wi, ann, mineRows, music] = await Promise.all([
        G.banStatus(c, vid, fp, ip),
        G.sget(c, 'rename_flags?select=visitor_id&visitor_id=eq.' + enc(vid) + '&limit=1').catch(() => []),
        G.whiteInfo(c, ip, vid, ''),
        A.listActive(c).catch(() => []),
        G.sget(c, 'name_owners?select=vid,visitor_name,name_key,cands,via&vid=eq.' + enc(vid) + '&limit=1').catch(() => []),
        getMusic(c)
      ]);
      const hasRename = rr.length > 0;
      const mine = !hasRename && mineRows[0] && isPinnedRowValid(mineRows[0]) ? mineRows[0] : null;
      const ownerName = mine ? (mine.visitor_name || '') : '';
      const personId = mine ? (G.L.singlePersonId(mine) || (/^b:/.test(String(mine.name_key || '')) ? mine.name_key : '')) : '';
      const syncToken = mine && ownerName ? G.L.makeSyncToken(G, { personId, visitorName: ownerName, vid }) : '';
      if (!st.blocked) await G.touchDevice(c, vid, fp, ip, ownerName, st, hwfp);
      return res.status(200).json({
        blocked: !!st.blocked, reason: st.reason || '', until: st.until || null,
        rename: hasRename, bypass: !!wi.device,
        vid: G.tokenFor(vid), device: vid,
        linked: !!mine, owner_name: ownerName, person_id: personId,
        sync_token: syncToken || undefined,
        ann: ann, music: music || null
      });
    }

    if (req.method === 'POST') {
      let b = req.body;
      if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
      b = b || {};
      const vid = await G.resolveVid(c, req, res, b.vid);
      const fp = G.cleanFp(b.fp);
      const hwfp = G.cleanFp(b.hwfp);
      const newName = G.cut(b.name || b.new_name, 60);

      if (b.action === 'sync') {
        const sRes = await G.L.redeemSyncToken(G, c, { vid, fp, ip, syncToken: String(b.sync_token || '') });
        return res.status(200).json(Object.assign({}, sRes, { vid: G.tokenFor(vid), device: vid }));
      }

      if (b.action === 'checkname') {
        const st = await G.banStatus(c, vid, fp, ip);
        if (st.blocked) return res.status(200).json({ ok: false, code: 'banned', until: st.until || null, message: st.reason || '', vid: G.tokenFor(vid), device: vid });
        const v = await G.judgeName(c, { vid, fp, hwfp, ip, name: newName, link_code: b.link_code }, { ban: true });
        if (v.ok) {
          await G.touchDevice(c, vid, fp, ip, v.owner_name || newName, st, hwfp).catch(() => {});
        } else {
          await G.touchDevice(c, vid, fp, ip, '', st, hwfp).catch(() => {});
        }
        return res.status(200).json({
          ok: !!v.ok, code: v.code || '', message: v.message || '', vid: G.tokenFor(vid), device: vid,
          until: v.ban ? v.ban.until : null, level: v.ban ? v.ban.level : null, options: v.options || undefined,
          first_link: v.first_link || undefined,
          linked: !!(v.ok && (v.pinned || v.bypass || v.linked)),
          owner_name: v.owner_name || (v.ok ? newName : ''),
          person_id: v.person_id || undefined,
          link_code: v.link_code || undefined,
          link_code_fmt: v.link_code_fmt || undefined,
          need_link_code: v.need_link_code || undefined,
          op_required: v.op_required || undefined,
          device_count: v.device_count || undefined,
          max_devices: v.max_devices || undefined,
          sync_token: v.sync_token || undefined
        });
      }

      if (b.ack) {
        if (!newName) return res.status(400).json({ ok: false, code: 'noname', message: 'Thiếu tên mới.' });
        {
          const v = await G.judgeName(c, { vid, fp, hwfp, ip, name: newName, link_code: b.link_code }, { ban: true });
          if (!v.ok) return res.status(409).json({ ok: false, code: v.code, message: v.message, options: v.options || undefined, need_link_code: v.need_link_code || undefined, device: vid });
        }
        let flag = null;
        try { flag = (await G.sget(c, 'rename_flags?select=visitor_name&visitor_id=eq.' + encodeURIComponent(vid) + '&limit=1'))[0] || null; } catch (e) {}
        await fetch(c.base + 'rename_flags?visitor_id=eq.' + encodeURIComponent(vid), { method: 'DELETE', headers: c.H });
        if (flag && newName) G.webhook({ title: G.CONFIG.prefix + '✅ Đã nhập lại tên', color: 0x2a9d5c, timestamp: c.nowIso, fields: [
          { name: 'Tên cũ', value: flag.visitor_name || '—', inline: true }, { name: 'Tên mới', value: newName, inline: true },
          { name: 'IP', value: G.code(ip), inline: true }, { name: '🔑 Mã máy', value: G.code(vid) } ] });
        if (newName) {
          await fetch(c.base + 'access_logs?visitor_id=eq.' + encodeURIComponent(vid), {
            method: 'PATCH', headers: c.H, body: JSON.stringify({ visitor_name: newName })
          });
          await G.recordDevice(c, vid, fp, ip, newName, hwfp);
        }
      }
      return res.status(204).end();
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).end();
  } catch (e) {
    console.error('[status] lỗi → fail-open (mọi ban tạm thời vô hiệu):', e && e.message);
    return res.status(200).json({ blocked: false, rename: false, bypass: false });
  }
});
