// מפעיל את השרת על מסמך ופותח אותו ב־Chrome נפרד, בפרופיל זמני
const { spawn } = require('child_process')
const path = require('path')
const fs = require('fs')
const os = require('os')
const puppeteer = require(process.env.PUPPETEER || '../../code/tests/chrome/node_modules/puppeteer-core')
const DIST = path.resolve(__dirname, '..', process.env.ROSHEM_DIST || 'dist')
// נתונים נפרדים, כדי שמסמכי הבדיקה לא יופיעו למשתמש ברשימת המסמכים האחרונים
// plain – החלון כמו שהמשתמש פותח אותו. בלי זה העימוד נפתח לצד הכתיבה ובגודל 100%, כי רוב הבדיקות מודדות אותו
exports.start = async (file, { data, plain, ...opts } = {}) => {
  const own = !data
  data ||= fs.mkdtempSync(path.join(os.tmpdir(), 'roshem-test-'))
  const server = spawn(path.join(DIST, 'roshem-office.exe'), ['-server', '-data', data, ...(file ? [path.resolve(file)] : [])])
  let log = ''
  server.stderr.on('data', d => (log += d))
  const url = await new Promise((ok, no) => {
    server.stdout.once('data', d => ok(String(d).trim()))
    server.once('exit', c => no(new Error('server exit ' + c + ' ' + log)))
  })
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
    defaultViewport: { width: 1600, height: 950 },
    args: ['--no-first-run'],
    protocolTimeout: 60000,
    ...opts
  })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', e => errors.push('page: ' + (e.stack || e).toString().slice(0, 600)))
  page.on('console', m => /error|warn/.test(m.type()) && errors.push(m.type() + ': ' + m.text().slice(0, 300)))
  page.on('response', r => r.status() >= 400 && errors.push(r.status() + ' ' + r.url().slice(0, 160)))
  if (!plain)
    await page.evaluateOnNewDocument(() => {
      if (location.protocol.startsWith('http')) localStorage.setItem('de-settings-zoom', '100')
      if (window !== top) return
      const wait = setInterval(() => document.querySelector('#writing iframe')?.contentDocument?.getElementById('roshem-side-layout') && (clearInterval(wait), window.RoshemHost.mode('side')), 20)
    })
  if (opts.before) await opts.before(page)
  await page.goto(url)
  const stop = async () => {
    await browser.close()
    server.kill()
    await new Promise(r => server.exitCode === null ? server.once('exit', r) : r())
    if (own) fs.rmSync(data, { recursive: true, force: true, maxRetries: 5 })
  }
  return { data, page, browser, errors, stop, log: () => log }
}
