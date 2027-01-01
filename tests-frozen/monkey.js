// node monkey.js <docx> <template> <seed> [steps]: פעולות אקראיות בתוך העמוד המעומד. אחרי כל אחת הסמן מצויר ונראה, במקום
// שהעורך אומר, והטקסט בעמוד הוא הטקסט של המסמך
const { start } = require('./drive')
const places = require('./places')
const wait = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const [, , file, template, seed, steps = 45] = process.argv, s = await start(file), { page } = s
  let x = +seed, bad = 0, done = []
  const rnd = n => (x = (x * 1103515245 + 12345) % 2147483648) % n
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\//.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 25000 })
    const editor = page.frames().find(f => /documenteditor/.test(f.url()))
    const strip = template === 'strip' // התצוגה הרציפה
    await page.evaluate(m => { RoshemHost.notes(true); RoshemHost.mode(m) }, strip ? 'flow' : 'page')
    if (!strip) await pane.evaluate(v => { const e = document.getElementById('template'); e.value = v; e.onchange() }, template)
    await wait(700)
    const at = await editor.evaluate(() => { const r = document.getElementById('roshem-pane').getBoundingClientRect(); return [r.left, r.top, r.width, r.height] })
    const spot = () => [at[0] + 420 + rnd(600), at[1] + 60 + rnd(at[3] - 120)]
    const chord = async (mod, key) => { await page.keyboard.down(mod); await page.keyboard.press(key); await page.keyboard.up(mod) }
    const ops = {
      click: async () => page.mouse.click(...spot()),
      type: async () => page.keyboard.type(['שלום ', 'אמר רבא', ' word ', '. ', 'כי 12 '][rnd(5)], { delay: 25 }),
      enter: async () => page.keyboard.press('Enter'),
      back: async () => { for (let i = 0; i <= rnd(6); i++) await page.keyboard.press('Backspace') },
      del: async () => page.keyboard.press('Delete'),
      arrow: async () => { for (let i = 0; i <= rnd(5); i++) await page.keyboard.press(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'][rnd(6)]) },
      far: async () => page.keyboard.press(['PageDown', 'PageUp'][rnd(2)]),
      drag: async () => { await page.mouse.move(...spot()); await page.mouse.down(); await page.mouse.move(...spot(), { steps: 4 }); await wait(60); await page.mouse.up() },
      shift: async () => chord('Shift', ['ArrowDown', 'ArrowUp', 'End', 'ArrowLeft'][rnd(4)]),
      note: async () => chord('Alt', 'Digit' + (1 + rnd(2))),
      undo: async () => { for (let i = 0; i <= rnd(3); i++) await chord('Control', 'KeyZ') },
      redo: async () => chord('Control', 'KeyY'),
      bold: async () => chord('Control', 'KeyB'),
      word: async () => page.mouse.click(...spot(), { count: 2 }),
      table: async () => editor.evaluate(() => { const d = Asc.editor.WordControl.m_oLogicDocument; if (d.GetDocPosType() === 0 && d.GetAllTables?.().length !== 2) Asc.editor.put_Table(2, 2) })
    }
    const names = ['click', 'click', 'type', 'type', 'type', 'enter', 'back', 'del', 'arrow', 'arrow', 'far', 'drag', 'shift', 'note', 'undo', 'redo', 'bold', 'word', 'table']
    for (let i = 0; i < +steps && bad < 4; i++) {
      const name = names[rnd(names.length)]
      done.push(name)
      await ops[name]()
      await wait(260)
      // באמצע עימוד מוצג עוד העמוד הקודם. עימוד שלא מסתיים נופל כאן
      await pane.waitForFunction(() => !/מעמד/.test(document.getElementById('state').textContent), { timeout: 8000, polling: 40 })
      const said = await editor.evaluate(() => { const c = RoshemEditor.cursor(); const d = Asc.editor.WordControl.m_oLogicDocument; return { c, letters: d.Content.flatMap(e => e.GetAllParagraphs ? e.GetAllParagraphs() : [e]).map(p => p.GetText ? p.GetText().replace(/[^\p{L}\p{N}]/gu, '').length : 0).reduce((a, b) => a + b, 0) } })
      const r = await pane.evaluate(said => {
        const C = RoshemPane.cursor, { cursor, book } = RoshemPane, same = JSON.stringify(C.sel) === JSON.stringify(said.c)
        const i = document.querySelector('#cursor i'), b = [i, ...document.querySelectorAll('#cursor b')].filter(e => !e.hidden), v = document.getElementById('scroll').getBoundingClientRect()
        const flat = !said.c || JSON.stringify(said.c.anchor) === JSON.stringify(said.c.head), q = b[0]?.getBoundingClientRect()
        let letters = 0
        book.doc.descendants(n => { if (n.type.name === 'note' || book.strip && [...book.tails.values()].flat().some(t => t.id === n.attrs.id)) return false; if (n.isText) letters += n.text.replace(/[^\p{L}\p{N}]/gu, '').length })
        return { same, drawn: !said.c || (flat ? !i.hidden : b.length > 0), seen: !said.c || !flat || (q && q.bottom > v.top && q.top < v.bottom), letters, state: document.getElementById('state').textContent, sel: C.sel, spot: cursor.spot(C.sel?.head) }
      }, said)
      // המספרים של הרשימות והתאים נספרים אחרת, ולכן ההשוואה כאן היא רק לגודל
      const good = r.same && r.drawn && r.seen && Math.abs(r.letters - said.letters) <= 2 && !/נכשל/.test(r.state)
      if (!good) { bad++; console.log('FAIL step', i, done.slice(-4).join('>'), JSON.stringify({ ...r, said }).slice(0, 700)) }
      if (i % 9 === 8) { const m = await pane.evaluate(places); if (m.wrong || m.short) { bad++; console.log('FAIL places', i, done.slice(-9).join('>'), JSON.stringify(m).slice(0, 500)) } }
    }
    console.log(bad ? 'FAIL' : 'ok  ', template, seed, done.length, 'steps')
  } catch (e) { console.log('FAIL', template, seed, done.slice(-3).join('>'), e.message.slice(0, 300)) } finally { const e = [...new Set(s.errors)].filter(e => !/404|themes|JSHandle|Permissions policy|service/i.test(e)); if (e.length) console.log(e.slice(0, 4).join('\n').slice(0, 1200)); await s.stop() }
})()
