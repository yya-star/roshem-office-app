// SPDX-License-Identifier: AGPL-3.0-only
// חיפוש בכל הקבצים שבתיקייה של המסמך. node tests/folder.js <sources.docx> <typed.docx> <out>
const { start } = require('./drive'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
const [, , one, two, out] = process.argv
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 800)); if (!v) bad++ }
;(async () => {
  const dir = path.join(out, 'ספר')
  fs.mkdirSync(path.join(dir, 'חלק ב'), { recursive: true })
  fs.copyFileSync(one, path.join(dir, 'סימן א.docx')); fs.copyFileSync(two, path.join(dir, 'חלק ב', 'סימן ב.docx'))
  const s = await start(path.join(dir, 'סימן א.docx')), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 }); await wait(1200)
    const ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await ed.evaluate(() => { document.querySelector('a[data-tab=roshem]').click(); document.querySelector('#roshem-open .dropdown-toggle').click() }); await wait(300)
    await ed.evaluate(() => [...document.querySelectorAll('.dropdown-menu a')].find(a => /שבתיקייה/.test(a.textContent)).click()); await wait(400)
    const search = async words => { await page.evaluate(() => (document.querySelector('dialog.folder input').value = '')); await page.type('dialog.folder input', words); await page.keyboard.press('Enter'); await page.waitForFunction(() => !/מחפש/.test(document.querySelector('dialog.folder [role=status]').textContent), { timeout: 15000 }); await wait(150); return page.evaluate(() => ({ state: document.querySelector('dialog.folder [role=status]').textContent, files: [...document.querySelectorAll('.folder-list section')].map(x => [x.querySelector('.folder-name').textContent, [...x.querySelectorAll('mark')].map(m => m.textContent)]) })) }
    const a = await search('ביאור מספר')
    ok('found in a folder inside the folder', a.files.length === 1 && /סימן ב חלק ב \(12\)/.test(a.files[0][0]) && a.files[0][1].every(m => m === 'ביאור מספר'), a)
    const b = await search('תהלים')
    ok('and in the notes', b.files.length === 1 && /^סימן א/.test(b.files[0][0]) && /בהערה/.test(await page.evaluate(() => document.querySelector('.folder-places').textContent)), b)
    await page.screenshot({ path: path.join(out, 'folder.png') })
    ok('nothing found is said so', /לא נמצא/.test((await search('צפרדעים')).state))
    const code = await page.evaluate(async () => (await fetch('/api/beside', { method: 'POST', body: 'C:\\Windows\\win.ini' })).status)
    ok('only a file that was found can be opened', code === 404, code)
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
