// SPDX-License-Identifier: AGPL-3.0-only
// חיפוש בכל קובצי Word ורושם שבתיקייה של המסמך הפתוח. קובץ שנבחר נפתח בחלון נוסף, והמסמך הנוכחי נשאר
import { builder } from '../../../shared/dom.js'

/** @param {{ doc: () => any, editor: any, toast: (t: string) => void, back: () => void }} on */
export function createFolder(on) {
  const el = builder(document)
  function open() {
    if (!on.doc().saved) return on.toast('כדי לחפש בתיקייה, המסמך צריך להיות שמור בה')
    let turn = 0
    const q = el('input', { type: 'search', required: true, value: on.editor.picked().replace(/[\u0002\ufffc\r\n]/g, ' ').trim().slice(0, 80), 'aria-label': 'מה לחפש', placeholder: 'מילים' }),
      state = el('p', { class: 'scope', role: 'status' }, 'בכל קובצי Word ורושם שבתיקייה של המסמך הזה, ובתיקיות שבתוכה. בלי תלות בניקוד'),
      list = el('div', { class: 'folder-list' })
    async function run() {
      const words = q.value.trim(),
        mine = ++turn
      if (!words) return q.focus()
      state.textContent = 'מחפש…'
      list.replaceChildren()
      const found = await fetch(`/api/doc/${on.doc().id}/folder?words=${encodeURIComponent(words)}`).then(r => (r.ok ? r.json() : null)).catch(() => null)
      if (mine !== turn) return
      if (!found) return void (state.textContent = 'החיפוש לא הצליח')
      const { files, unread, dir } = found,
        total = files.reduce((n, f) => n + f.count, 0)
      state.textContent = (files.length ? `${total === 1 ? 'מופע אחד' : total + ' מופעים'} ב${files.length === 1 ? 'קובץ אחד' : `־${files.length} קבצים`}` : 'לא נמצא') + (unread.length ? `. לא נקראו: ${unread.slice(0, 5).join(', ')}${unread.length > 5 ? ` ועוד ${unread.length - 5}` : ''}` : '')
      state.title = dir
      list.replaceChildren(...files.map((f, i) => {
        const places = el('div', { class: 'folder-places', hidden: i > 0 }, f.places.map(p => el('p', {}, p.note && el('small', {}, 'בהערה: '), p.before, el('mark', {}, p.match), p.after)), f.count > f.places.length && el('p', { class: 'scope' }, `ועוד ${f.count - f.places.length}`))
        return el('section', {},
          el('div', { class: 'folder-file' },
            el('button', { type: 'button', class: 'folder-name', 'aria-expanded': String(!i), onclick: e => {
              places.hidden = !places.hidden
              e.currentTarget.setAttribute('aria-expanded', String(!places.hidden))
            } }, f.name, f.dir !== '.' && el('small', {}, ' ' + f.dir), el('small', {}, ` (${f.count})`)),
            el('button', { type: 'button', onclick: async () => {
              const ok = (await fetch('/api/beside', { method: 'POST', body: f.path }).catch(() => null))?.ok
              on.toast(ok ? 'נפתח בחלון נוסף' : 'הקובץ לא נפתח')
            } }, 'פתיחה')),
          places)
      }))
    }
    const dialog = el('dialog', { class: 'tool folder' }, el('h2', {}, 'חיפוש בכל הקבצים שבתיקייה'),
      el('form', { onsubmit: e => {
        e.preventDefault()
        run()
      } }, q, el('button', { type: 'submit' }, 'חיפוש')),
      state, list, el('div', { class: 'ends' }, el('button', { type: 'button', onclick: () => dialog.close() }, 'סגירה')))
    dialog.addEventListener('close', () => {
      turn++
      dialog.remove()
      on.back()
    })
    document.body.append(dialog)
    dialog.showModal()
    q.select()
    if (q.value) run()
  }
  return { open }
}
