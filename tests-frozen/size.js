// SPDX-License-Identifier: AGPL-3.0-only
// עמודות ברוחב של המסמך, ושינוי גודל של תמונה ושל עמודות בגרירה (make-objects.py). node tests/size.js <objects.docx> <out>
const { start } = require('./drive'), path = require('path'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 700)); if (!v) bad++ }
;(async () => {
  const s = await start(process.argv[2]), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url())), ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await page.evaluate(() => RoshemHost.mode('page'))
    await pane.waitForFunction(() => window.RoshemPane?.last && document.querySelectorAll('#pages img').length > 1, { timeout: 20000 }); await wait(1200)
    const off = async () => { const b = await (await pane.frameElement()).boundingBox(); return [b.x, b.y] }
    const cols = () => pane.evaluate(() => { const row = [...document.querySelectorAll('#pages tr')].at(-1), t = row.closest('table').getBoundingClientRect(); return [...row.children].map(c => c.getBoundingClientRect().width / t.width) })
    const grid = () => ed.evaluate(() => { const g = Asc.editor.WordControl.m_oLogicDocument.GetAllTables()[0].TableGridCalc, n = g.reduce((a, b) => a + b, 0); return g.map(w => w / n) })
    const near = (a, b, d = 0.03) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < d)
    ok('columns as wide as in the document', near(await cols(), await grid()) && (await cols())[1] > (await cols())[0] * 2, [await cols(), await grid()])
    const drag = async (from, to) => { const [x, y] = await off(); await page.mouse.move(x + from[0], y + from[1]); await page.mouse.down(); await page.mouse.move(x + (from[0] + to[0]) / 2, y + (from[1] + to[1]) / 2, { steps: 3 }); await page.mouse.move(x + to[0], y + to[1], { steps: 3 }); await page.mouse.up(); await wait(1100) }
    // הקו שבין העמודה הראשונה לשנייה, בשורה האחרונה
    const line = await pane.evaluate(() => { const c = [...document.querySelectorAll('#pages tr')].at(-1).children[0].getBoundingClientRect(); return [c.left, c.top + c.height / 2, c.width] })
    const before = await grid()
    await drag(line, [line[0] - line[2] * 0.6, line[1]])
    const after = await grid()
    ok('dragging the line widens one column and narrows the next', after[0] > before[0] + 0.05 && after[1] < before[1] - 0.05 && Math.abs(after[2] - before[2]) < 0.01, [before, after])
    ok('the page follows', near(await cols(), after), [await cols(), after])
    ok('every row, also the one with a merged cell', await pane.evaluate(() => { const r = [...document.querySelectorAll('#pages tr')], end = x => x.getBoundingClientRect().left; return Math.abs(end(r[0].children[0]) - end(r.at(-1).children[1])) < 2 }))
    await ed.evaluate(() => Asc.editor.Undo()); await wait(1000)
    ok('one undo brings the columns back', near(await grid(), before, 0.01), [await grid(), before])
    // תמונות: זו שלבדה, וזו שבתוך השורה
    for (const [n, name] of [[0, 'a picture'], [1, 'a picture inside a line']]) {
      const box = () => pane.evaluate(n => { const r = document.querySelectorAll('#pages img')[n].getBoundingClientRect(); return [r.left, r.top, r.width, r.height] }, n)
      const size = () => ed.evaluate(n => { const d = Asc.editor.WordControl.m_oLogicDocument.GetAllDrawingObjects()[n]; return [d.Extent.W, d.Extent.H] }, n)
      const a = await box(), was = await size(), [x, y] = await off()
      await page.mouse.click(x + a[0] + a[2] / 2, y + a[1] + a[3] / 2); await wait(400)
      ok(name + ' shows handles', await pane.evaluate(() => !document.getElementById('handles').hidden))
      if (!n) await page.screenshot({ path: path.join(process.argv[3], 'handles.png') })
      const h = await pane.evaluate(() => { const r = document.querySelector('#handles i[data-x="-1"][data-y="1"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })
      await drag(h, [h[0] - a[2] * 0.4, h[1]])
      const now = await size(), b = await box()
      ok(name + ' grows, keeping its proportions', Math.abs(now[0] / was[0] - 1.4) < 0.12 && Math.abs(now[0] / now[1] - was[0] / was[1]) < 0.02, [was, now])
      ok(name + ' is larger in the page too', b[2] > a[2] * 1.2, [a, b])
      ok(name + ': the handles stay on it', await pane.evaluate(n => { const f = document.getElementById('handles').getBoundingClientRect(), r = document.querySelectorAll('#pages img')[n].getBoundingClientRect(); return Math.abs(f.left - r.left) < 3 && Math.abs(f.width - r.width) < 3 }, n))
      await ed.evaluate(() => Asc.editor.Undo()); await wait(900)
      ok(name + ': one undo', Math.abs((await size())[0] - was[0]) < 0.1, [await size(), was])
    }
    await page.keyboard.type('שלום'); await wait(500)
    ok('writing still works', await ed.evaluate(() => RoshemEditor.texts(false).some(t => t.text.includes('שלום'))))
    const [x, y] = await off(); const p = await pane.evaluate(() => { const r = document.querySelector('#pages .ln').getBoundingClientRect(); return [r.left + 40, r.top + 6] })
    await page.mouse.click(x + p[0], y + p[1]); await wait(300)
    ok('a click elsewhere hides the handles', await pane.evaluate(() => document.getElementById('handles').hidden))
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
