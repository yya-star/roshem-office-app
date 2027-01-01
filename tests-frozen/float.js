// SPDX-License-Identifier: AGPL-3.0-only
// תמונה שהטקסט עוטף, בצד שהיא עומדת בו במסמך (make-float.py). node tests/float.js <float.docx> <out>
const { start } = require('./drive'), path = require('path'), places = require('./places'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 700)); if (!v) bad++ }
;(async () => {
  const s = await start(process.argv[2]), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url())), ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last && document.querySelectorAll('#pages img').length === 3, { timeout: 20000 }); await wait(1000)
    for (const template of ['regular', 'mb']) {
      await pane.select('#template', template); await wait(1200)
      const v = await pane.evaluate(() => {
        const p = document.querySelector('#pages .page').getBoundingClientRect(), box = r => ({ l: r.left - p.left, r: r.right - p.left, t: r.top - p.top, b: r.bottom - p.top })
        return { w: p.width, imgs: [...document.querySelectorAll('#pages img')].map(i => box(i.getBoundingClientRect())), lines: [...document.querySelectorAll('#pages .ln')].filter(e => e.textContent.trim()).map(e => { const r = document.createRange(); r.selectNodeContents(e); return { ...box(r.getBoundingClientRect()), t0: e.textContent.trim().slice(0, 8) } }), engine: RoshemPane.result.engine }
      })
      const [a, b, c] = v.imgs, beside = i => v.lines.filter(l => l.t < i.b - 6 && l.b > i.t + 6)
      ok(template + ': the first picture is on the left, with text at its side', a.l < v.w / 3 && beside(a).length > 3 && beside(a).every(l => l.l > a.r - 2), [a, beside(a).slice(0, 3), v.engine])
      ok(template + ': the second is on the right', b.r > (v.w * 2) / 3 && beside(b).length > 3 && beside(b).every(l => l.r < b.l + 2), [b, beside(b).slice(0, 3)])
      ok(template + ': the third stands between lines, in the middle', !beside(c).length && Math.abs((c.l + c.r) / 2 - v.w / 2) < v.w / 12, [c, v.w, beside(c)])
    }
    const map = await pane.evaluate(places)
    ok('every letter has its place', map.chars > 500 && !map.wrong && !map.short, map)
    const [p0] = await ed.evaluate(() => RoshemEditor.texts(false).filter(b => !b.sys).map(b => b.id))
    await ed.evaluate(id => RoshemEditor.place({ id, unit: 9 }), p0); await wait(300)
    await page.keyboard.type('חדש'); await wait(900)
    ok('writing beside a picture', await pane.evaluate(() => /חדש/.test(document.querySelector('#pages .page').textContent)))
    await page.screenshot({ path: path.join(process.argv[3], 'float.png') })
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
