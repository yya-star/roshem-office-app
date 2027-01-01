// SPDX-License-Identifier: AGPL-3.0-only
import { builder, select } from '../../../shared/dom.js'
import { COLORS } from '../../split-notes/window/split.js'
import { likely, planOf, stylesIn } from './match.js'

const JOIN = [
  ['each', 'כל פסקה היא הערה'],
  ['own', 'פסקה בלי סימן ובלי דיבור המתחיל ממשיכה את הקודמת'],
  ['run', 'כל הרצף הוא הערה אחת']
]
const HOW = { sign: 'במקום הסימן שבטקסט', words: 'אחרי הדיבור המתחיל', end: 'בסוף הפסקה', inline: 'במקום המילים עצמן' }
const SHOWN = 5

const many = (n, one, more) => (n === 1 ? one : `${n} ${more}`)

/** @param {{ editor: any, systems: () => any[], label: (s: any) => string, toast: (t: string) => void, back: () => void }} on */
export function createStyled(on) {
  const el = builder(document),
    arranged = !!on.editor.settings() // לפני שהעימוד רושם במסמך את ההגדרות שלו
  function open() {
    if (on.editor.tracking()) return on.toast('מעקב השינויים דלוק. צריך לכבות אותו לפני שסגנון הופך להערות')
    const blocks = on.editor.texts(true),
      styles = stylesIn(blocks, on.editor.styles())
    if (styles.length < 2) return on.toast('כל הטקסט באותו סגנון, ואין מה להפוך להערות')
    const guess = new Set(likely(blocks, styles).map(s => s.key)),
      to = new Map(), // סגנון ← מזהה של מערכת, או new
      systems = on.systems()
    let join = 'each',
      plan = null
    const count = el('p', { role: 'status' }),
      samples = el('div', { class: 'styled-samples' }),
      go = el('button', { type: 'button', value: 'ok' }, 'להפוך להערות')
    const paint = () => {
      plan = planOf(blocks, new Set(to.keys()), join)
      const { notes, counts } = plan,
        n = notes.length
      go.disabled = !n
      count.textContent = !to.size
        ? 'בוחרים לאיזו מערכת עובר כל סגנון.'
        : [
            n ? `${many(n, 'הערה אחת', 'הערות')}: ${Object.keys(HOW).filter(k => counts[k]).map(k => `${counts[k]} ${HOW[k]}`).join(', ')}.` : 'אין מה להפוך להערות.',
            counts.left && `${many(counts.left, 'קטע אחד יישאר', 'קטעים יישארו')} בטקסט: אין טקסט לפניו, או שיש בו הערה או תמונה.`
          ].filter(Boolean).join(' ')
      // מכל סוג של מקום לפחות דוגמה אחת
      const kinds = Object.keys(HOW).map(k => notes.filter(x => x.how === k)),
        some = []
      for (let i = 0; some.length < SHOWN && kinds.some(k => k[i]); i++) for (const k of kinds) if (k[i] && some.length < SHOWN) some.push(k[i])
      samples.replaceChildren(...some.map(x => el('div', { title: HOW[x.how] }, el('span', {}, x.from > 28 ? '…' + x.b.text.slice(x.from - 28, x.from).replace(/^\S*\s/, '') : x.b.text.slice(0, x.from)), el('b', {}, '●'), el('q', {}, x.paras[0].text.slice(x.skip, x.stop).trim().slice(0, 46)))))
    }
    const rows = styles.map(s => {
      const total = [s.paras && many(s.paras, 'פסקה אחת', 'פסקאות'), s.spans && many(s.spans, 'קטע אחד בשורה', 'קטעים בשורה')].filter(Boolean).join(', ')
      const options = [['', 'נשאר בטקסט'], ['new', `מערכת חדשה: ${s.name}`], ...systems.map(x => [x.id, on.label(x)])],
        same = systems.find(x => on.label(x) === s.name)
      if (guess.has(s.key)) to.set(s.key, same ? same.id : 'new')
      return el('div', { class: 'split-row' }, el('b', { title: total }, s.name, el('small', {}, total)), el('q', {}, s.sample), select(el, options, to.get(s.key) || '', v => {
        v ? to.set(s.key, v) : to.delete(s.key)
        paint()
      }, { 'aria-label': `לאן עובר ${s.name}` }))
    })
    go.onclick = () => {
      const fresh = [],
        sys = new Map()
      for (const [key, v] of to) {
        if (v !== 'new') {
          sys.set(key, v)
          continue
        }
        const { name, look } = styles.find(s => s.key === key)
        sys.set(key, fresh.length)
        fresh.push({ name, color: look.k || COLORS[fresh.length % COLORS.length], font: look.f, size: look.z })
      }
      const n = plan.notes.length
      go.disabled = true
      dialog.close()
      on.toast(on.editor.change(plan.edits(k => sys.get(k)), fresh) ? `${many(n, 'הערה אחת', 'הערות')}. Ctrl+Z מבטל הכול` : 'המסמך לא השתנה')
    }
    const dialog = el('dialog', { class: 'tool styled' },
      el('h2', {}, 'סגנון שהופך להערות'),
      el('p', { class: 'scope' }, 'כשהפירוש כתוב בתוך הטקסט בסגנון משלו, הוא עובר להערות של ממש.'),
      el('div', { class: 'styled-list' }, rows),
      el('label', {}, 'כמה פסקאות פירוש רצופות', select(el, JOIN, join, v => {
        join = v
        paint()
      })),
      count, samples,
      el('div', { class: 'ends' }, go, el('button', { type: 'button', onclick: () => dialog.close() }, 'סגירה'))
    )
    dialog.addEventListener('close', () => {
      dialog.remove()
      on.back()
    })
    paint()
    document.body.append(dialog)
    dialog.showModal()
  }
  /** מסמך שעוד לא סודר ברושם, ויש בו סגנון שנראה כפירוש */
  const hint = () => {
    if (arranged) return ''
    const blocks = on.editor.texts(true),
      [found] = likely(blocks, stylesIn(blocks, on.editor.styles()))
    return found ? `נראה שהסגנון "${found.name}" הוא פירוש שכתוב בתוך הטקסט. להפיכה להערות: רושם › הערות › סגנון שהופך להערות` : ''
  }
  return { open, hint }
}
