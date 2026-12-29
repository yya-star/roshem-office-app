// node page.js <page.docx> <plain.docx> <out dir>: הדף, השוליים והכותרות של המסמך עוברים לעימוד, ומתעדכנים
const path = require('path')
const { start } = require('./drive')
const wait = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const [, , file, plain, out] = process.argv
  const ok = (name, v, more = '') => console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more))
  const run = async (file, f) => {
    const s = await start(file), { page } = s
    try {
      await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
      const pane = await page.waitForFrame(f => /\/pane\//.test(f.url()))
      await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 })
      await wait(500)
      const ed = page.frames().find(f => /documenteditor/.test(f.url()))
      const see = () => pane.evaluate(() => {
        const r = RoshemPane.result; r.pages.forEach((_, i) => r.draw(i))
        return [...document.querySelectorAll('#pages .page')].map(p => {
          const t = q => { const e = p.querySelector(q); return !e || e.style.visibility === 'hidden' ? null : [...e.querySelectorAll('span')].map(x => x.textContent) }
          const mm = v => Math.round(v / 9.6 * 25.4) / 10, f = p.querySelector('.flow-frame').style, head = p.querySelector('.phead')?.style
          return { w: mm(parseFloat(p.style.width)), h: mm(parseFloat(p.style.height)), top: mm(parseFloat(f.top)), right: mm(parseFloat(f.right)), width: mm(parseFloat(f.width)), headTop: head && mm(parseFloat(head.top)), head: t('.phead'), foot: t('.pnum') }
        })
      })
      await f({ s, page, pane, ed, see, shot: n => page.screenshot({ path: path.join(out, n + '.png'), captureBeyondViewport: false }) })
    } catch (e) { ok('run', false, e.stack.slice(0, 700)) } finally { await s.stop() }
  }
  await run(file, async ({ ed, see, shot, page }) => {
    let p = await see()
    await shot('p1')
    ok('page size', p[0].w === 170 && p[0].h === 240, p[0])
    ok('margins', p[0].top === 30 && p[0].right === 26 && p[0].width === 126, p[0])
    ok('header where it is in the document', Math.abs(p[0].headTop - 14) < 1.5, p[0].headTop)
    ok('first page header', p[0].head?.join('|') === '|פתיחה|', p[0])
    ok('first page has no footer', !p[0].foot, p[0])
    ok('even page', p[1].head?.join('|') === '|כותרת זוגית|' && p[1].foot[1] === `עמוד 2 מתוך ${p.length}`, p[1])
    ok('odd page, three parts', p[2].head?.join('|') === 'ספר הבדיקה|חלק ראשון|צד', p[2])
    // שינוי במסמך
    await ed.evaluate(() => {
      const d = Asc.editor.WordControl.m_oLogicDocument, h = d.SectionsInfo.GetSectPrByIndex(0).GetHdrFtr(true, false, false), run = h.Content.Content[0].Content[0]
      d.StartAction(0); run.AddText('חדש ', 0); d.FinalizeAction()
    })
    await wait(1200); p = await see()
    ok('editing the header updates the layout', p[2].head?.[0].startsWith('חדש ספר'), p[2])
    await ed.evaluate(() => { const d = Asc.editor.WordControl.m_oLogicDocument; d.StartAction(0); d.SectionsInfo.GetSectPrByIndex(0).SetPageSize(148, 210); d.FinalizeAction() })
    await wait(1500); p = await see()
    ok('changing the page size updates it', p[0].w === 148 && p[0].h === 210, p[0])
    await ed.evaluate(() => document.querySelector('#left-btn-about').click()); await wait(500); await shot('p2-about')
    ok('about', await ed.evaluate(() => /ONLYOFFICE.*גרסה שונה/.test(document.querySelector('.roshem-about')?.textContent) && document.querySelector('.asc-about-office').getBoundingClientRect().width > 20 && getComputedStyle(document.querySelector('#header-logo')).display === 'none'))
    ok('copyright lines', await ed.evaluate(() => { const t = document.querySelector('.roshem-about').textContent; return t.includes('Copyright (C) Ascensio System SIA, 2009-2026') && t.includes('Copyright (C) 2026 YYA_STAR') && /AGPL/.test(t) && /קוד המקור/.test(t) }))
    for (const [name, words] of [['נוסח הרישיון', ['GNU AFFERO', 'Additional Terms', 'Ascensio']], ['זכויות וקוד המקור', ['modified version', 'YYA_STAR', 'ONLYOFFICE/core']], ['רכיבים של ONLYOFFICE', ['Copyright']], ['גופנים ורכיבים נוספים', ['Lea Anthony', 'Frank Ruhl Libre', 'Marijn', 'Yoram Gnat', 'The Go Authors']]]) {
      await ed.evaluate(name => [...document.querySelectorAll('.roshem-about button')].find(b => b.textContent === name).click(), name); await wait(500)
      const text = await page.$eval('dialog.tool pre', e => e.textContent), lost = words.filter(w => !text.includes(w))
      ok('text: ' + name, !lost.length, lost)
      await page.evaluate(() => document.querySelector('dialog.tool').close()); await wait(150)
    }
  })
  await run(plain, async ({ see, shot }) => {
    const p = await see()
    await shot('p3')
    ok('no header in the document: the chapter', p[1].head?.[0] === 'פרק א' && !!p[1].foot !== null && p[0].w === 170, p[1])
  })
})()
