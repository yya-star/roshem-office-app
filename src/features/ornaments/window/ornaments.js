// SPDX-License-Identifier: AGPL-3.0-only
// בחירת עיטור מהספרייה המשותפת (shared/lib/ornaments), והוספה שלו למסמך כתמונה.
// מסגרות, שערים ופינות מקיפים עמוד שלם, ועיטורי כותרת ואות פתיחה עומדים סביב טקסט, ולכן הם לא כאן
import { builder, select } from '../../../shared/dom.js'
import { pref, setPref } from '../../../shared/prefs.js'
import { removeItem } from '../../saved-items/window/items.js'

const KINDS = [
  ['divider', 'מפרידים'],
  ['headpiece', 'עיטורי ראש'],
  ['tailpiece', 'עיטורי סיום'],
  ['medallion', 'מדליונים'],
  ['own', 'העיטורים שלי']
]
const KEY = 'roshem-ornaments'
const DOTS = 600 / 25.4 // נקודות למ״מ, כמו בדפוס
const LEAST = 5
const address = svg => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
/** @returns {[number, number]} במ״מ */
const sizeOf = svg => /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg).slice(1).map(Number)

/** העיטור כתמונת PNG: כל גרסה של Word מציגה אותה, וגם העימוד */
async function paint(svg, w, h) {
  const image = new Image(),
    canvas = document.createElement('canvas')
  canvas.width = Math.round(w * DOTS)
  canvas.height = Math.max(1, Math.round(h * DOTS))
  // הגודל שכתוב ב־SVG הוא במ״מ. הדפדפן מצייר אותו לפי הגודל הזה, ולכן הוא נכתב כאן בנקודות
  image.src = address(svg.replace(/width="[^"]*" height="[^"]*"/, `width="${canvas.width}" height="${canvas.height}"`))
  await image.decode()
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}

/** @param {{ editor: () => any, toast: (t: string) => void, back: () => void }} on @returns {() => Promise<void>} */
export function createOrnaments(on) {
  const el = builder(document)
  return async function open() {
    // הציורים גדולים, ונטענים רק כשצריך
    const { ornamentSvg, choices } = await import('../../../shared/lib/ornaments/draw.js'),
      { ownOrnaments } = await import('./own.js'),
      library = choices(),
      most = Math.floor(on.editor().columnWidth()),
      kept = { kind: 'divider', color: '#000000', ...JSON.parse(pref(KEY) || 'null') }
    const draw = id => ornamentSvg(id, { w: most, h: most }, { color: kept.color })
    const mine = () =>
      ownOrnaments().catch(e => {
        console.error(e)
        on.toast('לא ניתן לגשת לעיטורים השמורים. ' + e.message)
        return []
      })
    let own = await mine(),
      chosen = null
    const grid = el('div', { class: 'ornament-list', role: 'listbox', 'aria-label': 'עיטורים' }),
      width = el('input', { type: 'number', min: LEAST, max: most, step: 1, 'aria-label': 'רוחב במ״מ', oninput: () => (add.disabled = !fits()) }),
      add = el('button', { type: 'button', value: 'ok', onclick: () => insert() }, 'הוספה'),
      drop = el('button', { type: 'button', hidden: true, onclick: () => remove() }, 'הסרה מהרשימה'),
      where = el('p', { class: 'scope', hidden: true }, 'עיטור חדש מוסיפים בתוכנת רושם, מקובץ SVG, והוא מופיע גם כאן.')
    const fits = () => !!chosen && +width.value >= LEAST && +width.value <= most
    function choose(o) {
      chosen = o
      for (const b of grid.children) b.setAttribute('aria-selected', String(!!o && b.value === o.id))
      width.value = o ? Math.round(sizeOf(draw(o.id))[0]) : ''
      drop.hidden = !o?.entry
      add.disabled = !fits()
    }
    function show() {
      const list = [...library, ...own].filter(o => o.kind === kept.kind)
      where.hidden = kept.kind !== 'own'
      grid.replaceChildren(...list.map(o => o.newer ? el('button', { type: 'button', class: 'ornament', disabled: true, title: o.name + ' (נשמר בגרסה חדשה יותר)' }, o.name) : el('button', { type: 'button', class: 'ornament', role: 'option', title: o.name, value: o.id, onclick: () => choose(o), ondblclick: () => insert() }, el('img', { src: address(draw(o.id)), alt: o.name }))))
      const ready = list.filter(o => !o.newer)
      choose(ready.find(o => o.id === chosen?.id) || ready[0] || null)
    }
    async function remove() {
      const { name, entry } = chosen
      if (!confirm(`"${name}" יוסר מהרשימה בכל התוכנות של רושם במחשב. במסמכים שהוא כבר נמצא בהם הוא יישאר. להסיר?`)) return
      try {
        on.toast((await removeItem(entry)) ? 'הוסר: ' + name : 'הקובץ של העיטור השתנה בינתיים, ולכן הוא לא הוסר')
      } catch (e) {
        console.error(e)
        on.toast('העיטור לא הוסר. ' + e.message)
      }
      own = await mine()
      show()
    }
    async function insert() {
      if (!fits()) return
      add.disabled = true
      const svg = draw(chosen.id),
        [w, h] = sizeOf(svg),
        wide = +width.value,
        high = (h * wide) / w
      setPref(KEY, JSON.stringify(kept))
      dialog.close()
      try {
        if (!(await on.editor().addPicture(await paint(svg, wide, high), wide, high))) on.toast('העיטור לא נוסף')
      } catch (e) {
        console.error(e)
        on.toast('העיטור לא נוסף. ' + e.message)
      }
      on.back()
    }
    const dialog = el(
      'dialog',
      { class: 'tool ornaments' },
      el('h2', {}, 'עיטור'),
      el('label', {}, 'סוג', select(el, KINDS, kept.kind, v => {
        kept.kind = v
        show()
      })),
      grid,
      where,
      el('label', {}, `רוחב במ״מ (עד ${most})`, width),
      el('label', {}, 'צבע', el('input', { type: 'color', value: kept.color, onchange: e => {
        kept.color = e.target.value
        show()
      } })),
      el('p', { class: 'scope' }, 'העיטור נכנס כתמונה, בשורה משלו אחרי הפסקה של הסמן. בהערה ובטבלה – במקום הסמן.'),
      el('div', { class: 'ends' }, add, el('button', { type: 'button', onclick: () => dialog.close() }, 'ביטול'), drop)
    )
    dialog.addEventListener('close', () => {
      dialog.remove()
      on.back()
    })
    show()
    document.body.append(dialog)
    dialog.showModal()
  }
}
