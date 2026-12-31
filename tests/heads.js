// SPDX-License-Identifier: AGPL-3.0-only
// כותרות עמוד שונות בכל מקטע של המסמך, כמו ב־Word. node tests/heads.js <sections.docx> <out>
const { start } = require('./drive'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 900)); if (!v) bad++ }
;(async () => {
  const s = await start(process.argv[2]), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url())), ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await page.evaluate(() => RoshemHost.mode('page'))
    await pane.waitForFunction(() => window.RoshemPane?.last && document.querySelectorAll('#pages .page').length > 4, { timeout: 20000, polling: 200 }); await wait(1200)
    const read = () => pane.evaluate(async () => {
      const r = RoshemPane.result
      return r.pages.map((p, i) => { r.draw(i); return [p.querySelector('.phead')?.style.visibility === 'hidden' ? '' : p.querySelector('.phead')?.textContent.trim() || '', [...p.querySelectorAll('h1')].map(h => h.textContent.trim()).filter((t, k, a) => a.indexOf(t) === k).join('|')] })
    })
    const check = (list, name) => {
      const at = t => list.findIndex(p => p[1].includes(t)), two = at('שער שני'), three = at('שער שלישי'), four = at('שער רביעי'), want = i => (i < two ? 'חלק ראשון' : i === two ? 'פתיחת החלק השני' : i < four ? 'חלק שני' : 'חלק אחרון')
      ok(name, two > 0 && three >= two && four > three && list.every((p, i) => p[0] === want(i)), list)
    }
    check(await read(), 'each section has its own header')
    await page.screenshot({ path: path.join(process.argv[3], 'heads.png') })
    // המנוע הקודם, ועמוד בגודל אחר
    await pane.evaluate(() => { const e = document.getElementById('template'); e.value = 'parallel'; e.onchange() }); await wait(4000)
    check(await read(), 'also in the parallel layout')
    await pane.evaluate(() => { const e = document.getElementById('template'); e.value = 'mb'; e.onchange() }); await wait(2500)
    check(await read(), 'and in the layout of the Mishna Berura')
    // כותרת שנבחרה בחלונית מחליפה את אלה של המסמך בכולו
    await pane.evaluate(() => { RoshemPane.settings.set('header', 'title'); const e = document.getElementById('template'); e.onchange() }); await wait(2500)
    const own = await read()
    ok('a header chosen in the pane replaces them', own.every(p => !/חלק/.test(p[0])), own)
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
