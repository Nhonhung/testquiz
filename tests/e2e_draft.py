import asyncio
from playwright.async_api import async_playwright
URL='file:///home/claude/work/quizgame/quizgame.html'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); page=await (await b.new_context()).new_page()
        errs=[]; page.on('pageerror',lambda e:errs.append(str(e)))
        await page.goto(URL); await page.wait_for_timeout(800)
        await page.evaluate("goCreate()"); await page.wait_for_timeout(400)
        await page.evaluate("(()=>{CR.questions[0].question='Câu nháp thử';CR.name='Nháp';crDraftSave();})()"); await page.wait_for_timeout(400)
        await page.reload(); await page.wait_for_timeout(1000)
        await page.evaluate("goCreate()"); await page.wait_for_timeout(600)
        print('hộp thoại khôi phục:', 'bản nháp' in (await page.inner_text('body')))
        await page.evaluate("[...document.querySelectorAll('button')].find(x=>x.textContent==='Khôi phục').click()"); await page.wait_for_timeout(500)
        print('CR sau khôi phục:', await page.evaluate("CR.name+'|'+CR.questions[0].question+'|'+S.screen"))
        await page.evaluate("crSave()"); await page.wait_for_timeout(600)
        print('đã lưu bộ:', await page.evaluate("QS.getAll().map(s=>s.name+':'+s.questions.length)"), 'draft còn:', await page.evaluate("QIDB.get('draft').then(d=>!!d)"))
        print('LỖI JS:',errs)
        await b.close()
asyncio.run(main())
