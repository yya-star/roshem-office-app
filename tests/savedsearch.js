// SPDX-License-Identifier: AGPL-3.0-only
// node tests/savedsearch.js <docx> <תיקייה>: חיפושים שמורים, בתיקייה ובמבנה שמשותפים לתוכנות של רושם (shared/user-items.json)
const { start } = require('./drive'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
const [, , file, out] = process.argv, data = path.join(out, 'data'), dir = path.join(data, 'searches')
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more)?.slice(0, 900)); if (!v) bad++ }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const NEWER = ' (נשמר בגרסה חדשה יותר)'

;(async () => {
  fs.mkdirSync(dir, { recursive: true })
  // הקבצים כמו שרושם שומר אותם
  const given = JSON.parse(fs.readFileSync(path.join(__dirname, 'shared/user-items.json'), 'utf8')).files.filter(f => f.folder === 'searches')
  const textOf = f => f.text ?? JSON.stringify(f.item, null, 1) + '\n'
  for (const f of given) fs.writeFileSync(path.join(dir, f.name), textOf(f))
  const files = () => fs.readdirSync(dir).sort(), read = name => fs.readFileSync(path.join(dir, name), 'utf8'), item = name => JSON.parse(read(name))
  const s = await start(file, { data }), { page } = s, asked = []
  let answer = true
  page.on('dialog', d => { asked.push(d.message()); answer ? d.accept() : d.dismiss() })
  try {
    await page.waitForFunction(() => window.RoshemHost?.join && document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 }); await wait(1500)
    const ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await ed.evaluate(() => document.getElementById('area_id').focus())
    await page.keyboard.down('Control'); await page.keyboard.press('KeyF'); await page.keyboard.up('Control'); await wait(500)
    const click = async (sel, text) => { const n = await ed.evaluate((sel, text) => { const b = [...document.querySelectorAll(sel)].find(b => b.textContent === text && !b.disabled); b?.click(); return !!b }, sel, text); await wait(500); return n }
    const toggle = () => click('.rf-btn', 'שמורים')
    const names = () => ed.evaluate(() => [...document.querySelectorAll('.rf-saved .rf-name')].map(b => b.textContent + (b.disabled ? '!' : '')))
    const load = name => click('.rf-saved .rf-name', name)
    const drop = async name => { await ed.evaluate(name => [...document.querySelectorAll('.rf-saved .rf-row')].find(r => r.querySelector('.rf-name')?.textContent === name).querySelector('[aria-label^="מחיקה"]').click(), name); await wait(500) }
    const fill = async (q, r) => { await ed.evaluate((q, r) => { const [a, b] = document.querySelectorAll('.rf-input'); a.value = q; if (r !== undefined) b.value = r; a.dispatchEvent(new Event('input')) }, q, r); await wait(400) }
    const tick = (name, on) => ed.evaluate((name, on) => { const i = [...document.querySelectorAll('.rf-tick')].find(l => l.textContent === name).querySelector('input'); if (i.checked !== on) i.click() }, name, on)
    const keep = async name => { await ed.evaluate(name => (document.querySelector('.rf-saved input').value = name), name); await click('.rf-saved .rf-btn', 'שמירה') }
    const state = () => ed.evaluate(() => ({ q: document.querySelectorAll('.rf-input')[0].value, r: document.querySelectorAll('.rf-input')[1].value, replacing: !document.querySelector('.rf-replace').hidden, on: [...document.querySelectorAll('.rf-tick')].filter(l => l.querySelector('input').checked).map(l => l.textContent) }))
    const toast = () => page.evaluate(() => document.getElementById('toast').textContent)

    ok('the list opens', await toggle())
    const wanted = given.filter(f => f.state !== 'skip').map(f => f.item.name + (f.state === 'newer' ? NEWER + '!' : '')).sort((a, b) => a.localeCompare(b, 'he'))
    ok('what Roshem saved is here, and only what is known', same([...(await names())].sort((a, b) => a.localeCompare(b, 'he')), wanted), [await names(), wanted])
    ok('nothing else is written there', !/null|undefined/.test(await ed.evaluate(() => document.querySelector('.rf-saved').textContent)))
    await page.screenshot({ path: path.join(out, 'savedsearch.png') })
    await tick('סוף מילה', true)
    await load('ענף ועלה')
    let now = await state()
    ok('loading fills the search', now.q === 'ענף' && !now.replacing && same(now.on, ['התעלמות מניקוד', 'מילה שלמה']), now)
    await load('תבנית'); now = await state()
    ok('and the replacement and the pattern', now.replacing && now.r === '\\2 \\1' && same(now.on, ['תווים כלליים']), now)

    // שמירה של חיפוש חדש, כמו שרושם קורא אותו
    await tick('תווים כלליים', false); await tick('כל צורות המילה', true); await fill('נהר^p', 'ים'); await keep('חדש: א/ב')
    const made = files().find(f => f.startsWith('חדש'))
    const saved = made && item(made)
    ok('a new one is a file by the rules', saved && made === `חדש א ב-${saved.id}.json` && saved.format === 'roshem-item' && saved.v === 1 && saved.kind === 'search' && saved.name === 'חדש: א/ב' && same(saved.data, { find: 'נהר^p', replace: 'ים', options: { forms: true } }), [made, saved])
    ok('and it is in the list', (await names()).includes('חדש: א/ב'), await names())

    // אותו שם: שואלים, ושדות שלא מוכרים נשארים
    await fill('סלע', 'הר'); answer = false; await keep('שדה נוסף')
    const extra = given.find(f => f.item?.id === 's3')
    ok('the same name asks first', asked.length === 1 && read(extra.name) === textOf(extra), asked)
    answer = true; await keep('שדה נוסף')
    const changed = item(extra.name)
    ok('replacing keeps what is not known here', changed.data.find === 'סלע' && changed.id === 's3' && changed.color === 'green' && changed.data.hint === 'נהר', changed)

    // תוכנה אחרת שינתה את הקובץ אחרי שהרשימה נקראה
    const first = given[0], other = JSON.stringify({ ...first.item, data: { find: 'אחר' } })
    fs.writeFileSync(path.join(dir, first.name), other)
    await fill('שלנו', ''); await keep(first.item.name)
    const copy = files().find(f => f.includes('(עותק)'))
    ok('a change from elsewhere stays, and ours is beside it', read(first.name) === other && copy && item(copy).data.find === 'שלנו' && item(copy).id !== first.item.id && /עותק/.test(await toast()), [files(), await toast()])
    fs.writeFileSync(path.join(dir, first.name), other + '\n')
    await drop(first.item.name)
    ok('nor is it deleted', read(first.name) === other + '\n' && /לא נמחק/.test(await toast()), await toast())
    answer = false; await drop('חדש: א/ב')
    ok('deleting asks first', files().includes(made))
    answer = true; await drop('חדש: א/ב')
    ok('and then deletes', !files().includes(made) && !(await names()).includes('חדש: א/ב'), files())

    await tick('ביטוי רגולרי', true); const before = files(); await keep('רגולרי')
    ok('a regular expression is not saved, and it says so', same(files(), before) && /לא נשמר/.test(await toast()), await toast())
    await load('תבנית'); now = await state()
    ok('loading leaves the regular expression', same(now.on, ['תווים כלליים']), now)
    const left = given.filter(f => f.state !== 'ok').every(f => read(f.name) === textOf(f))
    ok('files that are not known are as they were', left)
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
