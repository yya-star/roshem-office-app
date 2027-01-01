// SPDX-License-Identifier: AGPL-3.0-only
// node tests/findwild.js <docx> <תיקייה>: האפשרויות של החיפוש כמו ב־Word: תווים כלליים, צורות מילה, נשמע דומה, והחלפה בקבוצות ובמעברים
const { start } = require('./drive'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
const [, , file, out] = process.argv
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more)?.slice(0, 900)); if (!v) bad++ }

;(async () => {
  const s = await start(file), { page } = s
  try {
    await page.waitForFunction(() => window.RoshemHost?.join && document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 }); await wait(1500)
    const ed = page.frames().find(f => /documenteditor/.test(f.url()))
    const all = () => ed.evaluate(() => RoshemEditor.texts().map(b => [b.sys ? 'n' : 'b', b.text]))
    const undo = async () => { await ed.evaluate(() => Asc.editor.Undo()); await wait(400) }
    const untouched = JSON.stringify(await all())
    // שלוש פסקאות ידועות בתחילת החיבור
    await ed.evaluate(() => { const b = RoshemEditor.texts().find(x => !x.sys); RoshemEditor.change([{ id: b.id, from: 0, to: 0, text: 'תורה אחת והתורה\rתורתו טורה 12\rאב גד 34 הו\r' }]) }); await wait(500)
    const was = JSON.stringify(await all()), head = async n => (await all()).filter(x => x[0] === 'b').slice(0, n).map(x => x[1])
    await ed.evaluate(() => document.getElementById('area_id').focus())
    await page.keyboard.down('Control'); await page.keyboard.press('KeyH'); await page.keyboard.up('Control'); await wait(500)
    await ed.evaluate(() => { const w = document.querySelector('.rf-where'); w.value = 'body'; w.dispatchEvent(new Event('change')) })

    const tick = (name, on) => ed.evaluate((name, on) => { const i = [...document.querySelectorAll('.rf-tick')].find(l => l.textContent === name).querySelector('input'); if (i.checked !== on) i.click(); return i.checked }, name, on)
    const fill = async (q, r = '') => { await ed.evaluate((q, r) => { const [a, b] = document.querySelectorAll('.rf-input'); a.value = q; b.value = r; a.dispatchEvent(new Event('input')) }, q, r); await wait(450) }
    const found = () => ed.evaluate(() => [...document.querySelectorAll('.rf-hit mark')].map(m => m.textContent)), count = () => ed.evaluate(() => document.querySelector('.rf-count').textContent)
    const replaceAll = async () => { await ed.evaluate(() => [...document.querySelectorAll('.rf-btn')].find(b => b.textContent === 'החלפת הכול').click()); await wait(700) }
    const ticks = () => ed.evaluate(() => Object.fromEntries([...document.querySelectorAll('.rf-tick')].map(l => [l.textContent, l.querySelector('input').disabled ? 'off' : l.querySelector('input').checked])))

    await fill('תורה')
    ok('a plain search', (await found()).slice(0, 2).join() === 'תורה,תורה', await found())
    await tick('כל צורות המילה', true); await wait(200)
    ok('every form of the word', (await found()).slice(0, 3).join() === 'תורה,והתורה,תורתו', await found())
    await tick('כל צורות המילה', false); await tick('נשמע דומה', true); await wait(200)
    ok('sounds alike', (await found()).includes('טורה'), await found())
    await tick('נשמע דומה', false); await tick('תחילת מילה', true); await wait(200)
    ok('the start of a word', (await found())[0] === 'תורה' && !(await ed.evaluate(() => [...document.querySelectorAll('.rf-hit')].some(h => h.textContent.includes('והתורה') && h.querySelector('mark').previousSibling?.textContent.endsWith('והתורה')))) && /מתוך 1$/.test(await count()), [await found(), await count()])
    await tick('תחילת מילה', false)

    await ed.evaluate(() => { const s = document.querySelector('.rf-special'); s.value = '{2,}'; s.dispatchEvent(new Event('change')) }); await wait(300)
    let t = await ticks()
    ok('a wildcard from the list turns wildcards on', t['תווים כלליים'] === true && t['מילה שלמה'] === 'off' && t['ביטוי רגולרי'] === false && (await ed.evaluate(() => document.querySelector('.rf-input').dir)) === 'ltr', t)
    await page.screenshot({ path: path.join(out, 'findwild.png') })
    await fill('(<[א-ת]@>) (<[א-ת]@>) (34)', '\\3 \\2^t\\1')
    ok('a pattern with groups', (await found()).join() === 'אב גד 34', await found())
    await replaceAll()
    ok('groups change places', (await head(3))[2] === '34 גד\tאב הו', await head(3)); await undo()
    ok('one undo', JSON.stringify(await all()) === was)
    await fill('אחת*34', 'חדש'); ok('over three paragraphs', /מתוך 1$/.test(await count()), await count())
    await replaceAll()
    ok('they become one', (await head(1))[0] === 'תורה חדש הו', await head(3)); await undo()
    ok('one undo brings three', JSON.stringify(await all()) === was, await head(3))
    await fill('[אב'); ok('a wrong pattern is explained', (await count()) === 'חסר ] בסוף' && (await ed.evaluate(() => document.querySelector('.rf-input').getAttribute('aria-invalid'))) === 'true', await count())
    await tick('ביטוי רגולרי', true); t = await ticks()
    ok('one pattern language at a time', t['תווים כלליים'] === false && t['כל צורות המילה'] === 'off' && t['מילה שלמה'] === false, t)
    await tick('ביטוי רגולרי', false)

    await fill('גד 34', 'גד^m34'); await replaceAll()
    ok('a page break in the replacement', (await head(5)).slice(2).join('|') === 'אב גד|\f|34 הו', await head(5)); await undo()
    ok('and back', JSON.stringify(await all()) === was)
    await fill('טורה', 'ט^sו^=ר')
    await replaceAll(); ok('codes of characters', (await head(2))[1] === 'תורתו ט\u00a0ו\u2013ר 12', await head(2)); await undo()

    await tick('כל צורות המילה', true); await wait(500)
    ok('the choice is kept', JSON.parse(fs.readFileSync(path.join(s.data, 'prefs', 'roshem-find.json'), 'utf8')).forms === true)
    await tick('כל צורות המילה', false)
    await undo(); ok('everything undone', JSON.stringify(await all()) === untouched, await head(3))
    ok('no errors', !s.errors.filter(e => /^page:/.test(e)).length, s.errors.filter(e => /^page:/.test(e)).slice(0, 3))
  } catch (e) { ok('run', false, [e.stack, s.errors.slice(0, 4)]) } finally { await s.stop() }
  process.exit(bad ? 1 : 0)
})()
