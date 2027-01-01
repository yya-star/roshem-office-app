// node two.js <docx> <docx> <data dir>: שני חלונות יחד – לכל אחד מסמך משלו, שמירה בשניהם, וסגירת האחד לא פוגעת בשני
const path = require('path'), fs = require('fs')
const { open, wait } = require('./native')
const ok = (name, v, more = '') => console.log((v ? 'ok   ' : 'FAIL ') + name, more)
;(async () => {
  const [, , one, two, data] = process.argv
  let a, b
  try {
    a = await open(one, path.resolve(data), 9371)
    b = await open(two, path.resolve(data), 9371)
    // שני החלונות חולקים מנוע אחד, ולכן גם יציאת בדיקה אחת
    let pages = []
    for (let i = 0; i < 60 && pages.length < 2; i++) { await wait(250); pages = (await a.browser.pages()).filter(p => /127\.0\.0\.1/.test(p.url())) }
    ok('two pages', pages.length === 2, pages.map(p => new URL(p.url()).port).join())
    for (const p of pages) await p.waitForFunction(() => window.RoshemHost?.mode && document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 30000 })
    await wait(1000)
    const titles = await Promise.all(pages.map(p => p.title()))
    ok('a document in each', new Set(titles).size === 2, titles.join(' | '))
    const before = [one, two].map(f => fs.statSync(f).mtimeMs)
    for (const p of pages) { await p.evaluate(() => document.querySelector('#writing iframe').contentDocument.getElementById('area_id').focus()); await p.keyboard.sendCharacter('ג'); await wait(400); await p.evaluate(() => RoshemHost.save()) }
    ok('both save', [one, two].every((f, i) => fs.statSync(f).mtimeMs > before[i]))
    const first = pages.find(p => p.url().includes(new URL(a.page.url()).port))
    await first.evaluate(() => fetch('/api/close', { method: 'POST' })).catch(() => {})
    await wait(3000)
    ok('one closes, the other stays', (a.app.exitCode === null) !== (b.app.exitCode === null))
    const rest = pages.find(p => p !== first)
    ok('the other still saves', await rest.evaluate(async () => { await RoshemHost.save(); return document.getElementById('toast').textContent }) === 'נשמר')
  } catch (e) { ok('run', false, e.message) } finally { a?.app.kill(); b?.app.kill() }
})()
