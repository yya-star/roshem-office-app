// node look.js <docx> <out dir>: צילומים – פתיחה, רשימת הגופנים, משנה ברורה וחלון העיצוב
const path = require('path')
const { start } = require('./drive')
const wait = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const s = await start(process.argv[2]), out = process.argv[3]
  const shot = n => s.page.screenshot({ path: path.join(out, n + '.png'), captureBeyondViewport: false })
  try {
    await s.page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 25000 })
    const pane = await s.page.waitForFrame(f => /\/pane\//.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 15000 })
    await wait(1500)
    await shot('a')
    const editor = s.page.frames().find(f => /documenteditor/.test(f.url()))
    await editor.evaluate(() => document.querySelector('.combobox.fonts button')?.click())
    await wait(700)
    await shot('b')
    await editor.evaluate(() => document.querySelector('.combobox.fonts button')?.click())
    await pane.evaluate(() => { const t = document.getElementById('template'); t.value = 'mb'; t.onchange() })
    await wait(900)
    await shot('c')
    console.log(await editor.evaluate(() => RoshemEditor.systems().map(x => x.name + ':' + x.count).join(' | ')), await pane.evaluate(() => [document.getElementById('state').textContent, RoshemPane.result.engine, RoshemPane.result.fallback]))
  } catch (e) { console.log('FAIL', e.message) } finally { console.log([...new Set(s.errors)].slice(0, 9).join('\n'), s.log().slice(0, 300)); await s.stop() }
})()
