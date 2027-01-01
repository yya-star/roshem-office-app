// SPDX-License-Identifier: AGPL-3.0-only
// מה שהוקלד בעברית נשמר עם הסימון של Word לכתיבה מימין לשמאל. node tests/direction.js <unmarked.docx>
const { start } = require('./drive'), zlib = require('zlib'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 900)); if (!v) bad++ }

/** חלק אחד מתוך קובץ Word */
function part(zip, name) {
  for (let at = zip.readUInt32LE(zip.length - 22 + 16); zip.readUInt32LE(at) === 0x02014b50; ) {
    const n = zip.readUInt16LE(at + 28), own = zip.readUInt32LE(at + 42)
    if (zip.toString('utf8', at + 46, at + 46 + n) === name) {
      const from = own + 30 + zip.readUInt16LE(own + 26) + zip.readUInt16LE(own + 28), data = zip.subarray(from, from + zip.readUInt32LE(at + 20))
      return (zip.readUInt16LE(at + 10) ? zlib.inflateRawSync(data) : data).toString('utf8')
    }
    at += 46 + n + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  return ''
}
const runsOf = xml => [...xml.matchAll(/<w:r[ >].*?<\/w:r>/gs)].map(([r]) => ({
  text: /<w:footnote(Reference|Ref)\b/.test(r) ? '#' : [...r.matchAll(/<w:t[ >][^<]*/g)].map(m => m[0].replace(/^.*>/, '')).join(''),
  rtl: /<w:rtl\/>/.test(r)
})).filter(r => r.text)
const ready = async page => {
  await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
  await wait(1500)
  return page.frames().find(f => /documenteditor/.test(f.url()))
}
/** הקובץ כמו שהוא נשמר */
const saved = async ed => {
  const sent = await ed.evaluate(async () => {
    const id = Asc.editor.documentUrl.split('/')[3], r = await fetch(`/api/doc/${id}/docx`, { method: 'POST', body: Asc.editor.roshem_getFile() })
    return r.ok ? [...new Uint8Array(await r.arrayBuffer())] : await r.text()
  })
  const zip = Buffer.from(sent)
  return { paras: part(zip, 'word/document.xml').match(/<w:p[ >].*?<\/w:p>/gs).map(runsOf), notes: runsOf(part(zip, 'word/footnotes.xml')) }
}

async function typed() {
  const s = await start(null), { page } = s
  try {
    await page.waitForSelector('#new', { visible: true, timeout: 8000 })
    await page.click('#new')
    const ed = await ready(page)
    await (await page.$('#writing iframe')).focus()
    const type = async text => { for (const c of text) await page.keyboard.sendCharacter(c); await wait(200) }
    const note = async text => {
      await ed.evaluate(() => Asc.editor.asc_AddFootnote()); await wait(300)
      await type(text)
      await ed.evaluate(() => { const d = Asc.editor.WordControl.m_oLogicDocument; d.SetDocPosType(0); d.MoveCursorToEndPos(false) }); await wait(200)
    }
    const look = () => ed.evaluate(() => JSON.stringify(Asc.editor.WordControl.m_oLogicDocument.GetAllParagraphs({ All: true }).map(p => { const out = []; p.CheckRunContent(r => { out.push([r.Pr.RTL, r.Pr.CS]); return false }); return out })))
    await type('אבן'); await note('גבוה')
    await type(' נמוך'); await note('רחב')
    await page.keyboard.press('Enter')
    await type('red stone'); await note('blue')
    await type(' green')
    await page.keyboard.press('Enter')
    await type('ענן 12, גשם (34).')
    const before = await look(), steps = await ed.evaluate(() => AscCommon.History.Points.length)
    const { paras, notes } = await saved(ed)
    ok('words on both sides of a note are marked, and so are the notes', paras[0].map(r => r.text).join('') === 'אבן# נמוך#' && paras[0].every(r => r.rtl), paras[0])
    ok('English is left as it is', paras[1].map(r => r.text).join('') === 'Red stone# green' && !paras[1].some(r => r.rtl), paras[1])
    ok('numbers and punctuation inside Hebrew', paras[2].map(r => r.text).join('') === 'ענן 12, גשם (34).' && paras[2].every(r => r.rtl), paras[2])
    const at = word => notes.findIndex(r => r.text.includes(word))
    ok('the number of a Hebrew note, and its text', at('גבוה') > 0 && notes.slice(0, at('רחב') + 1).every(r => r.rtl), notes)
    ok('an English note', at('blue') > 0 && !notes[at('blue')].rtl, notes)
    ok('the open document is not changed', (await look()) === before && (await ed.evaluate(() => AscCommon.History.Points.length)) === steps)
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
}

// מסמך שנשמר בלי הסימון מקבל אותו בשמירה הבאה, גם בלי שינוי
async function old(file) {
  const s = await start(file)
  try {
    const { paras, notes } = await saved(await ready(s.page))
    ok('an older file is put right when it is saved again', paras[0].map(r => r.text).join('') === 'אבן# נמוך#' && paras[0].every(r => r.rtl) && notes.length > 3 && notes.every(r => r.rtl), { paras, notes })
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
}

;(async () => {
  await typed()
  await old(process.argv[2])
  process.exitCode = bad ? 1 : 0
})()
