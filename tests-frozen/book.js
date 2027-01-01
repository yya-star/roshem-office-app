// node book.js <book.docx> <out dir>: ליטוש, טורים ומקטעים, תוכן עניינים, מפתח וכותרות צד – בעימוד, בקובץ ובביטול
const path = require('path'), places = require('./places')
const { start } = require('./drive')
const wait = ms => new Promise(r => setTimeout(r, ms))
const ok = (name, v, more = '') => console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 500))
const open = async file => {
  const s = await start(file), { page } = s
  await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
  const pane = await page.waitForFrame(f => /\/pane\//.test(f.url()))
  await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 })
  await wait(600)
  const ed = page.frames().find(f => /documenteditor/.test(f.url()))
  const see = f => pane.evaluate(`(() => { const r = RoshemPane.result; r.pages.forEach((_, i) => r.draw(i)); const P = [...document.querySelectorAll('#pages .page')], L = id => [...document.querySelectorAll('.flow-piece[data-flow-id="' + id + '"]')], pg = id => L(id).map(e => P.indexOf(e.closest('.page'))); return (${f})({ P, L, pg, r }) })()`)
  const id = text => ed.evaluate(t => RoshemEditor.texts().find(p => p.text.startsWith(t)).id, text)
  return { s, page, pane, ed, see, id, shot: (n, out) => page.screenshot({ path: path.join(out, n + '.png'), captureBeyondViewport: false }) }
}
;(async () => {
  const [, , file, out] = process.argv
  let t = await open(file)
  try {
    const { ed, see, id, pane, page } = t
    const st = await see(`({ P, r }) => ({ engine: r.engine, toc: document.querySelectorAll('.toc').length, rows: [...document.querySelectorAll('.toc-row')].map(e => e.textContent), cols: P.map(p => new Set([...p.querySelectorAll('.ln')].map(e => Math.round(e.getBoundingClientRect().right / 20))).size) })`)
    ok('the new engine', st.engine === 'lines', st)
    ok('one table of contents, with the pages of the layout', st.toc === 1 && st.rows.length === 3 && /פרק א.*[א-ת]/.test(st.rows[0]), st)
    ok('two columns after the second section', st.cols.at(-1) >= 2, st)
    await t.shot('b1', out)
    // ליטוש
    const five = await id('פסקה 5 '), polish = async (v, one) => { await ed.evaluate((v, i) => RoshemEditor.polish(v, i), v, one); await wait(700) }
    const was = (await see(`({ pg }) => pg('${five}')`))[0]
    await polish({ b: 1 }, five)
    ok('a new page for the paragraph', (await see(`({ pg }) => pg('${five}')`))[0] === was + 1, was)
    ok('the writing pages did not change', !(await ed.evaluate(i => AscCommon.g_oTableId.Get_ById(i).Get_CompiledPr2(false).ParaPr.PageBreakBefore, five)))
    await polish({ b: 0, d: 3, g: 1 }, five)
    ok('drop cap and goblet', (await see(`({ L }) => { const e = L('${five}'); return e.length && /drop|cap/i.test(e[0].innerHTML + e[0].className) }`)), await see(`({ L }) => L('${five}')[0]?.outerHTML.slice(0, 600)`))
    await t.shot('b2', out)
    await polish({ d: 0, g: 0, c: 2 }, five)
    ok('columns for one paragraph', (await see(`({ L }) => new Set(L('${five}').flatMap(e => [...e.querySelectorAll('.ln')]).map(e => Math.round(e.getBoundingClientRect().right / 20))).size`)) === 2)
    await polish({ c: 0 }, five)
    ok('polish removed leaves nothing', !(await ed.evaluate(() => RoshemEditor.polishes().length)))
    // עוד שורה: בפסקה שהשורה האחרונה שלה כמעט מלאה, כי ההרחבה מוגבלת
    const full = await see(`() => { const parts = new Map(); let best = ['', 0]; for (const p of document.querySelectorAll('#pages .flow-piece')) parts.set(p.dataset.flowId, [...(parts.get(p.dataset.flowId) || []), p]); for (const all of parts.values()) { const name = all[0].textContent.match(/^פסקה \\d+ /); if (!name || all.length > 1) continue; const l = [...all[0].querySelectorAll('.ln')].at(-1), r = document.createRange(); r.selectNodeContents(l); const w = r.getBoundingClientRect().width / l.getBoundingClientRect().width; if (w > best[1]) best = [name[0], w] } return best }`)
    const near = await id(full[0])
    const lines = `({ L }) => L('${near}').flatMap(e => [...e.querySelectorAll('.ln')]).length`, before = await see(lines)
    await ed.evaluate(i => RoshemEditor.place({ id: i, unit: 3 }), near)
    await page.evaluate(() => 0)
    await ed.evaluate(() => document.querySelector('#roshem-side-polish').click()); await wait(500)
    await ed.evaluate(() => [...document.querySelectorAll('.rf-btn')].find(b => b.textContent === 'להאריך בשורה').click())
    await ed.waitForFunction(() => RoshemEditor.polishes().length === 1, { timeout: 15000 }).catch(() => {}); await wait(900)
    ok('one line more', (await see(lines)) === before + 1, [full, before, await see(lines), await ed.evaluate(() => RoshemEditor.polishes())])
    await t.shot('b3', out)
    // מפתח
    await ed.evaluate(() => { const T = RoshemEditor.texts().filter(p => /^פסקה (3|20|40) /.test(p.text)); RoshemEditor.addTerm(T.map(p => ({ id: p.id, unit: 6 })), { term: 'רש"י', sub: 'הל\' שבת: א', see: '' }); RoshemEditor.addTerm([{ id: T[0].id, unit: 0 }], { term: 'אור', sub: '', see: 'נר' }) }); await wait(1000)
    const ix = await see(`() => [...document.querySelectorAll('.ix-term, .ix-sub')].map(e => e.textContent)`)
    ok('index with pages', ix.some(x => x.startsWith('רש"י')) && ix.some(x => /הל' שבת: א, .+, .+/.test(x)) && ix.some(x => /אור ראה נר/.test(x)), ix)
    const map = await pane.evaluate(places); ok('every letter has its place, also beside a mark', map.chars > 5000 && !map.wrong && !map.short, map)
    ok('marks are hidden in the text', await ed.evaluate(() => RoshemEditor.texts().filter(p => /XE/.test(p.text)).length === 0))
    ok('and take no room', await ed.evaluate(() => { const d = Asc.editor.WordControl.m_oLogicDocument, p = AscCommon.g_oTableId.Get_ById(RoshemEditor.texts().find(p => /^פסקה 3 /.test(p.text)).id); const w = () => { d.Recalculate(); return p.Lines.length + ':' + Math.round(p.Lines[0].Ranges[0].W * 10) }; return w() }) === await ed.evaluate(() => { const p = AscCommon.g_oTableId.Get_ById(RoshemEditor.texts().find(p => /^פסקה 4 /.test(p.text)).id); return p.Lines.length + ':' + Math.round(p.Lines[0].Ranges[0].W * 10) }), await ed.evaluate(() => [3, 4].map(n => { const p = AscCommon.g_oTableId.Get_ById(RoshemEditor.texts().find(p => p.text.startsWith('פסקה ' + n + ' ')).id); return [p.Lines.length, p.Lines[0].Ranges[0].W] })))
    ok('terms listed', await ed.evaluate(() => { const t = RoshemEditor.terms(); return t.length === 4 && t.some(x => x.sub === "הל' שבת: א") }), await ed.evaluate(() => RoshemEditor.terms()))
    // כותרת צד
    await ed.evaluate(i => RoshemEditor.place({ id: i, unit: 5 }), await id('פסקה 8 '))
    const [host] = [page]
    await ed.evaluate(() => { const i = [...document.querySelectorAll('#roshem-insert button')]; i[0].click() }); await wait(300)
    await ed.evaluate(() => [...document.querySelectorAll('.dropdown-menu a')].find(a => a.textContent.trim() === 'כותרת צד').click()); await wait(500)
    await host.keyboard.type('דין ראשון', { delay: 20 }); await wait(1200)
    const beside = await see(`({ P }) => { const e = [...document.querySelectorAll('.margin-stream, [class*=margin]')].find(e => /דין ראשון/.test(e.textContent)); if (!e) return null; const p = e.closest('.page').getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return [(p.right - b.left) / p.width, e.textContent] }`)
    ok('side heading in the margin, without a number', beside && beside[0] < 0.2 && beside[1].trim() === 'דין ראשון', beside)
    await t.shot('b4', out)
    // תבניות
    for (const v of ['mb', 'sa', 'gemara']) { await pane.select('#template', v); await wait(1300); const r = await see(`({ r }) => ({ e: r.engine, s: document.getElementById('state').textContent, side: /דין ראשון/.test(document.getElementById('pages').innerText), ix: document.querySelectorAll('.ix-term').length })`); ok('template ' + v, r.e === 'lines' && r.side && r.ix === 2 && !/נכשל/.test(r.s), r) }
    await t.shot('b5', out)
    await pane.select('#template', 'regular'); await wait(900)
    // הטופס
    await pane.click('#design'); await wait(300)
    const { set } = require('./form')(pane)
    await set('refs', 'תוכן עניינים', 'end'); await wait(500); await set('heads', 'מתחילה', 'odd'); await wait(500); await set('page', 'שוליים', 'own'); await wait(900)
    const f = await see(`({ P, r }) => ({ toc: P.findIndex(p => p.querySelector('.toc')), n: P.length, err: document.getElementById('state').textContent, margins: [...document.querySelectorAll('#fields label')].filter(l => /^(למעלה|למטה|בפנים|בחוץ|בימין|בשמאל)/.test(l.textContent)).length })`)
    ok('contents at the end, chapter on an odd page, own margins', f.toc > 2 && f.margins === 4 && !/נכשל/.test(f.err), f)
    await t.shot('b6', out)
    // הכפתורים
    await ed.evaluate(() => document.querySelector('a[data-tab=roshem]').click()); await wait(400); await t.shot('b7', out)
    await ed.evaluate(() => document.querySelector('#roshem-insert button').click()); await wait(200)
    await ed.evaluate(() => [...document.querySelectorAll('.dropdown-menu a')].find(a => a.textContent.trim().startsWith('ערך למפתח')).click()); await wait(400); await t.shot('b8', out)
    ok('terms in the dialog', await page.$$eval('dialog.tool .terms div', d => d.length) === 2)
    await page.type('dialog.tool input', 'טקסט'); await page.evaluate(() => [...document.querySelectorAll('dialog.tool button')].find(b => b.textContent === 'סימון בכל מקום').click()); await wait(900)
    ok('marked everywhere', await ed.evaluate(() => RoshemEditor.terms().filter(t => t.term === 'טקסט').length) === 50)
    await page.evaluate(() => [...document.querySelectorAll('dialog.tool .terms div')].find(d => /טקסט/.test(d.textContent)).querySelector('button').click()); await wait(700)
    ok('and removed', await ed.evaluate(() => RoshemEditor.terms().length) === 4)
    await page.keyboard.press('Escape'); await wait(300)
    // שמירה
    await page.evaluate(() => RoshemHost.save()); await wait(2500)
    const errors = [...new Set(t.s.errors)].filter(e => !/404|themes|JSHandle|Permissions policy|service|unload/i.test(e)); ok('no errors', !errors.length, errors)
  } catch (e) { ok('run', false, e.stack) } finally { await t.s.stop() }
  t = await open(file)
  try {
    const v = await t.ed.evaluate(() => ({ p: RoshemEditor.polishes().map(x => x.values), t: RoshemEditor.terms().length, side: RoshemEditor.systems().some(s => /כותרות צד/.test(s.name) && s.count === 1) }))
    ok('everything comes back from the file', v.p.length === 1 && v.p[0].t > 0 && v.t === 4 && v.side, v)
  } catch (e) { ok('reopen', false, e.message) } finally { await t.s.stop() }
})()
