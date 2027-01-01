// node view.js <docx> <big.docx> <out dir>: המתג בין תצוגת אופיס לתצוגת רושם – קיצורים, שורת המצב, אותה אות ואותו גובה, זיכרון, ביטול, וזמן המעבר
const path = require('path'), places = require('./places')
const { start } = require('./drive')
const wait = ms => new Promise(r => setTimeout(r, ms))
const ok = (name, v, more = '') => console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 600))
const open = async (file, opts) => {
  const s = await start(file, opts), { page } = s
  await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 })
  const pane = await page.waitForFrame(f => /\/pane\//.test(f.url())), ed = page.frames().find(f => /documenteditor/.test(f.url()))
  await page.evaluate(() => RoshemHost.notes(true)); await wait(700)
  const press = async (key, mod) => { if (mod) await page.keyboard.down(mod); await page.keyboard.press(key); if (mod) await page.keyboard.up(mod) }
  const now = () => ed.evaluate(() => ({ view: [...document.querySelectorAll('.roshem-view:not([hidden]) [aria-pressed=true]:not(#roshem-view-notes)')].map(b => b.textContent).join('/'), box: document.body.dataset.roshem }))
  const ready = strip => pane.waitForFunction(s => RoshemPane.book.strip === s && RoshemPane.result && document.querySelector(s ? '#pages .wo-box' : '#pages .nmark') && !/מעמד/.test(document.getElementById('state').textContent), { polling: 15, timeout: 40000 }, strip)
  // הגובה של הסמן בתוך החלון של העורך, בתצוגה שרואים
  const height = async () => {
    const top = await ed.evaluate(() => document.getElementById('editor_sdk').getBoundingClientRect().top)
    if ((await now()).view.startsWith('אופיס')) return (await ed.evaluate(() => RoshemEditor.caretTop())) - top
    return pane.evaluate(() => { const c = document.querySelector('#cursor i'); return c.hidden ? -999 : c.getBoundingClientRect().top })
  }
  return { s, page, pane, ed, press, now, ready, height, shot: (n, out) => page.screenshot({ path: path.join(out, n + '.png'), captureBeyondViewport: false }) }
}
;(async () => {
  const [, , file, big, out] = process.argv
  let t = await open(file)
  try {
    const { page, pane, ed, press, now, ready, height, shot } = t
    await page.evaluate(() => RoshemHost.mode('write')); await wait(500); await ed.evaluate(() => document.querySelector('a[data-tab=roshem]').click()); await wait(200)
    ok('starts from Office', (await now()).view === 'אופיס', await now()); await shot('v1', out)
    await ed.evaluate(() => { const T = RoshemEditor.texts().filter(b => !b.sys); RoshemEditor.place({ id: T[7].id, unit: 40 }) }); await wait(300)
    const sel = () => ed.evaluate(() => JSON.stringify(RoshemEditor.cursor())), a = await sel(), h = await height()
    await press('F8'); await ready(true); await wait(500); await shot('v2', out)
    ok('F8: Roshem, continuous the first time', (await now()).view === 'רושם/רציף', await now())
    ok('the same letter, at the same height', (await sel()) === a && Math.abs((await height()) - h) < 12, [h, await height()])
    await page.keyboard.type('מילה ', { delay: 25 }); await wait(500)
    const h2 = await height(), b = await sel()
    await press('F8'); await wait(700); await shot('v3', out)
    ok('F8 again: Office, same letter and height', (await now()).view === 'אופיס' && (await sel()) === b && Math.abs((await height()) - h2) < 12, [await now(), h2, await height()])
    ok('what was typed is there', await ed.evaluate(() => RoshemEditor.texts().filter(b => !b.sys)[7].text.includes('מילה ')))
    await press('KeyZ', 'Control'); await wait(400)
    for (let i = 0; i < 4; i++) await press('KeyZ', 'Control'); await wait(500)
    ok('undo goes on after the switch', !(await ed.evaluate(() => RoshemEditor.texts().filter(b => !b.sys)[7].text.includes('מילה '))))
    await press('F8'); await wait(700); await press('F8', 'Control'); await ready(false); await wait(500)
    ok('Ctrl+F8: pages', (await now()).view === 'רושם/דפים', await now())
    await press('F8'); await wait(500); await press('F8'); await wait(700)
    ok('pages are remembered', (await now()).view === 'רושם/דפים', await now())
    const m = await pane.evaluate(places); ok('every letter has its place', !m.wrong && !m.short, m)
    const click = id => ed.evaluate(id => document.getElementById('roshem-view-' + id).click(), id)
    await click('flow'); await ready(true); await wait(300); const f = await now(); await click('office'); await wait(400); const o = await now(); await click('roshem'); await wait(600)
    ok('the status bar switch', f.view === 'רושם/רציף' && o.view === 'אופיס' && (await now()).view === 'רושם/רציף', [f, o, await now()])
    await click('side'); await wait(600); ok('side by side, in the same switch', (await now()).view === 'זה לצד זה' && (await now()).box === 'side', await now()); await shot('v5', out); await click('roshem'); await ready(true)
    await ed.evaluate(() => document.querySelector('a[data-tab=home]').click()); await wait(200)
    ok('it is seen from every tab', await ed.evaluate(() => { const r = document.getElementById('roshem-view-office').getBoundingClientRect(); return r.width > 20 && r.bottom <= innerHeight && document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2).id === 'roshem-view-office' }))
    // עיצוב מהרציף עובר לדפים, ולא משנה מה ייפתח בפעם הבאה
    await ed.evaluate(() => { document.querySelector('a[data-tab=roshem]').click(); document.querySelector('#roshem-design button').click() }); await ready(false); await wait(700)
    ok('design goes to the pages', (await now()).view === 'רושם/דפים' && await pane.evaluate(() => !document.getElementById('form').hidden), await now())
    await pane.click('#form .done'); await press('F8'); await wait(500); await press('F8'); await ready(true)
    ok('and the next time it is continuous again', (await now()).view === 'רושם/רציף', await now())
    // הכפתור בלשונית, והחץ שלו
    await ed.evaluate(() => document.querySelectorAll('#roshem-roshem button')[1].click()); await wait(250); await shot('v4', out)
    await ed.evaluate(() => [...document.querySelectorAll('#roshem-roshem .dropdown-menu a')].find(a => a.textContent.trim().startsWith('דפים')).click()); await ready(false); await wait(300)
    ok('the menu of the button', (await now()).view === 'רושם/דפים', await now())
    const errors = [...new Set(t.s.errors)].filter(e => !/404|themes|JSHandle|Permissions policy|service|unload/i.test(e)); ok('no errors', !errors.length, errors)
  } catch (e) { ok('run', false, e.stack) } finally { await t.s.stop() }
  t = await open(big)
  try {
    const { page, pane, ed, press, ready, now, height } = t
    await page.evaluate(() => RoshemHost.mode('page')); await ready(false); await wait(1500)
    await ed.evaluate(() => { const T = RoshemEditor.texts().filter(b => !b.sys); RoshemEditor.place({ id: T[Math.floor(T.length / 2)].id, unit: 10 }) }); await wait(600)
    const go = async (key, mod, strip) => { const h = await height(), a = Date.now(); await press(key, mod); await ready(strip); const ms = Date.now() - a; await wait(500); return [ms, Math.round((await height()) - h)] }
    const first = await go('F8', 'Control', true), back = await go('F8', 'Control', false), again = await go('F8', 'Control', true)
    await press('F8'); await wait(700); const o = Date.now(); await press('F8'); await pane.waitForFunction(() => !/מעמד/.test(document.getElementById('state').textContent)); const office = Date.now() - o
    console.log('ms', JSON.stringify({ first, back, again, office }))
    ok('a long book: only the first switch computes everything', back[0] < 1200 && again[0] < 1200 && office < 1200, { first, back, again, office })
    ok('and the height is kept', [first, back, again].every(x => Math.abs(x[1]) < 14), { first, back, again })
  } catch (e) { ok('big', false, e.stack) } finally { await t.s.stop() }
})()
