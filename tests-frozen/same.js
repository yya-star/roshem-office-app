// SPDX-License-Identifier: AGPL-3.0-only
// העימוד לא תלוי במה שהוצג קודם: אחרי מעבר בין כל התבניות וחזרה, כל מילה במקום שבו הייתה. node tests/same.js <מסמך>
const { start } = require('./drive'), wait = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const s = await start(process.argv[2]), { page } = s
  let bad = 0
  const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 500)); if (!v) bad++ }
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\//.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 })
    const settled = async () => { await wait(300); await pane.waitForFunction(() => performance.timeOrigin + performance.now() - RoshemPane.last.at > 600 && !/מעמד/.test(document.getElementById('state').textContent), { timeout: 20000 }) }
    const pick = async t => { await pane.select('#template', t); await settled() }
    const places = () => pane.evaluate(() => [...document.querySelectorAll('#pages .page')].slice(0, 3).flatMap((p, n) => {
      const o = p.getBoundingClientRect(), z = o.width / p.offsetWidth
      return [...p.querySelectorAll('[data-bid], .ln')].map(e => { const r = e.getBoundingClientRect(); return [n, e.textContent.slice(0, 12), Math.round((r.left - o.left) / z), Math.round((r.top - o.top) / z), Math.round(r.width / z), Math.round(r.height / z)].join('|') })
    }))
    const all = ['regular', 'mb', 'mb:print', 'sa', 'gemara', 'parallel'], first = {}
    await settled()
    for (const t of all) { await pick(t); first[t] = await places() }
    for (const t of ['mb:print', 'regular', 'parallel', 'mb', 'gemara', 'sa', 'regular']) {
      await pick(t)
      const now = await places(), at = now.findIndex((x, i) => x !== first[t][i])
      ok('the same after others were shown: ' + t, now.length > 3 && now.length === first[t].length && at < 0, [now.length, first[t].length, now[at], first[t][at]])
    }
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
