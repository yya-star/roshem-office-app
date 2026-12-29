// node again.js <docx> <profile dir>: שתי הפעלות באותו פרופיל – ההגדרות נשמרות; ושני חלונות יחד – בשניהם אפשר לשמור
const { start } = require('./drive')
const ready = async s => {
  await s.page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 90000 })
  const pane = await s.page.waitForFrame(f => /\/pane\//.test(f.url()))
  await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 60000 })
  return pane
}
const { spawn } = require('child_process'), path = require('path'), fs = require('fs')
;(async () => {
  const [, , doc, profile] = process.argv
  fs.mkdirSync(path.join(profile, 'data'), { recursive: true })
  for (const turn of [1, 2]) {
    const t = Date.now(), s = await start(doc, { userDataDir: path.join(profile, 'browser'), data: path.join(profile, 'data') })
    const shown = Date.now() - t
    try {
      const pane = await ready(s)
      console.log('turn', turn, 'page', shown, 'ready', Date.now() - t, 'ms')
      const now = await pane.evaluate(() => { const e = document.getElementById('template'), was = e.value; if (was !== 'mb') { e.value = 'mb'; e.onchange() } return was })
      if (turn === 2) {
        console.log(now === 'mb' ? 'ok  ' : 'FAIL', 'settings kept')
        const second = spawn(path.join(__dirname, '..', process.env.ROSHEM_DIST || 'dist', 'roshem-office.exe'), ['-server', '-data', s.data])
        const url = await new Promise(r => second.stdout.once('data', d => r(String(d).trim())))
        await (await s.browser.newPage()).goto(url)
        const status = await s.page.evaluate(async () => (await fetch('/api/fonts')).status)
        console.log(status === 200 ? 'ok  ' : 'FAIL', 'first window still works beside a second', status)
        second.kill()
      }
      await new Promise(r => setTimeout(r, 500))
    } finally { await s.stop() }
  }
  process.exit(0)
})().catch(e => { console.log('FAIL', e.message); process.exit(1) })
