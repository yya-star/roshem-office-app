// SPDX-License-Identifier: AGPL-3.0-only
// התצוגה הרציפה: ביאורים סגורים שנפתחים בלחיצה, "ביאורים פתוחים", ומראה הטקסט כמו במסמך. node tests/folds.js <docx> <out>
const { start } = require('./drive'), path = require('path'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 700)); if (!v) bad++ }
;(async () => {
  const s = await start(process.argv[2]), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url())), ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 })
    await page.evaluate(() => RoshemHost.mode('flow'))
    await pane.waitForFunction(() => RoshemPane.book.strip && document.querySelector('#pages .wo-box') && !/מעמד/.test(document.getElementById('state').textContent), { timeout: 15000 }); await wait(500)
    const shown = () => pane.evaluate(() => [...RoshemPane.book.tails.values()].flat().filter(n => document.querySelector(`[data-flow-id="${CSS.escape(n.id)}"], [data-bid="${CSS.escape(n.id)}"]`)).map(n => n.id))
    const box = n => pane.evaluate(n => { const e = document.querySelectorAll('#pages .wo-box')[n], r = e.getBoundingClientRect(); return [e.dataset.wordObject, r.left + r.width / 2, r.top + r.height / 2] }, n)
    const click = async n => { const [id, x, y] = await box(n), f = await (await pane.frameElement()).boundingBox(); await page.mouse.click(f.x + x, f.y + y); await wait(700); return id }
    const head = () => ed.evaluate(() => RoshemEditor.cursor()?.head)
    ok('all the notes are closed, and their marks are there', !(await shown()).length && (await pane.evaluate(() => document.querySelectorAll('#pages .wo-box').length)) > 3, await shown())
    const id = await click(1)
    ok('a click on a mark opens that note only', JSON.stringify(await shown()) === JSON.stringify([id]), [id, await shown()])
    ok('and the caret is in it', (await head()).id === id, await head())
    await page.keyboard.type('zz'); await wait(700)
    ok('writing goes into the note', await pane.evaluate(id => document.querySelector(`[data-flow-id="${id}"]`).textContent.includes('zz'), id))
    await page.screenshot({ path: path.join(process.argv[3], 'open.png') })
    await click(1)
    ok('another click closes it, and the caret is back in the text', !(await shown()).length && (await head()).id !== id, [await shown(), await head()])
    await page.keyboard.type('qq'); await wait(700)
    ok('and writing goes on there', await ed.evaluate(id => { const t = RoshemEditor.texts(false).find(x => /qq/.test(x.text)); return !!t && t.id !== id }, id))
    // הסמן נכנס לביאור סגור מהעורך: חיפוש, או ביאור חדש
    await ed.evaluate(id => RoshemEditor.place({ id, unit: 3 }), id); await wait(800)
    ok('a closed note opens when the caret goes into it', (await shown()).includes(id), await shown())
    const n = await pane.evaluate(() => document.querySelectorAll('#pages .wo-box').length)
    await ed.evaluate(() => { const b = RoshemEditor.texts().filter(x => !x.sys)[2]; RoshemEditor.place({ id: b.id, unit: 5 }); RoshemEditor.addNote(RoshemEditor.systems()[0].id) }); await wait(1200)
    ok('a new note is open and ready for writing', (await pane.evaluate(() => document.querySelectorAll('#pages .wo-box').length)) === n + 1 && (await shown()).includes((await head()).id), [n, await shown(), await head()])
    await ed.click('#roshem-view-notes'); await wait(900)
    const all = await pane.evaluate(() => [...RoshemPane.book.tails.values()].flat().length)
    ok('the button opens them all', (await shown()).length === all && (await ed.evaluate(() => document.getElementById('roshem-view-notes').getAttribute('aria-pressed'))) === 'true', [all, (await shown()).length])
    await ed.click('#roshem-view-notes'); await wait(900)
    ok('and closes them all', !(await shown()).length)
    // הטקסט כמו במסמך: אותו גודל של כותרת, ושורות צפופות יותר מאשר בספר
    const look = await pane.evaluate(() => { const px = e => parseFloat(getComputedStyle(e).fontSize), h = document.querySelector('#pages .hd'), p = document.querySelector('#pages .ln'); return { h: h && px(h) * 0.75, p: px(p) * 0.75, line: parseFloat(getComputedStyle(p).lineHeight) / px(p), heads: RoshemPane.book.heads.map(x => x.size), base: RoshemPane.book.base, body: getComputedStyle(document.body).backgroundColor, paper: getComputedStyle(document.querySelector('#pages .page')).backgroundColor } })
    ok('headings and lines as in the document', (!look.h || look.heads.some(x => Math.abs(x - look.h) < 0.6)) && Math.abs(look.p - look.base.size) < 0.6 && look.line < 1.34, look)
    const gaps = await pane.evaluate(() => { const p = [...document.querySelectorAll('#pages .blk, #pages [data-bid]')].find(e => e.querySelector('sup .wo-box, .wo-box') && e.querySelectorAll('.ln').length > 2) || document.querySelector('#pages .page'), t = [...p.querySelectorAll('.ln')].slice(0, 4).map(e => e.getBoundingClientRect().height); return t })
    ok('a raised mark does not push its line away', Math.max(...gaps) - Math.min(...gaps) < 1.5, gaps)
    ok('a page on a background', look.body !== look.paper, look)
    await page.evaluate(() => RoshemHost.mode('page')); await wait(1500)
    ok('what was written in one view is in the other', await pane.evaluate(() => /qq/.test(document.getElementById('pages').textContent) && /zz/.test(document.getElementById('pages').textContent)))
    ok('the pages are as they were', await pane.evaluate(() => !RoshemPane.book.strip && document.querySelectorAll('#pages .nmark').length > 5 && RoshemPane.settings.values.lh === 1.35))
    // מעבר לרציף כשהסמן בתוך ביאור
    await page.evaluate(() => RoshemHost.mode('page')); await wait(900)
    await ed.evaluate(id => RoshemEditor.place({ id, unit: 2 }), id); await wait(500)
    await page.evaluate(() => RoshemHost.mode('flow')); await wait(1800)
    ok('switching with the caret in a note shows that note and the caret', (await shown()).includes(id) && (await pane.evaluate(() => { const c = document.querySelector('#cursor i'), r = c.getBoundingClientRect(); return !c.hidden && r.top > 0 && r.bottom < innerHeight })), await shown())
    await page.screenshot({ path: path.join(process.argv[3], 'closed.png') })
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
