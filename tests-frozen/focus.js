// SPDX-License-Identifier: AGPL-3.0-only
// אחרי כל שימוש בחלונית, לחיצה על העמוד מחזירה את המקלדת לכתיבה. node tests/focus.js <מסמך>
const { start } = require('./drive'), wait = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const s = await start(process.argv[2]), { page } = s
  let bad = 0, n = 0
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\//.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 })
    const ed = page.frames().find(f => /documenteditor/.test(f.url()))
    const writes = async name => {
      const text = 'qwertyuiop'[n++] + 'zz'
      const at = await pane.evaluate(() => { const b = document.querySelectorAll('#pages .page p.blk')[1].getBoundingClientRect(); return [b.left + b.width / 2, b.top + 8] }), f = await (await pane.frameElement()).boundingBox()
      await page.mouse.click(f.x + at[0], f.y + at[1]); await wait(250)
      await page.keyboard.type(text); await wait(500)
      const is = await ed.evaluate(t => RoshemEditor.texts(false).some(x => x.text.includes(t)), text)
      console.log((is ? 'ok   ' : 'FAIL ') + 'writing after: ' + name)
      if (!is) bad++
    }
    await writes('opening')
    await pane.click('#designs'); await wait(150); await writes('the menu was open')
    await pane.click('#designs'); await wait(150); await page.keyboard.type('x'); await page.keyboard.press('Escape'); await writes('Escape in the menu')
    await pane.click('#designs'); await wait(150); await page.keyboard.type('mine'); await page.keyboard.press('Enter'); await wait(400); await writes('saving a template')
    await pane.click('#prints'); await wait(150); await writes('the print menu')
    await pane.click('#design'); await wait(500)
    await pane.click('#form [data-tab=text]'); await wait(150)
    await pane.focus('#form input[type=number]'); await writes('a field of the design form')
    await pane.focus('#form input[type=number]'); await pane.click('#form .done'); await wait(400); await writes('closing the form')
    await ed.click('#roshem-side-design'); await wait(500); await ed.click('#roshem-side-design'); await wait(400); await writes('the design button on the left')
  } catch (e) {
    console.log('FAIL run ' + e.stack.slice(0, 400)); bad++
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
