// SPDX-License-Identifier: AGPL-3.0-only
// עימוד שנקטע באמצע המדידה: כותרת בלי המידות שלה ליד הפירושים. המנוע מודד אותה שוב. וכשמה ששמור מעימוד קודם פגום בדרך אחרת, הניסיון השני מתחיל מהתחלה. node tests/retry.js <מסמך>
const { start } = require('./drive'), wait = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const s = await start(process.argv[2]), { page } = s
  let bad = 0
  const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 500)); if (!v) bad++ }
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    const old = await page.waitForFrame(f => /\/pane\//.test(f.url()))
    await old.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 })
    // החלונית נטענת שוב עם גישה למה שהמנוע שומר בין עימוד לעימוד
    await page.setRequestInterception(true)
    page.on('request', async r => {
      if (!/\/pane\/pane\/pane\.js/.test(r.url())) return r.continue()
      const text = await (await fetch(r.url())).text()
      r.respond({ contentType: 'text/javascript', body: text.replace('window.RoshemPane = {', 'window.RoshemPane = { get view() { return view },') })
    })
    await page.reload();
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 })
    await page.evaluate(() => RoshemHost.mode('page'))
    const pane = await page.waitForFrame(f => /\/pane\//.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 })
    const settled = async () => { await wait(400); await pane.waitForFunction(() => performance.timeOrigin + performance.now() - RoshemPane.last.at > 600 && !/מעמד/.test(document.getElementById('state').textContent), { timeout: 20000 }) }
    await settled(); await pane.select('#template', 'gemara'); await settled()
    const pages = await pane.evaluate(() => RoshemPane.last.pages)
    const cut = await pane.evaluate(() => { const l = RoshemPane.view.reuse.lines.last, a = l.items.filter(b => b.fits); a.forEach(b => delete b.fits); l.log = []; return a.length })
    ok('there are headings measured beside the notes', cut > 0, cut)
    const ed = page.frames().find(f => /documenteditor/.test(f.url()))
    const at = await pane.evaluate(() => { const b = document.querySelectorAll('#pages .page p.blk')[1].getBoundingClientRect(); return [b.left + b.width / 2, b.top + 8] }), f = await (await pane.frameElement()).boundingBox()
    const write = async letter => { await page.keyboard.sendCharacter(letter); await settled(); return pane.evaluate(c => [RoshemPane.last, document.getElementById('state').textContent, document.getElementById('pages').textContent.includes(c)], letter) }
    const drawn = r => r[2] && !/נכשל/.test(r[1]) && Math.abs(r[0].pages - pages) < 2
    await page.mouse.click(f.x + at[0], f.y + at[1]); await wait(250)
    let r = await write('ж')
    ok('the engine measures them again by itself', !r[0].second && drawn(r), r)
    await pane.evaluate(() => { const l = RoshemPane.view.reuse.lines.last; Object.defineProperty(l, 'items', { get() { throw new Error('kept layout is broken') } }) })
    r = await write('щ')
    ok('the second try was needed, and drew the pages', r[0].second === true && drawn(r), r)
    ok('the document is still open for writing', await ed.evaluate(() => Asc.editor.canEdit()))
  } catch (e) {
    ok('run', false, e.stack)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
