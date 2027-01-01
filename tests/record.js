// SPDX-License-Identifier: AGPL-3.0-only
// הרשומה של העימוד במסמך: שדות שגרסה אחרת רשמה נשמרים, והגרסה של המנוע נרשמת רק בשמירה שביקשו. node tests/record.js <docx> <תיקייה>
const { start } = require('./drive'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 600)); if (!v) bad++ }
const lock = JSON.parse(fs.readFileSync(path.join(__dirname, '../engine-next/LOCK.json'), 'utf8')), ENGINE = `${lock.version}+${lock.commit.slice(0, 7)}`
;(async () => {
  const [, , clean, out] = process.argv, data = path.join(out, 'data')
  fs.rmSync(data, { recursive: true, force: true })
  fs.mkdirSync(data, { recursive: true })
  const copy = name => (fs.copyFileSync(clean, path.join(out, name)), path.join(out, name))
  const a = copy('a.docx'), b = copy('b.docx')
  let s
  const open = async file => {
    s = await start(file, { data })
    await s.page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 })
    const pane = await s.page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 25000, polling: 100 }); await wait(800)
    const ed = s.page.frames().find(f => /documenteditor/.test(f.url()))
    return {
      pane,
      text: () => ed.evaluate(() => RoshemEditor.settings()),
      record: async () => JSON.parse(await ed.evaluate(() => RoshemEditor.settings())),
      put: text => ed.evaluate(t => RoshemEditor.setSettings(t), text),
      act: async f => { await pane.evaluate(f); await wait(300) },
      save: async () => { await s.page.evaluate(() => RoshemHost.save()); await wait(200) },
      pages: () => pane.evaluate(() => [...document.querySelectorAll('#pages .ln')].map(l => { const r = l.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), l.textContent].join() }).join('\n'))
    }
  }
  const FOREIGN = { future: { a: [1, 'ב'] }, newer: 'x' }
  const same = r => JSON.stringify([r.future, r.newer]) === JSON.stringify([FOREIGN.future, FOREIGN.newer])
  try {
    // מסמך שגרסה אחרת שמרה, עם מנוע שאין כאן. הרשומה ישנה, ויש בה שדה שערכו השתנה מאז
    let w = await open(a)
    const text = JSON.stringify({ v: 3, template: 'mb', gap: 4, ...FOREIGN, engine: '9.9.9' })
    await w.put(text)
    await w.pane.evaluate(t => RoshemPane.settings.open(t), text); await wait(300)
    await w.save(); await s.stop()
    w = await open(a)
    ok('a record of another version opens as it is', (await w.text()) === text, await w.text())
    ok('and shows in the engine that is here', await w.pane.evaluate(() => RoshemPane.settings.values.template === 'mb' && RoshemPane.settings.values.gap === 4 && !!RoshemPane.result))
    const kept = async name => { const r = await w.record(); ok(name, same(r) && r.engine === '9.9.9', r) }
    await w.act(() => RoshemPane.settings.set('gap', 3)); await kept('unknown fields stay after a change')
    await w.act(() => RoshemPane.settings.pick('sa')); await kept('after another template')
    await w.act(() => RoshemPane.settings.reset()); await kept('after a reset')
    await w.act(() => { RoshemPane.settings.set('gap', 5); window.mine = RoshemPane.settings.saveAs('שלי', RoshemPane.meta, [...RoshemPane.book.systems]).id }); await kept('after saving a template and using it')
    const lib = await w.pane.evaluate(() => [RoshemPane.settings.current === window.mine, JSON.stringify(RoshemPane.settings.library.records), JSON.stringify(RoshemPane.settings.values)])
    ok('the saved template is the chosen one, and nothing unknown is in it', lib[0] && !/future|9\.9\.9/.test(lib[1] + lib[2]), lib)
    const prefs = await s.page.evaluate(() => fetch('/api/prefs').then(r => r.json()))
    ok('nor in the preferences', prefs['roshem-pane'] && !/future|engine/.test(prefs['roshem-pane']), prefs['roshem-pane'])
    await w.save(); await s.stop()
    w = await open(a); await kept('after saving and opening again'); await s.stop()

    const before = fs.readFileSync(b)
    w = await open(b)
    ok('another document has no record until something is chosen', (await w.text()) === '', await w.text())
    await w.act(() => RoshemPane.settings.set('gap', 1)); let r = await w.record()
    ok('and takes nothing of the first one', !('future' in r) && !('newer' in r), r)
    ok('a change does not write the engine', r.gap === 1 && !('engine' in r), r)
    await s.stop()
    ok('closing without saving leaves the file', before.equals(fs.readFileSync(b)))
    w = await open(b)
    await w.act(() => RoshemPane.settings.set('gap', 3))
    const look = await w.pages()
    await w.save(); r = await w.record()
    ok('a save writes the engine', r.engine === ENGINE, r)
    ok('the page is the same', look.length > 200 && look === (await w.pages()))
    await w.act(() => RoshemPane.settings.set('gap', 2)); r = await w.record()
    ok('and it stays', r.engine === ENGINE && r.gap === 2, r)
    await s.stop()
    w = await open(b); r = await w.record()
    ok('the engine is in the file', r.engine === ENGINE, r)
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s?.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
