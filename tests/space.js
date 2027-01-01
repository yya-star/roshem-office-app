// SPDX-License-Identifier: AGPL-3.0-only
// node tests/space.js: רווח שהוקלד מזיז את הסמן מיד, לפני האות הבאה, וגם אחרי שהעימוד מתעדכן. העמוד לבדו, בלי העורך: מספיק python build.py pane
const http = require('http'), fs = require('fs'), path = require('path')
const puppeteer = require(process.env.PUPPETEER || '../../code/tests/chrome/node_modules/puppeteer-core')
const PANE = path.resolve(__dirname, '..', process.env.ROSHEM_DIST || 'dist', 'pane')
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }

const run = t => ({ t, l: {} })
const long = 'ויהי בימי שפוט השופטים ויהי רעב בארץ וילך איש מבית לחם יהודה לגור בשדי מואב הוא ואשתו ושני בניו '.repeat(3).trim()
// [שם, מה שלפני הרווח, מה שאחריו, בתוך הערה, משמאל לימין]
const CASES = [
  ['end of paragraph', 'ויהי בימי שפוט', '', false, false],
  ['end of a long paragraph', long, '', false, false],
  ['middle of a line', 'ויהי בימי', 'שפוט השופטים', false, false],
  ['before a space', 'ויהי בימי', ' שפוט השופטים', false, false],
  ['empty paragraph', '', '', false, false],
  ['English', 'In the days', '', false, true],
  ['English in Hebrew', 'ויהי בימי the days', '', false, false],
  ['end of a note', 'פירוש המילים', '', true, false],
  ['middle of a note', 'פירוש', 'המילים', true, false],
  // השורה צמודה לשמאל: אין בה מקום לרווח, והסמן יוצא מעט מהקצה
  ['aligned to the left', 'ויהי בימי שפוט', '', false, false, 'left'],
  // שורה מלאה עד הקצה: מילה אחת בכל רוחב הטור
  ['a full line', 'FULL', '', false, false],
  ['a full line in a note', 'FULL', '', true, false]
]
const EDGE = /^(aligned|a full)/

;(async () => {
  let bad = 0
  const ok = (name, good, more = '') => {
    if (!good) bad++
    console.log(good ? 'ok  ' : 'FAIL', name, more)
  }
  const server = http.createServer((q, r) => {
    const name = decodeURIComponent(q.url.split('?')[0]), file = path.join(PANE, name.replace(/^\/pane/, ''))
    r.setHeader('content-type', TYPES[path.extname(name)] || (name === '/' ? 'text/html' : 'application/octet-stream'))
    if (name === '/') return r.end('<!doctype html><body style="margin:0"><iframe src="/pane/index.html" style="border:0;width:1100px;height:900px"></iframe>')
    // בבנייה המלאה קובצי העמוד שמורים דחוסים
    if (!fs.existsSync(file) && fs.existsSync(file + '.gz')) return r.setHeader('content-encoding', 'gzip'), r.end(fs.readFileSync(file + '.gz'))
    fs.existsSync(file) ? r.end(fs.readFileSync(file)) : r.writeHead(404).end()
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, defaultViewport: { width: 1100, height: 900 } })
  try {
    const page = await browser.newPage()
    page.on('pageerror', e => ok('no errors', false, e.message))
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    const pane = await page.waitForFrame(f => /\/pane\//.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane)
    const to = m => page.evaluate(m => { document.querySelector('iframe').contentWindow.postMessage(m, location.origin) }, m)
    const measure = () => pane.evaluate(() => {
      const c = document.querySelector('#cursor i'), r = c.getBoundingClientRect()
      return { x: r.left, y: r.top, hidden: c.hidden }
    })
    const laid = was => pane.waitForFunction(w => RoshemPane.last?.at > w, { polling: 20, timeout: 20000 }, was)
    const last = () => pane.evaluate(() => RoshemPane.last?.at || 0)
    for (const flow of [false, true]) {
      await to({ type: 'mode', full: true, flow })
      await to({ type: 'notes', open: true })
      for (const [name, written, after, inNote, ltr, align = 'justify'] of CASES) {
        let before = written
        const block = text => ({
          kind: 'p', id: 'p1', rtl: !ltr, align, level: 0,
          runs: inNote ? [run('בראשית ברא'), { note: 'n1', sys: 's1', runs: text ? [run(text)] : [] }, run(' אלהים')] : text ? [run(text)] : []
        })
        const show = async (text, whole) => {
          const was = await last()
          const data = {
            whole, order: whole ? ['p1', 'p2'] : null, flow, edits: 1, heads: [], page: null,
            blocks: { p1: [block(text + after)], ...(whole && { p2: [{ kind: 'p', id: 'p2', rtl: true, align: 'justify', level: 0, runs: [run('סוף')] }] }) },
            systems: [{ id: 's1', name: 'רושם – פירוש', main: false }],
            base: { font: 'David', size: 12, line: 1, after: 0 }
          }
          const at = { id: inNote ? 'n1' : 'p1', unit: text.length }
          // מיד: באותו רגע שהשינוי מגיע, לפני שהעימוד רץ
          await pane.evaluate(() => { const C = RoshemPane.cursor, set = C.set; C.set = function (s) { set.call(this, s); C.set = set; const r = this.caret.getBoundingClientRect(); window.now = { x: r.left, y: r.top, hidden: this.caret.hidden } } })
          await to({ type: 'document', data })
          await to({ type: 'caret', id: 'p1', sel: { anchor: at, head: at } })
          await laid(was)
          await new Promise(done => setTimeout(done, 60))
          return [await pane.evaluate(() => window.now), await measure()]
        }
        const limits = () => pane.evaluate(id => { const C = RoshemPane.cursor, h = C.hosts(id).at(-1), l = h.closest('.ln') || h.querySelector('.ln:last-child') || h, r = l.getBoundingClientRect(), c = C.caret.getBoundingClientRect(); return [r.left, r.right, c.height, c.left, C.scroll.scrollWidth] }, inNote ? 'n1' : 'p1')
        if (before === 'FULL') {
          // כמעט כל הרוחב לפי המידה של אות אחת, ואז אות אחר אות עד שהבאה כבר יורדת לשורה חדשה
          const [, a] = await show('ויהי ו', true), [, b] = await show('ויהי וו', true), [edge] = await limits()
          before = 'ויהי ' + 'ו'.repeat(Math.floor((b.x - edge) / (a.x - b.x)) - 1)
          // ההערה נמדדת מתחתית העמוד, ולכן ירידת שורה נראית ברוחב ולא בגובה
          for (let next = before, x = Infinity; ; before = next) {
            const [, at] = await show((next += 'ו'), true)
            if (at.x > x) break
            x = at.x
          }
        }
        const [, base] = await show(before, true),
          wide = (await limits())[4],
          way = ltr ? 1 : -1,
          mixed = !ltr && /[a-z]$/.test(before), // הסמן עובר אל הצד השני של המילה
          moves = []
        let from = base
        // רווחים כפולים באמצע שורה מודפסים כאחד, ולכן שם נבדק רק הראשון
        for (const n of after ? [1] : EDGE.test(name) ? [1, 2] : [1, 2, 3]) {
          const text = before + ' '.repeat(n)
          const steps = await show(text, false)
          moves.push(steps.map(p => (p.hidden || Math.abs(p.y - from.y) > 3 ? NaN : Math.round((p.x - from.x) * way * 10) / 10)))
          from = steps[1]
        }
        // בפסקה ריקה אין עוד מה לתקן במקום, והתו הראשון נראה רק עם העימוד החדש
        // מחיקה של רווח אחד מחזירה את הסמן אל המקום שלפניו
        const [back] = await show(before + ' '.repeat(moves.length - 1), false),
          erased = Math.round((from.x - back.x) * way * 10) / 10
        ok(`${flow ? 'flow' : 'page'}: ${name}`, moves.flat().slice(before ? 0 : 1).every(d => d > 1.5) && (!mixed || moves[0].every(d => d > 20)) && erased > 1.5, JSON.stringify({ moves, erased }))
        if (after) continue
        // הרבה רווחים: הסמן יוצא מקצה השורה לכל היותר בחצי הגובה שלו, והעמוד לא מתרחב
        const [, far] = await show(before + ' '.repeat(300), false),
          [left, right, height, , now] = await limits()
        ok(`${flow ? 'flow' : 'page'}: ${name}, up to the edge`, far.x >= left - 2 - height / 2 && far.x <= right + 2 + height / 2 && now === wide, JSON.stringify([far.x, left, right, height, wide, now]))
      }
    }
    // שני טורים: הסמן שיצא מהטור הימני לא מגיע אל השמאלי
    await to({ type: 'mode', full: true, flow: false })
    const was = await last(), words = long + ' ' + long, unit = long.length + 300
    await pane.evaluate(() => { RoshemPane.settings.values.cols = 2 })
    const par = (id, text, align = 'justify') => [{ kind: 'p', id, rtl: true, align, level: 0, runs: [run(text)] }]
    await to({ type: 'document', data: { whole: true, order: ['p1', 'p2', 'p3'], flow: false, edits: 1, heads: [], page: null, systems: [], base: { font: 'David', size: 12, line: 1, after: 0 }, blocks: { p1: par('p1', long + ' '.repeat(300), 'left'), p2: par('p2', words), p3: par('p3', words + ' ' + words) } } })
    await to({ type: 'caret', id: 'p1', sel: { anchor: { id: 'p1', unit }, head: { id: 'p1', unit } } })
    await laid(was); await new Promise(done => setTimeout(done, 300))
    const [x, near, own] = await pane.evaluate(() => {
      const box = e => e.getBoundingClientRect(), mine = box(RoshemPane.cursor.hosts('p1').at(-1).closest('.ln') || RoshemPane.cursor.hosts('p1').at(-1))
      const others = [...document.querySelectorAll('#pages .ln')].map(box).filter(r => r.right < mine.left)
      return [box(document.querySelector('#cursor i')).left, Math.max(...others.map(r => r.right)), mine.left]
    })
    ok('two columns: out of the line, and not into the next column', x < own && x > near + 2, JSON.stringify([x, near, own]))
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await browser.close()
    server.close()
  }
  process.exitCode = bad ? 1 : 0
})()
