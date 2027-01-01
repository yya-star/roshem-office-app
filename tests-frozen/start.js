// node start.js <docx>: זמן ההפעלה של המפעיל לבדו, בלי דפדפן – ריק, ועם מסמך (כולל ההמרה)
const { spawn } = require('child_process')
const exe = require('path').join(__dirname, '..', 'dist', 'roshem-office.exe')
const once = args => new Promise(ok => {
  const t = Date.now(), p = spawn(exe, ['-server', ...args]), kill = setTimeout(() => p.kill(), 15000)
  let took = 'over 15000'
  p.stdout.once('data', () => { took = Date.now() - t; p.kill() })
  p.once('exit', () => { clearTimeout(kill); ok(took) })
})
;(async () => { for (const a of [[], [], [process.argv[2]]]) console.log(a.length ? 'with document' : 'empty', await once(a), 'ms') })()
