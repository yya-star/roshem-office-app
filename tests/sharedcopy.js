// SPDX-License-Identifier: AGPL-3.0-only
// node tests/sharedcopy.js <תיקייה>: העותק הנעול של הספרייה המשותפת. שינוי בו נתפס, והבנייה נעצרת על ייבוא חסר. על עותק של המאגר
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process')
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 900)); if (!v) bad++ }
const from = path.join(__dirname, '..'), root = path.join(process.argv[2], 'repo')
// לא cpSync: היא קורסת ב־Windows כשיש בנתיב אותיות עבריות
const copy = (a, b) => {
  if (!fs.statSync(a).isDirectory()) return fs.copyFileSync(a, b)
  fs.mkdirSync(b, { recursive: true })
  for (const n of fs.readdirSync(a)) if (n !== '__pycache__') copy(path.join(a, n), path.join(b, n))
}
fs.rmSync(root, { recursive: true, force: true })
for (const d of ['src', 'tests', 'docs', 'engine-next']) copy(path.join(from, d), path.join(root, d))
for (const f of ['check.py', 'build.py', 'take-shared.py', 'ENGINE.txt', 'VERSION', 'TAG.txt']) copy(path.join(from, f), path.join(root, f))
fs.symlinkSync(path.join(from, 'engine'), path.join(root, 'engine'), 'junction')
const python = (...args) => {
  const r = spawnSync('python', args, { cwd: root, encoding: 'utf8', env: { ...process.env, ROSHEM_DIST: 'dist', PYTHONUTF8: '1' } })
  return { good: r.status === 0, text: (r.stdout || '') + (r.stderr || '') + (r.error || '') }
}
const at = (...p) => path.join(root, ...p), read = f => fs.readFileSync(f), check = () => python('check.py'), build = () => python('build.py', 'pane')
/** משנה קובץ, בודק, ומחזיר אותו */
const during = (file, text, act) => {
  const was = fs.existsSync(file) ? read(file) : null
  text === null ? fs.rmSync(file) : fs.writeFileSync(file, text)
  const r = act()
  was === null ? fs.rmSync(file) : fs.writeFileSync(file, was)
  return r
}
const caught = (name, r, words) => ok(name, !r.good && words.every(w => r.text.includes(w)), r)
try {
  const LIB = at('src/shared/lib/gematria.js'), DOC = at('tests/shared/notes-own.docx'), text = read(LIB).toString()
  let r = check()
  ok('the copies are as they were taken', r.good, r)
  ok('line ends of Windows are not a change', during(LIB, text.replace(/\r?\n/g, '\r\n'), check).good)
  caught('a changed library', during(LIB, text + '\n', check), ['src/shared/lib', 'gematria.js: changed'])
  caught('a changed document', during(DOC, Buffer.concat([read(DOC), Buffer.from('x')]), check), ['tests/shared', 'notes-own.docx: changed'])
  caught('a change in the new layout engine', during(at('engine-next/src/util.js'), read(at('engine-next/src/util.js')) + '\n', check), ['engine-next', 'src/util.js: changed'])
  caught('a missing file', during(LIB, null, check), ['gematria.js: missing'])
  caught('a file that was added by hand', during(at('src/shared/lib/mine.js'), '// © רושם\n', check), ['mine.js: not in LOCK.json'])
  caught('the build stops too', during(LIB, text + '\n', build), ['gematria.js: changed'])
  r = build()
  ok('the build', r.good, r)
  for (const d of ['ui', 'pane']) ok(`the library is in ${d}, without its lock`, fs.existsSync(at('dist', d, 'shared/lib/gematria.js')) && !fs.existsSync(at('dist', d, 'shared/lib/LOCK.json')) && !fs.existsSync(at('dist', d, 'LOCK.json')))
  const broken = (file, line) => during(at(file), line + '\n' + read(at(file)), build)
  caught('a missing import in the window', broken('src/ui/tab.js', "import { no } from '../shared/lib/no.js'"), ['ui/ui/tab.js', 'no.js'])
  caught('a missing import on the page', broken('src/pane/heads.js', "import { no } from './no.js'"), ['pane/pane/heads.js', 'no.js'])
  caught('a missing import from the layout engine', broken('src/pane/heads.js', "import { no } from 'roshem/doc/no.js'"), ['doc/no.js'])
} catch (e) {
  ok('run', false, e.stack)
} finally {
  fs.unlinkSync(path.join(root, 'engine'))
  fs.rmSync(root, { recursive: true, force: true })
}
process.exitCode = bad ? 1 : 0
