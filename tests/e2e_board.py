# python3 tests/e2e_board.py  — kiểm thử giao diện BXH trực tiếp (3 chế độ) + bảng kết quả (podium 4 bậc + danh sách)
# Không cần server: nạp qm-duel.js/css vào trang trống, bơm dữ liệu giả 2/5/10/42/60/100 người, mở "móc kiểm thử" chỉ tồn tại trong file tạm.
import os, re, sys, json, tempfile, time
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
tmp = tempfile.mkdtemp()
js = open(ROOT + '/qm-duel.js', encoding='utf-8').read()
i = js.rindex('})();')
js = js[:i] + "window.__T={D:D,hudShow:hudShow,hudUpdate:hudUpdate,hudHide:hudHide,vResult:vResult,applyRoom:applyRoom,resApply:resApply};\n" + js[i:]
open(tmp + '/qm-duel.js', 'w', encoding='utf-8').write(js)
open(tmp + '/qm-duel.css', 'w', encoding='utf-8').write(open(ROOT + '/qm-duel.css', encoding='utf-8').read())
open(tmp + '/t.html', 'w', encoding='utf-8').write('''<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<style>:root{--bg:#070b14;--card:#111827;--border:#1e2d45;--border2:#2a3f5f;--text:#e8f0fe;--muted:#64748b;--r:16px;--font:sans-serif}
html,body{margin:0;background:var(--bg);color:var(--text);overflow-x:hidden;font:15px/1.6 var(--font)}.inp{font:inherit}</style>
<link rel=stylesheet href="qm-duel.css"></head><body><div id=app></div>
<script>
var S={config:{duel:true},score:0,streak:0,results:[],idx:0,questions:[]},QS={getAll:()=>[]},DEFAULT_QS=[],$app=document.getElementById('app');
function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
function uiToast(){}function setScreen(){}function qmShuffle(a){return a}function qmShuffleOpts(a){return a}function qmPrepPool(a){return a}
var SFX=new Proxy({},{get:()=>()=>{}});function launchConfetti(){}function startGame(){}
</script><script src="qm-duel.js"></script></body></html>''')
ok = True; errs = []
def check(name, cond, info=''):
    global ok; print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else '   <- ' + str(info))); ok = ok and bool(cond)

def mkplayers(n, me_rank):
    ps = []
    for k in range(n):   # người thứ k có điểm giảm dần => live rank = k+1
        ps.append({'pid': 'p%03d' % k, 'name': 'Người chơi %d 11a1' % (k + 1), 'total': 10, 'idx': max(0, 10 - k % 10), 'score': max(0, 100 - k), 'streak': k % 6,
                   'finished': k % 7 == 3, 'online': k % 9 != 5, 'left': False, 'host': k == 0, 'elapsed': 30 + k if k % 7 == 3 else None})
    return ps, 'p%03d' % (me_rank - 1)

def setup(pg, n, me_rank, rid=None):
    ps, me = mkplayers(n, me_rank)
    pg.evaluate("""([ps,me,n,rid])=>{const T=window.__T,D=T.D;T.hudHide();document.documentElement.classList.add('qd-play');
      D.view='play';D.finishing=false;D.me=me;const mp=ps.find(p=>p.pid===me);S.score=mp.score;S.streak=mp.streak;S.idx=mp.idx;S.answered=false;S.results=new Array(mp.idx).fill({});T.applyRoom({room:{id:rid,mode:'custom',capacity:n,status:'playing',settings:{count:10},maxcap:100},players:ps,me:me});T.hudShow();}""", [ps, me, n, rid or ('R%d' % n)])
    return ps, me

def vis_rows(pg):
    return pg.evaluate("[...document.querySelectorAll('#qd-hud .qd-hr:not(.qd-hh)')].filter(r=>r.offsetParent!==null&&getComputedStyle(r).display!=='none').map(r=>[r.dataset.p,r.querySelector('.rk').textContent.trim()])")
def total_rows(pg): return pg.evaluate("document.querySelectorAll('#qd-hud .qd-hr:not(.qd-hh)').length")
def setmode(pg, m): pg.evaluate("m=>window.QMD.hudMode(m)", m); time.sleep(.05)
def noover(pg): return pg.evaluate("document.documentElement.scrollWidth<=innerWidth+1 && document.body.scrollWidth<=innerWidth+1")

with sync_playwright() as p:
    b = p.chromium.launch()
    for (W, H, tag) in [(1000, 800, 'PC'), (390, 780, 'ĐT')]:
        ctx = b.new_context(viewport={'width': W, 'height': H}, has_touch=(tag == 'ĐT'))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto('file://' + tmp + '/t.html'); time.sleep(.3)
        for n in [2, 5, 10, 42, 60, 100]:
            me_rank = min(n, 12) if n >= 12 else n
            ps, me = setup(pg, n, me_rank)
            check('%s A%d: đủ %d hàng trong DOM (không mất người)' % (tag, n, n), total_rows(pg) == n, total_rows(pg))
            v = vis_rows(pg); check('%s A%d Top5 hiển thị %d người' % (tag, n, min(5, n)), len(v) == min(5, n), len(v))
            check('%s A%d Top5 đúng thứ tự hạng 1..%d' % (tag, n, min(5, n)), [r[1] for r in v] == ['🥇', '🥈', '🥉', '4', '5'][:min(5, n)], v)
            setmode(pg, 'me'); v = vis_rows(pg)
            check('%s A%d Chỉ mình bạn: 1 hàng, đúng hạng thực (%d)' % (tag, n, me_rank), len(v) == 1 and v[0][0] == me and (v[0][1] == str(me_rank) or (me_rank <= 3 and v[0][1] in '🥇🥈🥉')), v)
            setmode(pg, 'all'); v = vis_rows(pg)
            check('%s A%d Mở rộng: đủ %d người' % (tag, n, n), len(v) == n, len(v))
            check('%s A%d Mở rộng: không tràn trang' % (tag, n), noover(pg))
            r = pg.evaluate("(()=>{const h=document.getElementById('qd-hud').getBoundingClientRect(),s=document.querySelector('#qd-hud .qd-hs');return {right:h.right,w:innerWidth,h:h.height,vh:innerHeight,vs:s.scrollHeight>s.clientHeight,hs:s.scrollWidth>s.clientWidth}})()")
            check('%s A%d Mở rộng: HUD nằm trong khung (right<=%d, cao<=60%%)' % (tag, n, W), r['right'] <= r['w'] + 1 and r['h'] <= r['vh'] * .62, r)
            if n >= 20: check('%s A%d Mở rộng: có cuộn dọc riêng' % (tag, n), r['vs'], r)
            check('%s A%d hạng không đổi khi chuyển chế độ (cùng người cùng hạng)' % (tag, n), dict(vis_rows(pg))[me] == (['🥇', '🥈', '🥉'] + [str(i) for i in range(4, 200)])[me_rank - 1])
            if n == 42:
                # cuộn ngang: hạng + tên dính trái; cuộn dọc + cập nhật không reset vị trí
                pg.evaluate("(()=>{const s=document.querySelector('#qd-hud .qd-hs');s.scrollLeft=150;s.scrollTop=120})()"); time.sleep(.05)
                st = pg.evaluate("(()=>{const s=document.querySelector('#qd-hud .qd-hs'),sr=s.getBoundingClientRect(),row=[...document.querySelectorAll('#qd-hud .qd-hr:not(.qd-hh)')][10];const rk=row.querySelector('.rk').getBoundingClientRect(),nm=row.querySelector('.nm').getBoundingClientRect();return {sl:s.scrollLeft,st:s.scrollTop,rk:rk.left-sr.left,nm:nm.left-sr.left}})()")
                check('%s C15 cuộn ngang: Hạng+Tên vẫn dính ở mép trái (PC vừa khung nên không cần cuộn ngang)' % tag, (st['sl'] > 0 or tag == 'PC') and st['rk'] < 8 and st['nm'] < 50, st)
                pg.evaluate("(()=>{const D=window.__T.D;D.players.forEach((p,i)=>{if(i%3==0){p.idx=Math.min(10,p.idx+1);p.score+=1}});window.__T.hudUpdate()})()")
                st2 = pg.evaluate("(()=>{const s=document.querySelector('#qd-hud .qd-hs');return {sl:s.scrollLeft,st:s.scrollTop}})()")
                check('%s C18 cập nhật điểm không reset vị trí cuộn' % tag, abs(st2['sl'] - st['sl']) < 2 and abs(st2['st'] - st['st']) < 2, (st, st2))
                # người rời phòng
                pg.evaluate("(()=>{const D=window.__T.D;D.players[3].left=true;window.__T.hudUpdate()})()")
                sm = pg.evaluate("document.querySelector('#qd-hud .qd-hsum').textContent")
                check('%s D11 người rời phòng: bộ đếm giảm còn 41/42' % tag, sm.startswith('41/42'), sm)
                rk4 = pg.evaluate("document.querySelector('#qd-hud [data-p=p003] .rk').textContent")
                check('%s D11b người rời hiện "–", người sau được đẩy hạng lên' % tag, rk4 == '–' and dict(vis_rows(pg))['p004'] == '4', (rk4, dict(vis_rows(pg)).get('p004')))
                # chuyển phòng
                pg.evaluate("(()=>{const T=window.__T;T.applyRoom({room:{id:'OTHER',mode:'custom',capacity:3,status:'playing',settings:{count:10}},players:[{pid:'z1',name:'Z1',total:10,idx:1,score:1,streak:0,online:true},{pid:'z2',name:'Z2',total:10,idx:0,score:0,streak:0,online:true}],me:'z1'});T.hudShow()})()")
                check('%s B10 chuyển phòng: chỉ còn dữ liệu phòng mới, chế độ về mặc định' % tag, total_rows(pg) == 2 and pg.evaluate("document.getElementById('qd-hud').dataset.mode") == 'top5', total_rows(pg))
        # trạng thái dịu + không nhầm: Mở rộng hiển thị nhãn trạng thái khác nhau
        setup(pg, 20, 4); setmode(pg, 'all')
        labs = pg.evaluate("[...new Set([...document.querySelectorAll('#qd-hud .qd-hr:not(.qd-hh) .c.ss')].map(e=>e.textContent))]")
        check('%s F phân biệt trạng thái: %s' % (tag, labs), len(labs) >= 3, labs)
        ops = pg.evaluate("[...document.querySelectorAll('#qd-hud .qd-hr:not(.qd-hh):not(.me)')].map(r=>+getComputedStyle(r).opacity)")
        check('%s F làm mờ nhẹ trong 0.65–1 (không ẩn)' % tag, min(ops) >= .64 and max(ops) <= 1, (min(ops), max(ops)))
        ctx.close()

    # ---------------- KẾT QUẢ ----------------
    def mkres(n, forfeits=0, me_rank=1):
        r = []
        for k in range(n):
            ff = k >= n - forfeits
            r.append({'pid': 'p%03d' % k, 'name': 'Người chơi %d 11a1' % (k + 1), 'score': 0 if ff else 100 - k, 'total': 10, 'idx': 10 if not ff else 3, 'streak': k % 5, 'elapsed': None if ff else 30 + k, 'finished': not ff, 'forfeit': ff, 'rank': k + 1})
        return r, 'p%03d' % (me_rank - 1)
    for (W, H, tag) in [(1000, 800, 'PC'), (390, 780, 'ĐT')]:
        ctx = b.new_context(viewport={'width': W, 'height': H}, has_touch=(tag == 'ĐT')); pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.goto('file://' + tmp + '/t.html'); time.sleep(.3)
        def show(n, forfeits=0, me_rank=1):
            res, me = mkres(n, forfeits, me_rank)
            pg.evaluate("""([res,me,n])=>{const T=window.__T,D=T.D;T.hudHide();D.me=me;D.room={id:'RX',mode:'custom',capacity:n,settings:{count:10}};D.res=res;D.resOpen=false;D.resQ='';
              const m=res.find(r=>r.pid===me)||{};D.verdict={rank:m.rank,n:res.length,win:m.rank===1};
              document.getElementById('app').innerHTML='<div class="screen qd" style="max-width:560px">'+T.vResult()+'</div>';}""", [res, me, n]); time.sleep(.9)
        for n in [2, 3, 4, 5, 42, 60, 100]:
            show(n, 0, min(n, 9))
            pod = pg.evaluate("[...document.querySelectorAll('.qd-podium .qd-pod')].map(e=>e.querySelector('.blk').textContent)")
            rows = pg.evaluate("document.querySelectorAll('#qd-rl .qd-rr[data-i]').length")
            check('%s G%d: podium %d bậc, danh sách %d người' % (tag, n, min(4, n), n - min(4, n)), len(pod) == min(4, n) and rows == n - min(4, n), (pod, rows))
            check('%s G%d: không có bậc thứ 5+' % (tag, n), pg.evaluate("document.querySelectorAll('.qd-pod.p5,.qd-pod.p6').length") == 0 and sorted(pod) == [str(i) for i in range(1, min(4, n) + 1)], pod)
            check('%s G%d: không tràn trang, podium không vỡ' % (tag, n), noover(pg) and pg.evaluate("(()=>{const r=document.querySelector('.qd-podium').getBoundingClientRect();return r.right<=innerWidth&&r.height<260})()"))
            if n >= 42:
                before = pg.evaluate("document.querySelector('.qd-podium').getBoundingClientRect().height")
                pg.evaluate("window.QMD.resToggle()"); time.sleep(.1)
                after = pg.evaluate("document.querySelector('.qd-podium').getBoundingClientRect().height")
                check('%s H%d: mở rộng danh sách không đổi podium' % (tag, n), abs(before - after) < 1)
                sc = pg.evaluate("(()=>{const s=document.querySelector('#qd-rl .qd-hs');s.scrollLeft=120;s.scrollTop=90;const sr=s.getBoundingClientRect(),row=document.querySelectorAll('#qd-rl .qd-rr[data-i]')[5];const a=row.querySelector('.rk').getBoundingClientRect(),c=row.querySelector('.nm').getBoundingClientRect();return {v:s.scrollHeight>s.clientHeight,h:s.scrollWidth>s.clientWidth,rk:a.left-sr.left,nm:c.left-sr.left,ph:s.clientHeight<=Math.max(480,innerHeight*.6)+2}})()")
                check('%s H%d: cuộn dọc độc lập + cuộn ngang, Hạng/Tên dính trái, cao có giới hạn' % (tag, n), sc['v'] and sc['h'] and sc['rk'] < 8 and sc['nm'] < 52 and sc['ph'], sc)
                if tag == 'PC':
                    s_before = pg.evaluate("(()=>{const s=document.querySelector('#qd-rl .qd-hs');s.scrollLeft=0;return s.scrollLeft})()")
                    bb = pg.evaluate("(()=>{const r=document.querySelector('#qd-rl .qd-hs').getBoundingClientRect();return [r.left+200,r.top+120]})()")
                    pg.mouse.move(bb[0], bb[1]); pg.mouse.down(); pg.mouse.move(bb[0] - 90, bb[1] - 30, steps=5); pg.mouse.up()
                    s_after = pg.evaluate("document.querySelector('#qd-rl .qd-hs').scrollLeft")
                    check('%s I: kéo ngang bằng chuột hoạt động' % tag, s_after > 40, (s_before, s_after))
                q = pg.evaluate("(()=>{const i=document.querySelector('.qd-rl-q');return !!i})()")
                check('%s J%d: có ô tìm kiếm khi >10 người' % (tag, n), q)
                pg.fill('.qd-rl-q', 'nguoi choi 77') if n >= 100 else pg.fill('.qd-rl-q', 'nguoi choi 30')
                shown = pg.evaluate("[...document.querySelectorAll('#qd-rl .qd-rr[data-i]')].filter(r=>!r.classList.contains('hid')).map(r=>r.querySelector('.nm').title)")
                check('%s J%d: tìm kiếm không dấu/hoa thường' % (tag, n), len(shown) >= 1 and all('30' in s or '77' in s for s in shown) and len(shown) < 5, shown)
        # đồng hạng điểm + người bỏ cuộc không lên bục
        show(6, 2, 1)
        pod = pg.evaluate("document.querySelectorAll('.qd-podium .qd-pod').length"); rows = pg.evaluate("document.querySelectorAll('#qd-rl .qd-rr[data-i]').length")
        check('%s K: 6 người, 2 bỏ cuộc → podium 4 + danh sách 2 (bỏ cuộc nằm trong danh sách, không mất ai)' % tag, pod == 4 and rows == 2, (pod, rows))
        show(3, 1, 1); pod = pg.evaluate("document.querySelectorAll('.qd-podium .qd-pod').length"); rows = pg.evaluate("document.querySelectorAll('#qd-rl .qd-rr[data-i]').length")
        check('%s K2: 3 người, 1 bỏ cuộc → podium 2 + danh sách 1' % tag, pod == 2 and rows == 1, (pod, rows))
        ctx.close()
    b.close()
print('PAGE ERRORS:', errs[:5] if errs else 'none'); ok = ok and not errs
print('ALL PASS' if ok else 'SOME FAIL'); sys.exit(0 if ok else 1)
