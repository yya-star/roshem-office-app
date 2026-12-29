// node formats.js <file>…: קבצים שאינם docx נפתחים, והמילים, הכותרת העליונה וגודל הדף מגיעים לעימוד
const path = require('path')
const { start } = require('./drive')
;(async () => {
  for (const file of process.argv.slice(2)) {
    const s = await start(file)
    try {
      await s.page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
      const pane = await s.page.waitForFrame(f => /\/pane\//.test(f.url()))
      await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 })
      await new Promise(r => setTimeout(r, 500))
      const r = await pane.evaluate(() => { const x = RoshemPane.result; x.pages.forEach((_, i) => x.draw(i)); const p = [...document.querySelectorAll('#pages .page')]; return { pages: p.length, text: p.map(e => e.textContent).join(' '), w: Math.round(parseFloat(p[0].style.width) / 96 * 25.4 * 10) / 10, head: p[1]?.querySelector('.phead')?.textContent } })
      const good = /פסקה 60/.test(r.text) && /פסקה 1 /.test(r.text)
      console.log((good ? 'ok   ' : 'FAIL ') + path.basename(file), r.pages, r.w, r.head)
    } catch (e) { console.log('FAIL ' + path.basename(file), e.message.slice(0, 200)) } finally { await s.stop() }
  }
})()
