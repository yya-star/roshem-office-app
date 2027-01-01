// התוכנה האמיתית בחלון שלה, דרך יציאת הבדיקה. בשביל close.js ו־winprint.js
const puppeteer = require(process.env.PUPPETEER || '../../code/tests/chrome/node_modules/puppeteer-core'), { spawn } = require('child_process'), path = require('path'), fs = require('fs')
exports.wait = ms => new Promise(r => setTimeout(r, ms))
exports.open = async (file, data, port = 9333) => {
  const t = Date.now()
  const app = spawn(path.join(__dirname, '..', process.env.ROSHEM_DIST || 'dist', 'roshem-office.exe'), ['-inspect', String(port), '-data', data, ...(file ? [path.resolve(file)] : [])])
  let log = ''; app.stderr.on('data', d => log += d); app.stdout.on('data', d => log += d)
  let browser
  for (let i = 0; i < 60 && !browser; i++) { await exports.wait(250); browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:' + port, defaultViewport: null, protocolTimeout: 40000 }).catch(() => null) }
  if (!browser) { app.kill(); throw new Error('no window; ' + log) }
  let page; for (let i = 0; i < 40 && !page; i++) { page = (await browser.pages()).find(p => /127\.0\.0\.1/.test(p.url())); await exports.wait(100) }
  return { app, browser, page, log: () => log, t, ended: ms => app.exitCode !== null ? Promise.resolve(true) : Promise.race([new Promise(r => app.once('exit', () => r(true))), exports.wait(ms).then(() => false)]) }
}
