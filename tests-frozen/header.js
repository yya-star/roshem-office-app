// SPDX-License-Identifier: AGPL-3.0-only
// לחיצה כפולה על הכותרת בעמוד פותחת אותה לעריכה, ובסיום חוזרים לעמוד. node tests/header.js <page.docx> <out>
const { start } = require('./drive'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 700)); if (!v) bad++ }
;(async () => {
  const s = await start(process.argv[2]), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url())), ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await page.evaluate(() => RoshemHost.mode('page'))
    await pane.waitForFunction(() => window.RoshemPane?.last && document.querySelector('#pages .phead')?.textContent.trim(), { timeout: 20000 }); await wait(1200)
    const body = await ed.evaluate(() => RoshemEditor.texts(false).map(t => t.text).join('|')), view = () => ed.evaluate(() => document.body.dataset.roshem)
    const at = await pane.evaluate(() => { const e = document.querySelector('#pages .phead span:not(:empty)') || document.querySelector('#pages .phead'), r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }), box = await (await pane.frameElement()).boundingBox()
    await page.mouse.click(box.x + at[0], box.y + at[1], { count: 2 }); await wait(1200)
    ok('a double click opens the header in the document', (await view()) === 'write' && (await ed.evaluate(() => RoshemEditor.inHeader())), await view())
    await page.keyboard.type('חדש '); await wait(500)
    await page.keyboard.press('Escape'); await wait(400)
    if ((await view()) !== 'page') { await ed.evaluate(() => Asc.editor.ExitHeader_Footer(0)); await wait(400) }
    await wait(1200)
    ok('leaving it returns to the page', (await view()) === 'page' && !(await ed.evaluate(() => RoshemEditor.inHeader())), await view())
    ok('and the page shows what was written', await pane.evaluate(() => [...document.querySelectorAll('#pages .phead')].some(e => e.textContent.includes('חדש'))), await pane.evaluate(() => document.querySelector('#pages .phead').textContent))
    ok('the text itself did not change', (await ed.evaluate(() => RoshemEditor.texts(false).map(t => t.text).join('|'))) === body)
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
