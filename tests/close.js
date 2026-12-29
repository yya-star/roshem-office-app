// node close.js <docx> <data dir>: החלון האמיתי – בלי תוספים; הכותרת; ✕ כשיש שינויים שואל, ועושה את מה שנבחר; קישורים
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path')
const { open, wait } = require('./native')
const ok = (name, v, more = '') => console.log((v ? 'ok   ' : 'FAIL ') + name, more)
const ps = code => execFileSync('powershell.exe', ['-NoProfile', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + code], { encoding: 'utf8' }).trim()
;(async () => {
  const [, , file, data] = process.argv
  const ready = async s => {
    await s.page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 30000 })
    await s.page.waitForFunction(() => window.RoshemHost.mode, { timeout: 5000 })
    await wait(1500)
    return s.page.frames().find(f => /documenteditor/.test(f.url()))
  }
  const x = s => ps(`(Get-Process -Id ${s.app.pid}).CloseMainWindow()`)
  const asked = s => s.page.waitForFunction(() => document.getElementById('leave').open, { timeout: 5000 }).then(() => true, () => false)
  const type = async (s, t) => { await (await s.page.$('#writing iframe')).focus(); await s.page.keyboard.sendCharacter(t); await wait(500) }
  const answer = (s, v) => s.page.click(`#leave button[value="${v}"]`).catch(() => {})
  let s = await open(file, path.resolve(data))
  try {
    const editor = await ready(s)
    const cdp = await s.browser.target().createCDPSession(), all = (await cdp.send('Target.getTargets')).targetInfos
    ok('no extensions', !all.some(t => /^(chrome|edge)-extension/.test(t.url)), all.length)
    ok('window title', ps(`(Get-Process -Id ${s.app.pid}).MainWindowTitle`).includes(path.basename(file)))
    const sent = []
    s.page.on('request', r => /api\/link/.test(r.url()) && sent.push(r.postData()))
    await editor.evaluate(() => { window.open('ftp://example.invalid/a'); const a = document.body.appendChild(document.createElement('a')); a.target = '_blank'; a.href = 'ftp://example.invalid/b'; a.click(); a.remove() })
    await wait(400)
    ok('links go to the browser of the user', sent.length === 2 && (await s.browser.pages()).length === 1, sent.join(' '))
    await type(s, 'אאא')
    x(s)
    ok('unsaved: asks', await asked(s))
    await s.page.screenshot({ path: path.join(path.dirname(file), 'leave.png') })
    await answer(s, '')
    ok('cancel stays', !(await s.ended(1500)))
    x(s); await asked(s)
    const before = fs.statSync(file).mtimeMs
    await answer(s, 'drop')
    ok('without saving: closes, file untouched', (await s.ended(8000)) && fs.statSync(file).mtimeMs === before, 'code ' + s.app.exitCode)
    s = await open(file, path.resolve(data))
    await ready(s)
    await type(s, 'בבב')
    x(s); await asked(s); await answer(s, 'save')
    ok('save: saves and closes', (await s.ended(15000)) && fs.statSync(file).mtimeMs > before)
    s = await open(file, path.resolve(data))
    const again = await ready(s)
    ok('the saved text is there', await again.evaluate(() => /בבב/.test(Asc.editor.WordControl.m_oLogicDocument.Content[0].GetText())))
    x(s)
    ok('nothing to save: closes at once', await s.ended(5000))
    s = await open(null, path.resolve(data))
    await s.page.waitForSelector('#new', { visible: true, timeout: 8000 })
    x(s)
    ok('start screen closes', await s.ended(5000))
    ok('nothing left', !fs.readdirSync(data).some(f => /^run-/.test(f)))
  } catch (e) { ok('run', false, e.message + s.log()) } finally { if (s.app.exitCode === null) s.app.kill() }
})()
