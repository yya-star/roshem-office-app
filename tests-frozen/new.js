// node new.js: מסך הפתיחה ומסמך חדש
const { start } = require('./drive')
;(async () => {
  const s = await start(null)
  try {
    await s.page.waitForSelector('#new', { visible: true, timeout: 8000 })
    await s.page.click('#new')
    await s.page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 25000 })
    await new Promise(r => setTimeout(r, 1500))
    const editor = s.page.frames().find(f => /documenteditor/.test(f.url()))
    await (await s.page.$('#writing iframe')).focus()
    await s.page.keyboard.sendCharacter('שלום')
    await new Promise(r => setTimeout(r, 800))
    const pane = s.page.frames().find(f => /\/pane\//.test(f.url()))
    console.log('new document', await pane.evaluate(() => document.querySelector('#pages p')?.textContent), await editor.evaluate(() => { const p = Asc.editor.WordControl.m_oLogicDocument.Content[0]; return { rtl: p.Get_CompiledPr2(false).ParaPr.Bidi } }))
  } catch (e) { console.log('FAIL', e.message, s.errors.slice(0, 4)) } finally { await s.stop() }
})()
