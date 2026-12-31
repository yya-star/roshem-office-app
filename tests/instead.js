// SPDX-License-Identifier: AGPL-3.0-only
// מסמך שלא נטען אחרי מסמך אחר: מסך הפתיחה חוזר, ואפשר לפתוח במקומו. node tests/instead.js <docx>
const { start } = require('./drive'), fs = require('fs'), path = require('path'), wait = ms => new Promise(r => setTimeout(r, ms))
const [, , file] = process.argv
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more)?.slice(0, 600)); if (!v) bad++ }
const ready = page => page.waitForFunction(() => window.RoshemHost?.join && document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 }).then(() => wait(800))
const text = page => page.evaluate(() => document.querySelector('#writing iframe').contentWindow.Asc.editor.WordControl.m_oLogicDocument.Content.map(p => p.GetText?.() || '').join('\n'))
const type = async (page, s) => { await page.waitForFunction(() => document.querySelector('#writing iframe').contentDocument.getElementById('area_id'), { timeout: 15000 }); await page.evaluate(() => document.querySelector('#writing iframe').contentDocument.getElementById('area_id').focus()); await page.keyboard.sendCharacter(s); await wait(500) }
async function on(name, args, run) {
  const s = await start(...args)
  try { await run(s.page, s) } catch (e) { ok(name, false, [e.message, s.errors.slice(0, 4), s.log()]) } finally { await s.stop() }
}
;(async () => {
  await on('after a failure', [file, { plain: true }], async (page, s) => {
    page.on('dialog', d => d.accept().catch(() => {}))
    const back = () => page.waitForFunction(() => !document.getElementById('error').hidden && !document.getElementById('start').className && document.getElementById('error').textContent, { timeout: 40000 }).then(x => x.jsonValue())
    await ready(page)
    const broken = path.join(s.data, 'broken.ktav')
    fs.writeFileSync(broken, 'not a file of Roshem')
    fs.writeFileSync(path.join(s.data, 'recent.json'), JSON.stringify([{ path: broken, name: 'broken.ktav', dir: s.data, time: new Date() }]))
    const go = async () => {
      const id = await page.evaluate(async p => (await (await fetch('/api/recent/0?path=' + encodeURIComponent(p), { method: 'POST' })).json()).id, broken)
      await page.goto(new URL('/?doc=' + id, page.url()).href)
    }
    await go()
    ok('a file of Roshem that was not converted says so', /לא נפתח/.test(await back()))
    await page.click('#new')
    await ready(page)
    await type(page, 'במקום')
    ok('and another opens instead', /במקום/.test(await text(page)))

    await page.evaluate(() => RoshemHost.backup())
    const id = await page.evaluate(() => new URLSearchParams(location.search).get('doc'))
    const kept = fs.readdirSync(s.data, { recursive: true }).filter(f => path.basename(f) === 'draft.docx')
    for (const f of kept) fs.rmSync(path.join(s.data, f))
    await page.goto(new URL('/?doc=' + id, page.url()).href)
    ok('a document that cannot be loaded again says so', kept.length === 1 && /לא נפתח/.test(await back()), kept)
    await page.click('#new')
    await page.waitForFunction(old => !location.search.includes(old), { timeout: 15000 }, id)
    await ready(page)
    await type(page, 'שוב')
    ok('and a new one opens', /שוב/.test(await text(page)))
  })
  // הבקשה לפתוח נקטעה אצל הדפדפן, והשרת פתח
  await on('a cut request', [null, { plain: true }], async (page, s) => {
    let place = ''
    page.on('request', r => (place = r.url().match(/doc\/(\w+)\/Editor.bin/)?.[1] || place))
    const recent = path.join(s.data, 'recent.json'), list = JSON.stringify([{ path: path.resolve(file), name: path.basename(file), dir: path.dirname(path.resolve(file)), time: new Date() }])
    fs.writeFileSync(recent, list)
    await page.reload()
    await page.waitForSelector('#recent .file', { visible: true })
    await page.evaluate(() => {
      const real = window.fetch
      window.fetch = async (a, how) => { const r = await real(a, how); if (/recent\/0/.test(a)) throw new TypeError('Failed to fetch'); return r }
    })
    await page.click('#recent .file')
    await ready(page)
    ok('the document opens anyway', (await text(page)).length > 200 && (await page.title()).includes(path.basename(file)), await page.title())

    place = ''
    fs.writeFileSync(recent, list)
    await page.goto(new URL('/', page.url()).href)
    await page.waitForSelector('#recent .file', { visible: true })
    for (let i = 0; i < 100 && !place; i++) await wait(100)
    await page.evaluate((p, place) => fetch('/api/recent/0?slot=' + place + '&path=' + encodeURIComponent(p), { method: 'POST' }), path.resolve(file), place)
    await page.click('#new')
    await page.waitForFunction(place => /doc=/.test(location.search) && !location.search.includes(place), { timeout: 15000 }, place)
    await ready(page)
    ok('one document is not shown under the name of another', !(await text(page)).trim() && /מסמך חדש/.test(await page.title()), [await page.title(), (await text(page)).slice(0, 80)])
  })
  await on('while opening', [file, { plain: true }], async (page, s) => {
    await ready(page)
    // קובץ של רושם עם עיצוב, והדף נטען שוב אחרי שהומר
    const ktav = path.join(s.data, 'ספר.ktav')
    fs.writeFileSync(ktav, JSON.stringify({ format: 'ktav-yad', version: 1, meta: { title: 'ספר', layout: { template: 'gemara' } }, doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'פתח דבר' }] }] } }))
    fs.writeFileSync(path.join(s.data, 'recent.json'), JSON.stringify([{ path: ktav, name: 'ספר.ktav', dir: s.data, time: new Date() }]))
    // ממשיכים לכתוב בזמן שקובץ אחר נפתח
    await page.evaluate(() => {
      const real = window.fetch
      window.fetch = async (a, how) => { const r = await real(a, how); if (/api\/new/.test(a)) await new Promise(done => setTimeout(done, 2500)); return r }
    })
    await page.evaluate(() => { document.getElementById('new').onclick() })
    await wait(500)
    await type(page, 'בינתיים')
    await page.waitForFunction(() => document.getElementById('leave').open, { timeout: 8000 })
    await page.evaluate(() => document.querySelector('#leave button[value=""]').click())
    await wait(700)
    ok('what was typed while another file opened is asked about', /בינתיים/.test(await text(page)))
    page.on('dialog', d => d.accept().catch(() => {}))
    const id = await page.evaluate(async p => (await (await fetch('/api/recent/0?path=' + encodeURIComponent(p), { method: 'POST' })).json()).id, ktav)
    await page.goto(new URL('/?doc=' + id, page.url()).href)
    await ready(page)
    const template = () => page.evaluate(() => JSON.parse(document.querySelector('#writing iframe').contentWindow.RoshemEditor.settings() || '{}').template)
    const first = await template()
    await page.reload()
    await ready(page)
    ok('a book of Roshem keeps its layout when the page loads again', first === 'gemara' && (await template()) === 'gemara', [first, await template()])
  })
  await on('a book that was not received', [null, { plain: true }], async (page, s) => {
    const ktav = path.join(s.data, 'ספר.ktav')
    fs.writeFileSync(ktav, JSON.stringify({ format: 'ktav-yad', version: 1, meta: { title: 'ספר', layout: { template: 'gemara' } }, doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'פתח דבר' }] }] } }))
    fs.writeFileSync(path.join(s.data, 'recent.json'), JSON.stringify([{ path: ktav, name: 'ספר.ktav', dir: s.data, time: new Date() }]))
    await page.reload()
    await page.waitForSelector('#recent .file', { visible: true })
    let cut = 0
    await page.setRequestInterception(true)
    page.on('request', r => (r.method() === 'POST' && r.url().endsWith('/roshem') ? (cut++, r.abort('connectionaborted')) : r.continue()))
    await page.click('#recent .file')
    await page.waitForFunction(() => !document.getElementById('error').hidden, { timeout: 20000 })
    await page.click('#new')
    await ready(page)
    const settings = await page.evaluate(() => document.querySelector('#writing iframe').contentWindow.RoshemEditor.settings())
    ok('does not give its layout to the next document', cut === 1 && !/gemara/.test(settings || ''), [cut, settings])
  })
  process.exit(bad ? 1 : 0)
})()
