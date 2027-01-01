// node broken.js [קובץ]: קובץ של העורך שלא נטען בפעם הראשונה – הדף נטען שוב, והכתיבה עובדת
const { start } = require('./drive')
const cut = async (page, which) => {
  page.on('request', r => (which(r.url().split('?')[0]) ? r.abort('failed') : r.continue()))
  await page.setRequestInterception(true)
}
;(async () => {
  for (const file of process.argv[2] ? [process.argv[2]] : ['main/code.js', 'main/app.js', 'sdk-all.js']) {
    // לפני שהחלון נפתח: בקשה שיוצאת אחרי שהעצירה הופעלה ולפני שיש מי שעונה לה לא נענית לעולם, והחלון נשאר ריק
    let left = 1, hit = 0
    const s = await start(null, { before: page => cut(page, url => url.endsWith(file) && left && (left--, ++hit)) }), { page } = s
    try {
      await page.waitForSelector('#new', { visible: true })
      // העורך נטען כבר במסך הפתיחה, ולכן גם הטעינה החוזרת של הדף קורית שם, והמסך חוזר כמו שהיה
      await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.WordControl, { timeout: 25000 })
      const back = await page.evaluate(() => !document.getElementById('start').hidden && document.getElementById('error').hidden && !document.getElementById('start').className)
      if (!back) throw new Error('the start screen did not come back')
      await page.click('#new')
      const ready = () => page.waitForFunction(() => window.RoshemHost?.mode && document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && document.querySelector('#writing iframe').contentDocument.getElementById('area_id'), { timeout: 25000 })
      await ready()
      await new Promise(r => setTimeout(r, 2500)) // הקובץ האחרון נכשל כשהמסמך כבר מוצג, ורק אז הדף נטען שוב
      await ready()
      await new Promise(r => setTimeout(r, 500))
      const ed = page.frames().find(f => /documenteditor/.test(f.url()))
      await ed.evaluate(() => document.getElementById('area_id').focus())
      await page.keyboard.type('שלום')
      const text = await ed.evaluate(() => Asc.editor.WordControl.m_oLogicDocument.Content[0].GetText())
      const times = await page.evaluate(() => sessionStorage.getItem('roshem-reloads'))
      console.log((hit && /שלום/.test(text) ? 'ok   ' : 'FAIL ') + file, 'failed', hit, 'reloads', times)
    } catch (e) { console.log('FAIL ' + file, e.message.slice(0, 200)) } finally { await s.stop() }
  }
})()
