// node review.js <docx> <out dir>: הבדיקה לפני הדפסה – מה היא מוצאת, והתיקון בלחיצה
const path = require('path')
const { start } = require('./drive')
const wait = ms => new Promise(r => setTimeout(r, ms))
const ok = (name, v, more = '') => console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 600))
;(async () => {
  const [, , file, out] = process.argv, s = await start(file), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    await wait(1500)
    const ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await ed.evaluate(() => document.querySelector('#roshem-side-check').click()); await wait(1200)
    const panel = () => ed.evaluate(() => {
      const box = [...document.querySelectorAll('.roshem-panel')].find(x => x.querySelector('h3')?.textContent === 'בדיקה לפני הדפסה'), out = {}
      let name = ''
      for (const e of box.querySelector('.rf-list').children) {
        if (e.classList.contains('rf-section')) out[(name = e.firstChild.textContent.replace(/ \(\d+\)$/, ''))] = { all: e.querySelector('button')?.textContent || '', items: [] }
        else out[name].items.push([e.querySelector('.rf-hit')?.textContent ?? e.textContent, e.querySelector('.rf-btn')?.textContent || ''])
      }
      return out
    })
    const press = async (name, all) => {
      await ed.evaluate((name, all) => {
        const box = [...document.querySelectorAll('.roshem-panel')].find(x => x.querySelector('h3')?.textContent === 'בדיקה לפני הדפסה')
        const head = [...box.querySelectorAll('.rf-section')].find(x => x.textContent.startsWith(name))
        ;(all ? head : head.nextElementSibling).querySelector('.rf-btn').click()
      }, name, all)
      await wait(1300)
      return panel()
    }
    const text = () => ed.evaluate(() => RoshemEditor.texts(true).map(b => [b.level, b.text, b.looks.map(l => l[1].f)]))
    let now = await panel()
    await page.screenshot({ path: path.join(out, 'rv-found.png') })
    const NIKUD = 'אין ניקוד בגופן Mekorot', TAAM = 'אין טעמים בגופן Frank Ruhl Libre', GONE = 'הגופן NoSuchFont לא מותקן', PICTURE = 'תמונה שתצא מטושטשת', SKIP = 'דילוג ברמת הכותרת'
    ok('everything is found', ['כותרת ריקה', SKIP, NIKUD, TAAM, GONE, PICTURE, 'רווח כפול', 'רווח לפני סימן פיסוק'].every(k => now[k]), now)
    ok('only the blurred picture', now[PICTURE].items.length === 1 && /^42 /.test(now[PICTURE].items[0][0]), now[PICTURE])
    now = await press(SKIP)
    ok('the level is fixed', !now[SKIP] && (await text()).some(b => b[0] === 2 && b[1] === 'סעיף קטן'), await text())
    now = await press('כותרת ריקה')
    ok('an empty heading becomes plain text', !now['כותרת ריקה'] && (await text()).filter(b => b[0]).length === 2, await text())
    now = await press(TAAM, true)
    ok('a font that has them, only where they are', !now[TAAM] && (await text()).some(b => /֑/.test(b[1]) && b[2].join() === 'Frank Ruhl Libre,Taamey Frank CLM'), await text())
    now = await press(NIKUD, true); now = await press(GONE, true)
    ok('and for the others', !now[NIKUD] && !now[GONE], now)
    now = await press('רווח כפול', true); now = await press('רווח לפני סימן פיסוק', true)
    ok('spaces', !now['רווח כפול'] && (await text()).some(b => b[1] === 'טקסט עם רווח כפול, ופסיק'), await text())
    now = await press(PICTURE)
    ok('the picture is smaller, and sharp', !now[PICTURE] && !Object.keys(now).filter(k => k !== 'בעימוד').length, now)
    // בדיקה ישנה לא מתקנת במקום הלא נכון
    await ed.evaluate(() => { const b = RoshemEditor.texts(false).find(b => b.text.startsWith('טקסט עם')); RoshemEditor.change([{ id: b.id, from: 4, to: 5, text: '  ' }]) }); await wait(400)
    await ed.evaluate(() => document.querySelector('#roshem-panel-check .rf-bar .rf-btn').click()); await wait(1200)
    await ed.evaluate(() => { const b = RoshemEditor.texts(false).find(b => b.text.startsWith('טקסט')); RoshemEditor.change([{ id: b.id, from: 0, to: 0, text: 'אבג ' }]) }); await wait(400)
    const before = (await text())[1][1]
    now = await press('רווח כפול', true)
    ok('after a change it checks again and does not touch the text', (await text())[1][1] === before && now['רווח כפול'], [before, await text(), now])
    const errors = [...new Set(s.errors)].filter(e => /^page:/.test(e)); ok('no errors', !errors.length, errors)
  } catch (e) { ok('run', false, e.stack) } finally { await s.stop() }
})()
