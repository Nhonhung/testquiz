const { JSDOM } = require('jsdom'); const fs = require('fs');
const SRC = fs.readFileSync(process.argv[2], 'utf8');
const UA = {
  s26: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
  s18: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1',
  zalo: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1 Zalo/24.1',
  crios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0 Mobile/15E148 Safari/604.1',
  and: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36'
};
const out = []; const rec = (n, ok, d) => out.push((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' <- ' + d));
async function run(ua, ls, opts) {
  const posts = [];
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://quiz.test/', userAgent: ua, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window; Object.defineProperty(w.navigator, 'userAgent', { value: ua, configurable: true }); for (const k in (ls || {})) w.localStorage.setItem(k, ls[k]);
  w.fetch = async (u, o) => { u = String(u); if (o && o.method === 'POST' && u.indexOf('/api/log') >= 0) posts.push(JSON.parse(o.body));
    const body = u.indexOf('/api/status') >= 0 ? { blocked: false, rename: false, vid: 'v'.repeat(12) } : {};
    return { ok: true, status: 200, json: async () => body, text: async () => '' }; };
  Object.defineProperty(w.navigator, 'maxTouchPoints', { value: 5 });
  w.eval(SRC); await new Promise(r => setTimeout(r, 1800));
  const shown = () => [...w.document.querySelectorAll('.zls-ov')].some(e => e.classList.contains('show') && e.querySelector('#zlsPS'));
  return { w, posts, shown };
}
(async () => {
  let r = await run(UA.s26, { zls_name: 'Huy 11a1' });
  rec('Safari 26 đã có tên: hiện hộp chọn đời iPhone', r.shown(), 'không hiện');
  rec('… log đầu chưa có device_pick', r.posts.length >= 1 && !r.posts[0].device_pick, JSON.stringify(r.posts[0] && r.posts[0].device_pick));
  // bấm Xác nhận khi chưa chọn → không đóng, không lưu
  r.w.document.querySelector('#zlsPOk').click(); rec('Xác nhận khi chưa chọn → không lưu, hộp còn', r.shown() && !r.w.localStorage.getItem('zls_dev_pick'), 'bị lưu/đóng');
  const sel = r.w.document.querySelector('#zlsPS'); sel.value = 'iPhone 13'; r.w.document.querySelector('#zlsPOk').click(); await new Promise(x => setTimeout(x, 300));
  rec('Chọn iPhone 13 → lưu zls_dev_pick, đóng hộp', r.w.localStorage.getItem('zls_dev_pick') === 'iPhone 13' && !r.shown());
  const last = r.posts[r.posts.length - 1];
  rec('… gửi log mới kèm device_pick="iPhone 13"', last && last.device_pick === 'iPhone 13' && last.subject === 'Cập nhật đời máy', JSON.stringify(last && [last.device_pick, last.subject]));
  r.w.close();
  r = await run(UA.s26, { zls_name: 'Huy 11a1', zls_dev_pick: 'iPhone 13' }); rec('Đã chọn rồi → không hỏi lại, log vẫn kèm device_pick', !r.shown() && r.posts[0] && r.posts[0].device_pick === 'iPhone 13', JSON.stringify(r.posts[0] && r.posts[0].device_pick)); r.w.close();
  r = await run(UA.s26, { zls_name: 'Huy 11a1' }); r.w.document.querySelector('#zlsPSk').click();
  rec('Bấm Bỏ qua → lưu mốc zls_dev_pick_skip, không lưu pick', !r.shown() && !!r.w.localStorage.getItem('zls_dev_pick_skip') && !r.w.localStorage.getItem('zls_dev_pick')); r.w.close();
  r = await run(UA.s26, { zls_name: 'Huy 11a1', zls_dev_pick_skip: String(Date.now() - 2 * 864e5) }); rec('Bỏ qua cách đây 2 ngày (<7) → chưa hỏi lại', !r.shown()); r.w.close();
  r = await run(UA.s26, { zls_name: 'Huy 11a1', zls_dev_pick_skip: String(Date.now() - 8 * 864e5) }); rec('Bỏ qua cách đây 8 ngày (>7) → hỏi lại', r.shown()); r.w.close();
  for (const [k, ua] of [['Safari 18', UA.s18], ['Zalo iOS (Version/26)', UA.zalo], ['Chrome iOS', UA.crios], ['Android', UA.and]]) {
    r = await run(ua, { zls_name: 'Huy 11a1' }); rec(k + ': không hiện hộp chọn', !r.shown()); r.w.close(); }
  r = await run(UA.s26, {}); rec('Safari 26 chưa có tên (đang hỏi tên): không hiện hộp chọn', !r.shown()); r.w.close();
  console.log(out.join('\n')); console.log('Tổng: ' + out.filter(x => x[0] === 'P').length + ' PASS / ' + out.filter(x => x[0] === 'F').length + ' FAIL'); process.exit(out.some(x => x[0] === 'F') ? 1 : 0);
})().catch(e => { console.error('LỖI', e); process.exit(2); });
