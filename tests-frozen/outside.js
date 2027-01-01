// SPDX-License-Identifier: AGPL-3.0-only
// קובץ שתוכנה אחרת שינתה בזמן שהוא פתוח כאן: שואלים, ושום צד לא אובד. node tests/outside.js <docx> <docx אחר>
const { start } = require('./drive'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 600)); if (!v) bad++ }
;(async () => {
  const [file, other] = process.argv.slice(2), s = await start(file), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 }); await wait(1200)
    const ed = page.frames().find(f => /documenteditor/.test(f.url()))
    const type = t => ed.evaluate(t => { Asc.editor.WordControl.m_oLogicDocument.MoveCursorToStartPos(); Asc.editor.asc_enterText([...t].map(c => c.charCodeAt(0))) }, t)
    const modified = () => ed.evaluate(() => !!Asc.editor.roshem_isModified())
    const press = async () => { await page.bringToFront(); await page.keyboard.down('Control'); await page.keyboard.press('KeyS'); await page.keyboard.up('Control') }
    const asked = () => page.evaluate(() => document.getElementById('outside').open)
    const saved = async () => { for (let i = 0; i < 80 && (await modified()); i++) await wait(150); return !(await modified()) }
    const same = (a, b) => Buffer.compare(a, b) === 0

    await type('אחת '); await press()
    ok('an ordinary save does not ask', (await saved()) && !(await asked()))
    const mine = fs.readFileSync(file), theirs = fs.readFileSync(other)
    fs.utimesSync(file, new Date(), new Date())
    await type('שתיים '); await press()
    ok('a new date alone does not ask', (await saved()) && !(await asked()) && !same(mine, fs.readFileSync(file)))

    fs.writeFileSync(file, theirs)
    await type('שלוש '); await press()
    await page.waitForFunction(() => document.getElementById('outside').open, { timeout: 15000 })
    ok('asks before writing over another program', same(theirs, fs.readFileSync(file)) && (await modified()))
    await page.evaluate(() => document.querySelector('#outside button[value=""]').click()); await wait(700)
    ok('cancel leaves both', same(theirs, fs.readFileSync(file)) && (await modified()))
    await press()
    await page.waitForFunction(() => document.getElementById('outside').open, { timeout: 15000 })
    await page.evaluate(() => document.querySelector('#outside button[value=over]').click())
    ok('replacing saves', (await saved()) && !same(theirs, fs.readFileSync(file)), [await page.evaluate(() => document.getElementById('toast').textContent), s.log().slice(-400)])
    const kept = fs.readdirSync(s.data + '/versions', { recursive: true }).filter(f => /docx$/.test(f)).map(f => fs.readFileSync(s.data + '/versions/' + f))
    ok('what the other program wrote is among the versions', kept.some(b => same(b, theirs)), kept.length)
    await type('ארבע '); await press()
    ok('and then it does not ask again', (await saved()) && !(await asked()))
    // החלון נטען שוב, כמו אחרי קריסה: מה שנשמר, ואחריו מה שבגיבוי
    const again = async () => {
      await page.goto(page.url().replace(/#.*/, ''))
      await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 }); await wait(1200)
      return page.frames().find(f => /documenteditor/.test(f.url())).evaluate(() => RoshemEditor.texts(false)[0].text)
    }
    page.on('dialog', d => d.accept().catch(() => {}))
    const saves = await again()
    ok('loaded again: what was saved, and not what was opened', /^ארבע שלוש שתיים אחת /.test(saves), saves)
    const now = page.frames().find(f => /documenteditor/.test(f.url()))
    await now.evaluate(() => { Asc.editor.WordControl.m_oLogicDocument.MoveCursorToStartPos(); Asc.editor.asc_enterText([...'חמש '].map(c => c.charCodeAt(0))) }); await wait(300)
    await page.evaluate(() => RoshemHost.backup()); await wait(300)
    const drafted = await again()
    ok('and what was backed up since', /^חמש ארבע /.test(drafted) && /שוחזר/.test(await page.evaluate(() => document.getElementById('toast').textContent)), drafted)
    // הקובץ נעול לכתיבה: השמירה נכשלת, ואחרי טעינה חוזרת המסמך לא מוצג כאילו נשמר
    const ed2 = page.frames().find(f => /documenteditor/.test(f.url()))
    await ed2.evaluate(() => { Asc.editor.WordControl.m_oLogicDocument.MoveCursorToStartPos(); Asc.editor.asc_enterText([...'ו '].map(c => c.charCodeAt(0))) }); await wait(300)
    await press()
    await page.waitForFunction(() => /^נשמר/.test(document.getElementById('toast').textContent), { timeout: 20000 })
    fs.chmodSync(file, 0o444)
    await ed2.evaluate(() => { Asc.editor.WordControl.m_oLogicDocument.MoveCursorToStartPos(); Asc.editor.asc_enterText([...'שש '].map(c => c.charCodeAt(0))) }); await wait(300)
    await press()
    await page.waitForFunction(() => /לא נשמר/.test(document.getElementById('toast').textContent) && !document.getElementById('toast').hidden, { timeout: 20000 })
    ok('and it is kept as a backup', fs.readdirSync(s.data + '/drafts').some(f => /docx$/.test(f)))
    const failed = await again()
    ok('a save that failed comes back as unsaved', /^שש ו חמש /.test(failed) && /שוחזר/.test(await page.evaluate(() => document.getElementById('toast').textContent)), failed)
    fs.chmodSync(file, 0o666)
    const errors = s.errors.filter(e => /^page:/.test(e))
    ok('no errors', !errors.length, errors)
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
