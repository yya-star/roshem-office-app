// SPDX-License-Identifier: AGPL-3.0-only
// החלפה על קטע שיש בו ציון הערה או תמונה: הם נשארים. node tests/replace.js <docx עם הערות> <docx עם תמונות>
const { start } = require('./drive'), wait = ms => new Promise(r => setTimeout(r, ms))
const [, , noted, pictured] = process.argv
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more)?.slice(0, 700)); if (!v) bad++ }
const NOTE = '\u0002', PICTURE = '\ufffc'

async function on(file, run) {
  const s = await start(file, { plain: true })
  try {
    await s.page.waitForFunction(() => window.RoshemHost?.join && document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    await wait(1000)
    await run(s.page, s.page.frames().find(f => /documenteditor/.test(f.url())))
  } catch (e) { ok('run', false, [e.stack, s.errors.slice(0, 4)]) } finally { await s.stop() }
}
const all = ed => ed.evaluate(() => RoshemEditor.texts(true).map(b => ({ id: b.id, sys: b.sys, text: b.text, notes: b.notes, looks: b.looks.map(([at, l]) => [at, l.b]) })))
const plain = list => JSON.stringify(list.map(b => [b.sys, b.text, b.notes]))
const objects = list => list.flatMap(b => b.text.match(/[\u0002\ufffc]/g) || []).sort().join('') + list.filter(b => b.sys).length

/** החלפת הכול מתוך החלונית, כמו משתמש */
async function replaceAll(ed, q, r, { regex = false, bold = false, from = '' } = {}) {
  await ed.evaluate((q, r, regex, bold, from) => {
    const box = document.querySelector('.rf'), by = (sel, text) => [...box.querySelectorAll(sel)].find(e => e.textContent === text)
    const [a, b] = box.querySelectorAll('.rf-input'), tick = by('.rf-tick', 'ביטוי רגולרי').querySelector('input')
    if (tick.checked !== regex) tick.click()
    if (box.querySelector('.rf-format').hidden) by('.rf-btn', 'עיצוב').click()
    by('.rf-btn', 'בלי עיצוב').click()
    const pick = (name, v) => { const s = [...box.querySelectorAll('.rf-format select')].find(s => s.title === name); s.value = v; s.dispatchEvent(new Event('change')) }
    if (from) pick('סגנון הפסקה', from)
    if (bold) pick('הדגשה', 'true')
    a.value = q; b.value = r
    a.dispatchEvent(new Event('input'))
  }, q, r, regex, bold, from)
  await wait(400)
  const count = await ed.evaluate(() => document.querySelector('.rf-count').textContent)
  await ed.evaluate(() => [...document.querySelectorAll('.rf-btn')].find(b => b.textContent === 'החלפת הכול').click())
  await wait(700)
  return count
}
/** המילים משני צידי הסימן, בתוך פסקה של הגוף */
const around = (list, mark) => {
  for (const b of list) {
    const m = !b.sys && b.text.match(new RegExp(`([א-ת]{2,})( ?)${mark}( ?)([א-ת]{2,})`))
    if (m) return { b, a: m[1], z: m[4], gap: [m[2], m[3]], at: m.index }
  }
}

async function cases(page, ed, mark, code, name) {
  const undo = async () => { await ed.evaluate(() => Asc.editor.Undo()); await wait(300) }
  const was = await all(ed), w = around(was, mark)
  if (!w) return ok(name + ': the document has one between two words', false, was.map(b => b.text))
  const q = w.a + w.gap[0] + code + w.gap[1] + w.z, found = w.a + w.gap[0] + mark + w.gap[1] + w.z
  const now = async () => { const l = await all(ed); return { l, text: l.find(b => b.id === w.b.id)?.text || '' } }
  const same = async what => { await undo(); const { l } = await now(); ok(`${name}: ${what}: one undo returns everything`, plain(l) === plain(was), l.find(b => b.id === w.b.id)) }
  const before = w.b.text.slice(0, w.at), after = w.b.text.slice(w.at + found.length)

  let n = await replaceAll(ed, q, 'חדש'), t = await now()
  ok(name + ': plain text', /מתוך/.test(n) && t.text === before + 'חדש' + mark + after && objects(t.l) === objects(was), [n, t.text.slice(0, 200)])
  await same('plain text')

  await replaceAll(ed, q, '')
  t = await now()
  ok(name + ': nothing instead of the text', t.text === before + mark + after && objects(t.l) === objects(was), t.text.slice(0, 200))
  await same('nothing')

  await replaceAll(ed, q, '[^&]')
  t = await now()
  ok(name + ': ^&', t.text === before + '[' + found + ']' + after && objects(t.l) === objects(was), t.text.slice(0, 200))
  await same('^&')

  await replaceAll(ed, q, '^&-^&')
  t = await now()
  ok(name + ': ^& twice has one', t.text === before + found + '-' + found.replace(mark, '') + after && objects(t.l) === objects(was), t.text.slice(0, 200))
  await same('^& twice')

  await replaceAll(ed, `${w.a}|${w.z}`, '<$0>', { regex: true })
  t = await now()
  ok(name + ': an expression', t.text.includes('<' + w.a + '>') && objects(t.l) === objects(was), t.text.slice(0, 200))
  await same('an expression')

  await replaceAll(ed, q, '', { bold: true })
  t = await now()
  ok(name + ': formatting only', t.text === w.b.text && objects(t.l) === objects(was) && t.l.find(b => b.id === w.b.id).looks.some(([, b]) => b), t.text.slice(0, 200))
  await undo()

  await replaceAll(ed, q, 'חדש', { bold: true })
  t = await now()
  const bold = t.l.find(b => b.id === w.b.id)?.looks || [], at = before.length
  ok(name + ': text and formatting', t.text === before + 'חדש' + mark + after && bold.some(([from, b]) => from === at && b) && !bold.some(([from, b]) => from > at + 4 && b && !w.b.looks.some(([, x]) => x)), [t.text.slice(0, 200), bold])
  await same('text and formatting')

  // בעקיבת שינויים הטקסט הישן מסומן כמחוק, והסימן לא
  await ed.evaluate(() => Asc.editor.asc_SetLocalTrackRevisions(true))
  await replaceAll(ed, q, 'חדש')
  t = await now()
  ok(name + ': with tracked changes', t.text === before + 'חדש' + mark + after && objects(t.l) === objects(was), t.text.slice(0, 200))
  await undo()
  await ed.evaluate(() => Asc.editor.asc_SetLocalTrackRevisions(false))

  // מי שמחפש את הסימן עצמו מבקש להחליף אותו
  await replaceAll(ed, code, '')
  t = await now()
  ok(name + ': the sign itself can still be removed', !t.l.some(b => !b.sys && b.text.includes(mark)) && t.l.filter(b => !b.sys).length === was.filter(b => !b.sys).length, t.text.slice(0, 200))
  await same('the sign itself')
}

;(async () => {
  const open = async page => { await page.keyboard.down('Control'); await page.keyboard.press('KeyH'); await page.keyboard.up('Control'); await wait(400) }
  await on(noted, async (page, ed) => {
    await open(page)
    await cases(page, ed, NOTE, '^f', 'note')
    // ביטוי בלי טקסט לחיפוש, לפי סגנון: כל הפסקה, עם הציונים שבה
    const was = await all(ed), b = was.find(x => !x.sys && x.notes.length), style = await ed.evaluate(id => RoshemEditor.texts().find(x => x.id === id).style, b.id)
    await replaceAll(ed, '', 'חדש', { from: style })
    let l = await all(ed)
    ok('by style alone: the notes stay', objects(l) === objects(was) && l.find(x => x.id === b.id)?.text === 'חדש' + NOTE.repeat(b.notes.length), l.find(x => x.id === b.id))
    await ed.evaluate(() => Asc.editor.Undo()); await wait(300)
    // על פני מעבר פסקה
    const i = was.findIndex((x, i) => !x.sys && x.notes.length && was.slice(i + 1).find(y => !y.sys)?.text.length > 3), p = was[i], next = was.slice(i + 1).find(y => !y.sys)
    if (!p) return ok('two paragraphs', false, was.map(x => x.text.slice(-10)))
    const from = p.notes.at(-1)[0] - 1
    await ed.evaluate((id, last, from) => RoshemEditor.change([{ id, last, from, to: 1, text: 'חדש' }]), p.id, next.id, from)
    l = await all(ed)
    ok('across two paragraphs: the note stays', objects(l) === objects(was) && l.find(x => x.id === p.id)?.text === p.text.slice(0, from) + 'חדש' + NOTE + next.text.slice(1), l.find(x => x.id === p.id))
    await ed.evaluate(() => Asc.editor.Undo()); await wait(300)
    ok('across two paragraphs: one undo', plain(await all(ed)) === plain(was))
  })
  await on(pictured, async (page, ed) => {
    await open(page)
    await cases(page, ed, PICTURE, '^g', 'picture')
  })
  process.exit(bad ? 1 : 0)
})()
