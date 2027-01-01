// SPDX-License-Identifier: AGPL-3.0-only
// node tests/printask.js <מסמך עם צורה ותמונות> <תיקייה>: אזהרה לפני הדפסה כשיש פריטים שלא מוצגים בעימוד
const { start } = require('./drive'), path = require('path'), wait = ms => new Promise(r => setTimeout(r, ms))
const [, , file, out] = process.argv
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more)?.slice(0, 900)); if (!v) bad++ }

;(async () => {
  const s = await start(file), { page } = s
  try {
    const pane = await page.waitForFrame(f => /\/pane\//.test(f.url())), ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 40000 })
    await pane.waitForFunction(() => [...RoshemPane.book.images.values()].every(Boolean), { timeout: 10000 })
    await wait(1000)
    // מה שעמד להיות מודפס: העמודים, או הגיליונות של חוברת ושל דפוס
    await pane.evaluate(() => { window.printed = []; window.print = () => printed.push((document.body.classList.contains('booklet') ? document.getElementById('sheets') : document.getElementById('pages')).innerHTML + document.querySelectorAll('dialog').length) })
    const printed = () => pane.evaluate(() => printed.splice(0))
    const said = () => pane.evaluate(() => document.querySelector('dialog.ask[open]')?.textContent || '')
    const menu = name => pane.evaluate(name => { document.getElementById('prints').click(); [...document.querySelectorAll('.menu .item')].find(b => b.textContent.startsWith(name)).click() }, name)
    const ways = [['pages', () => pane.click('#print')], ['a booklet', () => menu('חוברת')], ['the press', () => menu('דפוס')]]
    const names = await pane.evaluate(() => { document.getElementById('prints').click(); const l = [...document.querySelectorAll('.menu .item')].map(b => b.textContent); document.getElementById('prints').click(); return l })
    ways[2][1] = () => menu(names.find(n => /דפוס/.test(n)))

    const clean = []
    for (const [name, go] of ways) {
      await go(); await wait(500)
      const [now, ...more] = await printed()
      clean.push(now)
      ok(`${name}: everything is shown, and it prints at once`, now?.length > 200 && !more.length && !(await said()), [now?.length, more.length, await said(), names])
    }

    // תמונה שנמצאת בשלושה מקומות לא הגיעה, וצורה אחת העורך לא הצליח לצייר
    const text = await pane.evaluate(async () => {
      const m = await import(new URL('features/print/pane/ask.js', location.href).href).catch(() => null)
      return m && [[2], [2, 6], [6, 2, 2], [2, null], [null], Array.from({ length: 12 }, (_, i) => i)].map(m.unseenText)
    })
    ok('the words', JSON.stringify(text) === JSON.stringify(['פריט אחד לא מוצג בעימוד (עמ׳ 3)', '2 פריטים לא מוצגים בעימוד (עמ׳ 3, 7)', '3 פריטים לא מוצגים בעימוד (עמ׳ 3, 7)', '2 פריטים לא מוצגים בעימוד', 'פריט אחד לא מוצג בעימוד', '12 פריטים לא מוצגים בעימוד (עמ׳ 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 ועוד)']), text)
    const same = await pane.evaluate(() => {
      const { book } = RoshemPane, hit = [...book.seen].find(([, b]) => b.includes('"drawn":true'))
      const blocks = JSON.parse(hit[1]), lose = o => (Array.isArray(o) ? o.forEach((x, i) => (x?.drawn ? (o[i] = { missing: true }) : lose(x))) : o && typeof o === 'object' && Object.values(o).forEach(lose))
      lose(blocks)
      book.put(hit[0], blocks)
      book.addImage([...book.images.keys()][0], '')
      return [book.missing, book.unseen().length, RoshemPane.last.turn]
    })
    ok('a shape and a picture are not shown', same[0] === 1 && same[1] === 4, same)
    // העימוד נבנה שוב בלעדיהם
    await page.evaluate(() => [...document.querySelector('#writing iframe').contentDocument.querySelectorAll('iframe')].find(f => f.src.includes('/pane/')).contentWindow.postMessage({ type: 'template', value: 'regular' }, '*'))
    await pane.waitForFunction(was => RoshemPane.last.turn > was, { timeout: 10000 }, same[2]); await wait(300)

    for (const [name, go] of ways) {
      await go(); await wait(400)
      const words = await said()
      ok(`${name}: asks first`, /^4 פריטים לא מוצגים בעימוד \(עמ׳ 1\)/.test(words) && /להדפיס בכל זאת/.test(words) && /ביטול/.test(words) && !(await printed()).length, words)
      if (name === 'pages') await page.screenshot({ path: path.join(out, 'printask.png') })
      await page.keyboard.press('Escape'); await wait(300)
      ok(`${name}: Escape is cancel`, !(await said()) && !(await printed()).length)
      await go(); await wait(400)
      await pane.click('dialog.ask button[value=ok]'); await wait(500)
      const got = await printed()
      ok(`${name}: prints anyway, without the window on the page`, got.length === 1 && got[0].endsWith('>0') && !got[0].includes('לא מוצגים'), got.map(x => x.length))
    }
    await pane.click('#print'); await wait(400)
    await pane.evaluate(() => [...document.querySelectorAll('dialog.ask button')].at(-1).click()); await wait(300)
    ok('the button cancels', !(await said()) && !(await printed()).length)

    // Ctrl+P מהעורך, כשהעמודים במקום הכתיבה
    await page.evaluate(() => RoshemHost.mode('page')); await wait(1000)
    await ed.evaluate(() => document.getElementById('area_id').focus())
    await page.keyboard.down('Control'); await page.keyboard.press('KeyP'); await page.keyboard.up('Control'); await wait(500)
    ok('Ctrl+P asks too, and the keys reach the window', /^4 פריטים/.test(await said()) && (await pane.evaluate(() => document.hasFocus() && document.activeElement?.value === 'ok')), await said())
    await page.keyboard.press('Escape'); await wait(300)
    ok('and the keyboard goes back to the editor', !(await said()) && (await ed.evaluate(() => document.hasFocus() && document.activeElement?.id === 'area_id')), await ed.evaluate(() => document.activeElement?.id))

    await pane.evaluate(() => { const { book } = RoshemPane; for (const [id, b] of book.seen) if (b.includes('"drawn":true')) book.put(id, JSON.parse(b)) })
    ok('no errors', !s.errors.filter(e => /^page:/.test(e)).length, s.errors.slice(0, 4))
  } catch (e) { ok('run', false, [e.stack, s.errors.slice(0, 4)]) } finally { await s.stop() }
  process.exit(bad ? 1 : 0)
})()
