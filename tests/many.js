// node many.js <docx>...: כל המילים שבקובץ Word מגיעות לעימוד, העימוד מצייר את כולן, והן נשארות בקובץ אחרי שמירה.
// השמירה היא לקובץ עצמו, ולכן יש לתת עותקים
const { execFileSync } = require('child_process'), path = require('path')
const { start } = require('./drive')
const places = require('./places')
;(async () => {
  const files = process.argv.slice(2)
  const read = list => JSON.parse(execFileSync('python', [path.join(__dirname, 'words.py'), ...list], { maxBuffer: 1 << 28 }))
  const words = read(files)
  for (const f of files) {
    const s = await start(f)
    try {
      await s.page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 25000 })
      const pane = await s.page.waitForFrame(x => /\/pane\//.test(x.url()))
      await pane.waitForFunction(() => window.RoshemPane?.last || /נכשל/.test(document.getElementById('state')?.textContent), { timeout: 15000 })
      await new Promise(r => setTimeout(r, 700))
      const got = await pane.evaluate(() => {
        const W = /[\p{L}\p{N}_\p{M}]+/gu, body = [], notes = []
        const P = window.RoshemPane, r = P.result
        P.book.doc.descendants(n => { if (n.type.name === 'note') { notes.push(n.textBetween(0, n.content.size, ' ', ' ')); return false } if (n.isTextblock) body.push(' '); if (n.isText) body.push(n.text); if (n.type.name === 'hard_break') body.push(' ') })
        r?.pages.forEach((_, i) => r.draw?.(i))
        return { body: body.join('').match(W) || [], notes: notes.join(' ').match(W) || [], drawn: [...document.querySelectorAll('#pages .page')].map(p => p.textContent).join('').replace(/[^\p{L}]/gu, '').length, letters: P.book.doc.textBetween(0, P.book.doc.content.size, '', n => n.type.name === 'note' ? n.textContent : '').replace(/[^\p{L}]/gu, '').length, state: document.getElementById('state').textContent, engine: r?.engine, fallback: r?.fallback, issues: r?.issues?.length }
      })
      const map = await pane.evaluate(places)
      if (map.wrong || map.short) console.log('FAIL ', path.basename(f), 'places:', JSON.stringify(map).slice(0, 500))
      const w = words[f], less = (a, b) => { const c = new Map(); for (const x of b) c.set(x, (c.get(x) || 0) + 1); return a.filter(x => { const n = c.get(x) || 0; c.set(x, n - 1); return n <= 0 }) }
      const noBody = less(w.document, got.body), noNotes = less([...w.footnotes, ...w.endnotes], got.notes)
      const good = !noBody.length && !noNotes.length && got.drawn >= got.letters
      await s.page.evaluate(() => RoshemHost.save())
      const after = read([f])[f]
      const gone = ['document', 'footnotes', 'endnotes'].flatMap(k => less(w[k], after[k]))
      if (gone.length || (w.documentBoxes || 0) > (after.documentBoxes || 0)) console.log('FAIL ', path.basename(f), 'lost by saving:', gone.slice(0, 8), w.documentBoxes, after.documentBoxes)
      console.log(good ? 'ok   ' : 'FAIL ', path.basename(f), got.state, `| words ${got.body.length}/${w.document.length} notes ${got.notes.length}/${w.footnotes.length + w.endnotes.length} boxes ${w.documentBoxes || 0} drawn ${got.drawn}/${got.letters}`, got.fallback || '', noBody.length ? 'body: ' + noBody.slice(0, 8) : '', noNotes.length ? 'notes: ' + noNotes.slice(0, 8) : '')
    } catch (e) { console.log('FAIL ', path.basename(f), e.message.slice(0, 200)) } finally {
      const e = [...new Set(s.errors)].filter(e => !/404|JSHandle|themes|unload/.test(e)); if (e.length) console.log('      ', e.slice(0, 3).join(' ').slice(0, 300))
      await s.stop()
    }
  }
})()
