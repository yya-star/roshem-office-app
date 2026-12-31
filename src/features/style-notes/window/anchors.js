// SPDX-License-Identifier: AGPL-3.0-only
// היכן עומד הציון של כל פסקת פירוש: בסימן כמו (א) שמופיע גם בטקסט, או אחרי המילים שהפירוש פותח בהן
import { valueOf } from '../../../shared/hebrew.js'
import { HEAD, IN_BODY, KIND, NUM, align } from '../../typed-notes/window/match.js'

/** מספר באותיות ומספר בספרות הם סימנים שונים */
const code = t => (valueOf(t) ? valueOf(t) + (KIND(t) === '1' ? 10000 : 0) : 0)

/** @returns {{ value: number, open: string, from: number, word: boolean } | null} הסימן שבראש הפסקה, ומאיפה הטקסט שאחריו. word – יכול להיות גם מילה: "תנא." */
export function headOf(text) {
  const m = HEAD.exec(text),
    value = m && code(m[2])
  return value ? { value, open: m[1], from: m[0].length, word: !m[1] && /^[א-ת]{2,}$/.test(m[2]) } : null
}

const MARK = IN_BODY.map(([open, close]) => [open, new RegExp(`\\${open}(${NUM})\\${close}`, 'g')])
/** כל מה שיכול להיות סימן בפסקה של הטקסט; open ריק – מספר עילי @param {any} b @param {string} text בלי מה שעומד לצאת ממנה */
function marksIn(b, text) {
  const out = MARK.flatMap(([open, re]) => [...text.matchAll(re)].map(m => ({ b, open, value: code(m[1]), from: m.index, to: m.index + m[0].length })))
  ;(b.looks || []).forEach(([from, l], k) => {
    const to = b.looks[k + 1]?.[0] ?? b.text.length
    if (l.v !== 'sup') return
    // רווח שנכתב בכתב עילי אחרי המספר שייך לטקסט
    const t = text.slice(from, to),
      at = from + t.length - t.trimStart().length
    out.push({ b, open: '', value: code(t.trim()), from: at, to: at + t.trim().length })
  })
  return out.filter(m => m.value)
}

/** @param {{ scope: any[], items: any[] }[]} chunks של סגנון אחד. לכל פסקה שנמצא לה סימן נקבע mark @param {(b: any) => string} seen הטקסט בלי מה שעומד לצאת ממנו */
export function bySigns(chunks, seen) {
  const signed = chunks.map(c => c.items.filter(x => x.head)),
    count = signed.flat().length
  if (!count) return
  const own = signed.flat().filter(x => x.head.open)[0]?.head.open
  let best = null
  for (const open of ['(', '[', '{', '']) {
    const pairs = chunks.flatMap((c, n) => {
      if (!signed[n].length) return []
      const marks = (c.marks ||= c.scope.flatMap(b => marksIn(b, seen(b))).sort((a, b) => c.scope.indexOf(a.b) - c.scope.indexOf(b.b) || a.from - b.from)).filter(m => m.open === open)
      return align(signed[n].map(x => x.head.value), marks.map(m => m.value)).map(([i, j]) => [signed[n][i], marks[j]])
    })
    // כששני סוגי הסימנים מתאימים באותה מידה, הסוגריים של הפירוש קובעים
    const score = pairs.length + (open === own ? 0.5 : 0)
    if (pairs.length && score > (best?.score || 0)) best = { score, pairs }
  }
  // סימן אחד מתוך רבים הוא מקרה
  if (best && (best.pairs.length > 1 || count === 1)) for (const [item, mark] of best.pairs) item.mark = mark
}

// כתיב מלא וחסר הם אותה מילה: "שלשה" ו"שלושה"
const bare = w => w.replace(/[\p{M}'"׳״]/gu, '').replace(/(?<=.)[וי]/g, '')
/** המילים, והמקום של כל אחת */
const wordsOf = text => [...text.matchAll(/[\p{L}\p{N}\p{M}'"׳״]+/gu)].map(m => ({ w: bare(m[0]), from: m.index, to: m.index + m[0].length })).filter(x => x.w)

const LONG = 12, // דיבור המתחיל ארוך מזה הוא כבר לא ציטוט
  RARE = 5 // מילה אחת שמופיעה יותר מזה לא אומרת לאן הפירוש שייך

/** @returns {{ words: string[], sure: boolean }} הדיבור המתחיל; sure – הוא מובדל מההמשך, בעיצוב או בפיסוק */
export function openingOf(b, from = 0) {
  const lead = /^\s*(?:ב?ד["״]ה\s+)?/.exec(b.text.slice(from))[0].length,
    start = from + lead,
    sign = l => [l.b, l.u, l.f, l.z, l.k, l.c].join(),
    spans = (b.looks || []).map(([at, l], i) => ({ at: Math.max(at, start), end: b.looks[i + 1]?.[0] ?? b.text.length, s: sign(l) })).filter(s => s.end > s.at && b.text.slice(s.at, s.end).trim())
  const size = {}
  for (const s of spans) size[s.s] = (size[s.s] || 0) + s.end - s.at
  const usual = Object.keys(size).sort((x, y) => size[y] - size[x])[0]
  let end = 0
  if (spans.length > 1 && (spans[0].s !== usual || Object.keys(size).length === 2)) end = spans.find(s => s.s !== spans[0].s).at
  const cut = /\s[-–—]|[.:–—]/.exec(b.text.slice(start, end || undefined))
  if (cut && cut.index) end = start + cut.index
  const all = wordsOf(b.text.slice(start, end || undefined)).map(x => x.w),
    sure = !!end && all.length <= LONG
  while (/^(וכ|וג|כ|ג)$/.test(all.at(-1) || '')) all.pop()
  return { words: all.slice(0, LONG), sure }
}

/** הדיבורים של פירוש הולכים לפי הסדר של הטקסט, ולכן נבחר הרצף שמתאימות בו הכי הרבה מילים, ולא המופע הראשון של כל אחד
 * @param {{ scope: any[], items: any[] }} chunk של סגנון אחד @param {(b: any) => string} seen הטקסט בלי מה שעומד לצאת ממנו */
export function byWords({ scope, items }, seen) {
  const words = scope.flatMap((b, n) => wordsOf(seen(b)).map(x => ({ ...x, b, n }))),
    at = new Map()
  words.forEach((x, i) => at.get(x.w)?.push(i) || at.has(x.w) || at.set(x.w, [i]))
  const tree = new Array(words.length + 1).fill(null) // עץ פנוויק: הרצף הטוב ביותר שנגמר עד המקום הזה
  const upTo = i => {
    let best = null
    for (let k = i + 1; k > 0; k -= k & -k) if (tree[k] && (!best || tree[k].sum > best.sum)) best = tree[k]
    return best
  }
  const chainsOf = (item, { words: open, sure }) => {
    let hits = (at.get(open[0]) || []).flatMap(i => {
      let k = 1
      while (k < open.length && words[i + k]?.w === open[k] && words[i + k].b === words[i].b) k++
      return (sure ? k === open.length || k > 1 : k > 2) ? [{ i, k }] : []
    })
    if (hits.length > RARE) hits = hits.filter(h => h.k > 1)
    return hits.map(h => {
      const last = upTo(h.i)
      return { sum: (last?.sum || 0) + h.k + (h.k === open.length ? 0.5 : 0), item, last, word: words[h.i + h.k - 1], i: h.i }
    })
  }
  for (const [n, item] of items.entries()) {
    if (item.mark) continue
    // "תנא." בראש הפירוש הוא מילה מהטקסט, אלא אם הוא ממשיך את המספור
    const word = item.head?.word && items[n - 1]?.head?.value !== item.head.value - 1,
      chains = [...chainsOf(item, openingOf(item.b, item.head?.from)), ...(word ? chainsOf(item, openingOf(item.b)) : [])]
    for (const c of chains) for (let k = c.i + 1; k <= words.length; k += k & -k) if (!tree[k] || tree[k].sum < c.sum) tree[k] = c
  }
  for (let c = upTo(words.length - 1); c; c = c.last) c.item.place = { b: c.word.b, n: c.word.n, unit: c.word.to }
}
