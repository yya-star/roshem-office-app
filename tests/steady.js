// SPDX-License-Identifier: AGPL-3.0-only
// העמוד שבחלונית לא משנה גודל כשטופס העיצוב נפתח ונסגר, גם כשהוא כמעט בגובה החלון. node tests/steady.js <מסמך>
const { start } = require('./drive'), wait = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const s = await start(process.argv[2], { plain: true, ignoreDefaultArgs: ['--hide-scrollbars'] }), { page } = s
  let bad = 0
  const ok = (name, is, more) => { console.log((is ? 'ok   ' : 'FAIL ') + name + (is || more === undefined ? '' : ' ' + JSON.stringify(more))); if (!is) bad++ }
  try {
    await page.waitForFunction(() => window.RoshemHost?.mode && document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    await wait(1200)
    const ed = page.frames().find(f => /documenteditor/.test(f.url())), pane = page.frames().find(f => /\/pane\//.test(f.url()))
    await ed.evaluate(() => { Asc.editor.asc_EditSelectAll(); Asc.editor.asc_Remove(); RoshemEditor.insert('טקסט קצר לעמוד אחד') })
    await ed.click('#roshem-side-layout'); await wait(2200)
    await pane.evaluate(() => {
      window.log = []
      let last = ''
      const step = () => { const now = (+getComputedStyle(document.getElementById('pages')).getPropertyValue('--zoom')).toFixed(3); if (now !== last) log.push((last = now)); requestAnimationFrame(step) }
      step()
    })
    const take = () => pane.evaluate(() => log.splice(0)), pressed = () => ed.evaluate(() => document.querySelector('#roshem-side-design').classList.contains('active')), form = () => pane.evaluate(() => !document.getElementById('form').hidden)
    await ed.evaluate(() => document.getElementById('editor-container').style.setProperty('--roshem', '30%')); await wait(300)
    ok('the measure sees a real change', (await take()).length > 0)
    await ed.evaluate(() => document.getElementById('editor-container').style.removeProperty('--roshem')); await wait(300)
    const seen = []
    for (const height of [950, 915, 900, 885, 860]) {
      await page.setViewport({ width: 1600, height }); await wait(350); await take()
      await ed.click('#roshem-side-design'); await wait(600); seen.push([height, await pressed(), await form(), (await take()).length])
      await ed.click('#roshem-side-design'); await wait(500); seen.push([height, await pressed(), await form(), (await take()).length])
    }
    ok('the button on the left opens and closes the design form', seen.every(([, p, f], i) => p === !(i % 2) && f === p), seen)
    ok('the page keeps its size', seen.every(x => !x[3]), seen)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
