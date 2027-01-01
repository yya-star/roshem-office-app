// node layouts.js <docx> <mix.docx> <out dir>: כל התבניות, ההגדרות שנשמרות במסמך, ותמונות, צורות והערות סיום בעימוד
const path = require('path')
const { start } = require('./drive')
const wait = ms => new Promise(r => setTimeout(r, ms))
const ok = (name, v, more = '') => console.log((v ? 'ok   ' : 'FAIL ') + name, more)
const open = async (file, opts) => {
  const s = await start(file, opts)
  await s.page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 30000 })
  const pane = await s.page.waitForFrame(f => /\/pane\//.test(f.url()))
  await pane.waitForFunction(() => window.RoshemPane?.last || /נכשל/.test(document.getElementById('state')?.textContent), { timeout: 20000 })
  await wait(700)
  return { ...s, pane, editor: s.page.frames().find(f => /documenteditor/.test(f.url())) }
}
const settle = pane => pane.waitForFunction(() => { const s = document.getElementById('state').textContent; return !/מעמד/.test(s) }, { timeout: 15000 }).then(() => wait(250))
const letters = pane => pane.evaluate(() => { const r = RoshemPane.result; r.pages.forEach((_, i) => r.draw(i)); const c = document.getElementById('pages').cloneNode(true); c.querySelectorAll('style').forEach(x => x.remove()); return { drawn: c.textContent.replace(/[^\p{L}]/gu, '').length, all: RoshemPane.book.doc.textContent.replace(/[^\p{L}]/gu, '').length, state: document.getElementById('state').textContent, engine: r.engine, why: r.fallback } })
;(async () => {
  const [, , file, mix, out] = process.argv
  let s = await open(file)
  const shot = n => s.page.screenshot({ path: path.join(out, n + '.png'), captureBeyondViewport: false, clip: { x: 0, y: 0, width: 680, height: 950 } })
  try {
    for (const t of ['regular', 'classic', 'mb', 'sa', 'gemara']) {
      await s.pane.select('#template', t)
      await wait(100)
      await settle(s.pane)
      const r = await letters(s.pane)
      ok('template ' + t, r.drawn >= r.all && !/נכשל/.test(r.state), JSON.stringify(r))
      if (t === 'sa' || t === 'gemara') ok('  text beside the side notes', await s.pane.evaluate(() => { const a = document.querySelector('#pages .side-a').getBoundingClientRect(), b = [...document.querySelectorAll('#pages .flow-wrap > .flow-piece')].some(p => { const r = document.createRange(); r.selectNodeContents(p); return [...r.getClientRects()].some(q => q.width > 50 && q.top < a.bottom - 5 && q.right <= a.left + 1) }); return b }))
      await shot('t-' + t)
    }
    ok('the document is marked as changed', (await s.page.title()).startsWith('●'))
    await s.pane.select('#template', 'classic')
    await s.pane.evaluate(() => { const S = RoshemPane.settings; S.set('paper', 'A5'); S.set('header', 'title'); document.getElementById('design').click() })
    await wait(300)
    await shot('t-form')
    const { set, names } = require('./form')(s.pane), all = {}
    for (const t of ['page', 'text', 'heads', 'notes', 'refs']) all[t] = await names(t)
    ok('form', Object.values(all).every(x => x.length || x === all.refs) && all.notes.filter(x => x === 'מקום').length === 1 && all.text.length <= 10, JSON.stringify(all))
    for (const place of ['margin', 'end']) {
      await set('notes', 'מקום', place, 'מקורות')
      await wait(100)
      await settle(s.pane)
      const r = await letters(s.pane)
      ok('notes: ' + place, r.drawn >= r.all && !/נכשל/.test(r.state), JSON.stringify(r))
      await shot('t-' + place)
    }
    await s.page.evaluate(() => RoshemHost.save())
    ok('saved', !(await s.page.title()).startsWith('●'), await s.page.title())
  } catch (e) { ok('templates', false, e.message) } finally { await s.stop() }

  s = await open(file)
  try {
    const v = await s.pane.evaluate(() => RoshemPane.settings.values)
    ok('settings come back from the file', v.template === 'classic' && v.paper === 'A5' && v.header === 'title', JSON.stringify(v))
    ok('opening does not mark it as changed', !(await s.page.title()).startsWith('●'))
  } catch (e) { ok('reopen', false, e.message) } finally { await s.stop() }

  s = await open(mix)
  try {
    const r = await letters(s.pane)
    const seen = await s.pane.evaluate(() => { const q = x => [...document.querySelectorAll('#pages ' + x)].filter(i => i.naturalWidth > 0).length; return { all: q('img'), table: q('td img'), inline: q('.wo-image img'), missing: RoshemPane.book.missing, text: document.getElementById('pages').innerText } })
    ok('pictures and shape', seen.all === 5 && seen.table === 1 && !seen.missing, JSON.stringify({ ...seen, text: '' }) + r.state)
    ok('picture sizes', await s.pane.evaluate(() => { const page = document.querySelector('#pages .page').getBoundingClientRect(), mm = page.width / 210; const near = (i, w) => Math.abs(i.getBoundingClientRect().width / mm - w) < 1.5; const all = [...document.querySelectorAll('#pages img')]; return near(document.querySelector('#pages td img'), 20) && [8, 6].every(w => all.some(i => near(i, w))) && [90, 60].every(w => all.some(i => near(i, w))) }))
    ok('endnotes', /הערת סיום שנייה/.test(seen.text))
    await shot('t-mix')
    // לפני העריכה: היא מגיעה לעמודים תוך אלפיות שנייה, ומה שנמדד אחריה כבר יכול להיות המצב החדש
    const was = await s.pane.evaluate(() => [...document.querySelectorAll('#pages img')].map(i => i.src.length).join())
    await s.editor.evaluate(() => { const d = Asc.editor.WordControl.m_oLogicDocument; const shape = d.GetAllDrawingObjects().map(x => x.GraphicObj).find(x => x.getDocContent?.()); const c = shape.getDocContent(); d.StartAction(1); c.Content[0].Content[0].AddText('חדש'); d.Recalculate(); d.FinalizeAction() })
    ok('editing a text box reaches the pages', await s.pane.waitForFunction(w => { const r = RoshemPane.result; r.pages.forEach((_, i) => r.draw(i)); return [...document.querySelectorAll('#pages img')].map(i => i.src.length).join() !== w }, { timeout: 5000 }, was).then(() => true, () => false))
  } catch (e) { ok('mix', false, e.message) } finally { console.log([...new Set(s.errors)].filter(e => !/404|themes|JSHandle/.test(e)).slice(0, 5).join('\n').slice(0, 900)); await s.stop() }
})()
