// SPDX-License-Identifier: AGPL-3.0-only
// הרצת הבדיקות. לכל אחת עותק נקי של המסמכים שלה, כי חלקן שומרות לתוך הקובץ
//   node tests/run.js                    הכול
//   node tests/run.js find templates     בדיקות לפי שם, או כל הבדיקות של נושא (src/features/<נושא>/feature.json)
//   --jobs=2  --dist=dist-next  --freeze: על עותק של הבנייה ושל הבדיקות, כדי שאפשר יהיה להמשיך לפתח בזמן שהן רצות
const { spawn } = require('child_process'), fs = require('fs'), path = require('path')
const root = path.resolve(__dirname, '..'), docs = path.join(root, 'fixtures'), work = path.join(root, 'tmp', process.argv.includes('--freeze') ? 'run-frozen' : 'run')
const suites = JSON.parse(fs.readFileSync(path.join(__dirname, 'suites.json'), 'utf8'))
const flag = (name, base) => process.argv.find(a => a.startsWith(`--${name}=`))?.split('=')[1] || base
const jobs = +flag('jobs', 2), dist = flag('dist', process.env.ROSHEM_DIST || 'dist-next')
const LONGEST = 200000
let skipped = 0
// הבדיקות מוצאות את מה שמסביבן לפי התיקייה שלהן, ולכן העותק עומד לידה
const frozen = process.argv.includes('--freeze')
// cpSync של Node קורסת ב־Windows כשיש בנתיב אותיות עבריות
function copyAll(a, b) {
  fs.mkdirSync(b, { recursive: true })
  for (const f of fs.readdirSync(a, { withFileTypes: true })) f.isDirectory() ? copyAll(path.join(a, f.name), path.join(b, f.name)) : fs.copyFileSync(path.join(a, f.name), path.join(b, f.name))
}
const from = frozen ? path.join(root, 'tests-frozen') : __dirname,
  build = frozen ? 'dist-frozen' : dist,
  src = path.join(root, frozen ? 'src-frozen' : 'src')
if (frozen)
  for (const [a, b] of [[__dirname, from], [path.join(root, dist), path.join(root, build)], [path.join(root, 'src'), src]]) {
    fs.rmSync(b, { recursive: true, force: true, maxRetries: 5 })
    copyAll(a, b)
  }

const wanted = process.argv.slice(2).filter(a => !a.startsWith('--')).flatMap(name => {
  const feature = path.join(root, 'src/features', name, 'feature.json')
  if (fs.existsSync(feature)) return JSON.parse(fs.readFileSync(feature, 'utf8')).tests
  if (!suites[name]) throw Error(`אין בדיקה או נושא בשם ${name}`)
  return [name]
})
const names = [...new Set(wanted.length ? wanted : Object.keys(suites))]

// המסמכים שבדיקה צריכה ואינם בתיקייה. בלעדיהם היא לא רצה, ונאמר למה
function missing(name) {
  return suites[name].args.flatMap(a => {
    if (a.startsWith('@many')) return fs.existsSync(path.join(docs, 'many')) ? [] : ['many/']
    return !a.startsWith('@') && /\.\w+$/.test(a) && !fs.existsSync(path.join(docs, a)) ? [a] : []
  })
}

function run(name) {
  const lacking = missing(name)
  if (lacking.length) {
    skipped++
    console.log(`skip ${name} · חסר ב־fixtures: ${lacking.join(', ')} (python tests/make-all.py)`)
    return Promise.resolve(false)
  }
  const own = path.join(work, name), temp = path.join(own, 'temp'), t = suites[name]
  fs.rmSync(own, { recursive: true, force: true, maxRetries: 5 })
  fs.mkdirSync(temp, { recursive: true })
  const copy = file => {
    const to = path.join(own, path.basename(file))
    fs.copyFileSync(path.join(docs, file), to)
    return to
  }
  const args = t.args.flatMap(a => {
    if (a.startsWith('@many')) {
      const [, from, to] = a.split(':')
      return fs.readdirSync(path.join(docs, 'many')).filter(f => !f.includes('רושם')).slice(+from, +to).map(f => copy('many/' + f))
    }
    if (a.startsWith('@out')) {
      const out = path.join(own, 'out')
      fs.mkdirSync(out, { recursive: true })
      return path.join(out, a.slice(5))
    }
    return /\.\w+$/.test(a) ? copy(a) : a
  })
  return new Promise(done => {
    const start = Date.now(), env = { ...process.env, ROSHEM_DIST: build, ROSHEM_SRC: src, TEMP: temp, TMP: temp, TMPDIR: temp }
    const child = spawn(process.execPath, [path.join(from, (t.file || name) + '.js'), ...args], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] })
    let log = ''
    child.stdout.on('data', d => (log += d))
    child.stderr.on('data', d => (log += d))
    const timer = setTimeout(() => { log += '\nFAIL timeout'; child.kill() }, LONGEST)
    child.on('exit', code => {
      clearTimeout(timer)
      fs.writeFileSync(path.join(own, 'log.txt'), log)
      const good = (log.match(/^ok/gm) || []).length, fails = log.match(/^FAIL.*/gm) || []
      if (code && !fails.length) fails.push('exit ' + code + ' ' + log.trim().split('\n').at(-1))
      console.log(`${fails.length ? 'FAIL' : 'ok  '} ${name} ${good}${fails.length ? '/' + (good + fails.length) : ''} · ${Math.round((Date.now() - start) / 1000)}s`)
      for (const f of fails) console.log('     ' + f.slice(0, 700))
      done(!fails.length)
    })
  })
}

;(async () => {
  const together = names.filter(n => !suites[n].alone), start = Date.now()
  let good = 0
  const next = async () => { for (let n; (n = together.shift()); ) if (await run(n)) good++ }
  await Promise.all(Array.from({ length: jobs }, next))
  // בדיקות מהירות נמדדות כשאין עומס
  for (const n of names.filter(n => suites[n].alone)) if (await run(n)) good++
  console.log(`${good}/${names.length - skipped} · ${Math.round((Date.now() - start) / 1000)}s${skipped ? ` · דולגו ${skipped}` : ''}`)
  // דילוג אינו כישלון, אבל הרצה שבה לא רצה אף בדיקה אינה הצלחה
  process.exitCode = good && good === names.length - skipped ? 0 : 1
})()
