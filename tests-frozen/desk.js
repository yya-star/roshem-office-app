// SPDX-License-Identifier: AGPL-3.0-only
// שולחן ההערות: רשימה עם ההקשר, עריכה במקום, חיפוש והעברה של כמה יחד. node tests/desk.js <feat12.docx> <out>
const { start } = require('./drive'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 800)); if (!v) bad++ }
;(async () => {
  const { difference } = await import('data:text/javascript;base64,' + fs.readFileSync(path.join(process.env.ROSHEM_SRC, 'features/notes-desk/window/edit.js')).toString('base64'))
  ok('only what changed is replaced', JSON.stringify([difference('אבג דהו', 'אבג חדש דהו'), difference('אאא', 'אאאא'), difference('שלום', 'שלום'), difference('א\ufffcב', 'אב'), difference('א\ufffcב', 'א\ufffcבג')]) === JSON.stringify([{ from: 4, to: 4, text: 'חדש ' }, { from: 3, to: 3, text: 'א' }, null, 'object', { from: 3, to: 3, text: 'ג' }]))
  const s = await start(process.argv[2]), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 }); await wait(1500)
    const ed = page.frames().find(f => /documenteditor/.test(f.url()))
    const notes = () => ed.evaluate(() => RoshemEditor.texts(false).filter(t => t.sys).map(t => [t.id, t.sys, t.text])), systems = () => ed.evaluate(() => RoshemEditor.systems().map(x => [x.id, x.main ? 'main' : x.name, x.count]))
    const open = async () => { await ed.evaluate(() => { document.querySelector('a[data-tab=roshem]').click(); document.querySelector('#roshem-more button').click() }); await wait(300); await ed.evaluate(() => [...document.querySelectorAll('.dropdown-menu a')].find(a => /שולחן ההערות/.test(a.textContent)).click()); await wait(500) }
    const before = await notes(), sys = await systems()
    await open()
    const rows = () => page.evaluate(() => [...document.querySelectorAll('.desk-row')].map(r => [r.querySelector('.who').textContent, r.querySelector('.where').textContent, r.querySelector('textarea').value]))
    const all = await rows()
    ok('every note, in order, with the words it is on', all.length === before.length && all.every((r, i) => r[2] === before[i][2]) && all.every(r => /●/.test(r[1]) && r[1].length > 12), [all.length, before.length, all.slice(0, 2)])
    await page.screenshot({ path: path.join(process.argv[3], 'desk.png') })
    await page.focus('.desk-row textarea'); await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control'); await page.keyboard.type(' תוספת')
    await page.keyboard.down('Control'); await page.keyboard.press('ArrowDown'); await page.keyboard.up('Control'); await wait(400)
    ok('writing there writes in the document, and Ctrl+arrow goes to the next', (await notes())[0][2] === before[0][2] + ' תוספת' && (await page.evaluate(() => [...document.querySelectorAll('.desk-row textarea')].indexOf(document.activeElement))) === 1, (await notes())[0])
    ok('the other notes did not change', JSON.stringify((await notes()).slice(1)) === JSON.stringify(before.slice(1)))
    await page.type('.desk-bar input[type=search]', 'תוספת'); await wait(300)
    ok('search', (await rows()).length === 1, await rows())
    await page.evaluate(() => { const q = document.querySelector('.desk-bar input[type=search]'); q.value = ''; q.dispatchEvent(new Event('input')) }); await wait(200)
    // שתי הערות של המערכת הראשונה עוברות לשנייה
    const main = sys.find(x => x[1] === 'main'), other = sys.find(x => x[1] !== 'main'), mine = before.filter(n => n[1] === main[0]).slice(0, 2).map(n => n[0])
    await page.evaluate(ids => { const t = [...document.querySelectorAll('.desk-row')]; for (const i of ids) t[i].querySelector('input[type=checkbox]').click() }, mine.map(id => before.findIndex(n => n[0] === id))); await wait(200)
    await page.select('.desk-bar span select', other[0]); await wait(900)
    const now = await systems()
    ok('two marked notes move to another system together', now.find(x => x[1] === 'main')[2] === main[2] - 2 && now.find(x => x[0] === other[0])[2] === other[2] + 2 && (await notes()).filter(n => mine.includes(n[0])).every(n => n[1] === other[0]), [sys, now])
    await page.click('.desk-row:nth-of-type(4) .where').catch(() => page.evaluate(() => document.querySelectorAll('.desk-row .where')[3].click())); await wait(500)
    ok('the words lead to the note in the document', !(await page.evaluate(() => document.querySelector('dialog.desk'))) && before.some(n => n[0]) && (await ed.evaluate(() => RoshemEditor.texts(false).some(t => t.sys && t.id === RoshemEditor.cursor()?.head.id))))
    // העברת הערה למקום אחר: באותה פסקה, אל מעבר להערה אחרת, ולפסקה הבאה
    const places = () => ed.evaluate(() => RoshemEditor.texts(false).filter(t => !t.sys).map(t => [t.id, t.text, t.notes]))
    const plain = t => t.map(x => x[1].replace(/\u0002/g, '')).join('\n')
    const start0 = await places(), texts0 = await notes(), home = start0.findIndex(b => b[2].length > 1), [spot, moved] = start0[home][2][0], second = start0[home][2][1]
    const openPlace = async () => { await page.evaluate(id => document.querySelector(`[data-note="${id}"] .move`).click(), moved); await wait(200) }
    const clickWord = i => page.evaluate(i => document.querySelectorAll('.desk-text > span')[i].click(), i)
    await open(); await openPlace()
    ok('the paragraph opens under the note, with its place marked', await page.evaluate(() => document.querySelectorAll('.desk-text .own').length === 1 && document.querySelectorAll('.desk-text .word').length > 3))
    await page.screenshot({ path: path.join(process.argv[3], 'place.png') })
    await clickWord(0); await wait(900)
    const first = await places(), word0 = start0[home][1].match(/[\p{L}\p{M}\p{N}"'׳״־]+/u)
    ok('clicking the first word moves the note right after it', first[home][2][0][1] === moved && first[home][2][0][0] === word0.index + word0[0].length && spot !== first[home][2][0][0], [spot, first[home]])
    ok('the words and the notes themselves did not change', plain(first) === plain(start0) && JSON.stringify([...(await notes())].sort()) === JSON.stringify([...texts0].sort()), [plain(first) === plain(start0), (await notes()).filter(n => !texts0.some(t => JSON.stringify(t) === JSON.stringify(n))), texts0.filter(t => t[0] === moved)])
    await openPlace()
    await page.evaluate(() => [...document.querySelectorAll('.desk-text .mark')].filter(m => !m.classList.contains('own'))[0].click()); await wait(900)
    const passed = await places()
    ok('moving past another note changes the order', passed[home][2][0][1] === second[1] && passed[home][2][1][1] === moved && plain(passed) === plain(start0), passed[home])
    await openPlace(); await page.evaluate(() => document.querySelectorAll('.desk-steps button')[1].click()); await wait(150)
    await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Enter'); await wait(900)
    const next = await places(), there = next.findIndex(b => b[2].some(n => n[1] === moved))
    ok('to the next paragraph, with the keyboard', there > home && plain(next) === plain(start0) && next[home][2].length === start0[home][2].length - 1, [home, there])
    await page.evaluate(() => [...document.querySelectorAll('.desk-bar button')].at(-1).click()); await wait(300)
    await ed.evaluate(() => { for (let i = 0; i < 3; i++) Asc.editor.Undo() }); await wait(900)
    ok('undo brings it back, step by step', JSON.stringify(await places()) === JSON.stringify(start0), [(await places())[home], start0[home]])
    const again = await ed.evaluate(([id, to]) => RoshemEditor.moveMarkTo(id, to), [moved, { id: start0[home][0], unit: 0 }])
    ok('and it can be moved again after undo', again === true && (await places())[home][2][0][0] === 0, again)
    await ed.evaluate(() => Asc.editor.Undo()); await wait(500)
    // מה שנכתב כשסוגרים ב־Esc נשמר
    await open(); await page.focus('.desk-row textarea'); await page.keyboard.type('פתיחה '); await page.keyboard.press('Escape'); await wait(500)
    ok('closing with Escape keeps what was written', (await notes()).some(n => n[2].includes('פתיחה ')) && !(await page.evaluate(() => document.querySelector('dialog.desk'))), (await notes())[0])
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
