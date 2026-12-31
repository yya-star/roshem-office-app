// SPDX-License-Identifier: AGPL-3.0-only
// הסידור שנבחר בדף: סדר המפרשים, זוגות בתחתית, ומה שנקבע לכל מפרש לחוד.
// המפרש מזוהה לפי התפקיד שלו (roleKey), כדי שהסידור יתאים גם למסמך שהמערכות בו נקראות אחרת
import { cleanGroups, startGroups } from 'roshem/doc/notegroups.js'
import { BODY_RULES, SECTION_RULES } from 'roshem/doc/pagefields.js'

const KEY = /^[a-z]+\d+$/
const range = (min, max) => v => typeof v === 'number' && v >= min && v <= max
const among = list => v => list.includes(v)

/** מה שאפשר לקבוע למפרש אחד, ואיזה ערך תקין */
export const FIELDS = {
  ...SECTION_RULES,
  lh: range(0.8, 4),
  align: among(['justify', 'right', 'center', 'left']),
  indent2: range(0, 10),
  lastCenter: v => typeof v === 'boolean',
  sep: v => typeof v === 'string' && /^[\w-]{1,20}$/.test(v)
}
/** ומה שאפשר לקבוע לשני הפירושים שבצדדים יחד */
export const SIDES = { ...BODY_RULES, sideWidth: SECTION_RULES.sideW, crownLines: SECTION_RULES.crown }

/** מה שנשמר במסמך או בתבנית, לכל צורת דף. הקובץ יכול להגיע ממקום אחר, ולכן נלקח ממנו רק מה שמוכר */
export function cleanPages(pages, templates) {
  const out = {}
  for (const t of templates) {
    const p = pages?.[t]
    if (!p || typeof p !== 'object') continue
    const keys = list => (Array.isArray(list) ? [...new Set(list.filter(k => typeof k === 'string' && KEY.test(k)))].slice(0, 40) : [])
    out[t] = {
      order: keys(p.order),
      pairs: Array.isArray(p.pairs) ? p.pairs.map(keys).filter(two => two.length === 2).slice(0, 10) : null,
      sides: Object.fromEntries(Object.entries(p.sides || {}).filter(([k, v]) => Object.hasOwn(SIDES, k) && (v === '' || v === false || SIDES[k](v))))
    }
  }
  return out
}

/** ערך ריק או "לא" מוריד מה שהתבנית קבעה; ערך שאינו תקין נשאר בחוץ */
function put(to, from, rules) {
  for (const [k, v] of Object.entries(from || {})) {
    if (!Object.hasOwn(rules, k)) continue
    if (rules[k](v)) to[k] = v
    else if (v === '' || v === false) delete to[k]
  }
}

/** @param {any} L העימוד @param {Map<string, string>} keys מדור ← מפרש @param {any} page מה שנשמר לצורת הדף הזו @param {(key: string) => any[]} own מה שנקבע למפרש, מהכללי לפרטי */
export function applyPage(L, keys, page, own) {
  for (const s of L.sections) for (const from of own(keys.get(s.id))) put(s, from, FIELDS)
  put(L.body, page?.sides, SIDES)
  if (!page) return
  // מפרש שנוסף אחרי שהסדר נקבע נשאר במקום שלו
  const known = L.sections.filter(s => page.order.includes(keys.get(s.id))),
    sorted = [...known].sort((a, b) => page.order.indexOf(keys.get(a.id)) - page.order.indexOf(keys.get(b.id)))
  let at = 0
  L.sections = L.sections.map(s => (known.includes(s) ? sorted[at++] : s))
  if (!page.pairs || L.template === 'parallel') return
  // בתבנית שלכל מפרש בה מספר טורים משלו, הוא נשאר גם כשהסדר משתנה
  const cols = L.body.laneBySection ? L.sections.map(s => [s, s.columns]) : [],
    titles = L.template === 'mb' ? new Map(L.sections.map(s => [s.id, s.showTitle])) : null
  L.body.laneBySection = false
  startGroups(L)
  for (const [s, n] of cols) s.columns = n
  const id = key => [...keys].find(([, k]) => k === key)?.[0]
  L.groups = { pairs: page.pairs.map(two => two.map(id)) }
  cleanGroups(L)
  // במשנה ברורה השמות כתובים מעל הזוג, ולא משנה מי עומד בו
  if (titles) for (const s of L.sections) if (L.groups.pairs.some(p => p.includes(s.id))) s.showTitle = titles.get(s.id)
  // הסידור בקבוצות מתחיל ממה שהתבנית הציגה. מה שהמשתמש בחר גובר
  for (const s of L.sections)
    for (const from of own(keys.get(s.id))) {
      if (from?.cols >= 1) s.columns = from.cols
      if (typeof from?.title === 'boolean') s.showTitle = from.title
    }
}

/** הסידור של עימוד, כדי לשמור אותו @param {any} L @param {Map<string, string>} keys */
export const pageOf = (L, keys) => ({
  order: L.sections.map(s => keys.get(s.id)).filter(Boolean),
  pairs: L.groups ? L.groups.pairs.map(two => two.map(id => keys.get(id))).filter(two => two.every(Boolean)) : null
})
