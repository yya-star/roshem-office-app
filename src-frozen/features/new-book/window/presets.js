// SPDX-License-Identifier: AGPL-3.0-only
// חיבור חדש לפי תבנית: העימוד נבחר, והמערכות שהתבנית צריכה כבר בלשונית. השמות כלליים, ומשנים אותם ב"הערות"
const LOOKS = [
  ['הערות א׳', '#7a4b12'],
  ['הערות ב׳', '#1f5fa8'],
  ['הערות ג׳', '#1f6f5c']
]
const line = (x, y, w) => `<path d="M${x} ${y}h${w}"/>`
const lines = (x, w, from, to, step = 4) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => line(x, from + i * step, w)).join('')

/** id – גם ערך של ?new=; systems – כמה מערכות; art – איך העמוד נראה */
export const PRESETS = [
  { id: 'classic', name: 'ספר עם הערות', hint: 'טקסט, והערות בשני טורים בתחתית', template: 'classic', systems: 0, art: lines(9, 42, 10, 46) + line(9, 52, 16) + lines(9, 19, 57, 69) + lines(32, 19, 57, 69) },
  { id: 'mb', name: 'משנה ברורה', hint: 'הפנים למעלה, ושני ביאורים זה לצד זה', template: 'mb', systems: 2, art: `<g stroke-width="2.4">${lines(9, 42, 11, 31, 5)}</g>` + lines(9, 19, 41, 69) + lines(32, 19, 41, 69) },
  { id: 'sa', name: 'שולחן ערוך', hint: 'הפנים באמצע, ומשני הצדדים פירושים', template: 'sa', systems: 3, art: `<g stroke-width="2.4">${lines(22, 16, 11, 46, 5)}</g>` + lines(8, 10, 11, 50) + lines(42, 10, 11, 50) + lines(9, 42, 58, 69) },
  { id: 'gemara', name: 'דף גמרא', hint: 'הפנים באמצע, והפירושים מקיפים אותו', template: 'gemara', systems: 3, art: lines(8, 21, 9, 17) + lines(31, 21, 9, 17) + `<g stroke-width="2.4">${lines(22, 16, 23, 53, 5)}</g>` + lines(8, 10, 21, 57) + lines(42, 10, 21, 69) + lines(8, 30, 61, 69) },
  { id: 'parallel', name: 'טקסט מקביל', hint: 'כל הערה מול הפסקה שלה', template: 'parallel', systems: 1, art: [10, 30, 50].map(y => `<g stroke-width="2.4">${lines(32, 19, y + 1, y + 11, 5)}</g>` + lines(9, 17, y, y + 12)).join('') }
]

export const cards = (el, on) =>
  PRESETS.map(p => {
    const b = el('button', { type: 'button', class: 'preset', title: p.hint, onclick: () => on(p.id) })
    b.innerHTML = `<svg viewBox="0 0 60 78" aria-hidden="true"><rect x=".5" y=".5" width="59" height="77" fill="#fff" stroke="#b9c0c8"/><g stroke="#4a5b70" stroke-width="1.3">${p.art}</g></svg>`
    b.append(el('b', {}, p.name), el('small', {}, p.hint))
    return b
  })

/** מכין את המסמך הריק שנפתח. @param {string} id @param {any} editor @param {any} main מערכת הערות השוליים @returns {boolean} */
export function prepare(id, editor, main) {
  const p = PRESETS.find(x => x.id === id)
  if (!p) return false
  for (const [name, color] of LOOKS.slice(0, p.systems)) editor.addSystem({ name, color, font: main?.font || '', size: main?.size || 10 })
  editor.setSettings(JSON.stringify({ v: 3, template: p.template }), true)
  return true
}
