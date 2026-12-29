// node open.js <docx> <png>: המסמך נפתח, העימוד מוכן, ואין שגיאות
const { start } = require('./drive')
;(async () => {
  const t0 = Date.now(), s = await start(process.argv[2]), at = n => console.log(n, Date.now() - t0, 'ms')
  at('page')
  try {
    await s.page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 25000 }).then(() => at('editor')).catch(e => console.log(e.message))
    const pane = await s.page.waitForFrame(f => /\/pane\//.test(f.url()), { timeout: 5000 })
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 15000 }).catch(e => console.log(e.message))
    await new Promise(r => setTimeout(r, 1200))
    console.log(await pane.evaluate(() => ({ last: window.RoshemPane?.last, state: document.getElementById('state').textContent, engine: window.RoshemPane?.result?.engine, fallback: window.RoshemPane?.result?.fallback, systems: window.RoshemPane?.book.systems })))
    await s.page.screenshot({ path: process.argv[3] })
  } finally {
    console.log([...new Set(s.errors)].slice(0, 20).join('\n'), s.log().slice(0, 600))
    await s.stop()
  }
})()
