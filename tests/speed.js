// node speed.js <docx>: זמני פתיחה, עימוד ראשון, והקלדה עד עמוד מעודכן – בתחילת החיבור, באמצעו ובסופו
const { start } = require('./drive')
;(async () => {
  const t0 = Date.now()
  const s = await start(process.argv[2], { protocolTimeout: 100000 })
  console.log('convert+server', Date.now() - t0)
  try {
    const { page } = s
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 60000 })
    console.log('editor open', Date.now() - t0)
    const pane = await page.waitForFrame(f => /\/pane\//.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 60000, polling: 100 })
    console.log('first pages', Date.now() - t0, JSON.stringify(await pane.evaluate(() => window.RoshemPane.last)))
    const editor = page.frames().find(f => /documenteditor/.test(f.url()))
    console.log(await editor.evaluate(() => { const d = Asc.editor.WordControl.m_oLogicDocument; return { blocks: d.Content.length, pages: d.Pages.length, notes: d.GetFootnotesList(null, null).length } }))
    await editor.waitForFunction(() => { const d = Asc.editor.WordControl.m_oLogicDocument; return !d.FullRecalc?.Id }, { timeout: 30000, polling: 200 }).catch(() => console.log('editor still paginating'))
    console.log('editor done', Date.now() - t0, 'pages', await editor.evaluate(() => Asc.editor.WordControl.m_oLogicDocument.Pages.length))
    for (const at of [0.02, 0.5, 0.95]) {
      await editor.evaluate(k => { const d = Asc.editor.WordControl.m_oLogicDocument; const p = d.Content[Math.floor(d.Content.length * k)]; p.MoveCursorToEndPos(false); p.Document_SetThisElementCurrent(true); d.UpdateSelection(); Asc.editor.asc_enableKeyEvents(true) }, at)
      await (await page.$('#writing iframe')).focus()
      await new Promise(r => setTimeout(r, 1200))
      const all = [], key = []
      for (const ch of 'אבגדה') {
        const was = await pane.evaluate(() => window.RoshemPane.last.at)
        const t = await page.evaluate(() => performance.timeOrigin + performance.now())
        await page.keyboard.sendCharacter(ch)
        key.push(Math.round((await page.evaluate(() => performance.timeOrigin + performance.now())) - t))
        await pane.waitForFunction(w => window.RoshemPane.last.at > w, { timeout: 9000, polling: 10 }, was).catch(() => {})
        all.push(Math.round((await pane.evaluate(() => window.RoshemPane.last.at)) - t))
      }
      console.log('at', at, 'typing → page', all.join(','), 'ms; key', key.join(','), JSON.stringify(await pane.evaluate(() => window.RoshemPane.last)))
    }
  } catch (e) { console.log('FAIL', e.message) } finally { console.log(s.log().slice(0, 400)); await s.stop() }
})()
