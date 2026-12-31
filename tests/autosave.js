// SPDX-License-Identifier: AGPL-3.0-only
// שמירה אוטומטית: מתי כן ומתי לא, והמתג שלה. node tests/autosave.js <docx>
const { start } = require('./drive'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 600)); if (!v) bad++ }
;(async () => {
  const { createAutosave } = await import('data:text/javascript;base64,' + fs.readFileSync(path.join(process.env.ROSHEM_SRC, 'features/autosave/window/autosave.js')).toString('base64'))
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
  const s = await start(process.argv[2]), { page } = s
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
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
