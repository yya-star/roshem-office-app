// node more.js <docx> <out dir>: הערה בתוך הערה, הזזת ציון, מספור כותרות ופסקאות, דף שער, הדפסה לדפוס, שורות מרווחות וגרסאות
const path = require('path'), places = require('./places')
const { start } = require('./drive')
const wait = ms => new Promise(r => setTimeout(r, ms))
const ok = (name, v, more = '') => console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 600))
const open = async file => {
  const s = await start(file), { page } = s
  await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
  const pane = await page.waitForFrame(f => /\/pane\//.test(f.url()))
  await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 })
  await wait(600)
  return { s, page, pane, ed: page.frames().find(f => /documenteditor/.test(f.url())) }
}
;(async () => {
  const [, , file, out] = process.argv
  let t = await open(file)
  const part = async (name, f) => { try { await f() } catch (e) { ok(name, false, e.stack) } }
  try {
    const { page, pane, ed } = t, { set } = require('./form')(pane)
    const shot = n => page.screenshot({ path: path.join(out, n + '.png'), captureBeyondViewport: false })
    const drawn = f => pane.evaluate(`(() => { const r = RoshemPane.result; r.pages.forEach((_, i) => r.draw(i)); return (${f})(r) })()`)
    const systems = await ed.evaluate(() => RoshemEditor.systems()), main = systems.find(s => s.main), other = systems.find(s => !s.main)
    await part('inner', async () => {
      const note = await ed.evaluate(id => RoshemEditor.texts().find(b => b.sys === id), other.id)
      const words = note.text.split(' '), from = words[0].length + 1, to = from + words[1].length
      await ed.evaluate((id, a, b) => RoshemEditor.place({ id, unit: a }, { id, unit: b }), note.id, from, to)
      ok('a selection in a note becomes a note inside it', (await ed.evaluate(id => RoshemEditor.inner(id), main.id)) === 'on')
      await wait(900)
      const seen = await drawn(`() => { const n = [...document.querySelectorAll('.flow-note')].filter(e => e.closest('[data-flow-id*="~"]') || /~/.test(e.dataset.nid || '')); return n.map(e => e.textContent) }`)
      ok('it is laid out in its own place', seen.length >= 1 && seen[0].includes(words[1]), seen)
      ok('and leaves a mark in the outer note', await drawn(`() => [...document.querySelectorAll('.nmark')].some(e => /~/.test(e.dataset.nid))`))
      await shot('m1')
      // הקלדה בתוך הערה, עם הכפתור
      await ed.evaluate((id, u) => RoshemEditor.place({ id, unit: u }), note.id, note.text.length)
      await ed.evaluate(() => document.getElementById('area_id').focus())
      await page.keyboard.type(' סוף', { delay: 25 })
      await page.keyboard.down('Alt'); await page.keyboard.press('Digit1'); await page.keyboard.up('Alt'); await wait(250)
      const first = await ed.evaluate(() => RoshemEditor.systems()[0].id)
      await page.keyboard.type('פנימית', { delay: 25 }); await wait(700)
      await page.keyboard.down('Alt'); await page.keyboard.press('Digit1'); await page.keyboard.up('Alt'); await wait(250)
      await page.keyboard.type(' אחרי', { delay: 25 }); await wait(900)
      const kids = await pane.evaluate(id => { const out = []; RoshemPane.book.byId.get(id).node.forEach(n => out.push(n.isText ? n.text : '[' + n.attrs.sys + ':' + n.textContent + ']')); return out }, note.id)
      ok('typing a note inside a note, and back', kids.some(k => k.startsWith('[' + first) && k.includes('פנימית')) && kids.at(-1).includes('אחרי') && !kids.at(-1).includes('פנימית'), kids)
      const map = await pane.evaluate(places); ok('every letter has its place', map.chars > 3000 && !map.wrong && !map.short, map)
      await page.keyboard.down('Control'); for (let i = 0; i < 2; i++) await page.keyboard.press('KeyZ'); await page.keyboard.up('Control'); await wait(400)
    })
    await part('mark', async () => {
      const p = await ed.evaluate(() => RoshemEditor.texts().find(b => !b.sys && b.notes.length && b.notes[0][0] > 20)), [unit, id] = p.notes[0]
      const at = () => ed.evaluate((p, id) => { const b = RoshemEditor.texts().find(b => b.id === p), n = b.notes.find(x => x[1] === id); return { unit: n[0], before: b.text.slice(0, n[0]), all: b.text.replace(/\u0002/g, '') } }, p.id, id)
      await ed.evaluate((id, u) => RoshemEditor.place({ id, unit: u }), p.id, unit + 1); await ed.evaluate(() => document.getElementById('area_id').focus())
      const text = await ed.evaluate(id => RoshemEditor.texts().find(x => x.id === id).text, id)
      const a = await at(), key = async k => { await page.keyboard.down('Alt'); await page.keyboard.down('Shift'); await page.keyboard.press(k); await page.keyboard.up('Shift'); await page.keyboard.up('Alt'); await wait(500) }
      await key('ArrowRight'); const b = await at()
      ok('the mark moves one word back', b.unit < a.unit && b.all === a.all && /\S$/.test(b.before) && !/^\S/.test(a.all.slice(b.unit).replace(/^[.,:]/, '')), [a.before.slice(-30), b.before.slice(-30)])
      await key('ArrowLeft'); await key('ArrowLeft'); const c = await at()
      const body = await ed.evaluate(id => RoshemEditor.texts().find(x => x.id === id).text, id)
      ok('and forward, with its note', c.unit > b.unit && c.all === a.all && body === text && !!text, [b.unit, c.unit, body, text])
      await page.keyboard.down('Control'); for (let i = 0; i < 3; i++) await page.keyboard.press('KeyZ'); await page.keyboard.up('Control'); await wait(600)
      ok('undo brings it back', (await at()).unit === a.unit, [a.unit, (await at()).unit])
    })
    await part('numbers', async () => {
      await pane.click('#design'); await wait(500)
      await set('heads', 'מספור', 'siman'); await set('text', 'מספור הפסקאות', 'paren-heb'); await wait(900)
      const n = await drawn(`() => ({ heads: [...document.querySelectorAll('#pages .hnum')].map(e => e.textContent), text: [...document.querySelectorAll('.flow-piece[data-from="0"] p.blk')].slice(0, 3).map(e => e.textContent.slice(0, 12)), at: [...document.querySelectorAll('[class*=num]')].slice(0, 5).map(e => e.className + ':' + e.textContent.slice(0, 12)) })`)
      ok('heading numbers', n.heads.length > 1 && /סימן א/.test(n.heads[0]), n)
      ok('paragraph numbers', /\(א\)/.test(JSON.stringify(n.text) + JSON.stringify(n.at)), n)
      const map = await pane.evaluate(places); ok('letters keep their places beside numbers', !map.wrong && !map.short, map)
      await shot('m2'); await set('heads', 'מספור', ''); await set('text', 'מספור הפסקאות', '')
    })
    await part('cover', async () => {
      await ed.evaluate(() => { const d = Asc.editor.WordControl.m_oLogicDocument, T = RoshemEditor.texts().filter(b => !b.sys); d.StartAction(0); AscCommon.g_oTableId.Get_ById(T[2].id).Set_PageBreakBefore(true); d.Recalculate(); d.FinalizeAction() })
      await set('page', 'דף שער', 'gate'); await wait(1100); await shot('m3')
      const c = await drawn(`r => ({ e: r.engine, why: r.fallback, title: document.querySelector('.titlepage')?.className, first: document.querySelector('#pages .page')?.textContent.length, pages: r.pages.length, s: document.getElementById('state').textContent })`)
      ok('title page', c.e === 'lines' && /tp-gate/.test(c.title) && !/נכשל/.test(c.s), c)
      const id = await ed.evaluate(() => RoshemEditor.texts()[0].id)
      await ed.evaluate(id => RoshemEditor.place({ id, unit: 2 }), id); await wait(400)
      ok('the cursor works in it', await pane.evaluate(() => { const r = document.querySelector('#cursor i').getBoundingClientRect(), p = document.querySelector('.titlepage').getBoundingClientRect(); return r.height > 5 && r.top >= p.top && r.bottom <= p.bottom }))
      await set('page', 'דף שער', ''); await wait(500)
    })
    await part('press', async () => {
      await pane.evaluate(() => { window.print = () => { const s = document.querySelector('#sheets .press-side'); window.how = { n: document.querySelectorAll('#sheets .press-side').length, w: s.style.width, crops: s.querySelectorAll('.crop').length, page: [...document.styleSheets].flatMap(x => { try { return [...x.cssRules].map(r => r.cssText) } catch { return [] } }).filter(t => /@page/.test(t)).at(-1) } } })
      await pane.click('#prints'); await wait(150); await shot('m4')
      await pane.evaluate(() => [...document.querySelectorAll('.menu .item')].find(b => b.textContent.startsWith('לבית דפוס')).click()); await wait(300)
      const h = await pane.evaluate(() => ({ ...window.how, pages: RoshemPane.result.pages.length, paper: RoshemPane.settings.paper(RoshemPane.book.page) }))
      ok('press sheets with crop marks', h.n === h.pages && h.crops === 8 && parseFloat(h.w) === h.paper[0] + 20 && h.page.includes(h.paper[0] + 20 + 'mm'), h)
      await pane.click('#form .done'); await wait(300)
    })
    await part('loose', async () => {
      await pane.evaluate(() => { const S = RoshemPane.settings; S.set('cols', 3); const e = document.getElementById('template'); e.onchange() }); await wait(900)
      await ed.evaluate(() => document.querySelector('#roshem-side-polish').click()); await wait(400)
      await ed.evaluate(() => [...document.querySelectorAll('.roshem-panel .rf-tick')].find(e => /מרווחות/.test(e.textContent)).querySelector('input').click()); await wait(900); await shot('m5')
      const n = await pane.evaluate(() => [document.querySelectorAll('.loose').length, [...document.querySelectorAll('.loose')].every(e => { const r = e.getBoundingClientRect(), p = e.parentElement.getBoundingClientRect(); return r.left >= p.left && r.right <= p.right && r.height > 4 })])
      ok('loose lines are marked in place', n[0] > 0 && n[1], n)
      await ed.evaluate(() => [...document.querySelectorAll('.roshem-panel .rf-tick')].find(e => /מרווחות/.test(e.textContent)).querySelector('input').click()); await wait(300)
      ok('and cleared', !(await pane.evaluate(() => document.querySelectorAll('.loose').length)))
    })
    await part('versions', async () => {
      const save = async () => { await page.evaluate(() => RoshemHost.save()); await wait(400) }
      await save(); await ed.evaluate(() => RoshemEditor.insert('שינוי אחרון ')); await wait(300); await save()
      await ed.evaluate(() => document.querySelector('a[data-tab=roshem]').click()); await wait(300); await shot('m6')
      await ed.evaluate(() => document.querySelector('#roshem-versions button').click()); await wait(500); await shot('m7')
      const list = await page.$$eval('dialog.tool .terms div', d => d.map(e => e.textContent))
      ok('versions: the original and each save', list.length === 3, list)
      await Promise.all([page.waitForNavigation({ timeout: 20000 }), page.evaluate(() => [...document.querySelectorAll('dialog.tool .terms button')].at(-1).click())])
      await page.waitForFunction(() => window.RoshemHost?.mode && document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 }); await wait(500)
      const e2 = page.frames().find(f => /documenteditor/.test(f.url()))
      ok('an old version opens as a new document', !(await e2.evaluate(() => RoshemEditor.texts().some(b => /שינוי אחרון/.test(b.text)))) && /\(\d+\.\d+\.\d{4}/.test(await page.title()), await page.title())
    })
    const errors = [...new Set(t.s.errors)].filter(e => !/404|themes|JSHandle|Permissions policy|service|unload/i.test(e)); ok('no errors', !errors.length, errors)
  } catch (e) { ok('run', false, e.stack) } finally { await t.s.stop() }
  t = await open(file)
  try {
    ok('the inner note comes back from the file', await t.pane.evaluate(() => { let n = 0; RoshemPane.book.doc.descendants(x => { if (x.type.name === 'note' && x.attrs.id.includes('~')) n++ }); return n }) >= 1)
  } catch (e) { ok('reopen', false, e.message) } finally { await t.s.stop() }
})()
