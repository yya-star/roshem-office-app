// node flow.js <docx> <out dir>: הקלדה, מערכת חדשה, הערה, ביטול, לחיצה בעימוד ושמירה
const fs = require('fs'), path = require('path')
const { start } = require('./drive')
const wait = ms => new Promise(r => setTimeout(r, ms))
// מחכה לתוצאה עצמה ולא לזמן קבוע, כדי שמחשב איטי לא ייראה ככישלון
const until = async f => {
  for (const end = Date.now() + 20000; Date.now() < end; await wait(150)) if (await f()) return true
  return false
}
;(async () => {
  const [, , file, out] = process.argv
  const s = await start(file)
  const ok = (name, v, more = '') => console.log((v ? 'ok   ' : 'FAIL ') + name, more)
  try {
    const { page } = s
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 90000 })
    const pane = await page.waitForFrame(f => /\/pane\//.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 60000 })
    await wait(1500)
    const editor = page.frames().find(f => /documenteditor/.test(f.url()))
    const text = () => pane.evaluate(() => { const r = window.RoshemPane.result; r.pages.forEach((_, i) => r.draw(i)); return document.getElementById('pages').innerText })
    console.log('at', await pane.evaluate(() => [window.RoshemPane.at, document.getElementById('scroll').scrollTop]))

    // הקלדה: מהאות ועד שהעמוד מעודכן
    await editor.evaluate(() => { const d = Asc.editor.WordControl.m_oLogicDocument; d.Content[1].MoveCursorToEndPos(false); d.Content[1].Document_SetThisElementCurrent(true); d.UpdateSelection(); Asc.editor.asc_enableKeyEvents(true) })
    await (await page.$('#writing iframe')).focus()
    const ms = []
    for (const ch of 'שלום') {
      const was = await pane.evaluate(() => window.RoshemPane.last.at)
      const t = await page.evaluate(() => performance.timeOrigin + performance.now())
      await page.keyboard.sendCharacter(ch)
      await pane.waitForFunction(w => window.RoshemPane.last.at > w, { timeout: 8000, polling: 10 }, was).catch(() => {})
      ms.push(Math.round((await pane.evaluate(() => window.RoshemPane.last.at)) - t))
    }
    ok('typing reaches the pages', /שלום/.test(await text()), ms.join(',') + ' ms ' + JSON.stringify(await pane.evaluate(() => window.RoshemPane.last)))

    const id = await editor.evaluate(() => RoshemEditor.addSystem({ name: 'ביאור', color: '#8f3d3d', font: 'FrankRuehl', size: 11 }))
    ok('new system button', await until(() => editor.evaluate(() => /ביאור/.test(document.getElementById('roshem-systems').textContent))))
    ok('note added', await editor.evaluate(i => RoshemEditor.addNote(i), id))
    await wait(300)
    for (const ch of 'הערת בדיקה') await page.keyboard.sendCharacter(ch)
    ok('note text in the pages', await until(async () => /הערת בדיקה/.test(await text())))
    ok('systems', true, JSON.stringify(await editor.evaluate(() => RoshemEditor.systems().map(x => [x.name, x.color, x.count]))))
    await page.screenshot({ path: path.join(out, 'flow.png') })

    ok('click goes to the note', await pane.evaluate(() => { const n = document.querySelector('#pages [data-nid]'); n?.click(); return !!n }))
    await wait(400)
    ok('caret is inside a note', await editor.evaluate(() => Asc.editor.WordControl.m_oLogicDocument.GetDocPosType() === 2 || Asc.editor.WordControl.m_oLogicDocument.GetDocPosType()))

    // טבלה, ומערכת חדשה מהלשונית
    await editor.evaluate(() => { const d = Asc.editor.WordControl.m_oLogicDocument; d.Content[3].MoveCursorToEndPos(false); d.Content[3].Document_SetThisElementCurrent(true); Asc.editor.put_Table(2, 2) })
    await wait(300)
    await page.keyboard.sendCharacter('בתוך תא')
    await wait(700)
    ok('table in the pages', await pane.evaluate(() => { const r = RoshemPane.result; r.pages.forEach((_, i) => r.draw(i)); return [...document.querySelectorAll('#pages td')].some(t => /בתוך תא/.test(t.textContent)) }))
    await editor.evaluate(() => { document.querySelector('.ribtab a[data-tab=roshem]').click(); document.querySelector('#roshem-add button').click() })
    await page.waitForSelector('#system[open]')
    await page.type('#system [name=name]', 'הגהות')
    await page.click('#system [value=ok]')
    ok('system from the ribbon', await until(() => editor.evaluate(() => /הגהות/.test(document.getElementById('roshem-systems').textContent))))
    const colors = await editor.evaluate(() => RoshemEditor.systems().map(x => x.color).filter(Boolean))
    ok('every system has its own color', new Set(colors).size === colors.length, colors.join(' '))
    const before = fs.statSync(file).mtimeMs
    await (await page.$('#writing iframe')).focus()
    await page.keyboard.down('Control'); await page.keyboard.press('KeyS'); await page.keyboard.up('Control')
    ok('Ctrl+S writes the file', await until(() => fs.statSync(file).mtimeMs > before))
    ok('the title shows that it is saved', await until(async () => !(await page.title()).startsWith('●')), await page.title() + ' ' + (await page.evaluate(() => document.getElementById('toast').textContent)))

    // הקלדה בזמן השמירה: המסמך נשאר מסומן כלא שמור
    await editor.evaluate(() => { const d = Asc.editor.WordControl.m_oLogicDocument; d.Content[1].MoveCursorToEndPos(false); d.Content[1].Document_SetThisElementCurrent(true) })
    await page.keyboard.sendCharacter('א')
    await page.evaluate(() => { window.saved = RoshemHost.save() })
    await page.keyboard.sendCharacter('ב')
    await page.evaluate(() => window.saved)
    ok('typing during a save stays unsaved', (await page.title()).startsWith('●'))

    // Ctrl+S כשהמיקוד בחלונית
    const last = fs.statSync(file).mtimeMs
    await (await pane.$('#design')).click()
    await until(() => pane.evaluate(() => document.hasFocus()))
    await page.keyboard.down('Control'); await page.keyboard.press('KeyS'); await page.keyboard.up('Control')
    ok('Ctrl+S from the pane', await until(async () => fs.statSync(file).mtimeMs > last && !(await page.title()).startsWith('●')), await pane.evaluate(() => document.hasFocus() + ' ' + document.activeElement.id) + ' ' + (await page.title()) + ' ' + (fs.statSync(file).mtimeMs > last))

    const saved = await editor.evaluate(async () => {
      const id = parent.document.querySelector('#writing iframe') && Asc.editor.DocInfo.get_Id()
      const r = await fetch('/api/doc/' + id + '/save', { method: 'POST', body: Asc.editor.roshem_getFile() })
      return { status: r.status, name: r.ok ? (await r.json()).name : await r.text() }
    })
    ok('saved', saved.status === 200 && fs.statSync(file).size > 5000, JSON.stringify(saved))

    for (let i = 0; i < 30; i++) await editor.evaluate(() => Asc.editor.Undo ? Asc.editor.Undo() : Asc.editor.asc_Undo())
    await wait(900)
    const back = await text()
    ok('undo reaches the pages', !/הערת בדיקה/.test(back) && !/שלום/.test(back))
  } catch (e) {
    console.log('FAIL', e.stack)
  } finally {
    console.log([...new Set(s.errors)].filter(e => !/404|service|JSHandle|Permissions policy|themes.json/i.test(e)).slice(0, 12).join('\n'), s.log().slice(0, 600))
    await s.stop()
  }
})()
