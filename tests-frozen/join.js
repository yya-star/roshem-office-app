// SPDX-License-Identifier: AGPL-3.0-only
// הוספת קבצים לחיבור: סדר לפי המספר שבשם, הערות, תמונות וקובץ של רושם. node tests/join.js <feat12.docx> <objects.docx> <out>
const { start } = require('./drive'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
const [, , file, objects, out] = process.argv
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 900)); if (!v) bad++ }
;(async () => {
  const src = f => fs.readFileSync(path.join(process.env.ROSHEM_SRC, f), 'utf8'), url = t => 'data:text/javascript;base64,' + Buffer.from(t).toString('base64')
  const hebrew = url(src('shared/hebrew.js'))
  const { inOrder } = await import(url(src('features/join-files/window/join.js').replace(/^import \{ valueOf \}.*$/m, `import { valueOf } from '${hebrew}'`).replace(/^import \{ (builder|restore) \}.*$/gm, '')))
  const names = ['סימן קכ', 'סימן יב', 'מבוא', 'סימן ט״ו', 'סימן ב', '10 הלכות', '9 הלכות']
  ok('the order follows the number in the name', inOrder(names.map(name => ({ name }))).map(f => f.name).join('|') === 'מבוא|סימן ב|9 הלכות|10 הלכות|סימן יב|סימן ט״ו|סימן קכ', inOrder(names.map(name => ({ name }))).map(f => f.name))
  const data = path.join(out, 'data'), ktav = path.join(out, 'סימן ב.ktav')
  fs.mkdirSync(data, { recursive: true })
  const t = text => ({ type: 'text', text })
  fs.writeFileSync(ktav, JSON.stringify({ format: 'ktav-yad', version: 1, meta: { title: 'ב', layout: { template: 'mb' } }, doc: { type: 'doc', content: [{ type: 'paragraph', attrs: { id: 'p1' }, content: [t('טקסט מרושם'), { type: 'note', attrs: { id: 'n1', sys: 's1' }, content: [t('ביאור מרושם')] }, t('.')] }] } }))
  // חלון הקבצים של Windows לא נפתח בבדיקה: הקבצים מגיעים דרך "מסמכים אחרונים"
  fs.writeFileSync(path.join(data, 'recent.json'), JSON.stringify([objects, ktav].map(p => ({ path: path.resolve(p), name: path.basename(p), dir: path.dirname(p), time: new Date().toISOString() }))))
  const s = await start(file, { data }), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.join, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url())), ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 }); await wait(800)
    const see = () => ed.evaluate(() => { const T = RoshemEditor.texts(false), d = Asc.editor.WordControl.m_oLogicDocument; return { body: T.filter(x => !x.sys).map(x => [x.text.replace(/\u0002/g, ''), x.level]), systems: Object.fromEntries(RoshemEditor.systems().map(x => [x.main ? 'main' : x.name, x.count])), images: d.GetAllDrawingObjects().length, tables: d.GetAllTables().length } })
    const before = await see()
    const failed = await page.evaluate(async wanted => {
      const list = []
      for (const name of wanted) { const recent = (await (await fetch('/api/recent')).json()).files, i = recent.findIndex(f => f.name === name); list.push(await (await fetch(`/api/recent/${i}?path=${encodeURIComponent(recent[i].path)}`, { method: 'POST' })).json()) }
      return RoshemHost.join(list.map(f => ({ ...f, name: f.name.replace(/\.\w+$/, '') })), { title: true, page: true, end: true }).then(r => r, e => e.stack)
    }, ['סימן ב.ktav', path.basename(objects)])
    await wait(2500)
    const now = await see(), text = now.body.map(x => x[0])
    ok('both files were added', Array.isArray(failed) && !failed.length, failed)
    ok('what was here is as it was', JSON.stringify(now.body.slice(0, before.body.length - 1)) === JSON.stringify(before.body.slice(0, -1)), [before.body.slice(-2), now.body.slice(before.body.length - 2, before.body.length + 2)])
    ok('in order, each under its name as a heading', text.indexOf('סימן ב') > 0 && text.indexOf('objects') > text.findIndex(t => /טקסט מרושם/.test(t)) && now.body.filter(x => ['סימן ב', 'objects'].includes(x[0])).every(x => x[1] === 1), now.body.slice(before.body.length - 1))
    ok('the notes came, in their system', now.systems['רושם – הערות א׳'] === 1 && now.systems.main === before.systems.main && now.systems['רושם – מקורות'] === before.systems['רושם – מקורות'], [before.systems, now.systems])
    ok('and are numbered in it', await ed.evaluate(() => Asc.editor.WordControl.m_oLogicDocument.GetFootnotesList(null, null).at(-1).GetNumber() === 1))
    ok('pictures and tables', now.images === before.images + 2 && now.tables === before.tables + 1, [before, now])
    ok('the pictures are files of this document', await ed.evaluate(async () => { const src = Asc.editor.WordControl.m_oLogicDocument.GetAllDrawingObjects().map(d => AscCommon.getFullImageSrc2(d.GraphicObj.blipFill.RasterImageId)); const id = new URLSearchParams(top.location.search).get('doc'); return src.every(u => u.includes(id)) && (await Promise.all(src.map(u => fetch(u).then(r => r.ok)))).every(Boolean) }))
    ok('and they reach the page', await pane.evaluate(() => { const r = RoshemPane.result; r.pages.forEach((_, i) => r.draw(i)); return document.querySelectorAll('#pages img').length === 2 && /ביאור מרושם/.test(document.getElementById('pages').textContent) }))
    await page.screenshot({ path: path.join(out, 'join.png') })
    await ed.evaluate(() => Asc.editor.Undo()); await wait(1500)
    ok('one undo takes it all back', JSON.stringify((await see()).body) === JSON.stringify(before.body), (await see()).body.slice(-3))
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
