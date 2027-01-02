// SPDX-License-Identifier: AGPL-3.0-only
// רשימות החלפה: כמה החלפות בשם אחד. החלון בוחר, עורך ושומר; הביצוע עצמו נמסר מבחוץ
import { builder } from '../../../shared/dom.js'
import { changeItem, newItem } from '../../../shared/lib/useritems.js'
import { listItems, newId, removeItem, saveItem } from './items.js'

const KIND = 'replacements'
const CHECKS = [
  ['word', 'מילה שלמה'],
  ['nikud', 'התעלמות מניקוד'],
  ['wild', 'תווים כלליים']
]

/** @param {{ toast: (t: string) => void, back: () => void, run: (pairs: any[]) => { count: number, skipped: string[] } }} on @returns {() => Promise<void>} */
export function createLists(on) {
  const el = builder(document)
  const failed = e => {
    console.error(e)
    on.toast('לא ניתן לגשת לרשימות ההחלפה. ' + e.message)
  }

  return async function open() {
    let entries = [],
      entry = null, // הרשימה שנבחרה; null – רשימה חדשה
      pairs = [],
      saved = ''
    const filled = () => pairs.filter(p => p.find || p.replace),
      now = () => JSON.stringify([name.value.trim(), filled()]),
      mayLeave = () => now() === saved || confirm('השינויים ברשימה לא נשמרו. להמשיך בלי לשמור?')
    const button = (text, title, onclick, more) => el('button', { type: 'button', title, onclick, ...more }, text)

    const picker = el('select', { 'aria-label': 'רשימה', onchange: () => {
        const to = entries.find(e => e.file === picker.value) || null
        if (mayLeave()) choose(to)
        else picker.value = entry?.file || ''
      } }),
      name = el('input', { type: 'text', class: 'list-name', maxLength: 60, placeholder: 'שם הרשימה', 'aria-label': 'שם הרשימה' }),
      drop = button('מחיקת הרשימה', '', () => remove().catch(failed)),
      rows = el('div', { class: 'list-rows' }),
      unread = el('p', { class: 'scope', hidden: true })

    function row(pair, i) {
      const n = `, שורה ${i + 1}`
      // סימני התבנית מתהפכים בשדה מימין לשמאל, כמו בחלון החיפוש
      const dir = () => (pair.options?.wild ? 'ltr' : 'auto')
      const text = (key, label) => el('input', { type: 'text', dir: dir(), value: pair[key] || '', placeholder: label, 'aria-label': label + n, spellcheck: false, oninput: e => (pair[key] = e.target.value) })
      const check = ([key, label]) => el('label', {}, el('input', { type: 'checkbox', checked: pair.options?.[key] === true, onchange: e => {
        const { [key]: _, ...rest } = pair.options || {}
        pair.options = e.target.checked ? { ...rest, [key]: true } : rest
        if (!Object.keys(pair.options).length) delete pair.options
        for (const input of fields) input.dir = dir()
      } }), label)
      const fields = [text('find', 'חיפוש'), text('replace', 'החלפה ב…')]
      const move = d => () => {
        ;[pairs[i], pairs[i + d]] = [pairs[i + d], pairs[i]]
        paint()
      }
      return el(
        'div',
        { class: 'list-row' },
        el('input', { type: 'checkbox', checked: !pair.off, title: 'לבצע את ההחלפה הזו', 'aria-label': 'לבצע' + n, onchange: e => {
          if (e.target.checked) delete pair.off
          else pair.off = true
        } }),
        ...fields,
        el('span', { class: 'list-checks' }, CHECKS.map(check)),
        button('↑', 'למעלה', move(-1), { disabled: !i, 'aria-label': 'למעלה' + n }),
        button('↓', 'למטה', move(1), { disabled: i === pairs.length - 1, 'aria-label': 'למטה' + n }),
        button('✕', 'הסרת השורה', () => {
          pairs.splice(i, 1)
          paint()
        }, { 'aria-label': 'הסרה' + n })
      )
    }
    function paint() {
      if (!pairs.length) pairs.push({ find: '', replace: '' })
      rows.replaceChildren(...pairs.map(row))
    }
    function choose(to) {
      entry = to
      name.value = to ? to.item.name : ''
      pairs = to ? structuredClone(to.item.data.pairs) : []
      picker.value = to?.file || ''
      drop.hidden = !to
      saved = now()
      paint()
    }
    async function load() {
      const all = await listItems(KIND)
      entries = all.entries
      picker.replaceChildren(el('option', { value: '' }, 'רשימה חדשה'), ...entries.map(e => el('option', { value: e.file, disabled: e.state !== 'ok' }, e.item.name + (e.state === 'ok' ? '' : ' (נשמרה בגרסה חדשה יותר)'))))
      unread.hidden = !all.unread
      unread.textContent = `עוד ${all.unread} קבצים בתיקייה לא הוצגו`
    }

    async function save() {
      const title = name.value.trim(),
        data = { pairs: filled() }
      if (!title) {
        name.focus()
        return on.toast('כתבו שם לרשימה')
      }
      const { file, copied } = await saveItem(entry, entry ? changeItem(entry.item, { name: title, data }) : newItem(KIND, newId(), title, data))
      await load()
      choose(entries.find(e => e.file === file) || null)
      on.toast(copied ? 'הרשימה השתנתה בינתיים בתוכנה אחרת. השינוי שלכם נשמר לצידה, עם "(עותק)" בשם' : 'הרשימה נשמרה: ' + title)
    }
    async function remove() {
      const title = entry.item.name
      if (!confirm(`"${title}" תימחק מכל התוכנות של רושם במחשב. למחוק?`)) return
      const gone = await removeItem(entry)
      await load()
      choose(null)
      on.toast(gone ? 'נמחקה: ' + title : 'הרשימה השתנתה בינתיים בתוכנה אחרת, ולכן לא נמחקה')
    }
    function replace() {
      const { count, skipped } = on.run(pairs)
      on.toast((count ? `${count} החלפות. Ctrl+Z מבטל את כולן` : 'לא נמצא מה להחליף') + (skipped.length ? '. לא בוצעו – ' + skipped.join('; ') : ''))
    }

    const dialog = el(
      'dialog',
      { class: 'tool lists' },
      el('h2', {}, 'רשימות החלפה'),
      el('div', { class: 'list-top' }, picker, name, drop),
      el('p', {}, 'ההחלפות מתבצעות לפי הסדר, בגוף ובהערות, וכל אחת על התוצאה של הקודמת.'),
      rows,
      button('הוספת שורה', '', () => {
        pairs.push({ find: '', replace: '' })
        paint()
        rows.lastElementChild.querySelector('input[type=text]').focus()
      }),
      unread,
      el('div', { class: 'ends' }, button('החלפה בחיבור', '', replace, { value: 'ok' }), button('שמירת הרשימה', '', () => save().catch(failed)), button('סגירה', '', () => mayLeave() && dialog.close()))
    )
    dialog.addEventListener('cancel', e => {
      if (!mayLeave()) e.preventDefault()
    })
    dialog.addEventListener('close', () => {
      dialog.remove()
      on.back()
    })
    try {
      await load()
    } catch (e) {
      failed(e)
    }
    choose(entries.find(e => e.state === 'ok') || null)
    document.body.append(dialog)
    dialog.showModal()
  }
}
