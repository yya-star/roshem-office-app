// SPDX-License-Identifier: AGPL-3.0-only
// שתי חלוניות בסרגל הצד: רשימת ההערות, ובדיקה לפני הדפסה
import { builder, select } from '../../../shared/dom.js'
import { findings } from './findings.js'

const SHOWN = 400
const plain = t => t.replace(/[\u0002\ufffc\r\n\f\v]/g, ' ').trim()

/** @param {any} frame @param {{ editor: any, texts: () => any[], systems: () => any[], label: (s: any) => string, go: (from: any, to?: any) => void, fonts: any[], issues: () => string[] }} on */
export function createNotes(frame, on) {
  const el = builder(frame.document)
  let open = false,
    timer = 0
  const o = { sys: '', empty: false, here: false }
  const q = el('input', { type: 'text', class: 'rf-input', placeholder: 'חיפוש בהערות', 'aria-label': 'חיפוש בהערות', oninput: () => later() }),
    systems = el('select', { 'aria-label': 'מערכת', onchange: e => {
      o.sys = e.target.value
      paint()
    } }),
    count = el('span', { class: 'rf-count', role: 'status' }),
    list = el('div', { class: 'rf-list' })
  const tick = (key, text) => el('label', { class: 'rf-tick' }, el('input', { type: 'checkbox', onchange: e => {
    o[key] = e.target.checked
    paint()
  } }), text)
  const box = el('div', { class: 'roshem-panel', dir: 'rtl' }, el('h3', {}, 'רשימת ההערות'), el('div', { class: 'rf-row' }, q), el('div', { class: 'rf-row' }, systems), el('div', { class: 'rf-ticks' }, tick('here', 'רק של הפסקה שבסמן'), tick('empty', 'רק ריקות')), el('div', { class: 'rf-row rf-bar' }, count), list)

  function paint() {
    if (!open) return
    const blocks = on.texts(),
      known = on.systems(),
      options = [['', 'כל המערכות'], ...known.map(s => [s.id, on.label(s)])]
    if (!options.some(x => x[0] === o.sys)) o.sys = ''
    systems.replaceChildren(...select(el, options, o.sys).children)
    systems.value = o.sys
    const at = on.editor.cursor()?.head.id,
      owner = new Map(blocks.flatMap(b => b.notes.map(([, id]) => [id, b.id]))),
      here = owner.get(at) || at,
      words = q.value.trim(),
      numbers = {},
      rows = []
    for (const b of blocks) {
      if (!b.sys) continue
      const n = (numbers[b.sys] = (numbers[b.sys] || 0) + 1),
        text = plain(b.text)
      if ((o.sys && b.sys !== o.sys) || (o.empty && text) || (o.here && owner.get(b.id) !== here) || (words && !text.includes(words))) continue
      rows.push([b, n, text])
    }
    count.textContent = rows.length === 1 ? 'הערה אחת' : `${rows.length} הערות`
    list.replaceChildren(
      ...rows.slice(0, SHOWN).map(([b, n, text]) => {
        const s = known.find(x => x.id === b.sys)
        const e = el('button', { type: 'button', class: 'rf-hit' + (b.id === at ? ' cur' : ''), onclick: () => on.go({ id: b.id, unit: 0 }) }, el('small', {}, `${s ? on.label(s) : 'הערת סיום'} ${n} `), text.slice(0, 160) || el('i', {}, 'ריקה'))
        e.style.borderInlineStart = '3px solid ' + (s?.color || '#888')
        return e
      }),
      ...(rows.length > SHOWN ? [el('p', { class: 'rf-section' }, `מוצגות ${SHOWN} הראשונות. חיפוש יצמצם את הרשימה`)] : [])
    )
  }
  const later = () => {
    clearTimeout(timer)
    timer = setTimeout(paint, 300)
  }
  return {
    box,
    show: () => {
      open = true
      paint()
    },
    hide: () => (open = false),
    changed: () => open && later()
  }
}

export function createCheck(frame, on) {
  const el = builder(frame.document),
    list = el('div', { class: 'rf-list' }),
    count = el('span', { class: 'rf-count', role: 'status' })
  let turn = 0
  const button = (label, title, act) => el('button', { type: 'button', class: 'rf-btn', title, onclick: act }, label)
  /** תיקון בלחיצה. מה שנבדק היה נכון לרגע הבדיקה, ולכן אחרי שינוי במסמך בודקים שוב במקום לתקן במקום הלא נכון */
  const fix = (at, act, font) => async () => {
    if (font) await on.editor.loadFonts([font])
    if (on.editor.edits() !== at) on.toast('המסמך השתנה מאז הבדיקה, והיא רצה עכשיו שוב')
    else if (!act()) on.toast('התיקון לא בוצע: המסמך פתוח לקריאה בלבד, או שהמקום נעול')
    run()
  }
  /** מעבר למקום. אם הפסקה השתנתה מאז הבדיקה, מה שנמצא מחופש בה שוב, ובלי למצוא אותו עומדים בראשה ולא מסמנים מילים אחרות */
  const visit = (at, f, was) => {
    let [from, to] = [f.from, f.to]
    if (on.editor.edits() !== at) {
      const now = on.texts(false).find(b => b.id === f.id)?.text
      if (now === undefined) return run()
      const near = Math.max(0, from - 4),
        moved = [near, near + now.length - was.length].find(i => now.startsWith(was.slice(near, to + 4), i))
      ;[from, to] = moved === undefined ? [0, 0] : [from + moved - near, to + moved - near]
    }
    on.go({ id: f.id, unit: from }, { id: f.id, unit: to })
  }
  async function run() {
    const mine = ++turn,
      at = on.editor.edits(),
      blocks = on.texts(true),
      textOf = new Map(blocks.map(b => [b.id, b.text])),
      groups = await findings({ blocks, fonts: on.fonts, pictures: on.editor.pictures(), style: on.editor.headStyle })
    if (mine !== turn) return
    const pages = on.issues(),
      total = pages.length + groups.reduce((n, g) => n + g.items.length, 0)
    count.textContent = !total ? 'הכול תקין' : total === 1 ? 'דבר אחד לבדוק' : `${total} דברים לבדוק`
    const change = edits => () => on.editor.change(edits())
    list.replaceChildren(
      ...(pages.length ? [el('div', { class: 'rf-section' }, 'בעימוד'), ...pages.map(t => el('p', {}, t))] : []),
      ...groups.flatMap(({ name, tip, all, items }) => [
        el('div', { class: 'rf-section rf-row', title: tip || '' }, el('span', { class: 'rf-count' }, `${name} (${items.length})`), all && button(all.label, 'אפשר לבטל ב־Ctrl+Z', fix(at, change(all.edits), all.font))),
        ...items.slice(0, 60).map(f => {
          const hit = el('button', { type: 'button', class: 'rf-hit', onclick: () => visit(at, f, textOf.get(f.id)) }, f.text.trim() || 'למעבר למקום')
          if (!f.fix) return hit
          const { label, edits, resize } = f.fix
          return el('div', { class: 'rf-fixable' }, hit, button(label, 'אפשר לבטל ב־Ctrl+Z', fix(at, edits ? change(edits) : () => on.editor.resizeImage({ id: f.id, unit: f.from }, resize))))
        }),
        ...(items.length > 60 ? [el('p', {}, `ועוד ${items.length - 60}`)] : [])
      ])
    )
  }
  const box = el('div', { class: 'roshem-panel', dir: 'rtl' }, el('h3', {}, 'בדיקה לפני הדפסה'), el('div', { class: 'rf-row rf-bar' }, count, el('button', { type: 'button', class: 'rf-btn', onclick: run }, 'בדיקה מחדש')), list)
  return { box, show: run, hide: () => {}, run }
}
