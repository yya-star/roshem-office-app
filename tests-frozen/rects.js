const { start } = require('./drive')
;(async () => {
  const s = await start(process.argv[2])
  try {
    const pane = await s.page.waitForFrame(f => /\/pane\//.test(f.url()), { timeout: 30000 })
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 30000 })
    for (let i = 0; i < 3; i++) {
      await new Promise(r => setTimeout(r, 700))
      console.log(JSON.stringify(await pane.evaluate(() => ({ at: RoshemPane.at, top: document.getElementById('scroll').scrollTop, body: [document.documentElement.scrollTop, document.body.scrollTop], bar: document.getElementById('bar').getBoundingClientRect().top, shells: [...document.querySelectorAll('#pages > *')].map(x => [x.className || x.tagName, Math.round(x.getBoundingClientRect().top), Math.round(x.getBoundingClientRect().height)]), scroll: document.getElementById('scroll').getBoundingClientRect().height }))))
    }
  } finally { await s.stop() }
})()
