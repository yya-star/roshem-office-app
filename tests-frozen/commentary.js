// node commentary.js <docx> <out dir>: הגדרות לכל מפרש לחוד, "מי עומד איפה", ודפי נהרדעא ופריעדמאן
const path = require('path')
const { start } = require('./drive')
const wait = ms => new Promise(r => setTimeout(r, ms))
const ok = (name, v, more = '') => console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 500))
;(async () => {
  const [, , file, out] = process.argv, s = await start(file), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\//.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 })
    await wait(600)
    const { set, names } = require('./form')(pane), A = 'מקורות', B = 'הערות שוליים'
    const pick = async t => { await pane.select('#template', t); await wait(900) }
    const values = () => pane.evaluate(() => JSON.parse(JSON.stringify(RoshemPane.settings.values)))
    const html = () => pane.evaluate(() => RoshemPane.result.pages.map(p => p.outerHTML).join(''))
    const slot = (label, name) => pane.evaluate((label, name) => {
      const f = [...document.querySelectorAll('.place-row select')].find(x => x.getAttribute('aria-label').endsWith(': ' + label))
      if (!f) throw new Error('no place: ' + label)
      f.value = name ? [...f.options].find(o => o.text === name).value : ''
      f.onchange()
    }, label, name)
    const rows = () => pane.evaluate(() => [...document.querySelectorAll('.map-page > :is(.map-top, .map-row)')].map(r => [...r.querySelectorAll('.map-box')].map(b => b.textContent)))
    const tool = title => pane.evaluate(t => { const b = [...document.querySelectorAll('.place-tool')].find(x => x.title.startsWith(t)); b.click() }, title)
    await pane.click('#design'); await wait(400)
    await pick('regular'); await names('notes')
    const plain = await html()

    // הגדרה למפרש אחד: משנה רק אותו, וחוזרת כשמרוקנים
    await set('notes', 'גודל', 9, A); await set('notes', 'ריווח שורות', 2, A); await wait(700)
    ok('a setting of one commentary changes the page', (await html()) !== plain && (v => v.systems && Object.values(v.systems).filter(x => x.lh === 2).length === 1)(await values()), (await values()).systems)
    ok('and only that commentary', !(await pane.evaluate(b => { [...document.querySelectorAll('#fields .pick button')].find(x => x.textContent === b).click(); return [...document.querySelectorAll('#fields label')].find(l => l.textContent.startsWith('ריווח שורות')).querySelector('input').value }, B)))
    await set('notes', 'ריווח שורות', '', A); await wait(500)
    ok('an empty field is as in the template', !Object.values((await values()).systems).some(x => 'lh' in x), (await values()).systems)
    await set('notes', 'ריווח שורות', 99, A)
    ok('a number out of range is not kept', !Object.values((await values()).systems).some(x => 'lh' in x))
    ok('only what works in this place is offered', (n => !n.includes('שורות פתיחה') && !n.includes('באיזה שול'))(await names('notes')), await names('notes'))

    // מי עומד איפה
    ok('the page is drawn with both at the bottom', (r => r[0].length === 0 && r.flat().length === 2)(await rows()), await rows())
    const first = (await rows()).flat()[0]
    await tool('למטה'); await wait(700)
    ok('order at the bottom', (await rows()).flat()[1] === first, await rows())
    await tool('זה לצד זה'); await wait(700)
    ok('two side by side', (await rows())[1]?.length === 2 && (await values()).pages.regular.pairs.length === 1, [await rows(), (await values()).pages])
    await page.screenshot({ path: path.join(out, 'co-pair.png') })
    await tool('כל אחד'); await wait(600)
    ok('and apart again', (await rows()).slice(1).every(r => r.length === 1), await rows())
    await pick('gemara')
    await slot('הצד הפנימי', B); await wait(800)
    ok('chosen for the side', (await rows())[0].includes(B), await rows())
    await slot('הצד החיצוני', B); await wait(800)
    ok('a taken place: they change places', (r => r[0].length === 2 || r[0][0] === B)(await rows()), await rows())
    await slot('השול החיצוני', A); await wait(800)
    ok('in the margin', await pane.evaluate(a => [...document.querySelectorAll('.map-margin .map-box')].some(b => b.textContent === a), A))
    ok('all the notes are still printed', !(await pane.evaluate(() => document.querySelector('#fields .hint')?.textContent || '')).startsWith('לא מודפסים'))
    ok('each layout keeps its own arrangement', (p => p.regular && p.gemara)((await values()).pages))

    // הדפים המוכנים, והחזרה מהם
    await pick('regular')
    const mine = await values(), was = await html()
    for (const [t, lh] of [['gemara:nehardea', 1.03], ['sa:friedman', 0]]) {
      await pick(t)
      const v = await values(), r = await pane.evaluate(() => [RoshemPane.result.engine, RoshemPane.result.pages.length, document.getElementById('template').value])
      ok(t + ' is laid out', v.ready === t.split(':')[1] && r[0] === 'lines' && r[1] > 0 && r[2] === t && (!lh || v.lh === lh), [r, v.ready, v.lh])
      await page.screenshot({ path: path.join(out, 'co-' + v.ready + '.png') })
    }
    await pick('regular')
    ok('leaving a ready page brings back what was before', JSON.stringify(await values()) === JSON.stringify(mine) && (await html()) === was, [await values(), mine])
    // מה שהיה לפני הדף המוכן נשמר גם כשמערכת מקבלת שם אחר, וגם כששומרים את הדף כתבנית
    const kept = await pane.evaluate(() => {
      const s = RoshemPane.settings, had = JSON.stringify(s.values), copy = () => JSON.parse(JSON.stringify(s.values)), out = {}
      const [key] = Object.keys(s.values.systems), [shape, name] = key.split('|'), old = s.values.systems[key]
      s.pick('gemara:nehardea')
      s.rename(name, 'שם אחר')
      s.assign({ pages: { ...s.values.pages, gemara: { order: [], pairs: null, sides: { catchword: false, zzz: false } } } })
      s.open(JSON.stringify(s.values))
      out.sides = copy().pages.gemara.sides
      const before = copy().before, use = s.use
      s.use = () => (s.values = { ...s.values, before: null })
      const save = s.library.save
      s.library.save = r => r
      try { s.saveAs('ניסיון', RoshemPane.meta, RoshemPane.book.systems || []) } catch (e) { out.error = e.message } finally { delete s.use; s.library.save = save }
      out.before = JSON.stringify(copy().before) === JSON.stringify(before)
      s.pick('regular')
      out.renamed = JSON.stringify(s.values.systems[shape + '|שם אחר']) === JSON.stringify(old)
      s.open(had)
      return out
    })
    ok('a new name reaches also what will come back', kept.renamed, kept)
    ok('turning something off is kept in the file', JSON.stringify(kept.sides) === '{"catchword":false}', kept)
    ok('saving a ready page as a template keeps the way back', kept.before && !kept.error, kept)

    // סידור התחתית במשנה ברורה ובספר קלאסי
    const cols = () => pane.evaluate(() => RoshemPane.result.pages.length && [...document.querySelectorAll('.map-page > .map-row')].map(r => [...r.querySelectorAll('.map-box')].map(b => b.textContent)))
    await pick('mb')
    const mb = await cols(), top = mb.flat()[0], other = [A, B].find(x => x !== top)
    await slot('1', other); await wait(800)
    ok('another commentary in the first place at the bottom', (await cols()).flat()[0] === other && (await values()).pages.mb.pairs, [mb, await cols(), (await values()).pages.mb])
    const titled = await pane.evaluate(() => { const { layout: L, systems } = RoshemPane.meta; return L.sections.filter(s => L.groups?.pairs.flat().includes(s.id)).map(s => [systems.find(x => s.systems.includes(x.id)).name, s.showTitle]) })
    ok('and the name stays above the pair; footnotes have none', titled.length === 2 && titled.every(([name, on]) => on === (name === A)), titled)
    await pick('gemara:nehardea'); await set('page', 'מספור עמודים', 'daf').catch(() => {})
    ok('numbered by daf', (await values()).pageNumFmt === 'daf' && /ב\./.test(await pane.evaluate(() => RoshemPane.result.pages[0].textContent)))
    // ניקוד מוסתר: כל אות בעמוד מתאימה לאות שלה בטקסט, גם בהמשך של הערה
    const hidden = await pane.evaluate(async () => {
      const C = RoshemPane.cursor, node = RoshemPane.book.doc.type.schema.text('בָּרָ֑א שָׁמַ֔יִם וָאָֽרֶץ'),
        p = RoshemPane.book.doc.type.schema.nodes.paragraph.create(null, node), host = document.createElement('div'), text = p.textContent
      host.textContent = 'שמים וארץ'
      host.dataset.from = '4'
      C.shown.set('try-hidden', p)
      const [[n, at]] = C.align(host, 'try-hidden')
      C.shown.delete('try-hidden')
      return [...n.data].every((c, k) => text[at[k]] === c)
    })
    ok('hidden vowels do not move the caret', hidden)
    const errors = [...new Set(s.errors)].filter(e => /^page:/.test(e)); ok('no errors', !errors.length, errors)
  } catch (e) { ok('run', false, e.stack) } finally { await s.stop() }
})()
