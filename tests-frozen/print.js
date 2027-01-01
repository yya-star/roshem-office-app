// node print.js <docx> <out.pdf>: הדפסת העימוד – כל עמוד על דף משלו, בלי הסרגל. הדפסה של מסגרת פנימית אי אפשר
// לתפוס כאן, ולכן התוכן של החלונית מועבר לדף רגיל עם אותם כללי הדפסה
const { start } = require('./drive')
const fs = require('fs')
;(async () => {
  const s = await start(process.argv[2])
  try {
    const pane = await s.page.waitForFrame(f => /\/pane\//.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 40000 })
    await new Promise(r => setTimeout(r, 1500))
    const { count, html } = await pane.evaluate(async () => {
      let html = ''
      const printed = new Promise(done => (window.print = () => {
        const copy = document.documentElement.cloneNode(true)
        copy.querySelectorAll('script').forEach(x => x.remove())
        html = copy.outerHTML.replace('<head>', `<head><base href="${location.href}">`)
        done()
      }))
      document.getElementById('print').click()
      await printed
      return { count: RoshemPane.result.pages.length, html }
    })
    const page = await s.browser.newPage()
    await page.goto(pane.url().replace('index.html', 'pane.css'))
    await page.setContent(html, { waitUntil: 'load' })
    const pdf = Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true }))
    fs.writeFileSync(process.argv[3], pdf)
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length
    console.log(pages === count ? 'ok   ' : 'FAIL ', 'printed pages', pages, 'of', count, (pdf.toString('latin1').match(/\/MediaBox\s*\[[^\]]*\]/) || [])[0])
  } catch (e) { console.log('FAIL', e.message) } finally { await s.stop() }
})()
