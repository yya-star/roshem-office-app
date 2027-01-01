// SPDX-License-Identifier: AGPL-3.0-only
// חיבור חדש לפי תבנית, ממסך הפתיחה ומהלשונית. node tests/presets.js <out>
const { start } = require('./drive'), path = require('path'), wait = ms => new Promise(r => setTimeout(r, ms))
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 700)); if (!v) bad++ }
;(async () => {
  const s = await start(null, { plain: true }), { page } = s
  const ready = async () => {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 }); await wait(1500)
    const pane = await page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url()), { timeout: 10000 })
    await pane.waitForFunction(() => window.RoshemPane?.settings, { timeout: 20000, polling: 200 })
    return { ed: page.frames().find(f => /documenteditor/.test(f.url())), pane }
  }
  const seen = async ({ ed, pane }) => ({ systems: await ed.evaluate(() => RoshemEditor.systems().filter(x => !x.main).map(x => x.name)), template: await pane.evaluate(() => RoshemPane.settings.values.template), modified: await ed.evaluate(() => Asc.editor.roshem_isModified()) })
  try {
    await page.waitForSelector('.preset', { visible: true, timeout: 8000 })
    await page.screenshot({ path: path.join(process.argv[2], 'start.png') })
    const box = await page.evaluate(() => [...document.querySelectorAll('.preset')].map(e => { const r = e.getBoundingClientRect(); return [r.left >= 0 && r.right <= innerWidth && r.height > 80, e.textContent] }))
    ok('five templates on the start screen', box.length === 5 && box.every(x => x[0]), box)
    await page.click('.preset:nth-child(4)')
    let w = await ready(), v = await seen(w)
    ok('a gemara page, with its systems ready', v.template === 'gemara' && v.systems.length === 3, v)
    ok('an empty document has nothing to save', !v.modified)
    ok('it opens for writing, without the layout', (await w.ed.evaluate(() => document.body.dataset.roshem)) === 'write')
    // כתיבה עם שתי מערכות, ובעימוד הן משני הצדדים
    await w.ed.evaluate(() => document.getElementById('area_id').focus())
    await page.keyboard.type('פתיחת הסוגיה ')
    for (const n of [0, 1]) {
      await w.ed.evaluate(n => RoshemEditor.addNote(RoshemEditor.systems().filter(x => !x.main)[n].id), n); await wait(300)
      await page.keyboard.type(n ? 'פירוש שני' : 'פירוש ראשון'); await wait(200)
      await w.ed.evaluate(() => { const b = RoshemEditor.texts(false).find(x => !x.sys); RoshemEditor.place({ id: b.id, unit: b.text.length }) }); await wait(200)
      await page.keyboard.type(' והמשך')
    }
    await page.evaluate(() => RoshemHost.mode('page')); await wait(2000)
    const at = await w.pane.evaluate(() => { const x = t => { const w = document.createTreeWalker(document.getElementById('pages'), 4); let n; while ((n = w.nextNode())) if (n.data.includes(t)) { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect().right } }; return [x('ראשון'), x('שני')] })
    ok('the two commentaries are on both sides of the page', at[0] && at[1] && Math.abs(at[0] - at[1]) > 80, at)
    await w.ed.evaluate(() => Asc.editor.roshem_saved())
    await w.ed.evaluate(() => { document.querySelector('a[data-tab=roshem]').click(); document.querySelector('#roshem-new .dropdown-toggle').click() }); await wait(300)
    await Promise.all([page.waitForNavigation({ timeout: 20000 }), w.ed.evaluate(() => [...document.querySelectorAll('.dropdown-menu a')].find(a => /הפנים למעלה/.test(a.textContent)).click())])
    w = await ready(); v = await seen(w)
    ok('from the tab too', v.template === 'mb' && v.systems.length === 2 && !(await page.evaluate(() => location.search.includes('new='))), [v, await page.evaluate(() => location.search)])
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
