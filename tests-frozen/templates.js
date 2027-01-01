// SPDX-License-Identifier: AGPL-3.0-only
// תבניות משותפות: שמירה לתיקייה, תבנית מרושם, קובץ פגום, ומראה הדפוס של משנה ברורה. node tests/templates.js <מסמך עם הערות> [תיקיית תמונות]
const { start } = require('./drive'), fs = require('fs'), path = require('path'), wait = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const s = await start(process.argv[2], { before: page => page.evaluateOnNewDocument(() => { if (location.pathname.startsWith('/pane') && !sessionStorage.getItem('old')) { sessionStorage.setItem('old', '1'); localStorage.setItem('roshem-designs', JSON.stringify({ 'מהגרסה הקודמת': { v: 3, template: 'regular', cols: 2, lh: 1.55 } })) } }) }), { page } = s, dir = path.join(s.data, 'templates'), out = process.argv[3]
  let bad = 0
  const ok = (name, is, more) => { console.log((is ? 'ok   ' : 'FAIL ') + name + (is || more === undefined ? '' : ' ' + JSON.stringify(more)?.slice(0, 700))); if (!is) bad++ }
  const files = () => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.ktlayout')) : [])
  const until = async (f, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(100)) if (await f()) return true; return false }
  try {
    await page.waitForFunction(() => window.RoshemHost?.mode && document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete, { timeout: 40000 })
    await wait(800)
    const find = () => page.frames().find(f => /\/pane\//.test(f.url()))
    await until(find, 20000)
    const pane = find()
    const settled = () => until(() => pane.evaluate(() => !!window.RoshemPane?.result && /^\d+ עמ/.test(document.getElementById('state').textContent)))
    const pick = async v => { await pane.select('#template', v); await wait(200); await settled(); await wait(250) }
    const list = () => pane.evaluate(() => ({ value: document.getElementById('template').value, mine: [...document.querySelectorAll('#template optgroup:last-child option')].filter(o => o.value.startsWith('my:')).map(o => [o.value, o.textContent]) }))
    const shot = n => out && page.screenshot({ path: path.join(out, n + '.png') })
    // בורר הקבצים של המערכת לא נפתח בבדיקה: הקובץ נכנס ישר לשדה
    const openFile = async text => {
      await pane.evaluate(text => {
        const click = HTMLInputElement.prototype.click
        HTMLInputElement.prototype.click = function () { const d = new DataTransfer(); d.items.add(new File([text], 'in.ktlayout')); this.files = d.files; this.dispatchEvent(new Event('change')) }
        document.getElementById('designs').click()
        ;[...document.querySelectorAll('.menu button')].find(b => /פתיחת תבנית/.test(b.textContent)).click()
        HTMLInputElement.prototype.click = click
      }, text)
      await wait(350); await settled(); await wait(150)
    }
    await settled()

    ok('a design of the previous version moved to the shared folder', await until(() => files().length === 1) && /^מהגרסה הקודמת-/.test(files()[0]), files())
    const old = (await list()).mine[0]
    await pick(old[0])
    ok('and still works', await pane.evaluate(() => RoshemPane.settings.values.cols === 2 && RoshemPane.settings.values.lh === 1.55 && RoshemPane.result.pages.length > 0))

    // שמירה, שינוי וחזרה
    await pane.evaluate(() => { const S = RoshemPane.settings; S.assign({ template: 'regular', cols: 1, lh: 1.7, top: 31, bottom: 27, inner: 25, outer: 22, margin: 20, paper: 'own', w: 170, h: 240 }) })
    await pane.click('#designs'); await wait(150); await page.keyboard.type('ספר א/ב'); await page.keyboard.press('Enter')
    ok('saved as a file in the folder', await until(() => files().length === 2), files())
    const saved = JSON.parse(fs.readFileSync(path.join(dir, files().find(f => /ספר/.test(f))), 'utf8'))
    ok('in the shared format', saved.kind === 'ktav-layout' && saved.v === 1 && saved.base === 'regular' && saved.layout.page.w === 170 && saved.style.body.lh === 1.7 && saved.layout.sections.every(x => Array.isArray(x.roles) && !x.systems), saved.layout?.page)
    ok('chosen in the list', (await list()).value === 'my:' + saved.id, await list())
    await pick('sa'); await pick('my:' + saved.id)
    ok('comes back as it was', await pane.evaluate(() => { const v = RoshemPane.settings.values; return v.template === 'regular' && v.lh === 1.7 && v.w === 170 && v.top === 31 }))

    // תבניות שהמנוע של רושם מייצר בעצמו, לכל סוג
    const made = await pane.evaluate(async () => {
      const [m, y] = await Promise.all([import(new URL('roshem/doc/model.js', location.href)), import(new URL('roshem/doc/mylayout.js', location.href))]), out = {}
      for (const base of Object.keys(m.TEMPLATES)) {
        const meta = m.newDocMeta('x')
        meta.layout = m.templateLayout(base, meta.systems)
        m.ensureSystemsAssigned(meta)
        meta.layout.page.top = 33
        meta.layout.body.columns = 2
        out[base] = JSON.stringify(y.layoutToRecord(meta, 'מרושם ' + base))
      }
      return out
    })
    console.log('     bases of the engine: ' + Object.keys(made).join(' '))
    const n = files().length
    for (const [base, text] of Object.entries(made)) {
      await openFile(text)
      const r = await pane.evaluate(() => ({ t: RoshemPane.settings.values.template, top: RoshemPane.settings.values.top, pages: RoshemPane.result.pages.length, state: document.getElementById('state').textContent }))
      ok('a template from Roshem: ' + base, r.t === base && r.top === 33 && r.pages > 0 && !/נכשל/.test(r.state), r)
      await shot('t-' + base)
    }
    ok('each one is in the folder', files().length === n + Object.keys(made).length, files())

    // מה שתוכנה אחרת שמרה לעצמה נשאר בקובץ
    const foreign = { ...JSON.parse(made.regular), id: 'ofword01', name: 'של תוכנה אחרת', app: { 'roshem-wordcraft': { v: 1, keep: 7 } }, style: { v: 1, body: { size: 15, lh: 1.35 }, headings: { 1: { num: 'custom', numBefore: 'סימן', numForm: 'heb', numAfter: ':', size: 500 } }, future: 'x', marks: [{ role: 'main', n: 0, mark: 'paren-heb', label: 'heb' }] } }
    fs.writeFileSync(path.join(dir, 'x-ofword01.ktlayout'), '\ufeff' + JSON.stringify(foreign))
    await page.evaluate(() => dispatchEvent(new Event('focus')))
    ok('a file of another program shows up when coming back to the window', await until(async () => (await list()).mine.some(([v]) => v === 'my:ofword01')))
    await pick('my:ofword01')
    ok('with its text size and line height', await pane.evaluate(() => RoshemPane.settings.values.size === 15 && RoshemPane.settings.values.lh === 1.35))
    ok('and its own heading numbers', await pane.evaluate(() => { const h = RoshemPane.settings.values.heads[1]; return h.num === 'custom' && h.numBefore === 'סימן' && h.size === 0 && /סימן א['׳]?:|סימן א:/.test(document.getElementById('pages').textContent) }), await pane.evaluate(() => [RoshemPane.settings.values.heads[1], document.querySelector('#pages h1')?.outerHTML.slice(0, 300)]))
    ok('the letter beside the note can differ from the mark in the text', await pane.evaluate(() => { const m = [...document.querySelectorAll('#pages .nmark')].map(e => e.textContent.trim()), l = [...document.querySelectorAll('#pages .sl')].map(e => e.textContent.trim()); return m.includes('(א)') && l.includes('א') && !l.includes('(א)') }), await pane.evaluate(() => [[...document.querySelectorAll('#pages .nmark')].slice(0, 4).map(e => e.textContent), [...document.querySelectorAll('#pages .sl')].slice(0, 4).map(e => e.textContent)]))
    await pane.click('#designs'); await wait(150); await page.keyboard.type('של תוכנה אחרת'); await page.keyboard.press('Enter')
    const text = () => { const f = files().find(f => /ofword01/.test(f)); return f ? fs.readFileSync(path.join(dir, f), 'utf8') : '' }
    await until(async () => text().includes('roshem-office'))
    const mine = JSON.parse(text())
    ok('saving it again keeps what the other program wrote', mine.app['roshem-wordcraft']?.keep === 7 && mine.app['roshem-office']?.saved === mine.saved && mine.style.headings[1].numAfter === ':' && mine.style.future === 'x' && mine.style.marks[0].label === 'heb' && files().filter(f => /ofword01/.test(f)).length === 1, [mine.app, files()])
    fs.writeFileSync(path.join(dir, files().find(f => /ofword01/.test(f))), JSON.stringify({ ...mine, saved: '2027-01-01T00:00:00.000Z', style: { ...mine.style, body: { ...mine.style.body, lh: 1.9 } } }))
    await page.evaluate(() => dispatchEvent(new Event('focus'))); await wait(500); await pick('regular'); await pick('my:ofword01')
    ok('a change made there wins over what was kept here', await pane.evaluate(() => RoshemPane.settings.values.lh === 1.9), await pane.evaluate(() => RoshemPane.settings.values.lh))

    const said = () => page.evaluate(() => [...document.querySelectorAll('[role=status], .toast, #toast')].map(e => e.textContent).join('|'))
    const odd = { ...foreign, id: 'oddfont1', name: 'גופן חסר', style: { ...foreign.style, body: { font: 'NoSuchFont Hebrew', size: 13 } }, layout: { ...foreign.layout, marks: { sideHead: { side: 'left', look: 'plain', align: '', color: '', bold: true, mirror: false, font: '', size: 0, at: 'top' } } } }
    await openFile(JSON.stringify(odd))
    ok('a font that is not on this computer is named', /NoSuchFont Hebrew/.test(await said()), await said())
    ok('side headings come with the template', await pane.evaluate(() => RoshemPane.settings.values.side.bold === true && RoshemPane.settings.values.side.at === 'top'))
    const before = files().length
    for (const text of ['{"a":1}', 'לא קובץ', JSON.stringify({ ...foreign, layout: { ...foreign.layout, page: { ...foreign.layout.page, inner: 900 } } })]) await openFile(text)
    ok('a bad file adds nothing', files().length === before && !(await pane.evaluate(() => /נכשל/.test(document.getElementById('state').textContent))))
    const evil = JSON.parse(JSON.stringify(foreign)); evil.id = 'evil0001'; evil.name = 'זדוני'; evil.style.body.font = 'x;}</style><script>window.bad=1</script>'; evil.layout.page.look = '"><img src=x onerror=bad=1>'
    await openFile(JSON.stringify(evil))
    ok('text that is not a font does not reach the page', await pane.evaluate(() => !window.bad && !/onerror|window\.bad/.test(document.getElementById('pages').innerHTML + JSON.stringify(RoshemPane.settings.values))))
    await openFile(JSON.stringify({ format: 'ktav-layout', templates: [made.sa, made.mb].map(t => ({ ...JSON.parse(t), name: 'רשימה' })) }))
    ok('a file with two templates', files().length === before + 3, files())

    // טקסט מקביל: ההערה מול הפסקה שלה, וכותבים בתוך העמוד
    await pick('parallel')
    ok('parallel text: a note stands beside its paragraph', await pane.evaluate(() => { const b = document.querySelectorAll('#pages .flow-parallel'); return b.length > 2 && !/נכשל/.test(document.getElementById('state').textContent) }))
    const ed = page.frames().find(f => /documenteditor/.test(f.url()))
    const spot = await pane.evaluate(() => { const b = document.querySelectorAll('#pages .page p.blk')[1].getBoundingClientRect(); return [b.left + b.width / 2, b.top + 8] }), box = await (await pane.frameElement()).boundingBox()
    await page.mouse.click(box.x + spot[0], box.y + spot[1]); await wait(400)
    await page.keyboard.type('זברה')
    ok('writing in its page', await until(() => pane.evaluate(() => /זברה/.test(document.querySelector('#pages .page').textContent))) && (await ed.evaluate(() => { const c = RoshemEditor.cursor().head, t = RoshemEditor.texts(false).find(x => x.id === c.id); return t.text.slice(c.unit - 4, c.unit) })) === 'זברה')
    await settled()

    // משנה ברורה כמו בספר מודפס
    await pick('mb'); await shot('t-mb-plain')
    const look = () => pane.evaluate(() => { const p = RoshemPane.result.pages[0]; return p.textContent.length + '|' + p.innerHTML.length })
    const a = await look()
    await pick('mb:print'); await shot('t-mb-print')
    const b = await look()
    ok('mishna berura, as printed, looks different', a !== b && (await list()).value === 'mb:print', [a, b, await list()])
    await pick('mb')
    ok('and the plain one is as it was', (await look()) === a && (await list()).value === 'mb')

    await pane.evaluate(() => { document.getElementById('designs').click(); const row = [...document.querySelectorAll('.menu .row')].find(r => /ספר א/.test(r.textContent)), b = [...row.querySelectorAll('button')].find(b => b.textContent === 'מחיקה'); b.click(); [...row.querySelectorAll('button')].find(b => b.textContent === 'למחוק?').click() })
    ok('deleting removes the file', await until(() => !files().some(f => /ספר א/.test(f))), files())
    const errors = [...new Set(s.errors)].filter(e => !/404|themes|JSHandle|Permissions policy|service|unload/i.test(e))
    ok('no errors', !errors.length, errors)
  } finally {
    await s.stop()
  }
  process.exitCode = bad ? 1 : 0
})()
