// SPDX-License-Identifier: AGPL-3.0-only
// node tests/sharedfind.js <תיקייה>: החיפושים שבקובץ המשותף עם רושם, דרך החיפוש של החלון ובמנוע עצמו, בתווים של העורך. בלי דפדפן
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url')
const src = process.env.ROSHEM_SRC || path.join(__dirname, '..', 'src')
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more)?.slice(0, 1500)); if (!v) bad++ }

;(async () => {
  const at = fs.mkdtempSync(path.join(process.argv[2], 'sharedfind-'))
  fs.writeFileSync(path.join(at, 'package.json'), '{ "type": "module" }')
  for (const part of ['shared/lib', 'features/find/window']) fs.cpSync(path.join(src, part), path.join(at, part), { recursive: true })
  const load = file => import(pathToFileURL(path.join(at, file)).href)
  const { search, replaceEdits, replacement, invalid, FIND_SPECIALS, REPLACE_SPECIALS, CHARS } = await load('features/find/window/match.js'), { textFinder, patternProblem } = await load('shared/lib/findtext.js')
  const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'shared', 'find-cases.json'), 'utf8'))
  const put = s => s.replace(/①/g, CHARS.note).replace(/②/g, CHARS.graphic), bare = s => s.replace(/[⟦⟧]/g, '')
  const mark = (text, hits) => {
    let out = '', from = 0
    for (const [a, z] of hits) { out += text.slice(from, a) + '⟦' + text.slice(a, z) + '⟧'; from = z }
    return out + text.slice(from)
  }
  /** טקסט רציף כפסקאות של העורך */
  const paras = text => text.split('\r').map((t, i) => ({ id: 'p' + i, box: 'b', text: t, looks: [], style: '' }))
  const inWindow = (text, q, o) => {
    const list = paras(text), starts = []
    list.reduce((n, b) => (starts.push(n), n + b.text.length + 1), 0)
    const place = (id, unit) => starts[+id.slice(1)] + unit
    return mark(text, search(list, q, o).map(h => [place(h.id, h.from), place(h.last || h.id, h.to)]))
  }
  const run = (name, rows, find) => {
    const mine = rows.filter(([text]) => !text.includes('③')), wrong = []
    for (const [marked, q, o] of mine) {
      const want = put(marked), got = find(bare(want), put(q), { nikud: true, ...o })
      if (got !== want) wrong.push([q, o, want, got])
    }
    ok(`${name}: ${mine.length} searches`, mine.length > 2 && !wrong.length, wrong)
  }
  const engine = (text, q, o) => mark(text, (textFinder(q, o, CHARS)?.(text) || []).map(h => [h.from, h.to]))
  const wild = (text, q, o) => engine(text, q, { ...o, wild: true })

  run('codes, in the window', cases.codes, inWindow)
  run('plain searches, in the window', cases.search, inWindow)
  const wildWindow = (text, q, o) => inWindow(text, q, { ...o, wild: true })
  run('codes as wildcards, in the window', cases.codes, wildWindow)
  run('wildcards, in the window', cases.wild, wildWindow)
  run('codes, in the engine', cases.codes, engine)
  run('codes as wildcards, in the engine', cases.codes, wild)
  run('plain searches, in the engine', cases.search, engine)
  run('wildcards, in the engine', cases.wild, wild)
  const groups = cases.groups.map(([marked, q, want]) => { const t = bare(put(marked)); return [textFinder(q, { wild: true, nikud: true }, CHARS)(t)[0].groups.map(g => g && t.slice(...g)), want.map(g => g && put(g))] })
  ok('groups, in the engine', groups.every(([a, b]) => JSON.stringify(a) === JSON.stringify(b)), groups)
  const told = cases.problems.map(([q, want]) => [q, patternProblem(q, { wild: true }, CHARS), want])
  ok('a wrong pattern is explained', told.every(([, a, b]) => a === b), told)

  // מה ששייך רק לחלון: הגבול בין פסקאות, ההיקף, ביטוי רגולרי וההחלפה
  const doc = [{ id: 'a', box: 'b', text: 'אב גד', looks: [], style: '' }, { id: 'n', box: 'x', sys: 'end', text: 'אב', looks: [], style: '' }, { id: 'c', box: 'b', text: 'אב\u0002 הו', looks: [], style: '' }]
  const ids = (q, o = {}) => search(doc, q, { nikud: true, ...o }).map(h => h.id + (h.last || '')).join()
  ok('the whole work, the body and the notes', ids('אב') === 'a,n,c' && ids('אב', { where: 'body' }) === 'a,c' && ids('אב', { where: 'notes' }) === 'n', [ids('אב'), ids('אב', { where: 'body' }), ids('אב', { where: 'notes' })])
  ok('^p and ^13 go over the paragraph end', ids('גד^pאב') === 'ac' && ids('גד^13אב') === 'ac' && ids('גדאב') === '', [ids('גד^pאב'), ids('גד^13אב')])
  const re = search(doc, '(א)(ב)', { regex: true, nikud: true, word: true })
  ok('an expression: groups, and a whole word', re.length === 3 && re[0].groups.join() === 'אב,א,ב' && ids('א', { regex: true, word: true }) === '' && ids('(', { regex: true }) === '', re)
  const gone = q => replaceEdits(search(doc, q, { nikud: true }), q, '', {}, {}).map(e => !!e.objects).join()
  ok('a note goes only when it is what was looked for', ['^f', '^e', '^2'].every(q => gone(q) === 'true') && gone('אב^f') === 'false' && gone('^?').split(',').every(x => x === 'false'), ['^f', '^e', '^2', 'אב^f', '^?'].map(gone))
  const swap = (text, q, rv, o = { wild: true }) => replacement(rv, search([{ id: 'a', box: 'b', text, looks: [], style: '' }], q, { nikud: true, ...o })[0], o)
  const swaps = [swap('אב גד', '(<[א-ת]@>) (<[א-ת]@>)', '\\2 \\1'), swap('אב גד', '(אב)', '[^&]\\1'), swap('א\u0002ב', '(א*ב)', '\\1!'), swap('אב', 'אב', '^s^p^m^n^l^t^^^c\\1', {}), swap('אב', '(א)(ב)', '$2$1$7', { regex: true })]
  ok('groups, breaks and codes in the replacement', JSON.stringify(swaps) === JSON.stringify([{ text: 'גד אב' }, { around: ['[', ']אב'] }, { text: 'אב!' }, { text: '\u00a0\r\f\v\n\t^^c\\1' }, { text: 'בא$7' }]), swaps)
  ok('a wrong pattern is told in the window', invalid('[אב', { wild: true }) === 'חסר ] בסוף' && invalid('[אב', {}) === '' && invalid('(', { regex: true }) !== '')
  const codes = FIND_SPECIALS.flatMap(x => x[1]).map(x => x[0]), put2 = REPLACE_SPECIALS.flatMap(x => x[1]).map(x => x[0])
  ok('the list has every code that works here, and no other', codes.length > 30 && codes.every(c => !['^a', '^b', '^d'].includes(c)) && codes.filter(c => c[0] === '^').every(c => textFinder(c, { wild: true }, CHARS)) && !put2.includes('^c') && !put2.includes('^b'), [codes, put2])
  fs.rmSync(at, { recursive: true, force: true })
  process.exit(bad ? 1 : 0)
})()
