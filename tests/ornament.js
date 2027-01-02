// SPDX-License-Identifier: AGPL-3.0-only
// node tests/ornament.js <docx> <תיקייה>: עיטור מהספרייה נכנס כתמונה, ונראה בעורך, בעימוד ובקובץ
const { start } = require('./drive'), path = require('path'), fs = require('fs'), zlib = require('zlib'), wait = ms => new Promise(r => setTimeout(r, ms))
const [, , file, out] = process.argv
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more)?.slice(0, 900)); if (!v) bad++ }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

function parts(zip) {
  const all = {}
  for (let at = zip.readUInt32LE(zip.length - 22 + 16); zip.readUInt32LE(at) === 0x02014b50; ) {
    const n = zip.readUInt16LE(at + 28), own = zip.readUInt32LE(at + 42), from = own + 30 + zip.readUInt16LE(own + 26) + zip.readUInt16LE(own + 28), data = zip.subarray(from, from + zip.readUInt32LE(at + 20))
    all[zip.toString('utf8', at + 46, at + 46 + n)] = zip.readUInt16LE(at + 10) ? zlib.inflateRawSync(data) : data
    at += 46 + n + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  return all
}

;(async () => {
  const data = path.join(out, 'data')
  fs.mkdirSync(data, { recursive: true })
  let s
  const open = async () => {
    s = await start(file, { data })
    const { page } = s
    await page.waitForFunction(() => window.RoshemHost?.ornament && document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 25000 }); await wait(1000)
    return { page, pane, ed: page.frames().find(f => /documenteditor/.test(f.url())) }
  }
  try {
    let { page, pane, ed } = await open()
    const all = () => ed.evaluate(() => RoshemEditor.texts().map(b => [b.sys ? 'n' : 'b', b.text])), was = await all()
    const pictures = () => ed.evaluate(() => Asc.editor.WordControl.m_oLogicDocument.GetAllDrawingObjects().map(d => ({ w: Math.round(d.Extent.W * 10) / 10, h: Math.round(d.Extent.H * 10) / 10, inline: d.Is_Inline(), center: d.GetParagraph().Get_CompiledPr2(false).ParaPr.Jc === AscCommon.align_Center, inNote: !!d.GetParagraph().Parent.IsFootnote?.() })))
    const shown = () => pane.evaluate(() => { const r = RoshemPane.result; r.pages.forEach((_, i) => r.draw(i)); return [...document.querySelectorAll('#pages img')].map(i => { const p = i.closest('.page'), b = i.getBoundingClientRect(), o = p.getBoundingClientRect(); return { ready: i.naturalWidth > 300, middle: Math.abs(b.left + b.width / 2 - o.left - o.width / 2) / o.width } }) })
    const click = async text => { await page.evaluate(t => [...document.querySelectorAll('dialog.ornaments button')].find(b => b.textContent === t).click(), text); await wait(300) }
    const put = async () => { await click('הוספה'); await wait(2200) }

    // הסמן באמצע פסקה: העיטור בשורה משלו אחריה, והטקסט לא נחתך
    const second = await ed.evaluate(() => { const b = RoshemEditor.texts().filter(x => !x.sys)[1]; RoshemEditor.place({ id: b.id, unit: 5 }); return b.text })
    await page.evaluate(() => RoshemHost.ornament()); await wait(1200)
    const offered = await page.evaluate(() => { const n = {}, s = document.querySelector('dialog.ornaments select'); for (const o of s.options) { s.value = o.value; s.dispatchEvent(new Event('change')); n[o.textContent] = document.querySelectorAll('dialog.ornaments .ornament').length } s.selectedIndex = 0; s.dispatchEvent(new Event('change')); return n })
    ok('the library is here, by kind', Object.keys(offered).length === 5 && Object.entries(offered).every(([name, n]) => name === 'העיטורים שלי' ? !n : n > 5), offered)
    ok('every one has a name and a drawing', await page.evaluate(async () => { const all = [...document.querySelectorAll('dialog.ornaments .ornament')]; await Promise.all(all.map(b => b.querySelector('img').decode())); return all.every(b => b.title && b.querySelector('img').naturalWidth > 0) }))
    await page.screenshot({ path: path.join(out, 'ornaments.png') })
    const ratio = await page.evaluate(() => { const b = document.querySelectorAll('dialog.ornaments .ornament')[1], [, w, h] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(decodeURIComponent(b.querySelector('img').src)); return h / w })
    await page.evaluate(() => { document.querySelectorAll('dialog.ornaments .ornament')[1].click(); const w = document.querySelector('dialog.ornaments input[type=number]'); w.value = 80; w.dispatchEvent(new Event('input')) })
    await put()
    let now = await pictures()
    ok('a picture in the document, centered, in the width that was asked', now.length === 1 && now[0].inline && now[0].center && Math.abs(now[0].w - 80) < 0.3 && Math.abs(now[0].h - 80 * ratio) < 0.2, [now, ratio])
    const text = (await all()).filter(x => x[0] === 'b'), body = was.filter(x => x[0] === 'b')
    ok('in a line of its own, and no text was cut', text.length === body.length + 1 && text[text.findIndex(x => x[1] === second) + 1]?.[1] === '\ufffc' && same((await all()).filter(x => x[1] !== '\ufffc'), was), text.slice(0, 5))
    const page1 = await shown()
    ok('it is on the laid out page, sharp and in the middle', page1.length === 1 && page1[0].ready && page1[0].middle < 0.03, page1)
    await page.screenshot({ path: path.join(out, 'ornament-page.png') })
    await ed.evaluate(() => Asc.editor.Undo()); await wait(900)
    ok('one undo takes it back', same(await all(), was) && !(await pictures()).length)
    await ed.evaluate(() => Asc.editor.Redo()); await wait(900)

    // בתוך הערה: במקום הסמן
    await ed.evaluate(() => { const n = RoshemEditor.texts().find(x => x.sys); RoshemEditor.place({ id: n.id, unit: n.text.length }) }); await wait(300)
    await page.evaluate(() => RoshemHost.ornament()); await wait(600); await put()
    now = await pictures()
    ok('in a note it stands where the cursor is', now.length === 2 && now.some(x => x.inNote) && (await all()).find(x => x[0] === 'n')[1].endsWith('\ufffc'), now)

    await page.evaluate(() => RoshemHost.save()); await wait(2000); await s.stop()
    const zip = parts(fs.readFileSync(file)), media = Object.keys(zip).filter(n => /^word\/media\/.*\.png$/.test(n)), sizes = [...zip['word/document.xml'].toString().matchAll(/<wp:inline.*?<wp:extent cx="(\d+)"/gs)].map(m => m[1] / 36000)
    ok('in the Word file it is an ordinary picture', media.length >= 1 && zip[media[0]].toString('latin1', 1, 4) === 'PNG' && sizes.length === 1 && Math.abs(sizes[0] - 80) < 0.3, [media, sizes])
    ok('sharp enough for print', zip[media[0]].readUInt32BE(16) >= 80 / 25.4 * 590, zip[media[0]].readUInt32BE(16))
    ;({ page, pane, ed } = await open())
    now = await pictures()
    ok('and it comes back from the file', now.length === 2 && (await shown()).every(x => x.ready), now)
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
