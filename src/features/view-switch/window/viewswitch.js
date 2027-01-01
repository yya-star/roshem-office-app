// SPDX-License-Identifier: AGPL-3.0-only
// המתג "Word / רושם / זה לצד זה" בשורת המצב, שרואים מכל לשונית. בתצוגת רושם נוספת לידו הבחירה בין רציף לדפים
import { builder } from '../../../shared/dom.js'

const STYLE = `
  .roshem-view { display: inline-flex; margin: 0 8px; border: 1px solid #c8ccd2; border-radius: 4px; overflow: hidden; vertical-align: middle; height: 20px; }
  .roshem-view[hidden] { display: none; }
  .roshem-view button { border: 0; background: none; font: 12px 'Segoe UI', Arial, sans-serif; color: inherit; padding: 0 10px; cursor: pointer; line-height: 18px; }
  .roshem-view button + button { border-inline-start: 1px solid #c8ccd2; }
  .roshem-view button:hover { background: #e6ebf1; }
  .roshem-view button[aria-pressed=true] { background: #2b4a6f; color: #fff; }
  .roshem-view button:focus-visible { outline: 2px solid #2b4a6f; outline-offset: -3px; }
`

/** @param {any} frame החלון של העורך @param {{ office: () => void, roshem: () => void, beside: () => void, mode: (kind: string) => void, notes: () => void }} act */
export function addSwitch(frame, act) {
  const doc = frame.document,
    el = builder(doc)
  doc.head.append(el('style', {}, STYLE))
  const group = (name, list) => {
    const buttons = list.map(([id, text, title, on]) => el('button', { type: 'button', id: 'roshem-view-' + id, title, 'aria-pressed': 'false', onclick: on }, text))
    return el('span', { class: 'roshem-view', role: 'group', 'aria-label': name }, buttons)
  }
  const view = group('תצוגה', [
      ['office', 'Word', 'דפי הכתיבה, כמו ב־Word (F8)', act.office],
      ['roshem', 'רושם', 'כתיבה בתצוגה של רושם (F8)', act.roshem],
      ['side', 'זה לצד זה', 'דפי הכתיבה, ולצידם העימוד (Shift+F8)', act.beside]
    ]),
    kind = group('תצוגת רושם', [
      ['flow', 'רציף', 'בלי עמודים, וכל ביאור נפתח בלחיצה על הציון (Ctrl+F8)', () => act.mode('flow')],
      ['page', 'דפים', 'העמודים כמו שיודפסו (Ctrl+F8)', () => act.mode('page')]
    ])
  const notes = group('ביאורים', [['notes', 'ביאורים פתוחים', 'לפתוח את כל הביאורים, או לסגור אותם. ביאור אחד נפתח בלחיצה על הציון שלו', act.notes]])
  doc.getElementById('roshem-pages').after(view, kind, notes)
  const press = (id, on) => doc.getElementById('roshem-view-' + id).setAttribute('aria-pressed', String(on))
  return {
    notes: open => press('notes', open),
    mode(now) {
      const inRoshem = now === 'flow' || now === 'page'
      press('office', now === 'write')
      press('side', now === 'side')
      press('roshem', inRoshem)
      press('flow', now === 'flow')
      press('page', now === 'page')
      kind.hidden = !inRoshem
      notes.hidden = now !== 'flow'
    }
  }
}
