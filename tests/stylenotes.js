// SPDX-License-Identifier: AGPL-3.0-only
// פירוש שכתוב בסגנון משלו הופך להערות (make-foreign.py). node tests/stylenotes.js <styled.docx> <plain.docx> <tangled.docx> <out>
const { start } = require('./drive'), path = require('path'), wait = ms => new Promise(r => setTimeout(r, ms))
const [, , styled, plain, tangled, out] = process.argv
let bad = 0,
  saved = null
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 1500)); if (!v) bad++ }
async function open(file, look) {
  const s = await start(file), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 })
    const toast = await page.waitForFunction(() => /הסגנון/.test(document.getElementById('toast').textContent) && document.getElementById('toast').textContent, { timeout: 4000 }).then(h => h.jsonValue(), () => '')
    const ed = page.frames().find(f => /documenteditor/.test(f.url()))
    const menu = async () => { await ed.evaluate(() => { document.querySelector('a[data-tab=roshem]').click(); document.querySelector('#roshem-more button').click() }); await wait(300); await ed.evaluate(() => [...document.querySelectorAll('.dropdown-menu a')].find(a => a.textContent.trim().startsWith('סגנון שהופך')).click()); await wait(300) }
    // הטקסט, ובמקום כל ציון המערכת וההערה שלו
    const seen = () => ed.evaluate(() => {
      const all = RoshemEditor.texts(true), names = Object.fromEntries(RoshemEditor.systems().map(s => [s.id, s.name.replace(/^רושם – /, '')])), notes = new Map(all.filter(t => t.sys).map(t => [t.id, t]))
      return all.filter(t => !t.sys).map(t => { let s = '', at = 0; for (const [u, id] of t.notes) { const n = notes.get(id); s += t.text.slice(at, u) + `{${names[n.sys]}: ${n.text}}`; at = u + 1 } return s + t.text.slice(at) })
    })
    const choose = (name, value) => page.evaluate((name, value) => { const s = [...document.querySelectorAll('.styled-list select')].find(s => s.getAttribute('aria-label') === 'לאן עובר ' + name); s.value = value; s.dispatchEvent(new Event('change')) }, name, value)
    const join = v => page.evaluate(v => { const s = document.querySelector('dialog.styled > label select'); s.value = v; s.dispatchEvent(new Event('change')) }, v)
    const go = async () => { await page.click('dialog.styled button[value=ok]'); await wait(1300) }
    const undo = async () => { await ed.evaluate(() => Asc.editor.Undo()); await wait(1000) }
    await look({ page, ed, toast, menu, seen, choose, join, go, undo })
    const errors = s.errors.filter(e => /^page/.test(e)); ok('no errors', !errors.length, errors)
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
}
;(async () => {
  await open(styled, async w => {
    ok('opening the document tells about the style', /רש"י/.test(w.toast), w.toast)
    const before = await w.seen(), styles = () => w.ed.evaluate(() => RoshemEditor.systems().length), had = await styles()
    await w.menu()
    const rows = await w.page.evaluate(() => [...document.querySelectorAll('.styled-list .split-row')].map(r => [r.querySelector('b').firstChild.textContent, r.querySelector('small').textContent, r.querySelector('select').value]))
    ok('every style is listed, and the commentary is chosen', rows.find(r => r[0] === 'רש"י')?.[2] === 'new' && rows.some(r => r[0] === 'ביאור מילים' && r[1] === '2 קטעים בשורה') && !rows.some(r => /heading|כותרת/.test(r[0])) && rows.filter(r => r[2] === '' ).length >= 1, rows)
    await w.choose('דברי תוספות', 'new'); await w.choose('ביאור מילים', 'new')
    const said = await w.page.evaluate(() => document.querySelector('dialog.styled [role=status]').textContent)
    ok('it tells where the marks will stand', /10 הערות/.test(said) && /3 במקום הסימן/.test(said) && /4 אחרי הדיבור/.test(said) && /1 בסוף הפסקה/.test(said) && /2 במקום המילים/.test(said) && /2 קטעים יישארו/.test(said), said)
    await w.page.screenshot({ path: path.join(out, 'styled.png') })
    await w.go()
    const now = await w.seen(), line = t => now.find(x => x.startsWith(t)) || ''
    ok('by the opening words, in the order of the text', line('אָמַר') === 'אָמַר רַבִּי יוחנן שלושה{דברי תוספות: יוחנן שלושה. הקשו בתוספות} דברים{רש"י: ד"ה שלשה דברים – בכתיב חסר} נאמרו כאן{רש"י: נאמרו כאן במקום הזה ממש}, ועוד אמר רבי{רש"י: אמר רבי השני ולא הראשון} אלעזר שהכול לפי העניין.{רש"י: המשך של הפירוש הקודם בלי דיבור}', now)
    ok('in place of the signs, two on the same one', line('הטקסט השני') === 'הטקסט השני{רש"י: פירוש על הסימן הראשון}{דברי תוספות: תוספות על הסימן הראשון} ממשיך לכאן{רש"י: פירוש על הסימן השני} ונגמר.', now)
    ok('words inside the line, without their brackets', line('הטקסט השלישי') === 'הטקסט השלישי{ביאור מילים: פירוש קצר} ובהמשך{ביאור מילים: פירוש בסוגריים}.', now)
    ok('what cannot move stays', now[0] === 'פירוש בלי טקסט לפניו' && now.some(t => /^פירוש שיש בו הערה\{/.test(t)), now)
    ok('nothing else is left behind', now.length === 7, now)
    ok('the text keeps its style', await w.ed.evaluate(() => { const n = RoshemEditor.styles().para.find(s => s.name === 'רש"י').id; return RoshemEditor.texts().filter(t => !t.sys && t.style === n).length === 2 }))
    ok('the system looks like the style', await w.ed.evaluate(() => { const s = RoshemEditor.systems().find(s => s.name === 'רושם – רש"י'); return s.color === '#8a2454' && s.size === 10 }), await w.ed.evaluate(() => RoshemEditor.systems()))
    ok('the bold opening stays bold', await w.ed.evaluate(() => { const n = RoshemEditor.texts(true).find(t => t.sys && t.text.startsWith('נאמרו כאן')); return n.looks.some(([at, l]) => l.b && n.text.slice(at).startsWith('נאמרו')) && !n.looks.at(-1)[1].b }))
    await w.undo()
    ok('one undo brings everything back, also the systems', JSON.stringify(await w.seen()) === JSON.stringify(before) && (await styles()) === had, await w.seen())
    // פסקאות רצופות
    await w.menu(); await w.join('own'); await w.go()
    ok('a paragraph without an opening goes on with the one before', (await w.seen()).some(t => t.includes('{רש"י: אמר רבי השני ולא הראשון\rהמשך של הפירוש הקודם בלי דיבור}')), await w.seen())
    await w.undo(); await w.menu(); await w.join('run'); await w.go()
    ok('a whole run is one note', (await w.seen()).some(t => t.startsWith('אָמַר רַבִּי יוחנן שלושה דברים{') && t.includes('בכתיב חסר\rנאמרו כאן במקום הזה ממש\rאמר רבי השני ולא הראשון\rהמשך של')), await w.seen())
    await w.undo()
    ok('and back again', JSON.stringify(await w.seen()) === JSON.stringify(before))
    await w.menu(); await w.choose('דברי תוספות', 'new'); await w.join('own'); await w.go()
    saved = await w.seen()
    await w.page.evaluate(() => RoshemHost.save()); await wait(2500)
    await w.ed.evaluate(() => Asc.editor.asc_SetLocalTrackRevisions(true)); await w.menu()
    ok('not while changes are tracked', !(await w.page.$('dialog.styled')) && /מעקב השינויים/.test(await w.page.evaluate(() => document.getElementById('toast').textContent)))
  })
  await open(styled, async w => {
    ok('the file keeps the notes, also of two paragraphs', JSON.stringify(await w.seen()) === JSON.stringify(saved) && saved.some(t => /הראשון\rהמשך/.test(t)), await w.seen())
    ok('and a book that was arranged here is not asked again', !w.toast, w.toast)
  })
  await open(plain, async w => {
    ok('a plain document is not bothered', !w.toast, w.toast)
    await w.menu()
    ok('and says there is nothing to do', !(await w.page.$('dialog.styled')) && /באותו סגנון/.test(await w.page.evaluate(() => document.getElementById('toast').textContent)))
  })
  await open(tangled, async w => {
    const pages = () => w.ed.evaluate(() => Asc.editor.WordControl.m_oLogicDocument.Content.map(p => p.Get_SectionPr?.()?.GetColumnCount?.()).filter(Boolean))
    const before = await w.seen(), had = await pages()
    ok('four sections at first', JSON.stringify(had) === '[1,2,3,4]', had)
    await w.menu(); await w.choose('ביאור מילים', 'new'); await w.choose('דברי תוספות', 'new'); await w.go()
    const now = await w.seen(), line = t => now.find(x => x.startsWith(t)) || ''
    ok('a sign inside words that leave the text does not take them along', line('תחילה') === 'תחילה{ביאור מילים: מילה (א) קצרה} המשך{רש"י: (א) פירוש אחד}{רש"י: פירוש שני} הטקסט.', now)
    ok('a paragraph without a sign stands before the next sign', line('אלף') === 'אלף{רש"י: ראשון} בית{רש"י: המשך בלי סימן}{רש"י: שני} גימל.', now)
    ok('a word that looks like a number is a word', line('תנא') === 'תנא{רש"י: תנא. כך שנינו} דבי רבי ישמעאל אמר דבר.', now)
    ok('a superscript number, and the space after it stays', line('מספר') === 'מספר ראשון{דברי תוספות: עילי ראשון} ומספר שני{דברי תוספות: עילי שני}{דברי תוספות: המשך של העילי} ', line('מספר'))
    const at = now.findIndex(t => t.startsWith('לפני המעבר'))
    ok('page breaks stay between the same texts', JSON.stringify(now.slice(at, at + 5)) === JSON.stringify(['לפני המעבר.{רש"י: פירוש קצר}', '\f', 'עוד טקסט.{רש"י: ועוד פירוש}{רש"י: פירוש אחרון}', '\f', 'מקטע אחד.{רש"י: פירוש במקטע שלו}{רש"י: פירוש במקטע הבא}']), now.slice(at))
    ok('each text keeps the columns of its section', JSON.stringify(await pages()) === '[1,3,4]', await pages())
    ok('also after a table', now.join('|').includes('תא בטבלה||סוף החיבור.'), now.slice(-4))
    ok('commentary at the end does not add a page', now.at(-1) === '' && /^סוף החיבור\.\{.*ראשון\}\{.*שני\}$/.test(now.at(-2)) && (await w.ed.evaluate(() => Asc.editor.WordControl.m_oLogicDocument.SectPr.Type)) === (await w.ed.evaluate(() => Asc.c_oAscSectionBreakType.Continuous)), now.slice(-3))
    await w.undo()
    ok('one undo brings all of it back', JSON.stringify(await w.seen()) === JSON.stringify(before) && JSON.stringify(await pages()) === JSON.stringify(had), await w.seen())
  })
  process.exitCode = bad ? 1 : 0
})()
