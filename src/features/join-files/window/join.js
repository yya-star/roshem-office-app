// SPDX-License-Identifier: AGPL-3.0-only
// הוספת כמה קבצים לחיבור: בוחרים, מסדרים, וקובעים אם שם הקובץ יהיה כותרת
import { builder } from '../../../shared/dom.js'
import { valueOf } from '../../../shared/hebrew.js'
import { restore } from '../../roshem-files/window/import.js'

/** "סימן יב" לפני "סימן קכ": לפי המספר שבשם, באותיות או בספרות, ואם אין – לפי האלף־בית
 * @param {{ name: string }[]} files */
export function inOrder(files) {
  const key = ({ name }) => {
    const words = name.split(/[\s_.,()-]+/).filter(Boolean),
      // המילה האחרונה שהיא מספר. מילה של ממש, כמו "מבוא", אינה מספר גם כשהאותיות שלה יורדות
      n = words.map(w => (/^\d+$/.test(w) || w.length < 3 || /["'׳״]/.test(w) ? valueOf(w) : 0)).filter(Boolean).at(-1)
    return n || 0
  }
  return [...files].sort((a, b) => key(a) - key(b) || a.name.localeCompare(b.name, 'he', { numeric: true }))
}

/** @param {{ doc: () => any, editor: any, pane: string, toast: (t: string) => void, back: () => void }} on */
export function createJoin(on) {
  const el = builder(document)

  /** @param {any[]} list id, name, roshem @param {{ title: boolean, page: boolean, end: boolean }} how @returns {Promise<string[]>} מה שלא נוסף */
  async function add(list, how) {
    const files = [],
      failed = []
    for (const f of list) {
      try {
        if (f.roshem) await restore(on.pane, f)
        const [data, names] = await Promise.all([fetch(`/api/doc/${f.id}/Editor.bin?part`).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(Error('הקובץ לא נקרא')))), fetch(`/api/doc/${f.id}/pictures`).then(r => r.json())])
        files.push({ data, title: how.title ? f.name : '', images: Object.fromEntries(names.map(n => ['media/' + n, `${location.origin}/api/doc/${f.id}/media/${n}`])) })
      } catch (e) {
        console.error(e)
        failed.push(f.name)
      }
    }
    if (files.length && !(await on.editor.joinFiles(files, how))) throw Error('המסמך לא פתוח לעריכה')
    return failed
  }

  async function pick() {
    const r = await fetch(`/api/doc/${on.doc().id}/join`, { method: 'POST' }),
      all = await r.json(),
      broken = all.filter(f => f.error)
    let list = inOrder(all.filter(f => !f.error))
    if (broken.length) on.toast('לא נפתחו: ' + broken.map(f => f.name).join(', '))
    if (!list.length) return
    const how = { title: true, page: true, end: true },
      rows = el('div', { class: 'join-list' })
    const paint = () =>
      rows.replaceChildren(...list.map((f, i) => {
        const move = d => () => {
          ;[list[i], list[i + d]] = [list[i + d], list[i]]
          paint()
        }
        return el('div', { class: 'split-row' }, el('span', { class: 'join-name' }, f.name),
          el('button', { type: 'button', title: 'למעלה', disabled: !i, onclick: move(-1) }, '↑'),
          el('button', { type: 'button', title: 'למטה', disabled: i === list.length - 1, onclick: move(1) }, '↓'),
          el('button', { type: 'button', title: 'לא להוסיף', onclick: () => {
            list = list.filter(x => x !== f)
            list.length ? paint() : dialog.close()
          } }, '✕'))
      }))
    const tick = (key, name) => el('label', { class: 'tick' }, el('input', { type: 'checkbox', checked: how[key], onchange: e => (how[key] = e.target.checked) }), el('span', {}, name))
    const go = el('button', { type: 'button', value: 'ok', onclick: async () => {
      const files = list
      dialog.close()
      on.toast('מוסיף את הקבצים…')
      try {
        const failed = await add(files, how)
        on.toast(failed.length ? 'לא נוספו: ' + failed.join(', ') : `נוספו ${files.length === 1 ? 'קובץ אחד' : files.length + ' קבצים'}. Ctrl+Z מבטל הכול`)
      } catch (e) {
        on.toast('הקבצים לא נוספו. ' + e.message)
      }
    } }, 'הוספה')
    const dialog = el('dialog', { class: 'tool' }, el('h2', {}, 'הוספת קבצים לחיבור'), rows, el('hr'), tick('title', 'שם הקובץ ככותרת לפניו'), tick('page', 'כל קובץ בעמוד חדש'), tick('end', 'בסוף החיבור, ולא במקום הסמן'), el('div', { class: 'ends' }, go, el('button', { type: 'button', onclick: () => dialog.close() }, 'ביטול')))
    dialog.addEventListener('close', () => {
      dialog.remove()
      on.back()
    })
    paint()
    document.body.append(dialog)
    dialog.showModal()
  }
  return { pick, add }
}
