// SPDX-License-Identifier: AGPL-3.0-only
// הפרדת הערות למערכות במסמכים שלא נכתבו ברושם (make-foreign.py). node tests/split.js <out> <mark.docx> <lead.docx> <color.docx> <plain.docx>
const { start } = require('./drive'), path = require('path'), wait = ms => new Promise(r => setTimeout(r, ms))
const [, , out, ...files] = process.argv
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 700)); if (!v) bad++ }
;(async () => {
  for (const file of files) {
    const name = path.basename(file, '.docx'), s = await start(file), { page } = s
    try {
      await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 })
      const pane = await page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url())), ed = page.frames().find(f => /documenteditor/.test(f.url()))
      await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 }); await wait(1800)
      const toast = () => page.evaluate(() => document.getElementById('toast').textContent)
      const systems = () => ed.evaluate(() => RoshemEditor.systems().map(x => [x.main ? 'main' : x.name, x.count]))
      const open = async () => {
        await ed.evaluate(() => { document.querySelector('a[data-tab=roshem]').click(); document.querySelector('#roshem-more button').click() }); await wait(300)
        await ed.evaluate(() => [...document.querySelectorAll('.dropdown-menu a')].find(a => /הפרדת ההערות/.test(a.textContent)).click()); await wait(300)
      }
      const before = await systems(), hint = await toast()
      await open()
      const dialog = await page.evaluate(() => { const d = document.querySelector('dialog.tool'); return d && [...d.querySelectorAll('.split-row b')].map(b => b.textContent) })
      if (name === 'plain') {
        ok('plain: nothing is offered, and it says why', !dialog && !/נראה שיש/.test(hint) && /לא נמצא/.test(await toast()), [dialog, hint, await toast()])
        continue
      }
      ok(name + ': the document is said to have two systems', /נראה שיש כאן 2 מערכות/.test(hint), hint)
      ok(name + ': two groups, by size', JSON.stringify(dialog) === JSON.stringify(['8 הערות', '4 הערות']), dialog)
      await page.screenshot({ path: path.join(out, name + '.png') })
      await page.click('dialog.tool button[value=ok]'); await wait(1200)
      const after = await systems()
      ok(name + ': the second group is a system of its own', JSON.stringify(after) === JSON.stringify([['main', 8], ['רושם – מערכת ב׳', 4]]), [before, after])
      const mine = await ed.evaluate(() => { const id = RoshemEditor.systems()[1].id; return RoshemEditor.texts(false).filter(t => t.sys === id).map(t => t.text) })
      ok(name + ': with the right notes', mine.length === 4 && mine.every(t => /מקור/.test(t)), mine)
      ok(name + ': and a place of its own in the layout', await pane.evaluate(() => { const t = document.getElementById('pages').textContent; return t.lastIndexOf('מקור מספר 1') < t.indexOf('ביאור מספר 1') || t.indexOf('מקור מספר 1') > t.lastIndexOf('ביאור מספר 8') }))
      await ed.evaluate(() => Asc.editor.Undo()); await wait(900)
      ok(name + ': one undo brings it all back', JSON.stringify((await systems()).filter(x => x[1])) === JSON.stringify(before.filter(x => x[1])), await systems())
    } catch (e) {
      ok('run ' + name, false, e.stack)
    } finally {
      await s.stop()
    }
  }
  process.exitCode = bad ? 1 : 0
})()
