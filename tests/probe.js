// node probe.js <docx> <js בתוך העורך>: בדיקה מהירה של ערך בחלון הפתוח
const { start } = require('./drive')
;(async () => {
  const s = await start(process.argv[2])
  try {
    await s.page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    await new Promise(r => setTimeout(r, 2500))
    const editor = s.page.frames().find(f => /documenteditor/.test(f.url()))
    console.log(JSON.stringify(await editor.evaluate(process.argv[3]), null, 1))
  } catch (e) { console.log('FAIL', e.message) } finally { await s.stop() }
})()
