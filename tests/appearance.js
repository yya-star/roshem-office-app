// SPDX-License-Identifier: AGPL-3.0-only
// node tests/appearance.js <תיקייה>: המראה של העמודים נשמר. אותן הודעות נשלחות לחלונית של הגרסה האחרונה שפורסמה ולחלונית שנבנתה עכשיו,
// על אותה מכונה, והמקום של כל שורה בכל תבנית צריך להיות זהה. אין תוצאה צפויה שמורה, ואין תלות בגופנים של המחשב.
// החלונית שפורסמה: התיקייה שב־ROSHEM_RELEASED, או בנייה מהתגית. שינוי מכוון נרשם ב־appearance-changes.json, ורק הבודק מוסיף לו שורות
const http = require('http'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process')
const puppeteer = require(process.env.PUPPETEER || '../../code/tests/chrome/node_modules/puppeteer-core')
const root = path.resolve(__dirname, '..'), out = path.resolve(process.argv[2])
const RELEASE = fs.readFileSync(path.join(root, '.github/workflows/tests.yml'), 'utf8').match(/^ +RELEASE: (\S+)/m)[1]
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more)?.slice(0, 1200)); if (!v) bad++ }

/** החלונית של הגרסה שפורסמה */
function released() {
  if (process.env.ROSHEM_RELEASED) return path.resolve(process.env.ROSHEM_RELEASED)
  const at = path.join(out, 'released'), tar = path.join(out, 'released.tar'), to = path.join(out, 'released-pane')
  fs.mkdirSync(at, { recursive: true })
  execFileSync('git', ['archive', '-o', tar, RELEASE, 'src', 'engine', 'ENGINE.txt'], { cwd: root })
  execFileSync('tar', ['-xf', tar, '-C', at])
  execFileSync(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), [path.join(at, 'src/pane/build.py'), path.join(at, 'engine/source'), to], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, PYTHONUTF8: '1' } })
  return to
}
function copyAll(a, b) {
  fs.mkdirSync(b, { recursive: true })
  for (const f of fs.readdirSync(a, { withFileTypes: true })) f.isDirectory() ? copyAll(path.join(a, f.name), path.join(b, f.name)) : fs.copyFileSync(path.join(a, f.name), path.join(b, f.name))
}

// חיבור ממילים אקראיות, במבנה שהעורך שולח. אותו זרע נותן תמיד אותן מילים
const WORDS = 'אבן בית גשר דלת הר ורד זית חלון טבע ים כפר לחם מים נהר סלע עץ פרח צל קיר רוח שדה תפוח ארוך קצר גבוה רחב ישן חדש קטן גדול ראשון שני לפני אחרי תחת מעל בין ליד'.split(' ')
function work(font, parts) {
  let seed = 7, id = 100
  const pick = n => (seed = (seed * 48271) % 2147483647) % n
  const words = n => Array.from({ length: n }, () => WORDS[pick(WORDS.length)]).join(' ')
  const next = () => String(++id), run = (t, l = {}) => ({ t, l })
  const para = (runs, more = {}) => [{ id: next(), kind: 'p', style: '', level: 0, align: 'justify', shape: {}, rtl: true, page: false, label: '', polish: null, runs, ...more }]
  const picture = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  const blocks = [], add = b => blocks.push(b)
  for (let c = 1; c <= parts; c++) {
    add(para([run('פרק ' + c)], { level: 1, style: 'Heading 1', align: 'center' }))
    for (let p = 0; p < 7; p++) {
      if (p === 4) add(para([run(words(3))], { level: 2, style: 'Heading 2', align: 'right' }))
      const runs = [run(words(2) + ' ', { b: true })]
      for (let n = 0; n < 4; n++) runs.push(run(words(6 + pick(22)) + (n === 2 ? ' ' : '')), { note: next(), sys: ['main', 'one', 'two', 'one'][n], runs: [run(words(1) + ' ', n ? { b: true } : {}), run(words(4 + pick(30)) + '.')] }, run(' '))
      runs.push(run(words(5), { i: true }), run('. ' + words(4), { z: 9 }), run('.'))
      add(para(runs))
    }
    if (c === 1) {
      add(para([run(words(4) + ' '), { img: picture, float: '', w: 6, mm: 9, drawn: true }, run(' ' + words(9))]))
      add(para([{ img: picture, float: '', w: 40, mm: 60, drawn: true }], { align: 'center' }))
      add([{ id: next(), kind: 'table', lines: 'all', rows: [0, 1, 2].map(() => [300, 700].map(w => ({ span: 1, w: [w], paras: para([run(words(w / 60))]) }))) }])
      add(para([run(words(30))], { align: 'left', shape: { start: 10, before: 6, after: 6 } }))
    }
  }
  const heads = [18, 14, 13, 12].map(size => ({ font, size, align: size === 18 ? 'center' : 'right' }))
  const system = (id, name, color) => ({ id, name, main: id === 'main', color, font, size: 10, count: 9 })
  return {
    whole: true, flow: false, again: false, edits: 0, ms: 0,
    order: blocks.map(b => b[0].id), blocks: Object.fromEntries(blocks.map(b => [b[0].id, b])),
    systems: [system('main', 'footnote text', null), system('one', 'רושם – ראשונה', '#1f6f5c'), system('two', 'רושם – שנייה', '#7a3b1d')],
    page: { sections: [{ before: '', after: '', heads: null, start: 'page', cols: 1, gap: 30, rule: false }], w: 170, h: 240, top: 20, bottom: 20, left: 18, right: 18, gutter: 0, head: 10.6, foot: 10.6, mirror: false, start: 1, letters: false, odd: { top: null, bottom: null }, even: null, first: null },
    heads, base: { font, size: 12, line: 1, after: 0 }
  }
}
const WORKS = { 'גופן מצורף': work('Frank Ruhl Libre', 3), 'גופן שלא מותקן': work('No Such Font 7', 1) }

/** כל התבניות על חיבור אחד, בחלונית אחת @returns {Promise<Record<string, string[]>>} תבנית ← שורה לכל דבר שעל הדף: העמוד, המקום והמידה במאיות פיקסל */
async function measure(browser, url, data, only, file = 'index') {
  const page = await browser.newPage(), errors = []
  page.on('pageerror', e => errors.push(String(e.stack || e)))
  try {
    await page.goto(url + '/' + file)
    const pane = await page.waitForFrame(f => f.url().endsWith(`/${file}.html`))
    await pane.waitForFunction(() => window.RoshemPane, { timeout: 20000 })
    const send = m => page.evaluate(m => document.querySelector('iframe').contentWindow.postMessage(m, location.origin), m)
    for (const m of [{ type: 'prefs', all: {} }, { type: 'notes', open: false }, { type: 'mode', edits: 0, full: false, flow: false, leave: false, y: null }, { type: 'settings', text: '', title: 'חיבור' }, { type: 'fonts', list: [] }, { type: 'names', css: '' }, { type: 'awake', on: true }, { type: 'document', data }]) await send(m)
    await pane.waitForFunction(() => RoshemPane.last, { timeout: 40000 })
    const settled = async () => {
      await new Promise(r => setTimeout(r, 100))
      await pane.waitForFunction(() => performance.timeOrigin + performance.now() - RoshemPane.last.at > 250 && !/מעמד/.test(document.getElementById('state').textContent), { timeout: 30000, polling: 50 })
    }
    const names = only || (await pane.evaluate(() => [...document.querySelectorAll('#template option')].map(o => o.value))), all = {}
    for (const name of names) {
      const was = await pane.evaluate(() => RoshemPane.last.turn)
      await send({ type: 'template', value: name })
      await pane.waitForFunction(was => RoshemPane.last.turn > was, { timeout: 30000, polling: 50 }, was)
      await settled()
      all[name] = await pane.evaluate(() => {
        const r = RoshemPane.result
        r.pages.forEach((_, i) => r.draw(i))
        return [...document.querySelectorAll('#pages .page')].flatMap((p, n) => {
          const o = p.getBoundingClientRect(), z = o.width / p.offsetWidth, px = v => Math.round((v / z) * 20) / 20
          const line = (text, b, e) => {
            const s = getComputedStyle(e)
            return [`עמ׳ ${n + 1}`, text, px(b.left - o.left), px(b.top - o.top), px(b.width), px(b.height), s.fontSize, s.fontWeight, s.color].join(' · ')
          }
          // הטקסט עצמו, בכל שורה שהוא נשבר אליה, ולא רק המסגרות: מנוע השורות והמנוע הקודם בונים את העמוד אחרת
          const texts = [], walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), range = document.createRange()
          for (let t; (t = walk.nextNode()); ) {
            if (!t.data.trim()) continue
            range.selectNodeContents(t)
            for (const b of range.getClientRects()) texts.push(line(t.data.trim().slice(0, 24), b, t.parentElement))
          }
          return [`עמ׳ ${n + 1} · ${p.offsetWidth}×${p.offsetHeight}`, ...texts, ...[...p.querySelectorAll('img, td, svg, hr, .divider')].map(e => line(e.tagName, e.getBoundingClientRect(), e)), `עמ׳ ${n + 1} · ${p.textContent.replace(/\s+/g, ' ')}`]
        })
      })
    }
    if (errors.length) ok('no errors: ' + url, false, errors.slice(0, 2))
    return all
  } finally { await page.close() }
}
const differ = (a, b) => {
  const at = a.findIndex((x, i) => x !== b[i])
  return at < 0 && a.length === b.length ? null : { lines: [a.length, b.length], was: a[at < 0 ? b.length : at]?.slice(0, 200), now: b[at < 0 ? a.length : at]?.slice(0, 200) }
}

;(async () => {
  const now = path.join(root, process.env.ROSHEM_DIST || 'dist', 'pane'), changed = path.join(out, 'changed')
  // עותק שבו ערך אחד השתנה: המרווח של השורות. אם הבדיקה לא רואה אותו, היא לא בודקת דבר
  copyAll(now, changed)
  const settings = path.join(changed, 'pane/settings.js'), code = fs.readFileSync(settings, 'utf8')
  if (code.split('  lh: 1.35,').length !== 2) throw Error('the value to change is not in settings.js')
  fs.writeFileSync(settings, code.replace('  lh: 1.35,', '  lh: 1.36,'))
  const sides = { was: released(), now, changed }
  const KINDS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }
  const server = http.createServer((req, res) => {
    const [, side, ...rest] = decodeURIComponent(new URL(req.url, 'http://x').pathname).split('/')
    if (side === 'host') return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><body style="margin:0"><iframe src="/${rest[0]}/${rest[1]}.html" style="border:0;width:900px;height:900px"></iframe>`)
    const file = path.join(sides[side] || 'no', ...rest)
    // בתוכנה המותקנת הקבצים דחוסים, כל אחד ב־gz משלו (src/host)
    const packed = !fs.existsSync(file) && fs.existsSync(file + '.gz')
    fs.readFile(packed ? file + '.gz' : file, (e, body) => (e ? res.writeHead(404).end() : res.writeHead(200, { 'content-type': (KINDS[path.extname(file)] || 'application/octet-stream') + '; charset=utf-8', ...(packed ? { 'content-encoding': 'gzip' } : {}) }).end(body)))
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const url = side => `http://127.0.0.1:${server.address().port}/host/${side}`
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, defaultViewport: { width: 1000, height: 950 }, protocolTimeout: 60000 })
  try {
    // שינוי שהוחלט עליו: { "release": התגית שמולה הוא נמדד, "item": "21", "templates": ["sa"], "why": "…" }. אחרי הפצה חדשה השורה כבר לא חלה
    const allowed = JSON.parse(fs.readFileSync(path.join(__dirname, 'appearance-changes.json'), 'utf8')).filter(x => x.release === RELEASE)
    for (const [name, data] of Object.entries(WORKS)) {
      const was = await measure(browser, url('was'), data), is = await measure(browser, url('now'), data)
      // המנוע הקודם, כשבוחרים בו, הוא זה שפורסם
      const old = await measure(browser, url('now'), data, null, 'previous')
      for (const t of Object.keys(was)) ok(`${name}: ${t}: the previous engine is as it was`, !differ(was[t], old[t] || []), differ(was[t], old[t] || []))
      ok(`${name}: the templates that were published are all here`, Object.keys(was).length > 5 && Object.keys(was).every(t => is[t]), [Object.keys(was), Object.keys(is)])
      for (const t of Object.keys(was)) {
        const d = differ(was[t], is[t] || []), why = d && allowed.find(x => x.templates.includes(t))
        if (why) console.log(`ok   ${name}: ${t}: changed by item ${why.item} (${why.why})`, JSON.stringify(d).slice(0, 300))
        else ok(`${name}: ${t}: every line is where it was in ${RELEASE} (${is[t]?.length})`, !d && is[t].length > 30, d)
      }
      const added = Object.keys(is).filter(t => !was[t])
      if (added.length) console.log('     new, nothing to compare: ' + added.join(', '))
      if (data !== WORKS['גופן מצורף']) continue
      const again = await measure(browser, url('now'), data, ['regular']), moved = await measure(browser, url('changed'), data, ['regular'])
      ok('measuring twice gives the same', !differ(is.regular, again.regular), differ(is.regular, again.regular))
      ok('a change of one value is caught', !!differ(is.regular, moved.regular))
    }
  } catch (e) { ok('run', false, e.stack) } finally {
    await browser.close()
    server.close()
  }
  process.exit(bad ? 1 : 0)
})()
