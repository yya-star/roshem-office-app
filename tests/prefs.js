// SPDX-License-Identifier: AGPL-3.0-only
// ההעדפות משותפות לכל החלונות, גם כשלכל אחד יציאה משלו ודפדפן אחר. node tests/prefs.js <docx> <תיקייה>
const { start } = require('./drive'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 600)); if (!v) bad++ }
const ready = async s => {
  await s.page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 })
  const pane = await s.page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url()))
  await pane.waitForFunction(() => window.RoshemPane, { timeout: 20000, polling: 200 }) // החלונית סגורה, ובדף מוסתר אין ציור שאפשר לחכות לו
  await wait(1500)
  return { pane, ed: s.page.frames().find(f => /documenteditor/.test(f.url())) }
}
// כותבים מיד כשהחלון נפתח, בלי ללחוץ בו קודם: בכל אחד ממצבי המתג המקלדת אצל העורך
const text = page => page.evaluate(() => document.querySelector('#writing iframe').contentWindow.Asc.editor.WordControl.m_oLogicDocument.Content.map(p => p.GetText?.() || '').join('\n'))
const writes = async (page, name) => {
  await page.bringToFront()
  await page.keyboard.sendCharacter('קקק')
  await wait(500)
  const now = await text(page)
  ok('writing works right after opening ' + name, now.includes('קקק'), now.slice(0, 80))
}
;(async () => {
  const [, , file, out] = process.argv, data = path.join(out, 'data')
  fs.mkdirSync(data, { recursive: true })
  let one, two
  try {
    one = await start(file, { data, plain: true })
    const a = await ready(one)
    await writes(one.page, 'in the writing view')
    await one.page.evaluate(() => { RoshemHost.notes(true); RoshemHost.mode('flow') }); await wait(1500)
    await a.pane.evaluate(() => { const e = document.getElementById('template'); e.value = 'sa'; e.onchange() }); await wait(600)
    // חלון שני כשהראשון עוד פתוח: יציאה אחרת, ודפדפן שלא ראה כלום
    const copy = path.join(out, 'second.docx')
    fs.copyFileSync(file, copy)
    two = await start(copy, { data, plain: true })
    const b = await ready(two)
    ok('another window, another address', new URL(one.page.url()).port !== new URL(two.page.url()).port)
    ok('opens in the view that was used last', await b.ed.evaluate(() => document.body.dataset.roshem === 'page' && document.getElementById('roshem-view-flow').getAttribute('aria-pressed') === 'true' && document.getElementById('roshem-view-notes').getAttribute('aria-pressed') === 'true'))
    ok('and in the last design', await b.pane.evaluate(() => RoshemPane.settings.values.template === 'sa'), await b.pane.evaluate(() => RoshemPane.settings.values.template))
    await writes(two.page, 'on the page')
    await two.page.evaluate(() => RoshemHost.mode('side')); await wait(500); await two.stop(); two = null
    const third = path.join(out, 'third.docx')
    fs.copyFileSync(file, third)
    two = await start(third, { data, plain: true })
    const c = await ready(two)
    ok('side by side is remembered too', await c.ed.evaluate(() => document.body.dataset.roshem === 'side' && document.getElementById('roshem-view-side').getAttribute('aria-pressed') === 'true'))
    await writes(two.page, 'side by side')
    await two.page.evaluate(() => RoshemHost.notes(false)); await one.page.evaluate(() => fetch('/api/prefs/roshem-smart', { method: 'POST', body: '0' })); await wait(300)
    const kept = Object.fromEntries(fs.readdirSync(path.join(data, 'prefs')).map(f => [f.replace('.json', ''), fs.readFileSync(path.join(data, 'prefs', f), 'utf8')]))
    ok('each window changes only what was changed in it', kept['roshem-smart'] === '0' && JSON.parse(kept['roshem-window']).notes === false && JSON.parse(kept['roshem-pane']).template === 'sa', [kept['roshem-smart'], kept['roshem-window'], Object.keys(kept)])
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await two?.stop()
    await one?.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
