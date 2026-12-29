// node winprint.js <docx> <data dir> [page|write]: בחלון האמיתי – הדפסת העימוד והמסמך פותחות חלון הדפסה, ייצוא יורד לקובץ, הדבקה, ומהירות ההקלדה
const fs = require('fs'), path = require('path')
const { open, wait } = require('./native')
const ok = (name, v, more = '') => console.log((v ? 'ok   ' : 'FAIL ') + name, more)
;(async () => {
  const [, , file, data] = process.argv, s = await open(file, path.resolve(data), 9344), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 30000 })
    const pane = await page.waitForFrame(f => /\/pane\//.test(f.url()))
    await page.waitForFunction(() => window.RoshemHost.mode, { timeout: 5000 })
    await page.evaluate(() => RoshemHost.mode('side')) // הפרופיל זוכר את המצב מההרצה הקודמת
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 })
    const editor = page.frames().find(f => /documenteditor/.test(f.url())), cdp = await s.browser.target().createCDPSession()
    await page.evaluate(() => RoshemHost.mode('page'))
    await wait(500)
    const times = []
    for (let i = 0; i < 6; i++) {
      const was = await pane.evaluate(() => RoshemPane.last.at), t = Date.now()
      await page.keyboard.sendCharacter('ש')
      await pane.waitForFunction(at => RoshemPane.last.at !== at, { polling: 5, timeout: 5000 }, was)
      times.push(Date.now() - t)
      await wait(150)
    }
    ok('typing reaches the page', true, times.join(',') + ' ms')
    const text = () => editor.evaluate(() => Asc.editor.WordControl.m_oLogicDocument.Content[0].GetText())
    const word = 'הדבקה' + Date.now() % 1000
    await editor.evaluate(w => { const d = new DataTransfer(); d.setData('text/plain', w); document.getElementById('area_id').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) }, word)
    await wait(700)
    ok('paste', (await text()).includes(word))
    const down = path.resolve(data, 'down'); fs.mkdirSync(down, { recursive: true })
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: down, eventsEnabled: true })
    await editor.evaluate(() => { Asc.editor.asc_DownloadAs(new Asc.asc_CDownloadOptions(Asc.c_oAscFileType.PDF)) })
    for (let i = 0; i < 30 && !fs.readdirSync(down).some(f => /pdf$/i.test(f)); i++) await wait(200)
    ok('export goes to a file', fs.readdirSync(down).some(f => /pdf$/i.test(f)), fs.readdirSync(down).join() + ' windows ' + (await s.browser.pages()).length)
    await page.evaluate(m => RoshemHost.mode(m), process.argv[4] || 'page')
    await wait(400)
    const targets = async () => (await cdp.send('Target.getTargets')).targetInfos.map(t => t.type + ' ' + t.url.slice(0, 70))
    const printing = async () => { for (let i = 0; i < 60; i++) { const t = (await targets()).filter(t => /(chrome|edge):\/\/print/.test(t)); if (t.length) return t; await wait(200) } return [] }
    await page.keyboard.down('Control'); page.keyboard.press('KeyP').catch(() => {}); await wait(100); page.keyboard.up('Control').catch(() => {})
    let t = await printing()
    ok('print of the pages', t.length, process.argv[4])  } catch (e) { ok('run', false, e.message + s.log()) } finally { s.app.kill() }
})()
