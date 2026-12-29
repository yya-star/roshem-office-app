// node features.js <docx> <out dir>: הלשונית, סגירת החלונית, תמונות, הדפסה, ייצוא, שפה, עריכת מערכת וגיבוי
const fs = require('fs'), path = require('path')
const { start } = require('./drive')
const wait = ms => new Promise(r => setTimeout(r, ms))
const until = async f => {
  for (const end = Date.now() + 9000; Date.now() < end; await wait(150)) if (await f()) return true
  return false
}
;(async () => {
  const [, , file, out] = process.argv
  const s = await start(file), { page } = s
  const ok = (name, v, more = '') => console.log((v ? 'ok   ' : 'FAIL ') + name, more)
  const shot = n => page.screenshot({ path: path.join(out, n + '.png'), captureBeyondViewport: false })
  const part = async (name, f) => { try { await f() } catch (e) { ok(name, false, e.message.slice(0, 300)) } }
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\//.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 })
    const editor = page.frames().find(f => /documenteditor/.test(f.url()))
    const width = () => editor.evaluate(() => Math.round(document.getElementById('editor_sdk').getBoundingClientRect().width))
    await part('tab', async () => {
      ok('Roshem tab', await editor.evaluate(() => !!document.querySelector('.ribtab a[data-tab=roshem]')))
      await editor.evaluate(() => document.querySelector('.ribtab a[data-tab=roshem]').click())
      await wait(500)
      ok('a button per system', await editor.evaluate(() => document.querySelectorAll('#roshem-systems button').length) === 2)
      ok('no server-only tabs', await editor.evaluate(() => getComputedStyle(document.querySelector('.ribtab a[data-tab=protect]')?.parentNode || document.head).display) === 'none')
      await shot('n-tab')
    })
    await part('pane', async () => {
      await page.evaluate(() => RoshemHost.mode('side'))
      const half = await width()
      await (await pane.$('#close')).click()
      await wait(500)
      ok('closing gives the writing the whole width', (await width()) > half * 1.4 && (await page.evaluate(() => document.querySelector('#writing').getBoundingClientRect().right <= innerWidth && scrollX === 0)), half + ' → ' + (await width()))
      await shot('n-closed')
      const at = await pane.evaluate(() => RoshemPane.last.at)
      await editor.evaluate(() => { const d = Asc.editor.WordControl.m_oLogicDocument; d.Content[1].MoveCursorToEndPos(false); d.Content[1].Document_SetThisElementCurrent(true) })
      await (await page.$('#writing iframe')).focus()
      await page.keyboard.sendCharacter('חדש')
      await wait(600)
      ok('without the pages nothing is laid out', (await pane.evaluate(() => RoshemPane.last.at)) === at)
      await page.keyboard.press('F8')
      ok('F8 opens the view of Roshem, up to date', await until(() => pane.evaluate(() => { const r = RoshemPane.result; r.pages.forEach((_, i) => r.draw(i)); return /חדש/.test(document.getElementById('pages').innerText) })))
      ok('nothing is hidden beyond the window', await editor.evaluate(() => {
        const b = q => document.querySelector(q).getBoundingClientRect(), a = b('#roshem-pane')
        return a.left >= b('#roshem-strip').right - 1 && a.right <= b('#right-menu').left + 1 && b('#right-menu').right <= innerWidth + 1 && b('#roshem-view-office').right <= innerWidth - 8
      }))
      ok('the page takes the whole area', await editor.evaluate(() => { const a = document.getElementById('roshem-pane').getBoundingClientRect(), b = document.getElementById('editor-container').getBoundingClientRect(); return Math.abs(a.width - b.width) < 2 }))
      await page.keyboard.press('F8')
      await wait(300)
      ok('F8 goes back', (await editor.evaluate(() => document.body.dataset.roshem)) === 'write')
      await page.keyboard.down('Shift'); await page.keyboard.press('F8'); await page.keyboard.up('Shift')
      await wait(300)
      ok('Shift+F8: side by side', (await width()) === half)
    })
    await part('language', async () => ok('Hebrew is the language', (await editor.evaluate(() => Asc.editor.WordControl.m_oLogicDocument.Content[1].Get_CompiledPr2(false).TextPr.Lang.Bidi)) === 1037))
    await part('picture', async () => {
      const r = await editor.evaluate(async () => {
        const c = Object.assign(document.createElement('canvas'), { width: 400, height: 200 }), x = c.getContext('2d')
        x.fillStyle = '#2b4a6f'; x.fillRect(0, 0, 400, 200)
        const pasted = await new Promise(done => AscCommon.sendImgUrls(Asc.editor, [c.toDataURL(), 'https://example.com/a.png'], done))
        const d = Asc.editor.WordControl.m_oLogicDocument
        d.Content[2].MoveCursorToEndPos(false); d.Content[2].Document_SetThisElementCurrent(true)
        Asc.editor.AddImageUrl([pasted[0].url])
        return pasted
      })
      ok('pasted picture is stored, a remote one is not fetched', /^media\/image\d+\.png$/.test(r[0].path) && r[1].url === 'error', JSON.stringify(r))
      ok('picture in the pages', await until(() => pane.evaluate(async () => { const r = RoshemPane.result; r.pages.forEach((_, i) => r.draw(i)); const i = document.querySelector('#pages img'); return !!i && i.naturalWidth === 400 })), await pane.evaluate(() => document.getElementById('state').textContent))
      await shot('n-picture')
    })
    await part('system', async () => {
      const id = await editor.evaluate(() => RoshemEditor.systems().find(x => !x.main).id)
      await editor.evaluate(i => RoshemEditor.editSystem(i, { name: 'ציונים', color: '#6a3d8f', font: 'David', size: 9 }), id)
      ok('system edited', await editor.evaluate(i => { const x = RoshemEditor.systems().find(x => x.id === i); return x.name === 'רושם – ציונים' && x.color === '#6a3d8f' && x.font === 'David' && x.size === 9 && x.count === 12 }, id), await editor.evaluate(() => JSON.stringify(RoshemEditor.systems())))
      ok('its button follows', await until(() => editor.evaluate(() => /ציונים/.test(document.getElementById('roshem-systems').textContent))))
    })
    const file2 = (url, name) => page.evaluate(async u => { const r = await fetch(u), b = new Uint8Array(await r.arrayBuffer()); return { status: r.status, kind: r.headers.get('content-disposition'), size: b.length, data: btoa(Array.from(b, c => String.fromCharCode(c)).join('')) } }, url).then(r => { fs.writeFileSync(path.join(out, name), Buffer.from(r.data, 'base64')); return r })
    await part('print', async () => {
      const url = await editor.evaluate(() => new Promise((done, no) => { setTimeout(() => no(new Error('no answer')), 15000); Asc.editor.sendEvent = (send => function (n, u) { if (n === 'asc_onPrintUrl') return done(u); if (n === 'asc_onError') no(new Error('error ' + u)); return send.apply(this, arguments) })(Asc.editor.sendEvent); Asc.editor.asc_Print(new Asc.asc_CDownloadOptions(null, true)) }))
      const r = await file2(url, 'print.pdf')
      ok('print gives a PDF', fs.readFileSync(path.join(out, 'print.pdf')).subarray(0, 5).toString() === '%PDF-' && !r.kind, r.size + ' bytes')
    })
    await part('export', async () => {
      for (const [ext, format] of [['odt', 0x43], ['pdf', 0x201], ['rtf', 0x44], ['txt', 0x45]]) {
        const [response] = await Promise.all([page.waitForResponse(r => r.url().includes('/downloadas/'), { timeout: 15000 }), editor.evaluate(f => { const o = new Asc.asc_CDownloadOptions(f, true); if (f === 0x45) o.asc_setAdvancedOptions(new Asc.asc_CTextOptions(65001)); Asc.editor.asc_DownloadAs(o) }, format)])
        const a = await response.json()
        const r = a.status === 'ok' ? await file2(a.data, 'export.' + ext) : {}
        ok('export ' + ext, r.size > 500, a.status + ' ' + r.size + ' ' + r.kind)
        await wait(400)
      }
    })
    await part('backup', async () => {
      const dir = path.join(s.data, 'drafts'), id = new URL(page.url()).searchParams.get('doc')
      await page.evaluate(() => RoshemHost.backup())
      ok('backup written', fs.existsSync(path.join(dir, id + '.docx')))
      await page.evaluate(() => RoshemHost.save())
      ok('saving removes it', !fs.existsSync(path.join(dir, id + '.docx')) && !fs.existsSync(path.join(dir, id + '.json')))
      ok('in the recent list', await page.evaluate(async f => (await (await fetch('/api/recent')).json()).files.some(x => x.name === f), path.basename(file)))
    })
  } finally { console.log([...new Set(s.errors)].filter(e => !/Service|404|unload|JSHandle/.test(e)).slice(0, 8).join('\n'), s.log().slice(0, 600)); await s.stop() }
})()
