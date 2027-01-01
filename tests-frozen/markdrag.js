// SPDX-License-Identifier: AGPL-3.0-only
// גרירת ציון בעמוד המעומד ובתצוגה הרציפה; לחיצה בלי גרירה עובדת כמו קודם. node tests/markdrag.js <feat12.docx> <out>
const { start } = require('./drive'), path = require('path'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 700)); if (!v) bad++ }
;(async () => {
  const s = await start(process.argv[2]), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url())), ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await page.evaluate(() => RoshemHost.mode('page'))
    await pane.waitForFunction(() => window.RoshemPane?.last && document.querySelector('#pages .nmark[data-nid]'), { timeout: 20000 }); await wait(1200)
    // העימוד נגמר, ומאז לא התחיל עוד אחד
    const settled = async () => { await wait(400); await pane.waitForFunction(() => performance.timeOrigin + performance.now() - RoshemPane.last.at > 500 && !/מעמד/.test(document.getElementById('state').textContent), { timeout: 20000 }) }
    const paras = () => ed.evaluate(() => RoshemEditor.texts(false).filter(b => !b.sys).map(b => [b.id, b.text, b.notes]))
    const where = async id => (await paras()).flatMap(([p, text, notes]) => notes.filter(n => n[1] === id).map(n => ({ p, unit: n[0], before: text.slice(Math.max(0, n[0] - 6), n[0]), after: text[n[0] + 1] })))[0]
    const all = async () => (await paras()).map(x => x[1].replace(/\u0002/g, '')).join('|')
    const count = async () => (await paras()).flatMap(x => x[2]).length
    const off = async () => { const b = await (await pane.frameElement()).boundingBox(); return [b.x, b.y] }
    const drag = async (a, b, shot) => { const [x, y] = await off(); await page.mouse.move(x + a[0], y + a[1]); await page.mouse.down(); await page.mouse.move(x + (a[0] + b[0]) / 2, y + (a[1] + b[1]) / 2, { steps: 4 }); await page.mouse.move(x + b[0], y + b[1], { steps: 4 }); if (shot) await page.screenshot({ path: path.join(process.argv[3], shot) }); await page.mouse.up(); await settled() }
    // האמצע של מילה בפסקה מסוימת
    const word = (sel, n, k) => pane.evaluate((sel, n, k) => { const e = document.querySelectorAll(sel)[n], w = document.createTreeWalker(e, 4); let t; while ((t = w.nextNode())) if (t.data.trim().length > 12 && !t.parentElement.closest('.nmark, .wo-box, .hnum')) { const m = [...t.data.matchAll(/[א-ת]{3,}/g)][k], r = document.createRange(); r.setStart(t, m.index + 1); r.setEnd(t, m.index + 2); const b = r.getBoundingClientRect(); return [b.right, b.top + b.height / 2] } }, sel, n, k)
    const kinds = [['pages', '#pages .nmark[data-nid]', '#pages p.blk'], ['continuous', '#pages .wo-box', '#pages p.blk']]
    for (const [kind, marks, text] of kinds) {
      if (kind === 'continuous') { await page.evaluate(() => RoshemHost.mode('flow')); await pane.waitForFunction(() => RoshemPane.book.strip && document.querySelector('#pages .wo-box') && !/מעמד/.test(document.getElementById('state').textContent), { timeout: 15000 }); await wait(700); await ed.evaluate(() => RoshemEditor.place({ id: RoshemEditor.texts().filter(b => !b.sys)[1].id, unit: 2 })); await wait(300); await page.evaluate(() => RoshemHost.notes(false)); await settled(); await pane.evaluate(() => (document.getElementById('scroll').scrollTop = 0)); await wait(300) }
      const mark = n => pane.evaluate((q, n) => { const e = document.querySelectorAll(q)[n], r = e.getBoundingClientRect(); return [e.dataset.nid || e.dataset.wordObject, r.left + r.width / 2, r.top + r.height / 2] }, marks, n)
      const [id, x, y] = await mark(0), was = await where(id), words = await all(), n = await count()
      // אל אמצע מילה בפסקה הראשונה
      await drag([x, y], await word(text, 0, 1), kind + '.png')
      const now = await where(id)
      ok(kind + ': the mark moved, in the same paragraph', now && now.p === was.p && now.unit !== was.unit, [was, now])
      ok(kind + ': after a whole word', now && /[א-ת"'׳״]$/.test(now.before) && !/[א-ת]/.test(now.after || ''), now)
      ok(kind + ': nothing else changed', (await all()) === words && (await count()) === n)
      await drag((await mark(0)).slice(1), await word(text, 2, 1))
      const far = await where(id)
      ok(kind + ': to another paragraph, with its note', far && far.p !== was.p && (await all()) === words && (await count()) === n, [was, far])
      await ed.evaluate(() => { Asc.editor.Undo(); Asc.editor.Undo() }); await settled()
      ok(kind + ': undo', JSON.stringify(await where(id)) === JSON.stringify(was), [was, await where(id)])
      const [first, a, b] = await mark(3), [ox, oy] = await off()
      await page.mouse.click(ox + a, oy + b); await settled()
      ok(kind + ': a click still goes to the note', (await ed.evaluate(() => RoshemEditor.cursor()?.head.id)) === first)
    }
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
