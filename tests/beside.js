// SPDX-License-Identifier: AGPL-3.0-only
// כתיבה ליד ציון של הערה, והמתג שבסרגל השמאלי. node tests/beside.js <מסמך> [תמונה]
const { start } = require('./drive'), wait = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const s = await start(process.argv[2], { plain: true }), { page } = s
  let bad = 0
  const ok = (name, is, more) => { console.log((is ? 'ok   ' : 'FAIL ') + name + (is || more === undefined ? '' : ' ' + JSON.stringify(more))); if (!is) bad++ }
  try {
    await page.waitForFunction(() => window.RoshemHost?.mode && document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    await wait(1500)
    const ed = page.frames().find(f => /documenteditor/.test(f.url()))
    const view = () => ed.evaluate(() => document.body.dataset.roshem)
    ok('opens without the layout', (await view()) === 'write')
    ok('the page fits the width', await ed.evaluate(() => Asc.editor.WordControl.m_nZoomType === 1))
    // פסקה חדשה עם הערה צבועה באמצע המילים
    const make = () => ed.evaluate(() => {
      const E = RoshemEditor, sys = E.systems().find(x => !x.main && x.color)?.id || E.addSystem({ name: 'בדיקה', color: '#7a4a10' })
      const first = E.texts(false).find(t => !t.sys)
      E.place({ id: first.id, unit: 0 })
      E.insert('אבגד\r')
      const p = E.texts(false).find(t => !t.sys)
      E.place({ id: p.id, unit: 2 })
      E.addNote(sys)
      E.place({ id: p.id, unit: 3 })
      Asc.editor.asc_enableKeyEvents(true)
      return p.id
    })
    const looks = id => ed.evaluate(id => { const E = RoshemEditor, all = E.texts(true), i = all.findIndex(t => t.id === id), next = all.slice(i + 1).find(t => !t.sys), show = t => ({ text: t.text, looks: t.looks }); return [show(all[i]), show(next)] }, id)
    /** העיצוב של כל אות ששייכת לכתוב, בלי הציון */
    const at = (t, ch) => { const i = t.text.indexOf(ch); return i < 0 ? null : t.looks.filter(([n]) => n <= i).pop()[1] }
    const same = (t, ch) => { const a = at(t, ch), b = at(t, 'א'); return !!a && a.k === b.k && a.b === b.b && a.c === b.c && a.f === b.f && a.z === b.z }
    const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); await wait(250) }
    const undoAll = async n => { for (let i = 0; i < n; i++) await ed.evaluate(() => Asc.editor.Undo()); await wait(200) }

    let id = await make()
    await wait(300)
    let [t] = await looks(id)
    ok('the mark itself has the color of its system', !!t.looks.find(([, l]) => l.k)?.[1].k, t)
    await page.keyboard.type('מ'); await wait(300)
    ;[t] = await looks(id)
    ok('a letter after the mark looks like the text', t.text === 'אב\u0002מגד' && same(t, 'מ'), t)
    await ed.evaluate(id => RoshemEditor.place({ id, unit: 2 }), id)
    await page.keyboard.type('נ'); await wait(300)
    ;[t] = await looks(id)
    ok('and before it', t.text === 'אבנ\u0002מגד' && same(t, 'נ'), t)

    id = await make()
    await ed.evaluate(() => Asc.editor.put_TextPrBold(true)); await wait(200)
    await page.keyboard.type('ס'); await wait(300)
    ;[t] = await looks(id)
    ok('bold chosen first: bold, without the color of the mark', at(t, 'ס')?.b === true && at(t, 'ס').k === at(t, 'א').k, t)

    id = await make()
    await press('Enter')
    await page.keyboard.type('ע'); await wait(300)
    let two = await looks(id)
    ok('Enter after the mark: the new paragraph looks like the text', two[1].text === 'עגד' && at(two[1], 'ע').k === at(two[0], 'א').k && at(two[1], 'ע').c === at(two[0], 'א').c, two)

    // הציון בסוף הפסקה, ואחריו רק מעבר פסקה
    id = await make()
    await press('Delete', 'Delete', 'Enter')
    await page.keyboard.type('פ'); await wait(300)
    two = await looks(id)
    ok('and when the mark ends the paragraph', two[1].text === 'פ' && at(two[1], 'פ').k === at(two[0], 'א').k && !at(two[1], 'פ').c, two)
    await press('ArrowUp', 'End')
    await page.keyboard.type('צ'); await wait(300)
    ;[t] = await looks(id)
    ok('writing at the end of the first one', /צ/.test(t.text) && same(t, 'צ'), t)

    id = await make()
    await ed.evaluate(() => Asc.editor.asc_PasteData(AscCommon.c_oAscClipboardDataFormat.Text, 'ק')); await wait(600)
    ;[t] = await looks(id)
    ok('pasted text', same(t, 'ק'), t)

    id = await make()
    await ed.evaluate(id => RoshemEditor.change([{ id, from: 3, to: 3, text: 'ר' }]), id); await wait(300)
    ;[t] = await looks(id)
    ok('text put there by a tool', t.text === 'אב\u0002רגד' && same(t, 'ר'), t)

    // אותו דבר בתצוגת רושם, דרך המתג
    id = await make()
    const pick = id => ed.$('#roshem-side-' + id), office = await pick('office'), roshem = await pick('roshem'), box = []
    for (const id of ['office', 'roshem', 'layout']) box.push(await (await pick(id)).boundingBox())
    ok('one switch of three on the left', box.every((b, i) => b.x < 40 && b.width > 20 && (!i || b.y > box[i - 1].y + 15)) && box[2].y < box[0].y + 80, box)
    const pressed = () => ed.evaluate(() => [...document.querySelectorAll('#roshem-side-view [aria-pressed=true]')].map(b => b.id.slice(12)).join())
    await roshem.click(); await wait(2500)
    ok('one click: the view of Roshem', (await view()) === 'page' && (await pressed()) === 'roshem', await pressed())
    await page.keyboard.type('ש'); await wait(700)
    ;[t] = await looks(id)
    ok('writing after the mark there', t.text === 'אב\u0002שגד' && same(t, 'ש'), t)
    if (process.argv[3]) await page.screenshot({ path: process.argv[3] })
    await office.click(); await wait(500)
    ok('back to Office', (await view()) === 'write' && (await pressed()) === 'office', await pressed())
    await (await pick('layout')).click(); await wait(500)
    ok('side by side', (await view()) === 'side' && (await pressed()) === 'layout', await pressed())
    const errors = [...new Set(s.errors)].filter(e => !/404|themes|JSHandle|Permissions policy|service|unload/i.test(e))
    ok('no errors', !errors.length, errors)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
