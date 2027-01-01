// SPDX-License-Identifier: AGPL-3.0-only
// אזהרה לפני הדפסה כשיש פריטים שלא מוצגים בעימוד. חלון של הדף עצמו: את confirm הדפדפן יכול לחסום בתוך מסגרת
import { builder } from '../../../shared/dom.js'

const MOST = 10 // מספרי עמודים בהודעה

/** @param {(number | null)[]} pages העמוד של כל פריט, מ־0. ‏null – לא ידוע */
export function unseenText(pages) {
  const count = pages.length,
    known = pages.includes(null) ? [] : [...new Set(pages)].sort((a, b) => a - b).map(p => p + 1),
    where = known.length ? ` (עמ׳ ${known.slice(0, MOST).join(', ')}${known.length > MOST ? ' ועוד' : ''})` : ''
  return (count === 1 ? 'פריט אחד לא מוצג' : `${count} פריטים לא מוצגים`) + ' בעימוד' + where
}

let open = false
/** @param {(number | null)[]} pages @returns {Promise<boolean | null>} האם להדפיס בכל זאת. ‏null – החלון כבר פתוח */
export function askUnseen(pages) {
  if (open) return Promise.resolve(null)
  open = true
  const el = builder(document),
    print = el('button', { value: 'ok' }, 'להדפיס בכל זאת'),
    dialog = el('dialog', { class: 'ask', 'aria-labelledby': 'ask-what' },
      el('form', { method: 'dialog' },
        el('p', { id: 'ask-what' }, unseenText(pages)),
        el('p', {}, pages.length === 1 ? 'תמונה או צורה שלא הצלחנו להציג. היא לא תופיע גם בהדפסה.' : 'תמונות או צורות שלא הצלחנו להציג. הן לא יופיעו גם בהדפסה.'),
        el('div', { class: 'ends' }, print, el('button', { value: '' }, 'ביטול'))))
  return new Promise(done => {
    dialog.addEventListener('close', () => {
      open = false
      dialog.remove()
      done(dialog.returnValue === 'ok')
    })
    document.body.append(dialog)
    dialog.showModal()
    // ההדפסה יכולה להתחיל מהסרגל של העורך, והמקלדת צריכה להגיע לכאן
    window.focus()
    print.focus()
  })
}
