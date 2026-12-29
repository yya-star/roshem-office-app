// node recover.js <docx> <קובץ שאינו docx>: מסך הפתיחה, גיבוי אחרי סגירה פתאומית, מסמכים אחרונים ופתיחת סוג אחר
const fs = require('fs'), path = require('path')
const { start } = require('./drive')
const wait = ms => new Promise(r => setTimeout(r, ms))
const ok = (name, v, more = '') => console.log((v ? 'ok   ' : 'FAIL ') + name, more)
const loaded = async s => {
  await s.page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.RoshemEditor?.edits && document.querySelector('#writing iframe').contentWindow.Asc?.editor?.isDocumentLoadComplete, { timeout: 30000 })
  await wait(1200)
  return s.page.frames().find(f => /documenteditor/.test(f.url()))
}
const text = e => e.evaluate(() => Asc.editor.WordControl.m_oLogicDocument.Content.map(p => p.GetText?.() || '').join('\n'))
;(async () => {
  const [, , file, other] = process.argv
  let s = await start(null, { data: fs.mkdtempSync(path.join(require('os').tmpdir(), 'roshem-test-')) }), e
  const data = s.data
  try {
    await s.page.waitForSelector('#new', { visible: true })
    ok('nothing to recover at first', await s.page.evaluate(() => document.getElementById('drafts').hidden && document.getElementById('recent').hidden))
    await s.page.click('#new')
    await loaded(s)
    await (await s.page.$('#writing iframe')).focus()
    await s.page.keyboard.sendCharacter('טיוטה')
    await wait(400)
    await s.page.evaluate(() => RoshemHost.backup())
  } catch (x) { ok('draft', false, x.message) } finally { await s.stop() }

  s = await start(null, { data })
  try {
    await s.page.waitForSelector('#drafts .file', { visible: true, timeout: 5000 })
    await s.page.click('#drafts .file')
    e = await loaded(s)
    ok('the backup opens with its text', /טיוטה/.test(await text(e)))
    ok('says it was recovered', await s.page.evaluate(() => /שוחזר/.test(document.getElementById('toast').textContent)))
  } catch (x) { ok('recover', false, x.message) } finally { await s.stop() }

  s = await start(other, { data })
  try {
    e = await loaded(s)
    ok('opens ' + path.extname(other), (await text(e)).length > 200, await s.page.title())
  } catch (x) { ok('other type', false, x.message + s.log()) } finally { await s.stop() }

  s = await start(null, { data })
  try {
    await s.page.waitForSelector('#recent .file', { visible: true, timeout: 5000 })
    ok('recent list', true, await s.page.evaluate(() => document.getElementById('recent').innerText.replace(/\n/g, ' | ')))
    if (process.argv[4]) await s.page.screenshot({ path: process.argv[4], captureBeyondViewport: false })
    await s.page.click('#recent .file')
    e = await loaded(s)
    ok('a recent file opens', (await text(e)).length > 200)
  } catch (x) { ok('recent', false, x.message) } finally { await s.stop() }
})()
