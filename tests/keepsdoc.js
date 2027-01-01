// SPDX-License-Identifier: AGPL-3.0-only
// מה ששמירה משאירה כמו שהיה: בלי בחירה של עימוד לא נרשמת רשומה, ושמות הסגנונות של ההערות לא משתנים.
// על המסמכים המשותפים לשלוש התוכנות (shared/notes-*.docx). node tests/keepsdoc.js <תיקייה>
const { start } = require('./drive'), path = require('path'), fs = require('fs'), zlib = require('zlib'), wait = ms => new Promise(r => setTimeout(r, ms))
const out = process.argv[2], shared = path.join(__dirname, 'shared'), { docs } = JSON.parse(fs.readFileSync(path.join(shared, 'note-docs.json'), 'utf8'))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 900)); if (!v) bad++ }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

function parts(zip) {
  const all = {}
  for (let at = zip.readUInt32LE(zip.length - 22 + 16); zip.readUInt32LE(at) === 0x02014b50; ) {
    const n = zip.readUInt16LE(at + 28), own = zip.readUInt32LE(at + 42), from = own + 30 + zip.readUInt16LE(own + 26) + zip.readUInt16LE(own + 28), data = zip.subarray(from, from + zip.readUInt32LE(at + 20))
    all[zip.toString('utf8', at + 46, at + 46 + n)] = (zip.readUInt16LE(at + 10) ? zlib.inflateRawSync(data) : data).toString('utf8')
    at += 46 + n + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  return all
}
const plain = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
/** הקובץ שבדיסק: הסגנונות של כל הערה לפי הסדר בטקסט, כל שמות הסגנונות, והרשומה */
function read(file) {
  const all = parts(fs.readFileSync(file)), names = {}
  for (const [, id, body] of all['word/styles.xml'].matchAll(/<w:style [^>]*w:styleId="([^"]*)"[^>]*>(.*?)<\/w:style>/gs)) names[id] = plain(/<w:name w:val="([^"]*)"/.exec(body)?.[1] || '')
  const notes = [...all['word/document.xml'].matchAll(/<w:r>(?:(?!<\/w:r>).)*?<w:(footnote|endnote)Reference [^>]*w:id="(\d+)"/gs)].map(([run, kind, id]) => {
    const note = new RegExp(`<w:${kind} [^>]*w:id="${id}"[^>]*>(.*?)</w:${kind}>`, 's').exec(all[`word/${kind}s.xml`])[1]
    return [kind, names[/<w:pStyle w:val="([^"]*)"/.exec(note)?.[1]] || '', names[/<w:rStyle w:val="([^"]*)"/.exec(run)?.[1]] || '']
  })
  const records = Object.keys(all).filter(n => /^customXml\/item\d+\.xml$/.test(n) && all[n].includes('urn:roshem:layout')).map(n => plain(/<layout[^>]*>(.*)<\/layout>/s.exec(all[n])?.[1] || ''))
  return { notes, names: Object.values(names).filter(n => /^(רושם|כתביא)/.test(n)).sort(), records }
}
const wanted = d => d.notes.map(n => [n.kind, n.style, n.refStyle])
/** הגרסה של המנוע נרשמת בשמירה במסמך שיש בו רשומה, ואין בו שינוי אחר */
const kept = (records, was) => (was === null ? !records.length : records.length === 1 && same((({ engine, ...r }) => r)(JSON.parse(records[0])), JSON.parse(was)))

let s
async function open(file, data) {
  s = await start(file, { data })
  const { page } = s
  await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 })
  const pane = await page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url())), ed = page.frames().find(f => /documenteditor/.test(f.url()))
  await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 25000, polling: 100 }); await wait(800)
  return {
    page, pane, ed,
    record: () => ed.evaluate(() => RoshemEditor.settings()),
    systems: () => ed.evaluate(() => RoshemEditor.systems().map(x => [x.main ? '' : x.name, x.count])),
    gap: () => pane.evaluate(() => RoshemPane.settings.values.gap),
    async save() {
      const at = fs.statSync(file).mtimeMs
      await page.evaluate(() => RoshemHost.save())
      for (let i = 0; i < 100 && fs.statSync(file).mtimeMs === at; i++) await wait(50)
      await wait(200)
      return read(file)
    }
  }
}
;(async () => {
  fs.mkdirSync(out, { recursive: true })
  const copy = (name, to = name) => (fs.copyFileSync(path.join(shared, name), path.join(out, to)), path.join(out, to))
  try {
    for (const [name, d] of Object.entries(docs)) {
      const file = copy(name), was = read(file)
      ok(name + ': the test reads the file', same(was.notes, wanted(d)) && same(was.records, d.layoutRecord === null ? [] : [d.layoutRecord]), was)
      const w = await open(file)
      ok(name + ': opening writes no record', (await w.record()) === (d.layoutRecord || ''), await w.record())
      let now = await w.save()
      ok(name + ': saved as it is, the styles keep their names', same(now.notes, wanted(d)) && same(now.names, was.names), [now.notes, now.names])
      ok(name + ': and no record that was not chosen', kept(now.records, d.layoutRecord), now.records)
      await w.ed.evaluate(() => { const api = Asc.editor; api.WordControl.m_oLogicDocument.MoveCursorToStartPos(false); api.asc_enterText([...'מילה '].map(c => c.codePointAt(0))) }); await wait(700)
      now = await w.save()
      ok(name + ': the same after writing', same(now.notes, wanted(d)) && same(now.names, was.names) && kept(now.records, d.layoutRecord), now)
      await s.stop()
    }

    const file = copy('notes-own.docx', 'own.docx'), data = path.join(out, 'data')
    fs.mkdirSync(data, { recursive: true })
    let w = await open(file, data)
    // בתוכנה יש שם אחד למערכת, ולכן מה שנשמר לפיו ממשיך לעבוד
    const shown = await w.systems()
    ok('one name on the screen', same(shown, [['', 1], ['רושם – ענפים', 2], ['רושם – עלים', 2]]), shown)
    const gap = await w.gap()
    await w.pane.evaluate(() => RoshemPane.settings.set('gap', 7)); await wait(600)
    ok('a choice writes the record', JSON.parse((await w.record()) || '{}').gap === 7, await w.record())
    await w.ed.evaluate(() => Asc.editor.Undo()); await wait(700)
    ok('undo takes the record away, and the page goes back', (await w.record()) === '' && (await w.gap()) === gap, [await w.record(), await w.gap()])
    ok('and a save does not bring it back', !(await w.save()).records.length)
    await w.ed.evaluate(() => Asc.editor.Redo()); await wait(700)
    ok('redo brings it', JSON.parse((await w.record()) || '{}').gap === 7 && (await w.gap()) === 7, await w.record())
    ok('and it is in the file', JSON.parse((await w.save()).records[0] || '{}').gap === 7)
    await s.stop()

    w = await open(copy('notes-own.docx', 'edit.docx'))
    const edit = look => w.ed.evaluate(look => RoshemEditor.editSystem(RoshemEditor.systems().find(x => x.name === 'רושם – עלים').id, look), look)
    await edit({ name: 'עלים', color: '#336699' }); await wait(400)
    let now = await w.save()
    ok('another color keeps the old name', now.names.includes('כתביא – עלים') && !now.names.includes('רושם – עלים'), now.names)
    ok('the same system is not added twice', await w.ed.evaluate(() => { const at = RoshemEditor.systems(), id = RoshemEditor.addSystem({ name: 'עלים', color: '#336699' }); return id === at.find(x => x.name === 'רושם – עלים').id && RoshemEditor.systems().length === at.length }))
    const join = name => w.page.evaluate(async file => {
      const list = (await (await fetch('/api/recent')).json()).files, i = list.findIndex(f => f.name === file), d = await (await fetch(`/api/recent/${i}?path=${encodeURIComponent(list[i].path)}`, { method: 'POST' })).json()
      return RoshemHost.join([{ ...d, name: 'נוסף' }], { title: false, page: false, end: true }).then(r => r, e => e.stack)
    }, name).then(async r => (await wait(2000), r))
    const ktav = await w.page.evaluate(() => RoshemHost.copy('ktav').then(r => JSON.parse(r.text), e => e.stack)), byName = {}
    const count = n => { if (n.type === 'note') { const name = ktav.meta.systems.find(x => x.id === n.attrs.sys)?.name; byName[name] = (byName[name] || 0) + 1 } n.content?.forEach(count) }
    if (ktav.doc) count(ktav.doc)
    ok('a copy for Roshem has the same systems', byName['ענפים'] === 2 && byName['עלים'] === 2, ktav.doc ? byName : ktav)
    await edit({ name: 'שורש', color: '#336699' }); await wait(400)
    now = await w.save()
    ok('a new name is written the new way', now.names.includes('רושם – שורש') && !now.names.includes('כתביא – עלים'), now.names)
    await w.ed.evaluate(() => RoshemEditor.editSystem(RoshemEditor.systems().find(x => x.name === 'רושם – שורש').id, { name: 'עלים', color: '#336699' })); await wait(400)
    now = await w.save()
    ok('and the other name can come back', now.names.includes('רושם – עלים'), now.names)
    await s.stop()

    // הקובץ המצורף בשם של היום, והמסמך בשם הישן: מערכת אחת, בשם שהיה במסמך
    fs.writeFileSync(path.join(data, 'recent.json'), JSON.stringify([path.join(out, 'edit.docx')].map(p => ({ path: path.resolve(p), name: path.basename(p), dir: path.dirname(p), time: new Date().toISOString() }))))
    w = await open(copy('notes-own.docx', 'joined.docx'), data)
    const added = await join('edit.docx'), joined = await w.systems()
    ok('a joined file goes into the same systems', same(added, []) && same(joined, [['', 2], ['רושם – ענפים', 4], ['רושם – עלים', 4]]), [added, joined])
    now = await w.save()
    ok('in the name that was here', now.notes.length === 12 && now.names.includes('כתביא – עלים') && !now.names.includes('רושם – עלים'), now)
    await w.ed.evaluate(() => Asc.editor.Undo()); await wait(1200)
    ok('one undo takes it back', same(await w.systems(), shown), await w.systems())
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s?.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
