import asyncio, sys, json
from playwright.async_api import async_playwright
URL='file:///home/claude/work/quizgame/quizgame.html'
MK="""(n)=>{const c=document.createElement('canvas');c.width=900;c.height=900;const x=c.getContext('2d');const id=x.createImageData(900,900);for(let i=0;i<id.data.length;i++)id.data[i]=Math.random()*255;x.putImageData(id,0,0);const u=c.toDataURL('image/png');return Array.from({length:n},()=>u);}"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); ctx=await b.new_context(); page=await ctx.new_page()
        errs=[]; page.on('pageerror',lambda e:errs.append(str(e))); page.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
        await page.goto(URL); await page.wait_for_timeout(800)
        imgs=await page.evaluate(MK,6)
        r=await page.evaluate("""async(imgs)=>{const out=[];for(const n of ['Lịch sử','Địa lý','Sinh']){const qs=imgs.map((u,i)=>({id:i+1,type:'mcq',question:n+' '+i,options:['a','b','c','d'],answer:0,hint:'',image:u,optImages:['','','','']}));out.push(await QS.upsert({name:n,timePerQ:20,hints:3,questions:qs}));}return out;}""",imgs)
        print('upsert',[ (x['ls'],x['idb']) for x in r])
        await page.reload(); await page.wait_for_timeout(1200)
        info=await page.evaluate("QS.getAll().map(s=>s.name+':'+s.questions.length+'q/'+s.questions.filter(q=>q.image).length+'img')")
        print('sau reload',info)
        txt=await page.inner_text('body'); print('menu hiện bộ đề:', all(n in txt for n in ['Lịch sử','Địa lý','Sinh']))
        # xóa bằng id qua UI hàm
        await page.evaluate("deleteSaved(QS.getAll()[1].id)"); await page.wait_for_timeout(300)
        await page.evaluate("(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Xóa|Đồng ý|OK|Có/.test(x.textContent)&&x.closest('.ov,.modal,[class*=confirm]'));b&&b.click();})()")
        await page.wait_for_timeout(500)
        print('sau xóa',await page.evaluate("QS.getAll().map(s=>s.name+':'+s.questions.filter(q=>q.image).length)"))
        print('LỖI JS:',[e for e in errs if 'favicon' not in e][:5])
        await b.close()
asyncio.run(main())
