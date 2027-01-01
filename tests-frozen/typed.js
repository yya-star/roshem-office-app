// SPDX-License-Identifier: AGPL-3.0-only
// הערות שהוקלדו ביד (make-foreign.py). node tests/typed.js <typed.docx> <plain.docx> <out>
const { start } = require('./drive'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
const [, , typed, plain, out] = process.argv
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 900)); if (!v) bad++ }
async function open(file, look) {
  const s = await start(file), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 }); await wait(1800)
    const ed = page.frames().find(f => /documenteditor/.test(f.url()))
    const menu = async () => { await ed.evaluate(() => { document.querySelector('a[data-tab=roshem]').click(); document.querySelector('#roshem-more button').click() }); await wait(300); await ed.evaluate(() => [...document.querySelectorAll('.dropdown-menu a')].find(a => /שהוקלדו ביד/.test(a.textContent)).click()); await wait(300) }
    await look({ page, ed, menu, texts: () => ed.evaluate(() => RoshemEditor.texts(false).map(t => ({ text: t.text, sys: t.sys, notes: t.notes }))) })
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
}
;(async () => {
  const load = (file, fix = t => t) => import('data:text/javascript;base64,' + Buffer.from(fix(fs.readFileSync(path.join(process.env.ROSHEM_SRC, file), 'utf8'))).toString('base64'))
  const { valueOf } = await load('shared/hebrew.js'), { align } = await load('features/typed-notes/window/match.js', t => t.replace(/^import .*$/m, ''))
  ok('letters as numbers', ['א', 'י', 'יא', 'ט״ו', 'ט״ז', 'קכ״ג', 'ך', '17'].map(valueOf).join() === '1,10,11,15,16,123,20,17' && !valueOf('אב') && !valueOf('שלום'), ['א', 'י', 'יא', 'ט״ו', 'ט״ז', 'קכ״ג', 'ך', '17', 'אב', 'שלום'].map(valueOf))
  ok('numbers that start again in every chapter', JSON.stringify(align([1, 2, 3, 1, 2], [1, 2, 9, 3, 1, 2])) === '[[0,0],[1,1],[2,3],[3,4],[4,5]]', align([1, 2, 3, 1, 2], [1, 2, 9, 3, 1, 2]))
  await open(typed, async w => {
    const before = await w.texts()
    await w.menu()
    const said = await w.page.evaluate(() => document.querySelector('dialog.tool')?.textContent)
    ok('it tells what was found, and what stays', /נמצאו 11 סימנים/.test(said) && /הערה אחת בלי סימן/.test(said) && /סימן אחד בלי הערה/.test(said), said)
    await w.page.screenshot({ path: path.join(out, 'typed.png') })
    await w.page.click('dialog.tool button[value=ok]'); await wait(1500)
    const now = await w.texts(), notes = now.filter(t => t.sys), body = now.filter(t => !t.sys)
    ok('eleven real notes, in order', notes.length === 11 && notes.every((n, i) => n.text.includes(`ביאור מספר ${i + 1}`)) && !notes.some(n => /^\(/.test(n.text)), notes.map(n => n.text))
    ok('a note of two paragraphs came whole', /פסקה שנייה של הביאור השלישי/.test(notes[2]?.text), notes[2])
    ok('the marks are gone, other brackets stay', body.filter(b => /\(ראו גם שם\)/.test(b.text)).length === 9 && !body.some(b => /\([א-י]\)/.test(b.text)), body.map(b => b.text).slice(0, 12))
    ok('what has no pair stays as it was', body.some(b => /\(יז\)/.test(b.text)) && body.some(b => /^\(יב\) דיבור ביאור מספר 12/.test(b.text)) && body.some(b => b.text === 'סוף החיבור') && body.some(b => b.text === 'הערות'), body.map(b => b.text).slice(-5))
    ok('bold words stay bold', await w.ed.evaluate(() => { const n = RoshemEditor.texts(true).find(t => t.sys), l = n.looks.find(([, x]) => x.b); return !!l && n.text.slice(l[0]).startsWith('דיבור') }))
    await w.ed.evaluate(() => Asc.editor.Undo()); await wait(1200)
    ok('one undo brings the document back', JSON.stringify((await w.texts()).map(t => t.text)) === JSON.stringify(before.map(t => t.text)))
  })
  await open(plain, async w => {
    await w.menu()
    ok('a document without such a list says so', !(await w.page.evaluate(() => document.querySelector('dialog.tool'))) && /לא נמצאה/.test(await w.page.evaluate(() => document.getElementById('toast').textContent)))
  })
  process.exitCode = bad ? 1 : 0
})()
