// SPDX-License-Identifier: AGPL-3.0-only
// מה שנבדק לפני הדפסה, ואיך מתקנים אותו בלחיצה: כותרות, גופנים בלי ניקוד או טעמים, תמונות שיצאו מטושטשות, ותיקוני רווחים
import { check } from '../../toolbox/window/tools.js'

const NIKUD = /[\u05b0-\u05bc\u05c1\u05c2\u05c7]/,
  TAAM = /[\u0591-\u05ae]/,
  LEAST = 150, // נקודות לאינץ׳, שמתחתיהן התמונה נראית מטושטשת בדפוס
  // הגופן שמציעים במקום גופן שחסר בו משהו: הראשון שמותקן ויש בו מה שצריך
  INSTEAD = ['Frank Ruhl Libre', 'Taamey Frank CLM', 'Noto Serif Hebrew', 'David Libre']
const plain = t => t.replace(/[\u0002\ufffc\r\n\f\v]/g, ' ').trim()

/** הקטעים שבגופן הזה, בכל החיבור @param {RegExp} [only] רק מהמילה הראשונה שיש בה מה שחסר בגופן ועד האחרונה */
const runsOf = (blocks, font, only) =>
  blocks.flatMap(b =>
    b.looks.flatMap(([at, l], i) => {
      const to = b.looks[i + 1]?.[0] ?? b.text.length
      if (l.f.toLowerCase() !== font || to <= at) return []
      if (!only) return [{ id: b.id, from: at, to }]
      const words = [...b.text.slice(at, to).matchAll(/\S+/g)].filter(m => only.test(m[0])),
        last = words.at(-1)
      return last ? [{ id: b.id, from: at + words[0].index, to: at + last.index + last[0].length }] : []
    })
  )
const replace = (blocks, font, by, only) => runsOf(blocks, font, only).map(r => ({ ...r, look: { f: by } }))

/** @param {any[]} blocks @param {(level: number) => string} style */
function headings(blocks, style) {
  const out = []
  let prior = 0
  for (const b of blocks) {
    if (!b.level) continue
    const text = plain(b.text),
      at = { id: b.id, from: 0, to: b.text.length }
    // כותרת שיש בה רק תמונה או ציון אינה ריקה
    if (!b.text.trim()) out.push({ ...at, name: 'כותרת ריקה', text: '', tip: 'נכנסת לתוכן העניינים כשורה ריקה', fix: { label: 'לטקסט רגיל', edits: () => [{ id: b.id, from: 0, to: 0, para: style(0) }] } })
    else {
      if (prior && b.level > prior + 1) {
        const want = prior + 1
        out.push({ ...at, name: 'דילוג ברמת הכותרת', text: `${text.slice(0, 40)} (אחרי כותרת ${prior} באה כותרת ${b.level})`, fix: { label: 'לכותרת ' + want, edits: () => [{ id: b.id, from: 0, to: 0, para: style(want) }] } })
      }
      prior = b.level
    }
  }
  return out
}

/** גופן מותקן שאין בו ניקוד או טעמים, במקום שהם כתובים בו */
function points(blocks, fonts) {
  const known = new Map(fonts.map(f => [f.name.toLowerCase(), f])),
    seen = new Map()
  for (const b of blocks)
    b.looks.forEach(([at, l], i) => {
      const f = known.get(l.f.toLowerCase())
      if (!f || (f.nikud && f.taam)) return
      const text = b.text.slice(at, b.looks[i + 1]?.[0] ?? b.text.length),
        lack = !f.taam && TAAM.test(text) ? 'טעמים' : !f.nikud && NIKUD.test(text) ? 'ניקוד' : ''
      const key = f.name + lack
      if (!lack || seen.has(key)) return
      const from = at + text.search(lack === 'טעמים' ? TAAM : NIKUD)
      seen.set(key, { id: b.id, from: Math.max(at, from - 1), to: from + 1, name: `אין ${lack} בגופן ${f.name}`, text: plain(b.text.slice(Math.max(0, from - 18), from + 18)), font: f.name, lack, need: x => x.nikud && (lack === 'ניקוד' || x.taam) })
    })
  return [...seen.values()]
}

const sizes = new Map() // הרוחב של כל קובץ תמונה בנקודות
const widthOf = src => {
  if (!sizes.has(src))
    sizes.set(
      src,
      new Promise(done => {
        const i = new Image()
        i.onload = () => done(i.naturalWidth)
        i.onerror = () => {
          sizes.delete(src)
          done(0)
        }
        i.src = src
      })
    )
  return sizes.get(src)
}
async function pictures(list) {
  const wide = await Promise.all(list.map(p => widthOf(p.src)))
  return list.flatMap((p, i) => {
    const dpi = (wide[i] * p.part) / (p.mm / 25.4)
    // ציור וקטורי נמסר כ־emf או svg, ואין לו רזולוציה
    if (!wide[i] || !(Math.round(dpi) < LEAST) || /\.(svg|emf|wmf)\b/i.test(p.src)) return []
    const by = dpi / LEAST
    return [{ id: p.id, from: p.unit, to: p.unit + 1, name: 'תמונה שתצא מטושטשת', text: `${Math.round(dpi)} נקודות לאינץ׳. מומלץ ${LEAST} לפחות, ו־300 לדפוס`, fix: by < 0.98 ? { label: `להקטין ל־${Math.floor(by * 100)}%`, resize: by } : null }]
  })
}

const SPACES = { 'רווח כפול': ' ', 'רווח לפני סימן פיסוק': '' }

/**
 * @param {{ blocks: any[], fonts: any[], pictures: any[], style: (level: number) => string }} on
 * @returns {Promise<{ name: string, tip?: string, all?: { label: string, font?: string, edits: () => any[] }, items: any[] }[]>} לפי סוגים. all – תיקון של כל הסוג יחד
 */
export async function findings({ blocks, fonts, pictures: list, style }) {
  const instead = need => INSTEAD.map(n => fonts.find(f => f.name === n)).find(f => f && need(f))?.name
  const groups = new Map()
  for (const f of [...headings(blocks, style), ...points(blocks, fonts), ...(await pictures(list)), ...check(blocks, fonts.map(f => f.name))]) {
    if (!groups.has(f.name)) groups.set(f.name, { name: f.name, tip: f.tip, items: [] })
    groups.get(f.name).items.push(f)
  }
  for (const g of groups.values()) {
    const [f] = g.items,
      by = f.font && instead(f.need || (x => x.nikud))
    if (by) g.all = { label: `להחליף ל־${by}${f.lack ? ` במקום שיש ${f.lack}` : ''}`, font: by, edits: () => replace(blocks, f.font.toLowerCase(), by, f.lack && (f.lack === 'טעמים' ? TAAM : NIKUD)) }
    else if (Object.hasOwn(SPACES, g.name)) g.all = { label: 'לתקן הכול', edits: () => g.items.map(({ id, from, to }) => ({ id, from, to, text: SPACES[g.name] })) }
  }
  return [...groups.values()]
}
