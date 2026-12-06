# python3 tests/e2e_duel2.py — mời theo tên · mỗi người một file · đấu 4 người · bỏ cuộc · panel OP (dev-server :8791)
import time, sys, os
from playwright.sync_api import sync_playwright
URL = 'http://127.0.0.1:8791/'; ok = True; errs = []
SH='/tmp/claude-0/-home-claude/1d677565-14bb-5b9e-87de-c4ca56809e4d/scratchpad/shots'; os.makedirs(SH, exist_ok=True)
def check(name, cond, info=''):
    global ok; print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else '   <- ' + str(info))); ok = ok and bool(cond)
with sync_playwright() as p:
    b = p.chromium.launch()
    def mk(name, w=420, h=860):
        ctx = b.new_context(viewport={'width': w, 'height': h}, extra_http_headers={'x-test-ip': '27.79.122.89'})
        ctx.add_init_script("try{localStorage.setItem('zls_name','%s');localStorage.setItem('qm_tour_v1','done')}catch(e){}" % name)
        pg = ctx.new_page()
        pg.on('pageerror', lambda e, n=name: errs.append(n + ': ' + str(e)))
        pg.on('console', lambda m, n=name: errs.append(n + ' console: ' + m.text) if m.type == 'error' and 'fonts.g' not in m.text and 'ERR_' not in m.text and 'Failed to load resource' not in m.text else None)
        pg.goto(URL); pg.wait_for_selector('.logo-text', timeout=8000); time.sleep(1.4); return pg
    def hub(pg): pg.click('[data-tour=duel]'); pg.wait_for_selector('.qd-mode')
    P = [mk('Huy 11a1'), mk('Quốc 11a1'), mk('Linh 11a1'), mk('Mai 11a1')]
    for pg in P: hub(pg)
    # --- 1) mời theo tên + mỗi người một file ---
    A, B = P[0], P[1]
    A.click('.qd-m1'); A.wait_for_selector('#qd-go'); A.click('text=👤 Mời theo tên'); A.fill('#qd-inv', 'Quốc 11a1'); A.click('text=🗂 Mỗi người một file'); A.fill('#qd-cnt', '3'); A.fill('#qd-time', '10')
    A.click('#qd-go'); A.wait_for_selector('.qd-code b', timeout=6000)
    B.click('.qd-refresh') if B.query_selector('.qd-refresh') else B.click('text=🔄 Làm mới'); B.wait_for_selector('.qd-invite', timeout=8000)
    check('I1 B nhận được lời thách đấu của Huy', 'Huy' in B.inner_text('.qd-invite'))
    check('I2 người lạ (Linh) không thấy lời mời', P[2].query_selector('.qd-invite') is None)
    B.click('.qd-invite button'); B.wait_for_selector('.qd-code b', timeout=6000); time.sleep(2.5)
    check('I3 phòng khác file: hiện chọn file + cả hai sẵn sàng', B.query_selector('select.qd-sel') is not None and A.inner_text('.qd-players').count('Sẵn sàng') == 2, A.inner_text('.qd-players'))
    A.screenshot(path=SH + '/5_wait_difffile.png', full_page=True)
    A.click('text=🚀 Bắt đầu trận đấu'); A.wait_for_selector('#gs', timeout=15000); B.wait_for_selector('#gs', timeout=15000)
    check('I4 vào trận file khác nhau, mỗi người đủ 3 câu', A.evaluate('S.questions.length') == 3 and B.evaluate('S.questions.length') == 3)
    # B bỏ cuộc -> A thắng
    B.evaluate("S.config.duel&&QMD.quit()"); time.sleep(.3); B.click('.modal button:has-text("Đồng ý")'); B.wait_for_selector('.qd-mode', timeout=6000)
    check('Q1 B bỏ cuộc → về sảnh, HUD biến mất', B.query_selector('#qd-hud') is None)
    for _ in range(4):
        if A.evaluate("S.screen!=='game'"): break
        A.evaluate("if(!S.answered){const q=S.questions[S.idx];if(q.type==='mcq')selectOpt(q.answer);else gameSkip()}"); time.sleep(2.2)
    A.wait_for_selector('.qd-verdict', timeout=20000)
    check('Q2 A thắng vì đối thủ bỏ cuộc', 'bỏ cuộc' in A.inner_text('.qd-verdict') or 'CHIẾN THẮNG' in A.inner_text('.qd-verdict'), A.inner_text('.qd-verdict'))
    # --- 2) đấu 4 người: 3 người vào (A tạo, B,C join bằng mã) ---
    hub_btn = lambda pg: (pg.click('text=🏠 Về sảnh') if pg.query_selector('text=🏠 Về sảnh') else None)
    hub_btn(A); A.wait_for_selector('.qd-mode')
    A.click('.qd-m2'); A.wait_for_selector('#qd-go'); A.click('text=🏠 Tạo phòng'); A.fill('#qd-cnt', '3'); A.click('#qd-go'); A.wait_for_selector('.qd-code b', timeout=6000)
    code = A.inner_text('.qd-code b')
    for pg in (B, P[2], P[3]):
        pg.click('text=🔎 Tìm phòng'); pg.wait_for_selector('#qd-code'); pg.fill('#qd-code', code); pg.click('text=Vào >> nth=0'); pg.wait_for_selector('.qd-code b', timeout=6000)
    time.sleep(2.5)
    check('F1 4 người trong phòng', A.inner_text('.qd-players').count('Huy') + A.inner_text('.qd-players').count('Quốc') + A.inner_text('.qd-players').count('Linh') + A.inner_text('.qd-players').count('Mai') == 4, A.inner_text('.qd-players'))
    A.click('text=🚀 Bắt đầu trận đấu')
    for pg in P: pg.wait_for_selector('#qd-hud', timeout=15000)
    time.sleep(1); check('F2 HUD 4 dòng', len(P[1].query_selector_all('.qd-hr')) == 4)
    # --- 3) panel OP đọc trực tiếp ---
    A.evaluate("document.body.insertAdjacentHTML('beforeend','<div id=adm style=\"position:fixed;inset:0;z-index:99999;background:#0d1220;overflow:auto;padding:12px\"></div>');QMD.mountAdmin(document.getElementById('adm'),()=>'pw');QMD.adminOpen()")
    A.wait_for_selector('.qa-room.live', timeout=8000); time.sleep(.5)
    check('O1 OP thấy phòng đang đấu với 4 người', len(A.query_selector_all('.qa-room.live .qa-pl')) == 4, A.inner_text('#adm')[:200])
    A.screenshot(path=SH + '/6_admin_live.png')
    A.evaluate("QMD.adminClose()")
    check('E0 không có lỗi JS/console', not errs, errs[:6])
    b.close()
print('ALL OK' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)
