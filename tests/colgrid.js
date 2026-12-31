// SPDX-License-Identifier: AGPL-3.0-only
// שורות הטורים זו מול זו: כבוי עד שמדליקים, וכיבוי מחזיר את העימוד הקודם. node tests/colgrid.js <clean.docx> <out>
const { start } = require('./drive'), path = require('path'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 700)); if (!v) bad++ }
;(async () => {
  const s = await start(process.argv[2]), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 }); await wait(600)
    const { set, names } = require('./form')(pane), NAME = 'שורות הטורים זו מול זו'
    await pane.click('#design'); await wait(600)
    ok('not offered with one column', !(await names('text')).includes(NAME))
    await set('text', 'טורים', '2'); await wait(1200)
    // המקום של כל שורה בעמוד הראשון, וכמה משורות הטור השני עומדות בדיוק מול שורה בראשון
    const read = () => pane.evaluate(() => {
      const r = RoshemPane.result; r.draw(0)
      const p = r.pages[0], o = p.getBoundingClientRect(), z = o.width / p.offsetWidth, cols = {}
      const all = [...p.querySelectorAll('.ln')].map(e => { const b = e.getBoundingClientRect(); return [Math.round((b.right - o.left) / z), (b.top - o.top) / z, e.textContent.trim().slice(0, 12), b.width / z] })
      for (const [x, y, , w] of all) if (w < p.offsetWidth * 0.45) (cols[x] ||= []).push(y)
      const [a, b] = Object.values(cols).filter(c => c.length > 5).sort((x, y) => y.length - x.length)
      return { lines: JSON.stringify(all.map(l => [l[0], Math.round(l[1]), l[2]])), across: a && b ? b.filter(y => a.some(q => Math.abs(q - y) < 0.6)).length / b.length : -1, pages: r.pages.length }
    })
    const off = await read()
    ok('off to begin with', (await pane.evaluate(() => RoshemPane.settings.values.colGrid)) === false && (await names('text')).includes(NAME))
    ok('and the lines are not level', off.across >= 0 && off.across < 0.9, [off.across, off.pages])
    await set('text', NAME, true); await wait(1500)
    const on = await read()
    ok('turned on: every line is level with one beside it', on.across > 0.98 && on.lines !== off.lines, [on.across, on.pages])
    await page.screenshot({ path: path.join(process.argv[3], 'level.png') })
    await set('text', NAME, false); await wait(1500)
    ok('turned off: exactly as it was', (await read()).lines === off.lines)
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
