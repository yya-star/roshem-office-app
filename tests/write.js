// node write.js <docx> <out dir> [template…]: כתיבה בתוך העמוד המעומד – התאמה של כל אות, לחיצה, הקלדה, חיצים, סימון ותפריט
const path = require('path')
const { start } = require('./drive')
const places = require('./places')
require('fs').mkdirSync(process.argv[3], { recursive: true })
const wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => (v || bad++, console.log((v ? 'ok   ' : 'FAIL ') + name, more))
;(async () => {
  const [, , file, out, ...templates] = process.argv
  const s = await start(file), { page } = s
  const shot = n => page.screenshot({ path: path.join(out, n + '.png'), captureBeyondViewport: false })
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\//.test(f.url()), { timeout: 15000 })
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 25000 })
    const editor = page.frames().find(f => /documenteditor/.test(f.url()))
    await wait(800)
    await shot('w-side')
    await page.evaluate(() => RoshemHost.mode('page'))
    await wait(500)
    await shot('w-page')
    for (const t of templates.length ? templates : ['regular', 'mb', 'sa', 'gemara']) {
      const was = await pane.evaluate(() => RoshemPane.last.turn)
      await pane.evaluate(v => { const e = document.getElementById('template'); if (RoshemPane.settings.values.template !== v) { e.value = v; e.onchange() } }, t)
      await pane.waitForFunction((v, w) => !/מעמד/.test(document.getElementById('state').textContent) && RoshemPane.result, { timeout: 20000 }, t, was)
      await wait(400)
      // כל אות מצוירת מתאימה לאותה אות בטקסט, וחוזרת לאותו מקום בעורך
      const map = await pane.evaluate(places)
      ok(t + ': every letter has its place', map.chars > map.all * 0.9 && !map.wrong && !map.short, JSON.stringify(map))
      // לחיצה באמצע שורה: הסמן מצויר איפה שלחצו, והעורך מסכים
      const frame = await pane.evaluate(() => { document.getElementById('scroll').scrollTop = 0; return [...document.querySelectorAll('#pages .page')][0] && true })
      await wait(200)
      const at = await editor.evaluate(() => { const r = document.getElementById('roshem-pane').getBoundingClientRect(); return [r.left, r.top] })
      const spots = await pane.evaluate(() => { const L = [...document.querySelectorAll('#pages .page .ln')].filter(l => { const r = l.getBoundingClientRect(); return r.width > 60 && r.top > 5 && r.bottom < innerHeight - 5 && l.textContent.length > 12 }); return [0.15, 0.5, 0.9].map(k => { const l = L[Math.floor(L.length * k)], w = document.createTreeWalker(l, 4); let n; while ((n = w.nextNode())) if (n.length > 6 && !n.parentElement.closest('.nmark,.sl,.hnum')) break; const r = document.createRange(); r.setStart(n, 3); r.setEnd(n, 4); const b = r.getBoundingClientRect(); return { x: b.right - 1, y: (b.top + b.bottom) / 2, next: n.data.slice(3, 7) } }) })
      for (const p of spots) {
        await page.mouse.click(at[0] + p.x, at[1] + p.y)
        // הסמן מצויר אחרי תשובה של העורך. במחשב עמוס היא מתעכבת, ולכן מחכים לסמן ולא זמן קבוע
        await pane.waitForFunction((x, y) => { const i = document.querySelector('#cursor i'), r = i.getBoundingClientRect(); return !i.hidden && Math.abs(r.left + 1 - x) < 4 && Math.abs((r.top + r.bottom) / 2 - y) < 12 }, { timeout: 3000, polling: 10 }, p.x, p.y).catch(() => {})
        const c = await pane.evaluate(() => { const r = document.querySelector('#cursor i').getBoundingClientRect(); return { x: r.left + 1, y: (r.top + r.bottom) / 2, hidden: document.querySelector('#cursor i').hidden } })
        const e = await editor.evaluate(() => { const d = Asc.editor.WordControl.m_oLogicDocument; const p = d.GetCurrentParagraph(); return { sel: RoshemEditor.cursor(), next: p.GetNextRunElements ? [0, 1, 2, 3].map(() => '') && (() => { const x = p.Get_ParaContentPos(false, false), o = []; const it = p.GetClassesByPos(x).at(-1); for (let i = x.Get(x.GetDepth()); i < it.Content.length && o.length < 4; i++) o.push(it.Content[i].Value ? String.fromCodePoint(it.Content[i].Value === 32 || it.Content[i].Type === 2 ? 32 : it.Content[i].Value) : ' '); return o.join('') })() : '' } })
        ok(t + ': click', !c.hidden && Math.abs(c.x - p.x) < 4 && Math.abs(c.y - p.y) < 12 && e.next.slice(0, 2) === p.next.slice(0, 2), JSON.stringify({ p, c, next: e.next }))
      }
      await shot('w-' + t)
    }
    // חיצים: למטה ולמעלה מחזירים לאותה שורה; הקלדה נכנסת לשם
    const caret = () => pane.evaluate(() => { const r = document.querySelector('#cursor i').getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), id: RoshemPane.cursor.sel?.head } })
    const mid = await pane.evaluate(() => { document.getElementById('scroll').scrollTop = 0; const l = ([...document.querySelectorAll('#pages .flow-wrap > .flow-piece .ln')][4] || [...document.querySelectorAll('#pages .flow-bodybox .ln')][4]), n = (() => { const w = document.createTreeWalker(l, 4); let x, best; while ((x = w.nextNode())) if (!best || x.length > best.length) best = x; return best })(), r = document.createRange(); r.setStart(n, 9); r.setEnd(n, 10); const b = r.getBoundingClientRect(); return [b.right - 1, b.top + 8] })
    const off = await editor.evaluate(() => { const r = document.getElementById('roshem-pane').getBoundingClientRect(); return [r.left, r.top] })
    await page.mouse.click(off[0] + mid[0], off[1] + mid[1]); await wait(150)
    const a = await caret()
    const press = async (k, n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.press(k); await wait(70) } }
    await press('ArrowDown', 3); const b = await caret()
    await press('ArrowUp', 3); const c = await caret()
    ok('arrows follow the lines of the page', b.y > a.y && Math.abs(c.y - a.y) < 3 && Math.abs(c.x - a.x) < 14, JSON.stringify([a, b, c]))
    await press('End'); const e = await caret(); await press('Home'); const h = await caret()
    ok('Home and End', Math.abs(e.y - a.y) < 4 && Math.abs(h.y - a.y) < 4 && h.x > e.x + 30, JSON.stringify([h, e]))
    await page.keyboard.type('קטע ')
    const typed = Date.now()
    const quick = await pane.waitForFunction(() => /קטע /.test(document.getElementById('pages').textContent), { timeout: 400, polling: 10 }).then(() => Date.now() - typed, () => 0)
    await wait(700)
    ok('typing appears', quick && (await pane.evaluate(() => /קטע /.test(document.getElementById('pages').textContent))), 'after ' + quick + ' ms')
    await page.keyboard.down('Shift'); await press('ArrowDown', 2); await page.keyboard.up('Shift')
    const sel = await pane.evaluate(() => document.querySelectorAll('#cursor b').length)
    const text = await editor.evaluate(() => Asc.editor.WordControl.m_oLogicDocument.GetSelectedText(false))
    ok('selection by lines', sel >= 2 && text.length > 20, sel + ' ' + (text || '').slice(0, 60))
    await shot('w-select')
    await press('ArrowLeft')
    const box = await caret(), at = await editor.evaluate(() => { const r = document.getElementById('roshem-pane').getBoundingClientRect(); return [r.left, r.top] })
    await page.mouse.click(at[0] + box.x + 40, at[1] + box.y + 8, { button: 'right' })
    await wait(500)
    ok('context menu', await editor.evaluate(() => [...document.querySelectorAll('.dropdown-menu')].some(m => m.offsetHeight > 60 && m.closest('.open, .menu-container, [id]'))))
    await shot('w-menu')
    await page.keyboard.press('Escape')
    await editor.evaluate(() => document.querySelector('.ribtab a[data-tab=roshem]').click())
    await wait(400)
    await shot('w-tab')
  } catch (e) { ok('run', false, e.stack) } finally {
    console.log([...new Set(s.errors)].filter(e => !/404|themes|JSHandle|Permissions policy|service/i.test(e)).slice(0, 6).join('\n').slice(0, 1500))
    await s.stop(); process.exitCode = bad ? 1 : 0
  }
})()
