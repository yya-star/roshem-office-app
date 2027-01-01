// SPDX-License-Identifier: AGPL-3.0-only
// שמירה אוטומטית וגיבוי של מה שלא נשמר: מתי כן ומתי לא, והמתג. node tests/autosave.js <docx>
const { start } = require('./drive'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 600)); if (!v) bad++ }
;(async () => {
  const part = name => import('data:text/javascript;base64,' + fs.readFileSync(path.join(process.env.ROSHEM_SRC, 'features/autosave/window/' + name)).toString('base64'))
  const { createAutosave } = await part('autosave.js')
  const run = (over, steps) => {
    const st = { on: true, saved: true, modified: true, edits: 1, busy: false, now: 0, ...over }
    let n = 0
    const a = createAutosave({ on: () => st.on, saved: () => st.saved, modified: () => st.modified, edits: () => st.edits, busy: () => st.busy, save: async () => void n++, now: () => st.now, every: 100 })
    for (const s of steps) { Object.assign(st, s); a.tick() }
    return n
  }
  const later = [{ now: 50 }, { now: 150 }, { now: 160 }]
  ok('saves after a while, once', run({}, later) === 1)
  ok('not when it is off, not without a file, not without changes', !run({ on: false }, later) && !run({ saved: false }, later) && !run({ modified: false }, later))
  ok('not in the middle of writing, and right after it', run({}, [{ now: 150, edits: 2 }, { now: 160, edits: 3 }, { now: 170, edits: 4 }]) === 0 && run({}, [{ now: 150, edits: 2 }, { now: 160, edits: 2 }]) === 1)
  ok('not while something else is open', !run({ busy: true }, later))
  const { createBackup } = await part('backup.js')
  // דקות של כתיבה, שינוי בכל gap אלפיות שנייה חוץ מהזמנים שב־pauses. מחזיר מתי נכתב גיבוי, בשניות
  const typing = async (gap, minutes, { pauses = [], ...over } = {}) => {
    const st = { edits: 0, now: 0, modified: true, busy: false, good: true, ...over }, at = []
    const b = createBackup({ edits: () => st.edits, modified: () => st.modified, busy: () => st.busy, write: async () => (at.push(Math.round(st.now / 1000)), st.good), now: () => st.now })
    for (; st.now < minutes * 60000; st.now += 100) {
      if (!(st.now % gap) && !pauses.some(([a, z]) => st.now >= a * 1000 && st.now < z * 1000)) st.edits++
      b.tick()
      await null; await null; await null; await null
    }
    return at
  }
  const fast = await typing(100, 10), words = await typing(100, 10, { pauses: [[130, 130.6]] }), rest = await typing(100, 2, { pauses: [[70, 120]] })
  ok('backup: writing without a stop is kept every three minutes', fast.length === 3 && fast.every((t, i) => Math.abs(t - 180 * (i + 1)) < 2), fast)
  ok('backup: after two minutes a short pause is enough', words[0] === 130, words)
  ok('backup: a real pause, as before, and only once', rest.length === 1 && Math.abs(rest[0] - 80) < 2, rest)
  ok('backup: not without changes and not during a save', !(await typing(100, 5, { modified: false })).length && !(await typing(100, 5, { busy: true })).length)
  const failed = await typing(100, 6, { good: false })
  ok('backup: one that failed is tried again, once a minute', failed.length === 3 && failed[1] - failed[0] === 60, failed)
  // על עותק: כאן גם שומרים
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'roshem-autosave-')), file = path.join(dir, 'a.docx')
  fs.copyFileSync(process.argv[2], file)
  const s = await start(file, { before: page => page.evaluateOnNewDocument(() => {
    // שעון מהיר פי עשרים: שלוש דקות של כתיבה הן תשע שניות
    if (window !== top) return
    const real = Date.now.bind(Date), from = real()
    Date.now = () => from + (real() - from) * 20
  }) }), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 }); await wait(1200)
    const ed = page.frames().find(f => /documenteditor/.test(f.url()))
    const menu = () => ed.evaluate(() => { document.querySelector('a[data-tab=roshem]').click(); document.querySelector('#roshem-as .dropdown-toggle').click(); const i = [...document.querySelectorAll('.dropdown-menu a')].find(a => /שמירה אוטומטית/.test(a.textContent)), was = i.classList.contains('checked'); i.click(); return was })
    const first = await menu(); await wait(400)
    const said = await page.evaluate(() => document.getElementById('toast').textContent), second = await menu(); await wait(400)
    ok('the switch in the menu, off at first', first === false && second === true && /לבד, כל כמה דקות/.test(said), [first, second, said])
    // חלון אחר שומר את מידותיו: המתג לא חוזר לאחור
    const on = await menu(); await wait(400)
    await page.evaluate(() => fetch('/api/prefs/roshem-window', { method: 'POST', body: '{"width":500}' })); await wait(200)
    const prefs = await page.evaluate(() => fetch('/api/prefs').then(r => r.json()))
    ok('the switch is kept by itself', on === false && prefs['roshem-autosave'] === '1', prefs)
    const drafts = () => page.evaluate(() => fetch('/api/recent').then(r => r.json()).then(r => r.drafts.length))
    await menu(); await wait(300) // בלי שמירה אוטומטית
    await ed.evaluate(() => { const p = Asc.editor.WordControl.m_oLogicDocument.Content[0]; RoshemEditor.place({ id: p.GetId(), unit: 0 }) })
    await (await page.$('#writing iframe')).focus()
    const before = await drafts(), until = Date.now() + 21000
    let n = 0, at = 0
    while (Date.now() < until && !at) { await page.keyboard.sendCharacter('א'); await wait(15); if (++n % 20 === 0 && (await drafts())) at = n }
    ok('writing without a stop leaves a copy to recover', !before && at > 0, [before, n])
    ok('and every letter is there', (await ed.evaluate(() => Asc.editor.WordControl.m_oLogicDocument.Content[0].GetText())).startsWith('א'.repeat(n)))
    // גיבוי שמתעכב בדרך: השמירה מחכה לו, ולא נשאר אחריה מסמך ישן שמוצע לשחזור
    await page.evaluate(() => { const f = window.fetch; window.fetch = async (...a) => { if (/\/draft$/.test(a[0])) await new Promise(r => setTimeout(r, 1500)); return f(...a) } })
    await page.keyboard.sendCharacter('ב')
    await page.evaluate(() => Promise.all([RoshemHost.backup(), RoshemHost.save()])); await wait(300)
    ok('a save waits for a backup on its way', (await drafts()) === 0 && !(await page.title()).startsWith('●'), [await drafts(), await page.title()])
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
    fs.rmSync(dir, { recursive: true, force: true })
  }
  process.exitCode = bad ? 1 : 0
})()
