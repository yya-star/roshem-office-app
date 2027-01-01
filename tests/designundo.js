// SPDX-License-Identifier: AGPL-3.0-only
// node tests/designundo.js <docx> <תיקייה>: שינוי בעיצוב העימוד נכנס לביטול הרגיל, לפי הסדר
const { start } = require('./drive'), fs = require('fs'), path = require('path'), wait = ms => new Promise(r => setTimeout(r, ms))
const [, , source, out] = process.argv, file = path.join(out, 'designundo.docx')
fs.copyFileSync(source, file)
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more)?.slice(0, 900)); if (!v) bad++ }

;(async () => {
  // מסמך שכבר נבחר בו עימוד. בלי בחירה אין בו רשומה, וזה נבדק ב־keepsdoc.js
  const first = await start(file)
  await (await first.page.waitForFrame(f => /\/pane\//.test(f.url()))).waitForFunction(() => window.RoshemPane?.last, { timeout: 40000 }); await wait(800)
  await first.page.frames().find(f => /\/pane\//.test(f.url())).evaluate(() => RoshemPane.settings.save()); await wait(300)
  await first.page.evaluate(() => RoshemHost.save()); await wait(1500)
  await first.stop()
  const s = await start(file), { page } = s
  try {
    const pane = await page.waitForFrame(f => /\/pane\//.test(f.url())), ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 40000 }); await wait(1500)
    const state = async () => {
      const [lh, cols, shown, name, count] = await pane.evaluate(() => [RoshemPane.settings.values.lh, RoshemPane.settings.values.cols, RoshemPane.meta.layout.lineHeight ?? RoshemPane.book.lineHeight, RoshemPane.settings.picked, RoshemPane.result.pages.length])
      const [kept, text, dirty, parts] = await ed.evaluate(() => [JSON.parse(RoshemEditor.settings()), RoshemEditor.texts()[0].text, Asc.editor.roshem_isModified(), Asc.editor.WordControl.m_oLogicDocument.getCustomXmlManager().getXmlByNamespace('urn:roshem:layout').length])
      return { lh, cols, shown, name, count, kept: kept.lh, keptName: kept.template, text, dirty, parts }
    }
    const set = (k, v) => pane.evaluate((k, v) => RoshemPane.settings.set(k, v), k, v)
    const undo = async () => { await ed.evaluate(() => Asc.editor.Undo()); await wait(700) }, redo = async () => { await ed.evaluate(() => Asc.editor.Redo()); await wait(700) }
    const key = async (code, shift) => { await page.keyboard.down('Control'); if (shift) await page.keyboard.down('Shift'); await page.keyboard.press(code); if (shift) await page.keyboard.up('Shift'); await page.keyboard.up('Control'); await wait(700) }
    const type = async t => { await ed.evaluate(() => { document.getElementById('area_id').focus() }); await page.keyboard.type(t, { delay: 30 }); await wait(500) }

    const first = await state()
    ok('opening is not a change, and there is nothing to undo', !first.dirty && !(await ed.evaluate(() => Asc.editor.asc_getCanUndo())), first)
    await ed.evaluate(() => { const b = RoshemEditor.texts()[0]; RoshemEditor.place({ id: b.id, unit: 0 }) }); await wait(300)
    const list = async v => { await pane.evaluate(v => { const s = document.querySelector('#bar select'); s.value = v; s.dispatchEvent(new Event('change')) }, v); await wait(800) }

    await type('אבג')
    const typed = await state()
    await list('classic')
    const designed = await state()
    await type('דהו')
    const both = await state()
    ok('typing, a design and typing', typed.text === 'אבג' + first.text && designed.name === 'classic' && both.text === 'אבגדהו' + first.text && both.keptName === 'classic', [typed, designed, both])
    await undo()
    let now = await state()
    ok('the last typing goes first', now.text === typed.text && now.name === 'classic', now)
    await undo(); now = await state()
    ok('then the design, and it shows at once', now.text === typed.text && now.name === first.name && now.keptName === first.keptName && now.parts === 1 && (await pane.evaluate(() => document.querySelector('#bar select').value)) === first.name, now)
    // העורך רושם את האות הראשונה בצעד משלה
    let steps = 0
    do { await undo(); steps++; now = await state() } while (now.text !== first.text && steps < 3)
    ok('then the first typing, and the document is as it was', now.text === first.text && !now.dirty && now.keptName === first.keptName, now)
    for (let i = 0; i <= steps; i++) await redo()
    now = await state()
    ok('redo brings the design back', now.text === typed.text && now.name === 'classic' && now.keptName === 'classic' && now.dirty, now)
    await redo(); now = await state()
    ok('and the typing', now.text === both.text, now)

    // שמירה רושמת את הגרסה של המנוע בלי צעד משלה
    await page.evaluate(() => RoshemHost.save()); await wait(1500)
    now = await state()
    const engine = await ed.evaluate(() => JSON.parse(RoshemEditor.settings()).engine)
    ok('saving is not a step', !now.dirty && !!engine && now.parts === 1, [now, engine])
    await undo(); await undo(); now = await state()
    ok('undo over a save', now.name === first.name && now.keptName === first.keptName && now.parts === 1 && now.dirty && (await ed.evaluate(() => JSON.parse(RoshemEditor.settings()).engine)) === engine, now)
    await set('lh', 1.55); await wait(500)
    now = await state()
    ok('a new change after undo', now.kept === 1.55 && now.parts === 1 && !(await ed.evaluate(() => Asc.editor.asc_getCanRedo())), now)
    await undo()

    // כמה ביטולים ברצף, לפני שהחלונית ענתה
    for (const v of [1.4, 1.5, 1.6]) { await set('lh', v); await wait(450) }
    await ed.evaluate(() => { Asc.editor.Undo(); Asc.editor.Undo(); Asc.editor.Undo() }); await wait(900)
    now = await state()
    ok('three at once', now.kept === first.kept && now.lh === first.lh, now)
    // פעולה אחת ששומרת פעמיים היא צעד אחד
    await pane.evaluate(() => { RoshemPane.settings.set('lh', 1.5); RoshemPane.settings.set('gap', 7) }); await wait(600)
    await undo(); now = await state()
    ok('one act is one step', now.kept === first.kept && (await pane.evaluate(() => RoshemPane.settings.values.gap)) !== 7, now)

    // מהמקלדת, כשהיא בטופס
    await pane.click('#design'); await wait(600)
    const { set: choose } = require('./form')(pane)
    await choose('text', 'צפיפות', 'airy'); await wait(700)
    const airy = await state()
    await pane.evaluate(() => document.querySelector('#form select').focus()); await key('KeyZ'); now = await state()
    ok('Ctrl+Z in the form', airy.kept === 1.55 && now.kept === first.kept && now.lh === first.lh && (await pane.evaluate(() => !document.getElementById('form').hidden)), [airy, now])
    await pane.evaluate(() => document.querySelector('#form select').focus()); await key('KeyY'); now = await state()
    ok('and Ctrl+Y', now.kept === 1.55 && now.lh === 1.55, now)
    ok('no errors', !s.errors.filter(e => /^page:/.test(e)).length, s.errors.filter(e => /^page:/.test(e)).slice(0, 3))
  } catch (e) { ok('run', false, [e.stack, s.errors.slice(0, 4)]) } finally { await s.stop() }
  process.exit(bad ? 1 : 0)
})()
