// SPDX-License-Identifier: AGPL-3.0-only
// גופנים שהדפדפן מכיר בשם אחר (shared/fontpicker.js). המנוע טוען כל גופן שרשום בדף, וכל טעינה מבטלת את מה שכבר נמדד,
// ולכן נרשמים כאן רק אלה שמופיעים בחיבור או בהגדרות שלו
const waiting = new Map() // שם הגופן ← הכללים שלו

/** @param {string} css כל הכללים שנמצאו */
export function loadNames(css) {
  for (const [rule, name] of css.matchAll(/@font-face \{ font-family: "([^"]*)".*\n/g)) waiting.set(name, (waiting.get(name) || '') + rule)
}
/** @param {any} content מה שהגיע מהמסמך או מההגדרות @returns {boolean} האם נוסף גופן */
export function wantNames(content) {
  if (!waiting.size) return false
  const text = JSON.stringify(content) || ''
  let css = ''
  for (const [name, rules] of waiting)
    if (text.includes(name)) {
      css += rules
      waiting.delete(name)
    }
  if (css) document.head.append(Object.assign(document.createElement('style'), { textContent: css }))
  return !!css
}
