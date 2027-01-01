// SPDX-License-Identifier: AGPL-3.0-only
// הקלדה לפני שהקובץ שנפתח מוצג, ובמעבר ממסמך למסמך: מה שנכנס לטקסט חייב להיחשב שינוי, ולא להיעלם בלי שאלה. node tests/opening.js <docx>
const { start } = require('./drive'), fs = require('fs'), path = require('path'), wait = ms => new Promise(r => setTimeout(r, ms))
const [, , file] = process.argv
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more)?.slice(0, 600)); if (!v) bad++ }
const loaded = page => page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
const ready = page => page.waitForFunction(() => window.RoshemHost?.join && !document.getElementById('work').inert, { timeout: 40000 }).then(() => wait(800))
const text = page => page.evaluate(() => document.querySelector('#writing iframe').contentWindow.Asc.editor.WordControl.m_oLogicDocument.Content.map(p => p.GetText?.() || '').join('\n'))
// כמו משתמש: לחיצה בדף והקלדה. והעורך עצמו גם מעביר אליו את המקלדת כשהוא נטען
async function type(page, s) {
  await page.mouse.click(700, 500)
  await page.evaluate(() => document.querySelector('#writing iframe').contentDocument.getElementById('area_id')?.focus())
  await page.keyboard.sendCharacter(s)
  await wait(400)
}
// האם סגירה או טעינה מחדש עכשיו הייתה נעצרת
const asks = page => page.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true })))
// העורך מציג את המסמך, והחלון עוד לא יודע שהוא מוכן. במחשב עמוס הזמן הזה מורגש, וכאן הוא נמשך עד release
const hold = page =>
  page.evaluateOnNewDocument(() => {
    if (window !== top) return
    const held = []
    let open = false
    addEventListener('message', e => {
      if (open || typeof e.data !== 'string' || !e.data.includes('"onDocumentReady"')) return
      e.stopImmediatePropagation()
      held.push(e)
      window.heldReady = true
    }, true)
    window.release = () => {
      open = true
      for (const e of held.splice(0)) dispatchEvent(new MessageEvent('message', { data: e.data, origin: e.origin, source: e.source }))
    }
  })
async function on(name, args, run) {
  const s = await start(...args)
  try { await run(s.page, s) } catch (e) { ok(name, false, [e.message, s.errors.slice(0, 4), s.log()]) } finally { await s.stop() }
}
/** הקלדה כשהמסמך כבר נראה והחלון עוד לא מוכן, ואחרי שהוא מוכן */
async function early(page, name) {
  await loaded(page)
  await page.waitForFunction(() => window.heldReady, { timeout: 20000 })
  await type(page, 'מוקדם')
  const entered = (await text(page)).includes('מוקדם')
  ok(name + ': nothing typed before the window is ready can be lost', !entered || (await asks(page)), await page.evaluate(() => [document.activeElement.tagName, document.getElementById('work').inert, document.getElementById('toast').textContent]))
  await page.evaluate(() => release())
  await ready(page)
  const now = await text(page)
  ok(name + ': it is not counted as saved', !now.includes('מוקדם') || (await asks(page)), now.slice(0, 80))
  await type(page, 'אחרי')
  ok(name + ': writing works when it is ready', /אחרי/.test(await text(page)) && (await asks(page)), (await text(page)).slice(0, 80))
}
const recent = (s, at) => fs.writeFileSync(path.join(s.data, 'recent.json'), JSON.stringify([{ path: at, name: path.basename(at), dir: path.dirname(at), time: new Date() }]))

;(async () => {
  const before = { plain: true, before: hold }
  await on('a file', [file, before], page => early(page, 'a file'))

  // יש פעמים שהדפדפן משאיר את המקלדת אצל העורך גם כשהוא inert. כאן inert הוא רק סימן, בלי ההשפעה שלו
  const loose = async page => {
    await hold(page)
    await page.evaluateOnNewDocument(() => {
      const marks = new WeakMap()
      Object.defineProperty(HTMLElement.prototype, 'inert', { get() { return !!marks.get(this) }, set(v) { marks.set(this, v) } })
    })
  }
  await on('an editor that keeps the keyboard', [file, { plain: true, before: loose }], page => early(page, 'an editor that keeps the keyboard'))

  await on('from the start screen', [null, before], async (page, s) => {
    recent(s, path.resolve(file))
    await page.reload()
    await page.waitForSelector('#recent .file', { visible: true })
    await page.click('#recent .file')
    await page.keyboard.type('abc ') // ההקלדה מתחילה עוד לפני שהשרת ענה
    await early(page, 'from the start screen')
    ok('the keys of the start screen did not reach the file', !/abc/.test(await text(page)))
  })

  await on('a new book', [null, before], async page => {
    await page.waitForSelector('#presets .preset', { visible: true })
    await page.click('#presets .preset:nth-child(2)')
    await early(page, 'a new book')
  })

  await on('a book of Roshem', [null, before], async (page, s) => {
    const ktav = path.join(s.data, 'ספר.ktav')
    fs.writeFileSync(ktav, JSON.stringify({ format: 'ktav-yad', version: 1, meta: { title: 'ספר', layout: { template: 'gemara' } }, doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'פתח דבר' }] }] } }))
    const was = fs.readFileSync(ktav)
    recent(s, ktav)
    await page.reload()
    await page.waitForSelector('#recent .file', { visible: true })
    await page.click('#recent .file')
    await early(page, 'a book of Roshem')
    ok('a book of Roshem: its own text is there, and the file did not change', /פתח דבר/.test(await text(page)) && was.equals(fs.readFileSync(ktav)))
  })

  // המסמך החדש כבר נבחר, והדף שלו עוד לא הגיע: מה שנראה הוא עדיין המסמך הקודם
  await on('to another document', [file, { plain: true }], async page => {
    await ready(page)
    let go = null
    await page.setRequestInterception(true)
    page.on('request', r => (r.isNavigationRequest() && r.frame() === page.mainFrame() ? (go = r) : r.continue()))
    const keyboard = await page.createCDPSession()
    // בזמן הניווט אי אפשר לשאול את הדף מבחוץ, ולכן הוא רושם בעצמו
    await page.evaluate(() => {
      const logic = () => document.querySelector('#writing iframe').contentWindow.Asc.editor.WordControl.m_oLogicDocument
      setInterval(() => sessionStorage.setItem('seen', logic().Content.map(p => p.GetText?.() || '').join('\n')), 50)
      document.getElementById('new').onclick()
    })
    for (let i = 0; i < 100 && !go; i++) await wait(100)
    keyboard.send('Input.insertText', { text: 'בדרך' }).catch(() => {})
    await wait(900)
    go.continue()
    await page.waitForFunction(() => /doc=/.test(location.search) && document.getElementById('work').inert && !window.RoshemHost?.join, { timeout: 20000 }).catch(() => {})
    const seen = await page.evaluate(() => sessionStorage.getItem('seen'))
    ok('nothing typed on the way to another document is lost', seen?.length > 200 && !seen.includes('בדרך'), seen?.slice(0, 80))
    await ready(page)
    ok('and the other one is empty', !(await text(page)).trim(), (await text(page)).slice(0, 80))
  })
  process.exit(bad ? 1 : 0)
})()
