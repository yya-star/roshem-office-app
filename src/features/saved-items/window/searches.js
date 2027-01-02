// SPDX-License-Identifier: AGPL-3.0-only
// "שמורים" בחלון החיפוש: שמירה של החיפוש שבשדות, טעינה ומחיקה
import { builder } from '../../../shared/dom.js'
import { allOptions, changeItem, itemOptions, newItem } from '../../../shared/lib/useritems.js'
import { listItems, newId, removeItem, saveItem } from './items.js'

/**
 * @param {any} frame החלון של העורך
 * @param {{ button: any, toast: (t: string) => void, now: () => { find: string, replace?: string, options: any, format: boolean }, load: (data: any) => void, lists: () => void }} on
 */
export function createSaved(frame, on) {
  const el = builder(frame.document),
    box = el('div', { class: 'rf-format rf-saved', hidden: true }),
    name = el('input', { type: 'text', dir: 'auto', class: 'rf-input', placeholder: 'שם לחיפוש שבשדות', 'aria-label': 'שם לחיפוש שבשדות', maxLength: 60, autocomplete: 'off', onkeydown: e => {
      if (e.key !== 'Enter') return
      e.preventDefault()
      e.stopPropagation()
      act(keep)
    } })
  const toggle = on.button('שמורים', 'חיפושים שמורים, משותפים לתוכנות של רושם במחשב', () => {
    box.hidden = !box.hidden
    toggle.setAttribute('aria-expanded', String(!box.hidden))
    if (!box.hidden) act(async () => {})
  }, { class: 'rf-btn rf-toggle', 'aria-expanded': 'false' })

  /** אחרי כל פעולה הרשימה נקראת שוב: תוכנה אחרת יכולה לשנות את התיקייה */
  async function act(what) {
    try {
      await what()
      paint(await listItems('search'))
    } catch (e) {
      console.error(e)
      on.toast('לא ניתן לגשת לחיפושים השמורים. ' + e.message)
    }
  }
  let own = []
  function paint({ entries, unread }) {
    own = entries.filter(e => e.state === 'ok')
    const rows = [
      ...entries.map(e => {
        const known = e.state === 'ok'
        return el(
          'div',
          { class: 'rf-row' },
          on.button(e.item.name + (known ? '' : ' (נשמר בגרסה חדשה יותר)'), known ? 'טעינת החיפוש: ' + e.item.data.find : '', () => on.load({ ...e.item.data, options: allOptions(e.item.data.options) }), { class: 'rf-btn rf-name', disabled: !known }),
          known ? on.button('✕', 'מחיקה', () => act(() => drop(e)), { 'aria-label': 'מחיקה: ' + e.item.name }) : null
        )
      }),
      entries.length ? null : el('small', {}, 'עוד אין חיפושים שמורים.'),
      unread ? el('small', {}, `עוד ${unread} קבצים בתיקייה לא הוצגו`) : null,
      el('div', { class: 'rf-row' }, name, on.button('שמירה', 'שמירת החיפוש שבשדות: הטקסט, ההחלפה והאפשרויות', () => act(keep))),
      on.button('רשימות החלפה…', 'כמה החלפות בשם אחד, שמתבצעות ומתבטלות יחד', on.lists)
    ]
    box.replaceChildren(...rows.filter(Boolean))
  }

  async function keep() {
    const { find, replace, options, format } = on.now(),
      title = name.value.trim()
    if (options.regex) return on.toast('חיפוש בביטוי רגולרי לא נשמר. אפשר לשמור חיפוש בתווים כלליים')
    if (!find) return on.toast('אין מה לשמור: שדה החיפוש ריק')
    if (!title) return name.focus()
    const old = own.find(e => e.item.name === title)
    if (old && !confirm(`כבר יש חיפוש בשם "${title}". להחליף אותו?`)) return
    const { copied } = await saveItem(old || null, changeItem(old?.item || newItem('search', newId(), title, {}), { data: { find, replace, options: itemOptions(options) } }))
    name.value = ''
    on.toast(copied ? 'החיפוש הזה השתנה בינתיים בתוכנה אחרת. השינוי שלכם נשמר לצידו, עם "(עותק)" בשם' : 'החיפוש נשמר: ' + title + (format ? '. העיצוב שנבחר לא נשמר' : ''))
  }
  async function drop(entry) {
    const title = entry.item.name
    if (!confirm(`"${title}" יימחק מכל התוכנות של רושם במחשב. למחוק?`)) return
    on.toast((await removeItem(entry)) ? 'נמחק: ' + title : 'החיפוש השתנה בינתיים בתוכנה אחרת, ולכן לא נמחק')
  }
  return { box, toggle }
}
