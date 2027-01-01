// node typing.js <docx> <template>: כתיבה בתוך העמוד בחיבור ארוך – פתיחה, מהמקש עד שהאות נראית, ומהמקש עד שהעימוד מעודכן
const { start } = require('./drive')
const wait = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const [, , file, template] = process.argv, t0 = Date.now(), s = await start(file, { protocolTimeout: 100000 }), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 60000 })
    const pane = await page.waitForFrame(f => /\/pane\//.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 60000, polling: 100 })
    console.log('open → pages', Date.now() - t0, 'ms')
    await page.evaluate(() => RoshemHost.mode('page'))
    const t = Date.now()
    await pane.evaluate(v => { const e = document.getElementById('template'); e.value = v; RoshemPane.last = null; e.onchange() }, template)
    await pane.waitForFunction(() => window.RoshemPane.last, { timeout: 60000, polling: 50 })
    console.log(template, 'whole layout', Date.now() - t, 'ms', JSON.stringify(await pane.evaluate(() => ({ ...RoshemPane.last, engine: RoshemPane.result.engine, why: RoshemPane.result.fallback }))))
    const editor = page.frames().find(f => /documenteditor/.test(f.url()))
    // רגע שבו האות נראית בעמוד
    await pane.evaluate(() => { const C = RoshemPane.cursor, patch = C.patch; C.patch = function (...a) { const r = patch.apply(this, a); if (r && !window.seen) window.seen = performance.timeOrigin + performance.now(); return r } })
    for (const k of [0.02, 0.5, 0.95]) {
      await editor.evaluate(k => { const d = Asc.editor.WordControl.m_oLogicDocument, p = d.Content[Math.floor(d.Content.length * k)]; RoshemEditor.place({ id: p.GetId(), unit: 12 }); Asc.editor.asc_enableKeyEvents(true) }, k)
      await (await page.$('#writing iframe')).focus()
      await wait(1500)
      const seen = [], laid = []
      for (const ch of 'קרשתצ') {
        await pane.evaluate(() => { window.seen = 0 })
        const was = await pane.evaluate(() => RoshemPane.last.at), from = await page.evaluate(() => performance.timeOrigin + performance.now())
        await page.keyboard.sendCharacter(ch)
        await pane.waitForFunction(() => window.seen, { timeout: 6000, polling: 10 }).catch(() => {})
        await pane.waitForFunction(w => RoshemPane.last.at > w, { timeout: 9000, polling: 10 }, was).catch(() => {})
        const r = await pane.evaluate(() => [window.seen, RoshemPane.last.at])
        seen.push(Math.round(r[0] - from)); laid.push(Math.round(r[1] - from))
        await wait(120)
      }
      console.log('at', k, 'letter seen', seen.join(','), 'ms; layout', laid.join(','), 'ms', JSON.stringify(await pane.evaluate(() => [RoshemPane.last.ms, RoshemPane.last.reused, document.querySelector('#cursor i').hidden])))
    }
  } catch (e) { console.log('FAIL', e.message) } finally { console.log([...new Set(s.errors)].filter(e => !/404|themes|JSHandle|Permissions policy|service/i.test(e)).slice(0, 4).join('\n').slice(0, 900)); await s.stop() }
})()
