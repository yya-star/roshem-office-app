// SPDX-License-Identifier: AGPL-3.0-only
// node tests/ownornament.js <docx> <תיקייה>: העיטורים של המשתמש, מהתיקייה שמשותפת לתוכנות של רושם (shared/user-items.json)
const { start } = require('./drive'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
const [, , file, out] = process.argv, data = path.join(out, 'data'), dir = path.join(data, 'ornaments')
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more)?.slice(0, 900)); if (!v) bad++ }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

;(async () => {
  fs.mkdirSync(dir, { recursive: true })
  const given = JSON.parse(fs.readFileSync(path.join(__dirname, 'shared/user-items.json'), 'utf8')).files.filter(f => f.folder === 'ornaments'), good = given.find(f => f.state === 'ok')
  const put = (name, v) => fs.writeFileSync(path.join(dir, name), JSON.stringify(v, null, 1) + '\n'), read = name => fs.readFileSync(path.join(dir, name), 'utf8'), files = () => fs.readdirSync(dir).sort()
  for (const f of given) put(f.name, f.item)
  const like = (id, name, data, more) => ({ ...good.item, id, name, data: { ...good.item.data, ...data }, ...more })
  // ציור שיש בו משהו שלא מכירים לא מצויר
  put('זר-own-5e-6f.json', like('own-5e-6f', 'זר', { paths: [{ d: 'M0 0L10 10', w: 1, href: 'x' }] }))
  put('עקום-own-7a-8b.json', like('own-7a-8b', 'עקום', { paths: [{ d: '"/><script>', fill: true }] }))
  put('עתידי-own-9c-0d.json', like('own-9c-0d', 'עתידי', {}, { v: 2 }))
  const untouched = Object.fromEntries(files().map(f => [f, read(f)]))
  const s = await start(file, { data }), { page } = s, asked = []
  let answer = false
  page.on('dialog', d => { asked.push(d.message()); answer ? d.accept() : d.dismiss() })
  try {
    await page.waitForFunction(() => window.RoshemHost?.ornament && document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url())), ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 25000 }); await wait(1000)
    const open = async () => { await page.evaluate(() => RoshemHost.ornament()); await wait(900) }
    const kind = async name => { await page.evaluate(name => { const s = document.querySelector('dialog.ornaments select'); s.value = [...s.options].find(o => o.textContent === name).value; s.dispatchEvent(new Event('change')) }, name); await wait(400) }
    const list = () => page.evaluate(() => [...document.querySelectorAll('dialog.ornaments .ornament')].map(b => b.title + (b.disabled ? '!' : '')))
    const button = text => page.evaluate(t => { const b = [...document.querySelectorAll('dialog.ornaments button')].find(b => b.textContent === t); return !!b && !b.hidden && !b.disabled }, text)
    const click = async text => { await page.evaluate(t => [...document.querySelectorAll('dialog.ornaments button')].find(b => b.textContent === t).click(), text); await wait(700) }
    const toast = () => page.evaluate(() => document.getElementById('toast').textContent)
    await ed.evaluate(() => { const b = RoshemEditor.texts().filter(x => !x.sys)[1]; RoshemEditor.place({ id: b.id, unit: 5 }) })

    await open()
    ok('an ornament of the library cannot be removed', !(await button('הסרה מהרשימה')))
    await kind('העיטורים שלי')
    ok('what Roshem saved is here; what cannot be drawn is not', same(await list(), [good.item.name, 'עתידי (נשמר בגרסה חדשה יותר)!']), await list())
    ok('it is drawn in the color that was chosen', await page.evaluate(async () => { const i = document.querySelector('dialog.ornaments .ornament img'); await i.decode(); return i.naturalWidth > 0 && decodeURIComponent(i.src).includes('#000000') && (decodeURIComponent(i.src).match(/<path/g) || []).length === 2 }))
    await page.screenshot({ path: path.join(out, 'own.png') })
    await page.evaluate(() => { const w = document.querySelector('dialog.ornaments input[type=number]'); w.value = 60; w.dispatchEvent(new Event('input')) })
    await click('הוספה'); await wait(1800)
    const pictures = () => ed.evaluate(() => Asc.editor.WordControl.m_oLogicDocument.GetAllDrawingObjects().map(d => [d.Extent.W, d.Extent.H])), [box] = [good.item.data.box]
    const now = await pictures()
    ok('it goes into the document like the others', now.length === 1 && Math.abs(now[0][0] - 60) < 0.3 && Math.abs(now[0][1] - (60 * box[1]) / box[0]) < 0.3, now)
    ok('and the page shows it', await pane.evaluate(() => { const r = RoshemPane.result; r.pages.forEach((_, i) => r.draw(i)); return [...document.querySelectorAll('#pages img')].filter(i => i.naturalWidth > 300).length === 1 }))

    await open()
    ok('the kind is remembered', same((await list())[0], good.item.name), await list())
    await click('הסרה מהרשימה')
    ok('removing asks first', asked.length === 1 && files().includes(good.name), asked)
    answer = true
    fs.writeFileSync(path.join(dir, good.name), untouched[good.name] + '\n')
    await click('הסרה מהרשימה')
    ok('a file that changed elsewhere is not removed', files().includes(good.name) && /לא הוסר/.test(await toast()), await toast())
    await click('הסרה מהרשימה')
    ok('and then it is removed', !files().includes(good.name) && !(await list()).includes(good.item.name), [files(), await list()])
    ok('the picture stays in the document', (await pictures()).length === 1)
    ok('nothing usable is left, and it says where to add', !(await button('הוספה')) && !(await button('הסרה מהרשימה')) && /SVG/.test(await page.evaluate(() => document.querySelector('dialog.ornaments').textContent)))
    await kind('מפרידים')
    ok('the library is as it was', (await list()).length > 20 && (await button('הוספה')))
    ok('the other files were not touched', files().every(f => read(f) === untouched[f]) && files().length === Object.keys(untouched).length - 1, files())
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
