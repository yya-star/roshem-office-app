// node tables.js <docx> <ruled.docx> <out dir>: עיצוב הטבלאות של המסמך בעימוד – קווים, רקע, גובה בתא, תאים ממוזגים, ושורת כותרת שחוזרת
const path = require('path')
const { start } = require('./drive')
const wait = ms => new Promise(r => setTimeout(r, ms))
const ok = (name, v, more = '') => console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 500))
;(async () => {
  const [, , file, ruled, out] = process.argv, s = await start(file), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\//.test(f.url())), ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 })
    await wait(600)
    const look = () => pane.evaluate(() => {
      RoshemPane.result.pages.forEach((_, i) => RoshemPane.result.draw?.(i))
      return [...document.querySelectorAll('#pages table')].map(t => ({
        lines: t.dataset.borders, at: [...document.querySelectorAll('#pages > *')].findIndex(p => p.contains(t)),
        rows: [...t.rows].map(r => [...r.cells].map(c => { const g = getComputedStyle(c); return { t: c.innerText.trim(), th: c.tagName === 'TH', bg: g.backgroundColor, v: g.verticalAlign, tall: c.rowSpan, span: c.colSpan, bold: +g.fontWeight > 400, line: g.borderTopColor, x: Math.round(c.getBoundingClientRect().left), w: Math.round(c.getBoundingClientRect().width) } }))
      }))
    })
    const all = await look()
    ok('the lines of each table', JSON.stringify(all.slice(0, 6).map(t => t.lines || '')) === JSON.stringify(['all', 'outer', 'inner', 'horiz', 'none', '']), all.slice(0, 6).map(t => t.lines))
    ok('no lines: nothing is drawn', all[4].rows[0][0].line === 'rgba(0, 0, 0, 0)', all[4].rows[0][0])
    const long = all.filter(t => t.rows[0][0].t === 'כותרת')
    ok('a header row opens each page', long.length > 1 && long.every(t => t.rows[0].every(c => c.th && c.bg === 'rgb(221, 232, 243)')), all.map(t => [t.at, t.rows[0][0].t]))
    ok('and is not made bold', !long[0].rows[0][0].bold)
    ok('no row is lost or repeated', JSON.stringify(long.flatMap(t => t.rows.slice(1).map(r => r[0].t))) === JSON.stringify([...Array(59)].map((_, i) => `${i + 1} 0`)), long.map(t => t.rows.length))
    const merged = all.at(-1).rows
    ok('merged down and across', merged[0][0].tall === 3 && merged[1].length === 2 && merged[3][1].span === 2, merged)
    ok('the columns under a merged cell stay in place', merged[1][0].x === merged[0][1].x && merged[1][1].x === merged[0][2].x, merged.map(r => r.map(c => c.x)))
    ok('height in the cell', merged[0][0].v === 'middle' && merged[0][1].v === 'bottom', merged[0])
    await page.screenshot({ path: path.join(out, 'tb-first.png') })
    // שינוי של הרקע בעורך מגיע לעמוד
    await ed.evaluate(() => {
      // הרקע של שורת הכותרת מועתק לתא הראשון במסמך
      const doc = Asc.editor.WordControl.m_oLogicDocument, tables = doc.Content.filter(x => x.GetRowsCount)
      const shd = tables.find(t => t.GetRowsCount() === 60).GetRow(0).GetCell(0).Get_Shd().Copy()
      doc.StartAction(0); tables[0].GetRow(0).GetCell(0).Set_Shd(shd); doc.Recalculate(); doc.FinalizeAction()
    }).catch(e => ok('change', false, e.message))
    await wait(1500)
    ok('a change of colour reaches the page', (await look())[0].rows[0][0].bg === 'rgb(221, 232, 243)', (await look())[0].rows[0][0])
    await pane.evaluate(() => document.querySelectorAll('#pages > *')[1]?.scrollIntoView()); await wait(300)
    await page.screenshot({ path: path.join(out, 'tb-next.png') })
    const errors = [...new Set(s.errors)].filter(e => /^page:/.test(e)); ok('no errors', !errors.length, errors)
  } catch (e) { ok('run', false, e.stack) } finally { await s.stop() }
  const r = await start(ruled)
  try {
    const pane = await r.page.waitForFrame(f => /\/pane\//.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last && document.querySelector('#pages table'), { timeout: 40000 })
    const lines = await pane.evaluate(() => [...document.querySelectorAll('#pages table')].map(t => t.dataset.borders || ''))
    ok('a line only under the first row is not lost', JSON.stringify(lines) === '["","none"]', lines)
  } catch (e) { ok('run', false, e.stack) } finally { await r.stop() }
})()
