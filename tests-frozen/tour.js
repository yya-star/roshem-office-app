// node tour.js <docx> <out dir>: צילום של כל לשונית בעורך ושל החלון עם חלונית סגורה
const path = require('path')
const { start } = require('./drive')
const wait = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const s = await start(process.argv[2]), out = process.argv[3]
  try {
    await s.page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    await wait(2500)
    const editor = s.page.frames().find(f => /documenteditor/.test(f.url()))
    const tabs = await editor.evaluate(() => [...document.querySelectorAll('.toolbar .ribtab')].map(t => [t.querySelector('a')?.dataset.tab, t.textContent.trim(), getComputedStyle(t).display !== 'none']))
    console.log(JSON.stringify(tabs))
    await s.page.evaluate(() => document.getElementById('work').classList.add('no-pane'))
    await wait(700)
    for (const [id, , on] of tabs) {
      if (!on || !id) continue
      await editor.evaluate(i => document.querySelector(`.ribtab a[data-tab="${i}"]`).click(), id)
      await wait(id === 'file' ? 1200 : 450)
      await s.page.screenshot({ path: path.join(out, 'tab-' + id + '.png'), clip: { x: 0, y: 0, width: 1600, height: id === 'file' || id === 'home' ? 950 : 130 } })
      if (id === 'file') await editor.evaluate(() => { document.querySelector('#fm-btn-return, .fm-btn[id*=return]')?.click() }), await wait(400)
    }
    console.log(await editor.evaluate(() => { const d = Asc.editor.WordControl.m_oLogicDocument, p = d.Content[1]; return JSON.stringify({ lang: p.Get_CompiledPr2(false).TextPr.Lang, jc: p.Get_CompiledPr2(false).ParaPr.Jc }) }))
  } catch (e) { console.log('FAIL', e.message) } finally { await s.stop() }
})()
