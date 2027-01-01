// SPDX-License-Identifier: AGPL-3.0-only
// שני מנועי העימוד: באיזה מהם נפתח כל מסמך, והמעבר ביניהם מטופס העיצוב. node tests/engines.js <docx> <תיקייה>
const { start } = require('./drive'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more)?.slice(0, 2500)); if (!v) bad++ }
const PREVIOUS = fs.readFileSync(path.join(__dirname, '../ENGINE.txt'), 'utf8').split(/\s/)[0].replace(/^v/, '')
const lock = JSON.parse(fs.readFileSync(path.join(__dirname, '../engine-next/LOCK.json'), 'utf8')), NEW = `${lock.version}+${lock.commit.slice(0, 7)}`
;(async () => {
  const [, , clean, out] = process.argv, data = path.join(out, 'data')
  fs.rmSync(data, { recursive: true, force: true })
  fs.mkdirSync(data, { recursive: true })
  const copy = name => (fs.copyFileSync(clean, path.join(out, name)), path.join(out, name))
  let s, ed
  const frames = () => s.page.frames().filter(f => /\/pane\/(previous\.html)?$/.test(f.url()))
  // השרת מפנה את index.html אל התיקייה
  const PAGES = { new: '/pane/', previous: '/pane/previous.html' }
  /** החלונית, אחרי שהעמודים שלה מוצגים */
  const pane = async which => {
    const f = await s.page.waitForFrame(f => f.url().endsWith(PAGES[which]), { timeout: 25000 })
    await f.waitForFunction(() => window.RoshemPane?.last, { timeout: 25000, polling: 100 })
    await settled(f)
    return f
  }
  const settled = f => f.waitForFunction(() => performance.timeOrigin + performance.now() - RoshemPane.last.at > 500 && !/מעמד/.test(document.getElementById('state').textContent), { timeout: 30000, polling: 50 })
  const open = async (file, which) => {
    s = await start(file, { data })
    await s.page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 })
    ed = s.page.frames().find(f => /documenteditor/.test(f.url()))
    return pane(which)
  }
  const record = async () => JSON.parse(await ed.evaluate(() => RoshemEditor.settings()))
  const rest = ({ engine, layoutEngine, ...r }) => JSON.stringify(r)
  const save = async () => { await s.page.evaluate(() => RoshemHost.save()); await wait(200) }
  const lines = f => f.evaluate(() => { RoshemPane.result.pages.forEach((_, i) => RoshemPane.result.draw(i)); return [...document.querySelectorAll('#pages .ln')].map(l => { const r = l.getBoundingClientRect(), p = l.closest('.page'), o = p.getBoundingClientRect(), z = o.width / p.offsetWidth; return [Math.round((r.left - o.left) / z), Math.round((r.top - o.top) / z), l.textContent].join() }).join('\n') })
  const text = () => ed.evaluate(() => RoshemEditor.texts ? JSON.stringify(RoshemEditor.texts()) : '')
  const differ = (a, b) => { const x = a.split('\n'), y = b.split('\n'), i = x.findIndex((l, i) => l !== y[i]); return [x.length, y.length, x.filter(l => !y.includes(l)).length, y.filter(l => !x.includes(l)).slice(0, 5), i, x[i], y[i]] }
  const type = t => ed.evaluate(t => { Asc.editor.WordControl.m_oLogicDocument.MoveCursorToStartPos(); Asc.editor.asc_enterText([...t].map(c => c.codePointAt(0))) }, t)
  const choose = async (f, value) => {
    if (await f.evaluate(() => document.getElementById('form').hidden)) { await f.click('#design'); await f.waitForFunction(() => !document.getElementById('form').hidden) }
    await f.evaluate(v => {
      const s = [...document.querySelectorAll('#fields label')].find(l => l.firstChild.textContent === 'מנוע העימוד').querySelector('select')
      s.value = v
      s.dispatchEvent(new Event('change'))
    }, value)
  }
  try {
    const file = copy('a.docx'), other = copy('b.docx')
    let f = await open(file, 'new')
    await f.evaluate(() => { RoshemPane.settings.set('gap', 4) })
    await f.select('#template', 'mb')
    // הטופס פתוח גם אחרי כל מעבר, ולכן העמוד באותו גודל
    await f.click('#design')
    await wait(600); await settled(f)
    const first = await lines(f), was = await record(), words = await text()
    ok('a document opens in the new engine, and only it is loaded', frames().length === 1 && first.length > 200)

    await choose(f, 'previous')
    f = await pane('previous')
    ok('the previous engine replaces it', frames().length === 1 && (await record()).layoutEngine === 'previous')
    ok('no other setting changed', rest(await record()) === rest(was) && rest(was) === (await f.evaluate(() => JSON.stringify(RoshemPane.settings.values))), [was, await record()])
    ok('the same document is on the pages', (await lines(f)).length > 200)
    ok('the form is open again', await f.evaluate(() => !document.getElementById('form').hidden))

    await choose(f, 'new')
    // מה שמוקלד בזמן שהחלונית נטענת מגיע אליה
    await type('זמן המעבר ')
    f = await pane('new')
    await f.waitForFunction(() => document.getElementById('pages').textContent.includes('זמן המעבר'), { timeout: 10000 })
    ok('text typed during the change is on the page', true)
    await ed.evaluate(() => Asc.editor.Undo())
    await f.waitForFunction(() => !document.getElementById('pages').textContent.includes('זמן המעבר'), { timeout: 10000 })
    await settled(f)
    ok('back in the new engine every line is where it was', (await lines(f)) === first, differ(first, await lines(f)))
    ok('and the text is the same', (await text()) === words)
    await ed.evaluate(() => Asc.editor.Undo())
    f = await pane('previous')
    ok('undo brings the engine back too', (await record()).layoutEngine === 'previous', await record())
    await save(); await s.stop()
    f = await open(file, 'previous')
    ok('the choice and its version are in the file', (await record()).engine === PREVIOUS, await record())
    const box = () => [...document.querySelectorAll('#fields label')].find(l => l.firstChild.textContent === 'הקודם בכל המסמכים')?.querySelector('input')
    await f.click('#design')
    await f.waitForFunction(`(${box})()`, { timeout: 5000 })
    await f.evaluate(`(${box})().click()`); await wait(400)
    await s.stop()
    f = await open(other, 'previous')
    ok('the previous engine can be the choice for every document', true)
    await choose(f, 'new')
    f = await pane('new')
    await save()
    ok('and one document can still have the new one', (await record()).layoutEngine === 'new' && (await record()).engine === NEW, await record())
    ok('no errors', !s.errors.filter(e => e.startsWith('page:')).length, s.errors)
  } catch (e) {
    ok('run', false, [e.stack, s && frames().map(f => f.url())])
  } finally {
    await s?.stop()
  }
  process.exit(bad ? 1 : 0)
})()
