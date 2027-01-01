// node damaged.js <docx> <rtf>: קובץ docx פגום לא נפתח, יש הודעה והוא נשאר כמו שהיה. אחריו קובץ תקין נפתח באותו חלון
const fs = require('fs'), os = require('os'), path = require('path')
const { start } = require('./drive')
const ok = (name, v, more = '') => console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : more)
;(async () => {
  const [, , file, rtf] = process.argv
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'roshem-test-')), good = fs.readFileSync(file)
  const bad = {
    'start.docx': Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(400, 7)]),
    'text.docx': Buffer.from('not a document'),
    'cut.docx': good.subarray(0, good.length >> 1)
  }
  for (const [name, bytes] of Object.entries(bad)) fs.writeFileSync(path.join(data, name), bytes)
  const files = [...Object.keys(bad).map(name => path.join(data, name)), path.resolve(rtf), path.resolve(file)]
  fs.writeFileSync(path.join(data, 'recent.json'), JSON.stringify(files.map(f => ({ path: f, name: path.basename(f), dir: path.dirname(f), time: new Date() }))))
  const s = await start(null, { data }), { page } = s
  const rows = async () => (await page.waitForSelector('#recent .file', { visible: true, timeout: 5000 }), page.$$('#recent .file'))
  try {
    for (const [i, name] of Object.keys(bad).entries()) {
      await (await rows())[i].click()
      const said = await page.waitForFunction(() => !document.getElementById('error').hidden && document.getElementById('error').textContent, { timeout: 8000 }).then(x => x.jsonValue(), () => '')
      ok(name + ' – a message', /פגום/.test(said), said || 'no message')
      ok(name + ' – nothing opened', await page.evaluate(() => !document.getElementById('start').hidden && !/doc=/.test(location.search)))
      ok(name + ' – the file is as it was', fs.readFileSync(path.join(data, name)).equals(bad[name]))
    }
    const loaded = () => page.waitForFunction(() => document.getElementById('start').hidden && document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && document.querySelector('#writing iframe').contentWindow.Asc.editor.WordControl.m_oLogicDocument.Content.map(p => p.GetText?.() || '').join('').length > 100, { timeout: 40000 }).then(() => true, () => false)
    for (const i of [3, 4]) {
      if (i === 4) await page.goto(new URL('/', page.url()).href)
      // הקובץ שנפתח לאחרונה עולה לראש הרשימה
      const name = path.basename(files[i])
      for (const row of await rows()) if ((await row.evaluate(b => b.firstChild.textContent)) === name) { await row.click(); break }
      ok(name + ' opens', await loaded())
    }
  } catch (e) { ok('damaged', false, e.message.slice(0, 300)) } finally { await s.stop() }
  fs.rmSync(data, { recursive: true, force: true, maxRetries: 5 })
})()
