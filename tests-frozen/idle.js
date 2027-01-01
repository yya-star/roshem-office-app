// node idle.js <docx>: אחרי שמירה המסמך נשאר שמור, ומי משנה אותו בלי שהמשתמש ערך
const { start } = require('./drive')
;(async () => {
  const s = await start(process.argv[2])
  try {
    const { page } = s
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 60000 })
    await new Promise(r => setTimeout(r, 1500))
    const editor = page.frames().find(f => /documenteditor/.test(f.url()))
    await editor.evaluate(() => {
      window.seen = {}
      const H = AscCommon.CHistory.prototype, add = H.Add
      H.Add = function (c) {
        const n = this.Points?.[this.Index]?.Items?.length, i = this.Index
        add.apply(this, arguments)
        const kept = this.Index !== i || this.Points?.[this.Index]?.Items?.length !== n
        const k = (kept ? 'kept ' : 'ignored ') + (c?.constructor?.name || '') + ' ' + (new Error().stack.split('\n').slice(3, 9).map(l => l.trim().split(' ')[1]).join(' < '))
        seen[k] = (seen[k] || 0) + 1
      }
      const d = Asc.editor.WordControl.m_oLogicDocument; d.Content[1].MoveCursorToEndPos(false); d.Content[1].Document_SetThisElementCurrent(true)
    })
    await (await page.$('#writing iframe')).focus()
    let kept = 0
    for (let i = 0; i < 6; i++) {
      await page.keyboard.sendCharacter('א')
      if (i % 2) await editor.evaluate(() => { seen = {} })
      const r = await page.evaluate(async () => { const e = document.querySelector('#writing iframe').contentWindow.RoshemEditor, a = e.edits(); await RoshemHost.save(); return [a, e.edits(), document.title.startsWith('●')] })
      if (r[2]) kept++
      console.log(JSON.stringify(r), JSON.stringify(await editor.evaluate(() => { const x = seen; seen = {}; return x })).slice(0, 700))
    }
    // שמירה מיד אחרי פעולות גדולות יותר
    const acts = {
      table: () => { const d = Asc.editor.WordControl.m_oLogicDocument; d.Content[3].MoveCursorToEndPos(false); d.Content[3].Document_SetThisElementCurrent(true); Asc.editor.put_Table(2, 2) },
      system: () => { window.sys = RoshemEditor.addSystem({ name: 'מערכת ' + Math.random(), color: '#8f3d3d', font: '', size: 10 }) },
      note: () => { const d = Asc.editor.WordControl.m_oLogicDocument; d.Content[1].MoveCursorToEndPos(false); d.Content[1].Document_SetThisElementCurrent(true); RoshemEditor.addNote(window.sys) }
    }
    for (const name of ['table', 'system', 'note', 'system', 'note', 'table'])
      for (const delay of [0, 100]) {
        await editor.evaluate(acts[name]); await editor.evaluate(() => { seen = {} })
        await new Promise(r => setTimeout(r, delay))
        const r = await page.evaluate(async () => { const f = document.querySelector('#writing iframe').contentWindow, e = f.RoshemEditor, a = e.edits(); await RoshemHost.save(); const b = e.edits(); const now = document.title.startsWith('●'); await new Promise(r => setTimeout(r, 700)); return [a, b, now, document.title.startsWith('●'), f.Asc.editor.roshem_isModified(), e.edits()] })
        if (r[2] || r[3]) kept++
        console.log(name, delay, JSON.stringify(r), r[2] || r[3] ? JSON.stringify(await editor.evaluate(() => seen)).slice(0, 600) : '')
      }
    console.log(kept ? 'FAIL' : 'ok  ', 'saved stays saved', kept)
  } finally { await s.stop() }
})()
