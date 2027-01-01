// SPDX-License-Identifier: AGPL-3.0-only
// המדריך: נפתח ב־F1, מחפש, וכל כפתור ומקש שהוא מזכיר קיימים בתוכנה. node tests/help.js <docx> <out>
const { start } = require('./drive'), path = require('path'), fs = require('fs'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 700)); if (!v) bad++ }
;(async () => {
  const { TOPICS } = await import('data:text/javascript;base64,' + fs.readFileSync(path.join(process.env.ROSHEM_SRC, 'features/help/window/topics.js')).toString('base64'))
  const s = await start(process.argv[2], { plain: true }), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 }); await wait(1500)
    const ed = page.frames().find(f => /documenteditor/.test(f.url()))
    const open = () => ed.evaluate(() => { const p = document.getElementById('roshem-panel-help'); return p.style.display === 'block' && p.getBoundingClientRect().width > 150 })
    await page.keyboard.press('F1'); await wait(600)
    ok('F1 opens the guide', await open())
    const text = () => ed.evaluate(() => RoshemEditor.texts(false).map(t => t.text).join('|')), before = await text()
    await page.keyboard.type('טורים'); await wait(300)
    ok('and not into the document', (await text()) === before)
    const found = await ed.evaluate(() => [...document.querySelectorAll('.help-topic b')].map(b => b.textContent))
    ok('typing there searches', found.length > 0 && found.length < 6 && found.includes('טורים'), found)
    await page.screenshot({ path: path.join(process.argv[3], 'help.png') })
    await page.keyboard.press('F1'); await wait(400)
    ok('F1 again closes it', !(await open()))
    // כל "רושם › משהו" שהמדריך מזכיר הוא כפתור בלשונית
    const buttons = await ed.evaluate(() => { document.querySelector('a[data-tab=roshem]').click(); return [...document.querySelectorAll('section[data-tab=roshem] .caption')].map(e => e.textContent.replace(/\s+/g, '')) })
    const named = TOPICS.flatMap(([, l]) => l).flatMap(t => [...t[1].matchAll(/רושם › ([א-ת ]+)/g)].map(m => m[1].replace(/ /g, '')))
    ok('every button it names is there', named.length > 8 && named.every(n => buttons.some(b => n.startsWith(b))), [named.filter(n => !buttons.some(b => n.startsWith(b))), buttons])
    const keys = fs.readFileSync(path.join(process.env.ROSHEM_SRC, 'ui/host.js'), 'utf8'), known = { O: 'KeyO', S: 'KeyS', P: 'KeyP', F: 'KeyF', F8: 'F8', 1: 'Digit', חץ: 'ArrowLeft' }
    const missing = TOPICS.flatMap(([, l]) => l).map(t => t[2]).filter(Boolean).filter(k => !keys.includes(known[k.split('+').at(-1)] || '?'))
    ok('every key it names works', !missing.length, missing)
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
