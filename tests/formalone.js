// SPDX-License-Identifier: AGPL-3.0-only
// node tests/formalone.js: טופס העיצוב נבנה בלי המנוע ובלי ההגדרות. נטענים רק הוא ובניית האלמנטים, והשאר נכנס כפרמטר
const http = require('http'), fs = require('fs'), path = require('path')
const puppeteer = require(process.env.PUPPETEER || '../../code/tests/chrome/node_modules/puppeteer-core')
const SRC = process.env.ROSHEM_SRC || path.join(__dirname, '../src')
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 600)); if (!v) bad++ }
;(async () => {
  const asked = []
  const server = http.createServer((q, r) => {
    if (q.url === '/') return r.setHeader('content-type', 'text/html'), r.end('<!doctype html><html dir="rtl"><link rel="icon" href="data:,"><div id="form"></div>')
    asked.push(q.url)
    const file = path.join(SRC, q.url)
    if (!fs.existsSync(file)) return r.writeHead(404).end()
    r.setHeader('content-type', 'text/javascript')
    r.end(fs.readFileSync(file))
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
  try {
    const page = await browser.newPage()
    page.on('pageerror', e => ok('no errors', false, e.message))
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    const tabs = await page.evaluate(async () => {
      const { buildForm } = await import('/features/design-form/pane/form.js')
      const names = (...list) => list.map(x => [x, 'שם ' + x])
      const parts = {
        PAPERS: { A4: [210, 297] }, SPACING: { tight: ['צפוף', { lh: 1.3 }] }, HEAD: { font: '', size: 0, align: '', deco: '', num: '', start: '', drop: 0 },
        MARKS: names('heb', 'num'), HEAD_NUMS: names('', 'heb'), PARA_NUMS: names('', 'heb'), DECOS: names('line'), RULE_STYLES: names('line'),
        SIDE_PLACES: names('right'), SIDE_LOOKS: names('plain'), SIDE_ALIGN: names(''), SIDE_COLORS: names(''), SIDE_HEIGHTS: names('line'), STARTS: names('page'),
        placesOf: () => names('bottom', 'end'),
        layoutOf: () => ({ sections: [{ id: 'x1', systems: ['s1'], columns: 1, position: 'bottom', showTitle: false }] }),
        keysOf: list => new Map(list.map((s, i) => ['x' + (i + 1), 'role' + i])),
        createFields: () => ({ section: () => ({ letters: [], lines: [], opening: [], title: [], place: [] }), sides: () => [] }),
        buildPlaces: () => null,
        pageOf: () => ({})
      }
      window.did = []
      const settings = {
        values: { template: 'regular', paper: 'A4', w: 0, h: 0, margin: 0, mirror: true, header: 'doc', pageNum: '', pageNumFmt: 'doc', cover: '', font: '', size: 12, lh: 1.3, gap: 0, cols: 0, paraNum: '', heads: {}, deco: '', side: {}, pages: {}, systems: {}, rule: '', toc: 'doc', index: true, sources: false },
        set: (...a) => did.push(['set', ...a]), setSystem: (s, k, v) => did.push(['setSystem', s.id, k, v]), of: () => ({ show: true, place: 'bottom', mark: 'heb', font: '', size: 10, cols: 1, lead: '', reset: 'none', rule: '' }), key: s => s.id
      }
      const book = { page: null, base: { size: 12 }, marked: new Map(), systems: [{ id: 's1', name: 'רושם – פירוש', count: 1 }] }
      buildForm(document.getElementById('form'), settings, book, { field: () => document.createElement('span') }, parts, { changed: again => did.push(['changed', !!again]), close: () => did.push(['close']) })
      const out = {}
      for (const t of ['page', 'text', 'heads', 'notes', 'refs']) {
        document.getElementById('tab-' + t).click()
        out[t] = [...document.querySelectorAll('#fields label')].map(l => l.firstChild.textContent)
      }
      return out
    })
    for (const [t, want] of Object.entries({ page: 'גודל', text: 'צפיפות', heads: 'מספור', notes: 'מקום', refs: 'תוכן עניינים' })) ok('the tab ' + t, tabs[t].includes(want), tabs[t])
    const did = await page.evaluate(() => {
      const choose = (label, value) => { const s = [...document.querySelectorAll('#fields label')].find(l => l.firstChild.textContent === label).querySelector('select'); s.value = value; s.onchange() }
      document.getElementById('tab-page').click(); choose('כותרת עליונה', 'auto')
      document.getElementById('tab-notes').click(); choose('מקום', 'end')
      document.querySelector('.done').click()
      return window.did
    })
    ok('a choice reaches the settings', JSON.stringify(did) === JSON.stringify([['set', 'header', 'auto'], ['changed', false], ['setSystem', 's1', 'place', 'end'], ['changed', true], ['close']]), did)
    ok('nothing else was loaded', asked.every(u => ['/features/design-form/pane/form.js', '/shared/dom.js'].includes(u)), asked)
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await browser.close()
    server.close()
  }
  process.exitCode = bad ? 1 : 0
})()
