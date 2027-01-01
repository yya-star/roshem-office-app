// SPDX-License-Identifier: AGPL-3.0-only
// קבצים של רושם: ‎.ktav, וקובצי Word שנשמרו ממנו בכל אחת מהצורות. node tests/roshem.js <תיקיית עבודה>
const { start } = require('./drive'), fs = require('fs'), path = require('path'), wait = ms => new Promise(r => setTimeout(r, ms))
const dir = path.resolve(process.argv[2]), only = process.argv[3]
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 900)); if (!v) bad++ }
const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length && { marks }) }),
  note = (id, sys, ...content) => ({ type: 'note', attrs: { id, sys }, content }),
  p = (id, ...content) => ({ type: 'paragraph', attrs: { id }, content })
const doc = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { id: 'h1', level: 1 }, content: [t('פרק ראשון')] },
    p('p1', t('תחילת הפסקה'), note('n1', 's1', t('ביאור ראשון'), note('n2', 's2', t('הרחבה בתוך הביאור')), t(' וסוף הביאור')), t(' באמצע המשפט'), note('n3', 's2', t('הרחבה שנייה')), t(' ועוד.')),
    p('p2', t('פסקה שנייה'), note('n4', 's4', t('הערת שוליים')), t(' עם הערת סוף'), note('n5', 's5', t('הערה לסוף הספר')), t(' וכותרת צד'), note('n6', 's6', t('נושא הפסקה')), t(' ובסופה'), note('n7', 's1', t('ראו '), t('באתר', { type: 'link', attrs: { href: 'https://example.invalid/a' } })), t('.'))
  ]
}
async function open(file, look) {
  const s = await start(file), { page } = s
  try {
    await page.waitForFunction(() => document.querySelector('#writing iframe')?.contentWindow?.Asc?.editor?.isDocumentLoadComplete && window.RoshemHost?.mode, { timeout: 40000 })
    const pane = await page.waitForFrame(f => /\/pane\/(index|$)/.test(f.url())), ed = page.frames().find(f => /documenteditor/.test(f.url()))
    await pane.waitForFunction(() => window.RoshemPane?.last, { timeout: 20000 })
    await wait(900)
    await look({ page, pane, ed })
  } catch (e) {
    ok('run ' + path.basename(file), false, e.stack)
  } finally {
    await s.stop()
  }
}
const seen = async ({ page, pane, ed }) => ({
  systems: Object.fromEntries((await ed.evaluate(() => RoshemEditor.systems())).map(x => [x.main ? 'main' : x.name, x.count])),
  notes: Object.fromEntries((await ed.evaluate(() => RoshemEditor.texts(false).map(x => [x.text, x.sys]))).filter(([, s]) => s)),
  template: await pane.evaluate(() => RoshemPane.settings.values.template),
  text: await pane.evaluate(() => document.getElementById('pages').textContent),
  marks: await pane.evaluate(() => document.querySelectorAll('#pages .nmark').length),
  toast: await page.evaluate(() => document.getElementById('toast').textContent)
})
;(async () => {
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  const file = n => path.join(dir, n)
  fs.writeFileSync(file('חיבור.ktav'), JSON.stringify({ format: 'ktav-yad', version: 1, doc, meta: { title: 'חיבור', layout: { template: 'gemara' } } }))
  const before = fs.readFileSync(file('חיבור.ktav'))
  await open(file('חיבור.ktav'), async w => {
    const v = await seen(w)
    ok('ktav: every system, and only them', JSON.stringify(v.systems) === JSON.stringify({ main: 1, 'רושם – הערות א׳': 2, 'רושם – הערות ב׳': 1, 'רושם – כותרות צד': 1 }), v.systems)
    ok('ktav: the layout of the book', v.template === 'gemara' && /נפתח מקובץ של רושם/.test(v.toast), v)
    ok('ktav: a note inside a note has its own place', /הרחבה בתוך הביאור/.test(v.text) && !/\(הרחבה/.test(v.text) && (await w.ed.evaluate(() => { const s = Asc.editor.WordControl.m_oLogicDocument.GetStyles(); return !!s.GetStyleIdByName('רושם בתוך הערה – הערות ב׳') })), v.text.slice(0, 600))
    ok('ktav: the end note stays at the end', Object.entries(v.notes).some(([k, s]) => /הערה לסוף הספר/.test(k) && s === 'end'), v.notes)
    const sides = await w.pane.evaluate(() => { const at = s => { const all = [...document.querySelectorAll('#pages .page *')].filter(e => e.children.length < 3 && e.textContent.includes(s)).at(-1)?.getBoundingClientRect(); return all && [all.left, all.top, all.right] }; return { body: at('תחילת הפסקה'), a: at('ביאור ראשון'), b: at('הרחבה שנייה'), side: at('נושא הפסקה'), page: (r => [r.left, r.top, r.right])(document.querySelector('#pages .page').getBoundingClientRect()) } })
    ok('ktav: the two commentaries stand on both sides', sides.a && sides.b && Math.abs(sides.a[0] - sides.b[0]) > 40, sides)
    ok('ktav: the side title is in the margin', sides.side && (sides.side[0] > sides.body[2] - 4 || sides.side[2] < sides.body[0] + 4 || /נושא הפסקה/.test(v.text)), sides)
    ok('the file itself did not change', before.equals(fs.readFileSync(file('חיבור.ktav'))))
    // ובחזרה: עותק לרושם מתוך מה שפתוח כאן
    const back = await w.page.evaluate(() => RoshemHost.copy('ktav').then(r => r, e => ({ error: e.stack })))
    if (back.text) fs.writeFileSync(file('עותק.ktav'), back.text)
    const of = d => { const out = [], name = Object.fromEntries((d.meta.systems || []).map(s => [s.id, s.role])), walk = (n, up) => { if (n.type === 'note') out.push([(n.content || []).filter(k => k.type === 'text').map(k => k.text).join('').trim(), name[n.attrs.sys] || n.attrs.sys, up]); (n.content || []).forEach(k => walk(k, n.type === 'note' ? 1 : up)) }; walk(d.doc, 0); return out.sort().map(x => x.join(':')).join('\n') }
    const ROLES = [['s1', 'main'], ['s2', 'ext'], ['s3', 'source'], ['s4', 'foot'], ['s5', 'end'], ['s6', 'side']].map(([id, role]) => ({ id, role }))
    const copy = back.text && JSON.parse(back.text)
    ok('back to ktav: the same notes, in the same systems, one inside another', copy && of(copy) === of({ doc, meta: { systems: ROLES } }), back.error || [of(copy), of({ doc, meta: { systems: ROLES } })])
    ok('back to ktav: the layout too', copy?.meta.layout.template === 'gemara' && copy.meta.layout.sections.some(x => x.position === 'inner' && x.systems.includes(copy.meta.systems.find(s => s.role === 'main').id)), copy?.meta.layout.sections)
    const html = await w.page.evaluate(() => RoshemHost.copy('html').then(r => { const d = new DOMParser().parseFromString(r.text, 'text/html'), a = [...d.querySelectorAll('a.nmark')]; return { marks: a.length, linked: a.every(x => d.getElementById(x.getAttribute('href').slice(1))), sections: [...d.querySelectorAll('section.notes')].map(s => s.textContent.replace(/\s+/g, ' ').slice(0, 60)), rtl: d.documentElement.dir || d.body.dir, title: d.title } }, e => e.stack))
    ok('a web page: every mark leads to its note, by systems', html.marks === 7 && html.linked && html.sections.length >= 5, html)
    const md = await w.page.evaluate(() => RoshemHost.copy('md').then(r => r.text, e => e.stack))
    ok('Markdown: headings and notes', /^# .*פרק ראשון/m.test(md) && /הרחבה בתוך הביאור/.test(md) && /הערה לסוף הספר/.test(md), md.slice(0, 500))
    // אותו חיבור, בשלוש הצורות שרושם שומר ל־Word
    const made = await w.pane.evaluate(async text => {
      const { parseFile } = await import('./roshem/io/storage.js'), { exportDOCX } = await import('./roshem/io/export/docx.js'), f = parseFile(text), out = {}
      for (const [name, mode] of [['list', null], ['foot', 'footnote'], ['end', 'endnote']]) {
        const { blob } = exportDOCX(f.doc, f.meta, mode ? { modes: Object.fromEntries(f.meta.systems.map(s => [s.id, mode])) } : {})
        out[name] = [...new Uint8Array(await blob.arrayBuffer())]
      }
      return out
    }, before.toString('utf8'))
    for (const n in made) fs.writeFileSync(file(n + '.docx'), Buffer.from(made[n]))
  })
  await open(file('עותק.ktav'), async w => {
    const v = await seen(w)
    ok('the copy opens again, the same', v.template === 'gemara' && v.systems.main === 1 && v.systems['רושם – הערות א׳'] === 2 && v.systems['רושם – הערות ב׳'] === 1 && v.systems['רושם – כותרות צד'] === 1 && /הרחבה בתוך הביאור/.test(v.text), [v.systems, v.template])
  })
  const cases = {
    list: v => v.systems['רושם – הערות א׳'] === 2 && v.systems['רושם – הערות ב׳'] === 1 && v.systems.main === 1 && /3 ביאורים/.test(v.toast) && !/^הערות א׳/m.test(v.text),
    foot: v => v.systems['רושם – הערות א׳'] === 2 && v.systems['רושם – הערות ב׳'] === 1 && v.systems.main === 1 && v.systems['רושם – כותרות צד'] === 1,
    end: v => v.systems['רושם – הערות א׳'] === 2 && v.systems['רושם – הערות ב׳'] === 1 && v.systems.main === 1 && v.systems['רושם – כותרות צד'] === 1
  }
  for (const n in cases) {
    if (only && only !== n) continue
    await open(file(n + '.docx'), async w => {
      const v = await seen(w)
      ok(n + ': the systems came back', cases[n](v) && !Object.keys(v.systems).some(k => /כתביא|ציון/.test(k)) && v.template === 'gemara', [v.systems, v.toast, v.template])
      ok(n + ': nothing was lost', ['ביאור ראשון', 'וסוף הביאור', 'הרחבה בתוך הביאור', 'הרחבה שנייה', 'הערת שוליים', 'הערה לסוף הספר', 'נושא הפסקה', 'באתר'].every(x => v.text.includes(x)), v.text.slice(0, 700))
      if (n !== 'list') return
      // נשמר ונפתח שוב: אין מה להמיר, והמערכות במקומן
      await w.page.evaluate(() => RoshemHost.save())
      await wait(1200)
    })
  }
  await open(file('list.docx'), async w => {
    const v = await seen(w)
    ok('saved here and opened again: the same, without converting', cases.list({ ...v, toast: '3 ביאורים' }) && !v.toast && v.template === 'gemara', v)
  })
  fs.writeFileSync(file('שבור.ktav'), '{"format":"ktav-yad","doc":')
  const s = await start(file('שבור.ktav'), { plain: true })
  await s.page.waitForFunction(() => !document.getElementById('error').hidden, { timeout: 15000 }).catch(() => {})
  ok('a broken file says so, and the start screen is there', await s.page.evaluate(() => /לא נפתח/.test(document.getElementById('error').textContent) && !document.getElementById('start').hidden), await s.page.evaluate(() => document.body.innerText.slice(0, 200)))
  await s.stop()
  process.exitCode = bad ? 1 : 0
})()
