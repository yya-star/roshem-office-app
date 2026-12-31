// SPDX-License-Identifier: AGPL-3.0-only
// העורך נטען לפני שהמסמך מוכן: במסך הפתיחה, ובזמן ההמרה. node tests/early.js <docx> <out>
const { start } = require('./drive'), fs = require('fs'), path = require('path'), wait = ms => new Promise(r => setTimeout(r, ms))
const [, , file, out] = process.argv
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more)?.slice(0, 600)); if (!v) bad++ }
const sdk = page => page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.WordControl, { timeout: 40000 })
const ready = page => page.waitForFunction(() => window.RoshemHost?.join && document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 }).then(() => wait(800))
const text = page => page.evaluate(() => document.querySelector('#writing iframe').contentWindow.Asc.editor.WordControl.m_oLogicDocument.Content.map(p => p.GetText?.() || '').join('\n'))
const type = async (page, s) => { await page.evaluate(() => document.querySelector('#writing iframe').contentDocument.getElementById('area_id').focus()); await page.keyboard.sendCharacter(s); await wait(500) }
async function on(name, args, run) {
  const s = await start(...args)
  try { await run(s.page, s) } catch (e) { ok(name, false, [e.message, s.errors.slice(0, 4), s.log()]) } finally { await s.stop() }
}
;(async () => {
  await on('start screen', [null, { plain: true }], async (page, s) => {
    await sdk(page)
    ok('the editor loads behind the start screen', await page.evaluate(() => !document.getElementById('start').hidden && document.getElementById('work').inert))
    ok('the start screen covers it', await page.evaluate(() => !!document.elementFromPoint(innerWidth / 2, innerHeight - 40).closest('#start')))
    await wait(3000)
    ok('waiting is not an error', await page.evaluate(() => document.getElementById('toast').hidden && document.getElementById('error').hidden))
    await page.screenshot({ path: path.join(out, 'start.png') })
    await page.evaluate(() => { window.sameWindow = true })
    await page.click('#new')
    await ready(page)
    await type(page, 'שלום')
    ok('a new document opens in the same editor', /שלום/.test(await text(page)) && (await page.evaluate(() => window.sameWindow)))
    ok('named', await page.evaluate(() => document.querySelector('#writing iframe').contentWindow.Asc.editor.asc_getDocumentName() === 'מסמך חדש.docx'))
    await page.evaluate(() => RoshemHost.backup())
    ok('the backup belongs to the document', await page.evaluate(() => new URLSearchParams(location.search).get('doc')) + '.docx' === fs.readdirSync(path.join(s.data, 'drafts')).find(f => /docx$/.test(f)), fs.readdirSync(path.join(s.data, 'drafts')))
  })

  await on('fonts', [file, { plain: true }], async page => {
    await ready(page)
    // הפרטים של המסמך מתעכבים, כמו בקובץ ארוך
    const slow = r => (/\/api\/doc\/\w+$/.test(r.url()) ? setTimeout(() => r.continue(), 1500) : r.continue())
    await page.setRequestInterception(true)
    page.on('request', slow)
    await page.reload()
    await wait(700)
    ok('says it is opening, before the document is ready', await page.evaluate(() => document.getElementById('wait').offsetHeight > 0 && document.getElementById('work').inert && document.querySelector('.choices').offsetHeight === 0))
    await ready(page)
    page.off('request', slow)
    await page.setRequestInterception(false)
    ok('the name at the top', (await page.evaluate(() => { const at = document.querySelector('#writing iframe').contentDocument.getElementById('rib-doc-name'); return at.value || at.textContent })) === path.basename(file))
    ok('the document', (await text(page)).length > 200)
    await page.screenshot({ path: path.join(out, 'open.png') })
    const again = await page.evaluate(async () => {
      const name = document.querySelector('#writing iframe').contentWindow.performance.getEntriesByType('resource').map(e => e.name).find(n => /\/fonts\/.*\.ttf/i.test(n))
      const one = await fetch(name, { cache: 'reload' }), tag = one.headers.get('ETag'), size = (await one.arrayBuffer()).byteLength
      const two = await fetch(name, { cache: 'no-cache' }), same = (await two.arrayBuffer()).byteLength === size
      await new Promise(r => setTimeout(r, 300)) // הרישום של הבקשה מגיע אחרי התשובה
      const seen = performance.getEntriesByType('resource').filter(e => e.name === name).at(-1)
      return { tag, size, same, sent: seen.transferSize }
    })
    ok('a font that did not change is not sent again', again.tag && again.same && again.sent < 1000, again)
    // טעינה חוזרת של הדף מחזירה לאותו מסמך
    await page.reload()
    await ready(page)
    ok('a reload returns to the document', (await text(page)).length > 200)
  })

  await on('missing file', [path.join(out, 'missing.docx'), { plain: true }], async page => {
    await page.waitForFunction(() => !document.getElementById('error').hidden, { timeout: 40000 })
    ok('a file that cannot be opened says so', await page.evaluate(() => /לא נפתח/.test(document.getElementById('error').textContent) && document.querySelector('.choices').offsetHeight > 0 && location.search === ''))
    await page.click('#new')
    await ready(page)
    await type(page, 'אחרי')
    ok('and another can be opened instead', /אחרי/.test(await text(page)))
  })

  // הדפדפן מבטל בקשות ממתינות כשהרשת מתחלפת. כאן הבקשה הראשונה של התוכן מתבטלת אחרי שנייה
  await on('network change', [null, { plain: true }], async page => {
    let asked = 0
    const cut = new Set(['/api/fonts', '/api/about', '/api/slot', '/api/recent'])
    await page.setRequestInterception(true)
    page.on('request', r => (cut.delete(new URL(r.url()).pathname) ? r.abort('connectionaborted') : r.url().endsWith('/Editor.bin') && !asked++ ? setTimeout(() => r.abort('connectionaborted'), 1000) : r.continue()))
    await page.reload()
    await sdk(page)
    await wait(3000)
    ok('what the window needs is asked again', !cut.size, [...cut])
    ok('a wait that was cut starts again', asked === 2 && (await page.evaluate(() => document.getElementById('toast').hidden)), asked)
    await page.click('#new')
    await ready(page)
    await type(page, 'רשת')
    ok('and the document opens', /רשת/.test(await text(page)))
    const files = await page.evaluate(() => document.querySelector('#writing iframe').contentWindow.performance.getEntriesByType('resource').filter(e => /web-apps.*\.(js|template)(\?|$)/.test(e.name)).length)
    ok('the editor comes in a few files', files < 30, files)
  })

  await on('reload while opening', [null, { plain: true }], async page => {
    await sdk(page)
    await page.evaluate(() => { document.getElementById('new').click(); document.getElementById('new').click(); setTimeout(() => location.reload(), 60) })
    await wait(1500)
    await ready(page)
    ok('a reload in the middle continues to the same document', await page.evaluate(() => /doc=/.test(location.search) && document.getElementById('start').hidden))
    const gone = await page.evaluate(async () => (await fetch('/api/doc/0123')).status + ' ' + (await fetch('/api/doc/0123/Editor.bin')).status)
    ok('an unknown document is not waited for', gone === '404 404', gone)
  })
  process.exit(bad ? 1 : 0)
})()
