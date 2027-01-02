// SPDX-License-Identifier: AGPL-3.0-only
// node tests/replacelists.js <docx> <תיקייה>: רשימות החלפה, בתיקייה ובמבנה שמשותפים לתוכנות של רושם (shared/user-items.json)
const { start } = require('./drive'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
const [, , file, out] = process.argv, data = path.join(out, 'data'), dir = path.join(data, 'replacements')
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more)?.slice(0, 900)); if (!v) bad++ }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const item = (id, name, pairs, more = {}) => ({ format: 'roshem-item', v: 1, kind: 'replacements', id, name, updated: '2027-01-01T08:00:00Z', data: { pairs }, ...more })

;(async () => {
  fs.mkdirSync(dir, { recursive: true })
  const given = JSON.parse(fs.readFileSync(path.join(__dirname, 'shared/user-items.json'), 'utf8')).files.find(f => f.folder === 'replacements')
  const put = (name, v) => fs.writeFileSync(path.join(dir, name), JSON.stringify(v, null, 1) + '\n'), read = name => fs.readFileSync(path.join(dir, name), 'utf8'), files = () => fs.readdirSync(dir).sort()
  put(given.name, given.item)
  put('סדר-r2.json', item('r2', 'סדר', [
    { find: 'אלון', replace: 'ברוש' },
    { find: 'ברוש', replace: 'ארז', hint: 'נהר' },
    { find: 'תאנה', replace: 'גפן', off: true },
    { find: 'הרימון', replace: 'x', options: { forms: true } },
    { find: 'זית', replace: '^c' },
    { find: '[אב', replace: 'x', options: { wild: true } },
    { find: '(<[א-ת]@>) (12)', replace: '\\2 \\1', options: { wild: true } }
  ], { color: 'green' }))
  put('עתיד-r3.json', item('r3', 'עתיד', [], { v: 2 }))
  const s = await start(file, { data }), { page } = s, asked = []
  let answer = true
  page.on('dialog', d => { asked.push(d.message()); answer ? d.accept() : d.dismiss() })
  try {
    await page.waitForFunction(() => window.RoshemHost?.join && document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 }); await wait(1500)
    const ed = page.frames().find(f => /documenteditor/.test(f.url()))
    const all = () => ed.evaluate(() => RoshemEditor.texts().map(b => [b.sys ? 'n' : 'b', b.text])), body = async () => (await all()).filter(x => x[0] === 'b').slice(0, 2).map(x => x[1])
    await ed.evaluate(() => { const T = RoshemEditor.texts(), b = T.find(x => !x.sys), n = T.find(x => x.sys); RoshemEditor.change([{ id: b.id, from: 0, to: 0, text: 'אלון תאנה הרימון זית\rשקד 12\r' }, { id: n.id, from: n.text.length, to: n.text.length, text: ' אלון' }]) }); await wait(500)
    const was = await all()
    await ed.evaluate(() => document.getElementById('area_id').focus())
    await page.keyboard.down('Control'); await page.keyboard.press('KeyH'); await page.keyboard.up('Control'); await wait(500)
    const inFind = async text => { await ed.evaluate(t => [...document.querySelectorAll('.rf .rf-btn')].find(b => b.textContent === t)?.click(), text); await wait(600) }
    const open = async () => { if (await ed.evaluate(() => document.querySelector('.rf-saved').hidden)) await inFind('שמורים'); await inFind('רשימות החלפה…') }
    const click = async text => { await page.evaluate(t => [...document.querySelectorAll('dialog.lists button')].find(b => b.textContent === t).click(), text); await wait(700) }
    const choose = async name => { await page.evaluate(name => { const s = document.querySelector('dialog.lists select'); s.value = [...s.options].find(o => o.textContent === name).value; s.dispatchEvent(new Event('change')) }, name); await wait(300) }
    const rows = () => page.evaluate(() => [...document.querySelectorAll('dialog.lists .list-row')].map(r => [r.querySelector('input[type=checkbox]').checked, ...[...r.querySelectorAll('input[type=text]')].map(i => i.value)]))
    const set = (row, at, value) => page.evaluate((row, at, value) => { const i = document.querySelectorAll('dialog.lists .list-row')[row].querySelectorAll('input[type=text]')[at]; i.value = value; i.dispatchEvent(new Event('input')) }, row, at, value)
    const title = v => page.evaluate(v => { const i = document.querySelector('dialog.lists .list-name'); if (v !== undefined) { i.value = v; i.dispatchEvent(new Event('input')) } return i.value }, v)
    const toast = () => page.evaluate(() => document.getElementById('toast').textContent), shown = () => page.evaluate(() => !!document.querySelector('dialog.lists[open]'))

    await open()
    ok('the lists that Roshem saved are here', same(await page.evaluate(() => [...document.querySelector('dialog.lists select').options].map(o => o.textContent + (o.disabled ? '!' : ''))), ['רשימה חדשה', 'ניקוי', 'סדר', 'עתיד (נשמרה בגרסה חדשה יותר)!']))
    await choose('ניקוי')
    ok('with their rows', same(await rows(), given.item.data.pairs.map(p => [!p.off, p.find, p.replace])), await rows())
    await choose('סדר')
    const dirs = i => page.evaluate(i => { const r = document.querySelectorAll('dialog.lists .list-row')[i], wild = r.querySelectorAll('.list-checks input')[2], of = () => r.querySelector('input[type=text]').dir, out = [of()]; wild.click(); out.push(of()); wild.click(); return [...out, of()].join() }, i)
    ok('a pattern reads from the left', (await dirs(6)) === 'ltr,auto,ltr' && (await dirs(0)) === 'auto,ltr,auto', [await dirs(6), await dirs(0)])
    await page.screenshot({ path: path.join(out, 'replacelists.png') })
    await click('החלפה בחיבור')
    ok('in order, each on the result of the one before', same(await body(), ['ארז תאנה הרימון זית', '12 שקד']), await body())
    ok('in the notes too', (await all()).find(x => x[0] === 'n')[1].endsWith(' ארז'), (await all()).find(x => x[0] === 'n'))
    const said = await toast()
    ok('what was not done is said, with the reason', /שורה 4/.test(said) && /שורה 5/.test(said) && /שורה 6/.test(said) && !/שורה [1237]/.test(said), said)
    await ed.evaluate(() => Asc.editor.Undo()); await wait(600)
    ok('one undo takes back all of it', same(await all(), was), await body())

    // החלפה שמורידה הערה, ואחריה החלפה שמחפשת את הטקסט שהיה בה
    const notes = list => list.filter(x => x[0] === 'n').length
    await choose('רשימה חדשה'); await click('הוספת שורה'); await set(0, 0, '^f'); await set(1, 0, 'אלון'); await set(1, 1, 'ברוש'); await click('החלפה בחיבור')
    ok('a note that was removed is not searched again', notes(was) > 0 && notes(await all()) === 0 && (await body())[0].startsWith('ברוש '), [notes(was), notes(await all()), await toast()])
    await ed.evaluate(() => Asc.editor.Undo()); await wait(800)
    ok('and one undo brings it back', same(await all(), was), notes(await all()))
    await ed.evaluate(() => Asc.editor.Redo()); await wait(800)
    ok('and redo takes it again', notes(await all()) === 0)
    await ed.evaluate(() => Asc.editor.Undo()); await wait(800)

    // בלי מה להחליף אין צעד ביטול
    await choose('רשימה חדשה'); await set(0, 0, 'קקקק'); await set(0, 1, 'x')
    const steps = () => ed.evaluate(() => AscCommon.History.Index), at = await steps()
    await click('החלפה בחיבור')
    ok('nothing found is not a step', (await steps()) === at && /לא נמצא/.test(await toast()), [at, await steps(), await toast()])

    await title('חדשה'); await click('שמירת הרשימה')
    const made = files().find(f => f.startsWith('חדשה')), saved = made && JSON.parse(read(made))
    ok('a new list is a file by the rules', saved && made === `חדשה-${saved.id}.json` && saved.format === 'roshem-item' && saved.v === 1 && saved.kind === 'replacements' && same(saved.data, { pairs: [{ find: 'קקקק', replace: 'x' }] }), [made, saved])
    ok('and it stays open', (await title()) === 'חדשה' && (await rows()).length === 1, await rows())
    await click('הוספת שורה'); answer = false; asked.length = 0
    await set(1, 0, 'עוד'); await choose('סדר')
    ok('another list asks about what was not saved', asked.length === 1 && (await title()) === 'חדשה', [asked, await title()])
    await click('סגירה'); ok('and so does closing', asked.length === 2 && (await shown()))
    answer = true; await choose('סדר')
    await set(0, 1, 'אורן'); await click('שמירת הרשימה')
    const order = JSON.parse(read('סדר-r2.json'))
    ok('saving keeps what is not known here', order.data.pairs[0].replace === 'אורן' && order.data.pairs[1].hint === 'נהר' && order.color === 'green' && order.data.pairs[2].off === true && order.data.pairs.length === 7, order)

    // תוכנה אחרת שינתה את הקובץ בזמן שהרשימה פתוחה
    const other = JSON.stringify({ ...order, name: 'סדר', data: { pairs: [{ find: 'אחר', replace: '' }] } }); fs.writeFileSync(path.join(dir, 'סדר-r2.json'), other)
    await set(0, 1, 'שלנו'); await click('שמירת הרשימה')
    const copy = files().find(f => f.includes('(עותק)'))
    ok('a change from elsewhere stays, and ours is beside it', read('סדר-r2.json') === other && copy && JSON.parse(read(copy)).data.pairs[0].replace === 'שלנו' && /עותק/.test(await toast()), [files(), await toast()])
    await choose('חדשה'); answer = false; await click('מחיקת הרשימה'); ok('deleting asks first', files().includes(made))
    answer = true; await click('מחיקת הרשימה'); ok('and then deletes', !files().includes(made), files())
    await click('סגירה'); ok('closed', !(await shown()))
    ok('a newer file is as it was', JSON.parse(read('עתיד-r3.json')).v === 2)
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
