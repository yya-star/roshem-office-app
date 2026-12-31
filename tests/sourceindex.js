// SPDX-License-Identifier: AGPL-3.0-only
// מפתח מקורות בסוף העימוד, עם מספרי עמודים שמתעדכנים (make-foreign.py). node tests/sourceindex.js <sources.docx> <out>
const { start } = require('./drive'), path = require('path'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 900)); if (!v) bad++ }
;(async () => {
  const s = await start(process.argv[2]), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url())), ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 }); await wait(700)
    const settled = async () => { await wait(300); await pane.waitForFunction(() => performance.timeOrigin + performance.now() - RoshemPane.last.at > 500 && !/מעמד/.test(document.getElementById('state').textContent), { timeout: 20000 }) }
    const lines = () => pane.evaluate(() => { const r = RoshemPane.result; r.pages.forEach((_, i) => r.draw(i)); const P = [...document.querySelectorAll('#pages .page')], at = P.findIndex(p => /מפתח מקורות/.test(p.textContent)); return at < 0 ? null : { page: at, count: P.length, text: [...P[at].querySelectorAll('[data-bid^="sources/"], [data-flow-id^="sources/"]')].map(e => e.textContent.trim()).filter((t, i, a) => t && a.indexOf(t) === i) } })
    const before = await pane.evaluate(() => RoshemPane.last.pages)
    ok('nothing is added until it is asked for', (await lines()) === null)
    await pane.click('#design'); await wait(400); await pane.click('#tab-refs').catch(() => pane.evaluate(() => [...document.querySelectorAll('[role=tab]')].find(t => /תוכן/.test(t.textContent)).click())); await wait(300)
    await pane.evaluate(() => [...document.querySelectorAll('#fields label')].find(l => /מפתח מקורות/.test(l.textContent)).querySelector('input').click()); await settled()
    const v = await lines()
    ok('a page of its own at the end', v && v.page === before && v.count === before + 1, [before, v])
    ok('in the order of the books, with page numbers', /^בראשית: א, ב \(א\)$/.test(v?.text.find(t => /^בראשית/.test(t))) && v.text.findIndex(t => /^תהלים/.test(t)) < v.text.findIndex(t => /^ברכות/.test(t)) && v.text.findIndex(t => /^ברכות/.test(t)) < v.text.findIndex(t => /^שבת/.test(t)) && !v.text.some(t => /…/.test(t)), v)
    await page.screenshot({ path: path.join(process.argv[3], 'index.png') })
    // הפרק השני עובר לעמוד הבא, והמספר מתעדכן
    const id = await ed.evaluate(() => RoshemEditor.texts(false).find(t => t.text === 'פרק שני').id)
    await ed.evaluate(id => { const p = AscCommon.g_oTableId.Get_ById(id); RoshemEditor.place({ id, unit: 0 }); Asc.editor.put_PageBreak(true) }, id); await settled(); await settled()
    const w = await lines()
    ok('the numbers follow the pages', /\(ב\)$/.test(w?.text.find(t => /^אורח חיים/.test(t))) && /\(א\)$/.test(w.text.find(t => /^בראשית/.test(t))), w)
    // מקור חדש שנכתב נכנס למפתח
    await ed.evaluate(() => { const p = RoshemEditor.texts(false).find(t => /^וכן בברכות/.test(t.text)); RoshemEditor.place({ id: p.id, unit: p.text.length }); RoshemEditor.insert(' ועיין רות א, א.') }); await settled(); await settled()
    ok('a source that is written now enters it', (await lines())?.text.some(t => /^רות: א, א \(א\)$/.test(t)), await lines())
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
