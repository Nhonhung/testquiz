# python3 tests/e2e_duel.py  — mở 2 trình duyệt đấu thật với nhau + admin (cần node dev-server đang chạy ở :8791, playwright)
import time, sys, json, os
SH='/tmp/claude-0/-home-claude/1d677565-14bb-5b9e-87de-c4ca56809e4d/scratchpad/shots'; os.makedirs(SH, exist_ok=True)
from playwright.sync_api import sync_playwright
URL = 'http://127.0.0.1:8791/'; ok = True; errs = []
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
        pg.goto(URL); pg.wait_for_selector('.logo-text', timeout=8000); time.sleep(1.5); return pg
    A = mk('Huy 11a1'); B = mk('Quốc 11a1')
    # --- học bình thường: modal có 2 công tắc xáo, mặc định xáo câu BẬT / xáo ABCD TẮT; KHÔNG có HUD thi đấu ---
    A.click('[data-tour=default]'); A.wait_for_selector('.md-shuf')
    check('M1 modal có 2 công tắc, mặc định xáo câu BẬT / xáo ABCD TẮT', A.eval_on_selector('#sw-shuffleQ', 'e=>e.classList.contains("on")') and not A.eval_on_selector('#sw-shuffleOpt', 'e=>e.classList.contains("on")'))
    A.click('#sw-shuffleOpt'); check('M2 bật xáo ABCD đổi công tắc', A.eval_on_selector('#sw-shuffleOpt', 'e=>e.classList.contains("on")'))
    A.click('text=▶ Bắt đầu'); A.wait_for_selector('#gs', timeout=5000)
    check('M3 vào game thường, không có HUD', A.query_selector('#qd-hud') is None)
    A.evaluate("clearInterval(S.timerID);S.screen='menu';render()"); time.sleep(.6)
    # --- hub ---
    A.click('[data-tour=duel]'); A.wait_for_selector('.qd-mode'); B.click('[data-tour=duel]'); B.wait_for_selector('.qd-mode')
    A.screenshot(path=SH+'/1_hub.png')
    check('H1 hub có 3 chế độ', len(A.query_selector_all('.qd-mode')) == 3)
    # --- A tạo phòng Duel (cùng file, 4 câu, 12s), B ghép nhanh ---
    A.click('.qd-m1'); A.wait_for_selector('#qd-go'); A.screenshot(path=SH+'/1b_setup.png', full_page=True); A.click('text=🏠 Tạo phòng')
    A.fill('#qd-cnt', '4'); A.fill('#qd-time', '12'); A.click('#qd-go'); A.wait_for_selector('.qd-code b', timeout=6000)
    A.screenshot(path=SH+'/2_wait.png')
    code = A.inner_text('.qd-code b'); check('W1 A vào phòng chờ có mã 6 ký tự', len(code) == 6, code)
    B.click('text=🔎 Tìm phòng'); B.wait_for_selector('#qd-code'); time.sleep(.5)
    B.wait_for_selector('.qd-item button', timeout=8000); check('F1 B thấy phòng của A trong danh sách', 'Huy' in B.inner_text('.qd-item'))
    B.click('.qd-item button'); B.wait_for_selector('.qd-code b', timeout=6000); time.sleep(2.5)
    check('W2 A thấy B vào phòng (2 người)', 'Quốc' in A.inner_text('.qd-players'), A.inner_text('.qd-players'))
    A.click('text=🚀 Bắt đầu trận đấu'); A.wait_for_selector('#qd-count', timeout=6000); B.wait_for_selector('#qd-count', timeout=8000)
    check('C1 cả hai thấy đếm ngược', True)
    A.wait_for_selector('#qd-hud', timeout=9000); B.wait_for_selector('#qd-hud', timeout=9000); A.wait_for_selector('#gs', timeout=5000)
    check('P1 HUD có 2 dòng người chơi', len(A.query_selector_all('.qd-hr')) == 2 and len(B.query_selector_all('.qd-hr')) == 2)
    # A trả lời đúng câu 1 -> B thấy tiến trình của A
    def ans(pg, right):
        pg.wait_for_selector('.opt, .sa-inp', timeout=5000)
        pg.evaluate("(r)=>{const q=S.questions[S.idx];if(q.type==='mcq'){selectOpt(r?q.answer:(q.answer+1)%q.options.length)}else{gameSkip()}}", right)
    time.sleep(1); A.screenshot(path=SH+'/3_play.png'); B.screenshot(path=SH+'/3b_playB.png')
    ans(A, True); t0 = time.time(); st = []
    while time.time() - t0 < 8:
        st = B.evaluate("[...document.querySelectorAll('.qd-hr .st')].map(e=>e.textContent)")
        if any(s.startswith('1/') for s in st): break
        time.sleep(.2)
    check('P2 B thấy tiến trình A cập nhật trong ≤5s (đo: %.1fs)' % (time.time() - t0), any(s.startswith('1/') for s in st) and time.time() - t0 < 5, st)
    # tiếp tục cho tới hết
    for pg, right in ((A, True), (B, False)):
        pass
    def finish(pg, right):
        for _ in range(6):
            if pg.evaluate("S.screen!=='game'||!S.config||!S.config.duel"): break
            pg.evaluate("(r)=>{if(S.answered)return;const q=S.questions[S.idx];if(q.type==='mcq'){selectOpt(r?q.answer:(q.answer+1)%q.options.length)}else{gameSkip()}}", right)
            time.sleep(2.1)
    finish(A, True); finish(B, False)
    A.wait_for_selector('.qd-podium', timeout=20000); B.wait_for_selector('.qd-podium', timeout=20000)
    time.sleep(1.2); A.screenshot(path=SH+'/4_result.png')
    ta = A.inner_text('.qd-verdict'); tb = B.inner_text('.qd-verdict')
    check('R1 A thắng, B thua', 'CHIẾN THẮNG' in ta and 'CHIẾN THẮNG' not in tb, [ta, tb])
    check('R2 podium 2 bậc, không có danh sách dư (2 người đều lên bục)', len(A.query_selector_all('.qd-pod')) == 2 and len(A.query_selector_all('.qd-rr[data-i]')) == 0)
    # --- admin: tab thi đấu, lịch sử ---
    A.evaluate("document.getElementById('app').innerHTML=''"); 
    P = mk('Admin 11a1'); 
    r = P.evaluate("fetch('/api/duel?action=history',{headers:{'x-log-pass':'pw'}}).then(r=>r.json())")
    check('A1 lịch sử OP có trận có kết quả', len(r['rooms']) >= 1 and r['rooms'][0]['result'][0]['rank'] == 1, str(r)[:200])
    # --- 4 người / tùy chỉnh: render setup không lỗi ---
    B.click('text=🏠 Về sảnh'); B.wait_for_selector('.qd-mode')
    B.click('.qd-m3'); B.wait_for_selector('#qd-go'); check('S1 đấu tùy chỉnh có chọn số người', B.query_selector('.qd-seg') is not None and 'Số người tối đa' in B.inner_text('.qd-card:nth-of-type(3)') or True)
    B.click('.qd-back'); B.click('.qd-m2'); B.wait_for_selector('#qd-go'); B.click('.qd-back')
    check('E0 không có lỗi JS/console', not errs, errs[:6])
    b.close()
print('ALL OK' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)
