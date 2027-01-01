// SPDX-License-Identifier: AGPL-3.0-only
// נתוני החיבור ומראי מקומות (make-foreign.py). node tests/data.js <sources.docx> <out>
const { start } = require('./drive'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 800)); if (!v) bad++ }
;(async () => {
  const { sourcesIn } = await import('data:text/javascript;base64,' + fs.readFileSync(path.join(process.env.ROSHEM_SRC, 'shared/sources.js')).toString('base64'))
  const of = t => sourcesIn(t).map(s => s.name + ' ' + s.place).join(' | ')
  for (const [text, want] of [
    ['(בראשית א, ב) ובתהלים קיט, א-ח ובשמות פרק כ פסוק ב', 'בראשית א, ב | תהלים קיט, א–ח | שמות כ, ב'],
    ['ברכות ב ע"א ושבת דף ל, ב וב"מ נט: וחולין ק.', 'ברכות ב ע״א | שבת ל ע״ב | בבא מציעא נט ע״ב | חולין ק ע״א'],
    ['או״ח סימן שכח סעיף ב, ויו״ד סי׳ א ס״ב', 'אורח חיים סימן שכח סעיף ב | יורה דעה סימן א סעיף ב'],
    ['שמואל א ג, ד; דהי״ב ה, ו; ר״ה טז ע״ב', 'שמואל א ג, ד | דברי הימים ב ה, ו | ראש השנה טז ע״ב'],
    ['יום שבת קודש, דברים שבלב, שמות רבים של מכות. שם פרק ב', '']
  ]) ok('sources: ' + (want || 'nothing where nothing is written'), of(text) === want, of(text))
  const s = await start(process.argv[2]), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 }); await wait(1500)
    const ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await ed.click('#roshem-side-data'); await wait(500)
    const rows = () => ed.evaluate(() => [...document.querySelectorAll('.data-table tr')].map(r => [...r.children].map(c => c.textContent).join('|')))
    const at = await rows()
    ok('words and notes, by system and by chapter', at.some(r => /^הערת שוליים\|4\|\d+\|1$/.test(r)) && at.some(r => /^פרק ראשון\|\d+\|1$/.test(r)) && at.some(r => /^פרק שני\|\d+\|0$/.test(r)) && at.some(r => /^הכול\|/.test(r)), at)
    await page.screenshot({ path: path.join(process.argv[3], 'data.png') })
    await ed.click('#roshem-data-sources'); await wait(300)
    const books = await ed.evaluate(() => [...document.querySelectorAll('.data-book')].map(b => b.querySelector('b').textContent + ':' + [...b.querySelectorAll('.data-place')].map(p => p.textContent).join(',')))
    ok('sources in the order of the books, from the notes too', books.join('|') === 'בראשית:א, ב ×2|תהלים:קיט, א–ח|ברכות:ב ע״א|שבת:ל ע״ב|אורח חיים:סימן שכח סעיף ב', books)
    await page.screenshot({ path: path.join(process.argv[3], 'sources.png') })
    const picked = () => ed.evaluate(() => { const c = RoshemEditor.cursor(), t = RoshemEditor.texts(false).find(x => x.id === c.head.id); return [c.head.id, t.text.slice(Math.min(c.anchor.unit, c.head.unit), Math.max(c.anchor.unit, c.head.unit))] })
    await ed.click('.data-place'); await wait(300)
    const one = await picked()
    await ed.click('.data-place'); await wait(300)
    const two = await picked()
    ok('a click selects the place, and another goes to the next one', /בראשית א, ב/.test(one[1]) && /בראשית א, ב/.test(two[1]) && one[0] !== two[0], [one, two])
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
