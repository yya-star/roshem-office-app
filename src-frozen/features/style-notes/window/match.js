// SPDX-License-Identifier: AGPL-3.0-only
// פירוש שכתוב בתוך המסמך בסגנון משלו: פסקאות שלמות, או מילים בתוך השורה. כאן נקבע מה הופך להערה, והיכן יעמוד הציון שלה
import { bySigns, byWords, headOf } from './anchors.js'

const OBJECT = /[\u0002\ufffc]/
const BREAK = /[\f\v]/ // מעבר עמוד, מעבר טור
const LETTER = /[\p{L}\p{N}]/u

/** קטעים רצופים באותו סגנון תו: [מאיפה, עד איפה, סגנון] */
function spansOf(b) {
  const out = []
  ;(b.looks || []).forEach(([from, l], i) => {
    const to = b.looks[i + 1]?.[0] ?? b.text.length,
      last = out.at(-1)
    if (to <= from) return
    if (last && last[2] === l.c) last[1] = to
    else out.push([from, to, l.c])
  })
  return out.filter(([from, to, c]) => c && LETTER.test(b.text.slice(from, to)))
}
/** הסגנון של הפסקה. פסקה שכולה באותו סגנון תו היא שלו */
function keysOf(b) {
  if (!LETTER.test(b.text)) return []
  const [one] = spansOf(b),
    whole = one && !LETTER.test(b.text.slice(0, one[0]) + b.text.slice(one[1]))
  return [...(whole ? ['c:' + one[2]] : []), ...(b.level ? [] : ['p:' + b.style])]
}

/** @param {any[]} blocks כמו texts(true) של העורך @param {{ para: any[], char: any[] }} names
 * @returns {{ key: string, name: string, paras: number, spans: number, sample: string, look: any }[]} הסגנונות שבטקסט, מהנפוץ לנדיר */
export function stylesIn(blocks, names) {
  const nameOf = new Map([...names.para.map(s => ['p:' + s.id, s.name]), ...names.char.map(s => ['c:' + s.id, s.name])]),
    found = new Map()
  const add = (key, what, b, from, to) => {
    if (!nameOf.has(key)) return
    if (!found.has(key)) {
      const look = [...(b.looks || [])].reverse().find(([at]) => at <= (from + to) / 2)
      found.set(key, { key, name: nameOf.get(key), paras: 0, spans: 0, sample: b.text.slice(from, to).trim().slice(0, 60), look: look?.[1] || {} })
    }
    found.get(key)[what]++
  }
  for (const b of blocks) {
    if (b.sys || !LETTER.test(b.text)) continue
    const keys = keysOf(b)
    for (const key of keys) add(key, 'paras', b, 0, b.text.length)
    for (const [from, to, c] of spansOf(b)) if (!keys.includes('c:' + c)) add('c:' + c, 'spans', b, from, to)
  }
  return [...found.values()].sort((a, b) => b.paras - a.paras || b.spans - a.spans)
}

const partsOf = (b, from, to) =>
  (b.looks || [[0, {}]]).flatMap(([at, l], i) => {
    const a = Math.max(from, at),
      z = Math.min(to, b.looks?.[i + 1]?.[0] ?? b.text.length)
    return a < z ? [{ t: b.text.slice(a, z).replace(/[\r\n\t\f\v]/g, ' '), l: { b: l.b, i: l.i, u: l.u } }] : []
  })
/** הרווח שלפני מה שיוצא מהטקסט היה בשבילו */
const tight = (text, from, to) => (text[from - 1] === ' ' && /^$|[\s.,:;?!]/.test(text[to] || '') ? from - 1 : from)

/** מילים בסגנון תו, בלי הסוגריים שסביבן */
function inlineOf(b, chosen) {
  return spansOf(b).flatMap(([from, to, c]) => {
    if (!chosen.has('c:' + c)) return []
    const t = b.text.slice(from, to)
    let a = from + (t.length - t.trimStart().length),
      z = to - (t.length - t.trimEnd().length),
      cut = [from, z]
    const pair = (x, y) => ['()', '[]', '{}'].includes((b.text[x] || '') + (b.text[y] || ''))
    if (pair(a, z - 1)) [a, z] = [a + 1, z - 1]
    else if (pair(a - 1, z)) cut = [a - 1, z + 1]
    return [{ key: 'c:' + c, b, from: cut[0], to: cut[1], a, z, bad: OBJECT.test(t) }]
  })
}

/**
 * @param {any[]} blocks כמו texts(true) @param {Set<string>} chosen הסגנונות שהופכים להערות
 * @param {'each' | 'own' | 'run'} join כמה פסקאות רצופות: each – כל אחת הערה; own – פסקה בלי סימן ובלי דיבור המתחיל ממשיכה את הקודמת; run – הערה אחת
 * @returns {{ notes: any[], counts: Record<string, number>, edits: (sys: (key: string) => string) => any[] }}
 */
export function planOf(blocks, chosen, join = 'each') {
  const body = blocks.filter(b => !b.sys),
    index = new Map(body.map((b, i) => [b, i])),
    counts = { sign: 0, words: 0, end: 0, inline: 0, left: 0 },
    chunks = [],
    open = new Map(), // לכל תוכן (הגוף, או תא בטבלה): הטקסט, ואחריו הפירוש שלו
    inline = []
  for (const b of body) {
    if (!LETTER.test(b.text)) continue
    let c = open.get(b.box)
    const key = keysOf(b).find(k => chosen.has(k))
    if (!key) {
      if (!c || c.items.length) {
        open.set(b.box, (c = { scope: [], items: [] }))
        chunks.push(c)
      }
      c.scope.push(b)
      inline.push(...inlineOf(b, chosen))
    } else if (!c || OBJECT.test(b.text)) counts.left++ // אין טקסט לפניו; או שיש בו הערה או תמונה, שהיו אובדות
    else c.items.push({ key, b, head: headOf(b.text) })
  }

  // ---------- המקום של כל ציון ----------
  const out = new Map() // מה שיוצא מהטקסט לא נחשב מילים שלו
  const hide = (b, from, to) => out.set(b, [...(out.get(b) || []), [from, to]])
  const seen = b => (out.get(b) || []).reduce((t, [from, to]) => t.slice(0, from) + ' '.repeat(to - from) + t.slice(to), b.text)
  for (const x of inline) if (!x.bad) hide(x.b, x.from, x.to)
  const perKey = [...chosen].flatMap(key => {
    const own = chunks.map(c => ({ scope: c.scope, items: c.items.filter(x => x.key === key) })).filter(c => c.items.length)
    bySigns(own, seen)
    return own
  })
  for (const c of perKey) for (const x of c.items) if (x.mark) hide(x.mark.b, x.mark.from, x.mark.to)
  const used = new Set()
  for (const c of perKey) {
    byWords(c, seen)
    const endOf = n => ({ b: c.scope[n], n, unit: c.scope[n].text.trimEnd().length })
    let last = c.scope.length - 1
    while (last && c.scope[last].level) last--
    if (c.scope[last].level) last = c.scope.length - 1
    for (const x of c.items) {
      if (!x.mark) continue
      const same = x.mark.b.id + ':' + x.mark.from
      x.how = 'sign'
      x.place = { b: x.mark.b, n: c.scope.indexOf(x.mark.b), unit: x.mark.to }
      // שני פירושים על אותו סימן: הסימן יורד פעם אחת
      if (!used.has(same)) {
        x.cut = [tight(x.mark.b.text, x.mark.from, x.mark.to), x.mark.to]
        x.place.unit = x.cut[0] // מה שנשען על המקום הזה עומד לפני ההערה, ולא אחריה
      }
      used.add(same)
    }
    let next = null
    for (const x of [...c.items].reverse()) x.place ? ((x.how ||= 'words'), (next = x.place)) : (x.next = next)
    let before = null
    for (const x of c.items) {
      if (x.place) {
        before = x.place
        continue
      }
      // בלי סימן ובלי מילים: סוף הפסקה, ולא אחרי הציון של ההערה הבאה
      x.how = 'end'
      x.place = endOf(before ? before.n : last)
      if (x.next && (x.next.n < x.place.n || (x.next.n === x.place.n && x.next.unit < x.place.unit))) x.place = x.next
    }
  }

  // ---------- ההערות ----------
  const notes = []
  for (const c of chunks) {
    let last = null
    for (const x of c.items) {
      const goes = last?.key === x.key && x.how !== 'sign' && (join === 'run' || (join === 'own' && x.how === 'end' && !x.head))
      if (goes) last.paras.push(x.b)
      else {
        notes.push((last = { key: x.key, how: x.how, b: x.place.b, from: x.cut?.[0] ?? x.place.unit, to: x.cut?.[1] ?? x.place.unit, paras: [x.b], skip: x.how === 'sign' ? x.head.from : 0 }))
        counts[x.how]++
      }
    }
  }
  for (const x of inline) {
    if (x.bad) counts.left++
    else {
      notes.push({ key: x.key, how: 'inline', b: x.b, from: tight(x.b.text, x.from, x.to), to: x.to, paras: [x.b], skip: x.a, stop: x.z })
      counts.inline++
    }
  }

  /** שינויים לעורך, לפי סדר החיבור. הם מבוצעים מהסוף, ולכן ציון שעומד בתחילת מה שנמחק בא לפניו */
  const edits = sys => {
    const list = notes.map((n, order) => ({
      at: index.get(n.b),
      order,
      e: {
        id: n.b.id,
        from: n.from,
        to: n.to,
        note: sys(n.key),
        parts: n.paras.flatMap((p, i) => {
          const from = i ? 0 : n.skip,
            to = n.stop ?? p.text.trimEnd().length
          return [...(i ? [{ t: '\r' }] : []), ...partsOf(p, from + p.text.slice(from).length - p.text.slice(from).trimStart().length, to)]
        })
      }
    }))
    const gone = new Set()
    for (const { b } of chunks.flatMap(c => c.items)) {
      if (!BREAK.test(b.text)) {
        gone.add(b)
        continue
      }
      // מעבר עמוד או טור שבתוך הפירוש נשאר במקומו, בפסקה שאין בה אלא הוא
      let from = 0
      for (const part of b.text.split(BREAK)) {
        if (part) list.push({ at: index.get(b), order: 0, e: { id: b.id, from, to: from + part.length, text: '' } })
        from += part.length + 1
      }
    }
    for (let i = 0; i < body.length; i++) {
      if (!gone.has(body[i])) continue
      // רצף אחד, עם הפסקאות הריקות שבתוכו
      let z = i
      for (let k = i + 1; k < body.length && body[k].box === body[i].box && (gone.has(body[k]) || (!body[k].text.trim() && !BREAK.test(body[k].text))); k++) if (gone.has(body[k])) z = k
      list.push({ at: i, order: 0, e: { id: body[i].id, from: 0, last: body[z].id, drop: true } })
      i = z
    }
    return list.sort((a, b) => a.at - b.at || a.e.from - b.e.from || +(a.e.to > a.e.from) - +(b.e.to > b.e.from) || a.order - b.order).map(x => x.e)
  }
  return { notes, counts, edits }
}

const NAMES = /רש["״]?י|תוס|פירוש|פרוש|ביאור|באור|הער|מקור|הגה|מפרש|ציונ|נו["״]?כ|comment|note/i
/** סגנון שנראה כפירוש: לפי השם, או לפי הדיבורים שלו שנמצאו בטקסט @returns {any[]} */
export const likely = (blocks, styles) =>
  styles.filter((s, i) => {
    if (s.key[0] !== 'p' || s.paras < 3) return false
    const { counts } = planOf(blocks, new Set([s.key])),
      all = counts.sign + counts.words + counts.end
    return all > 0 && (NAMES.test(s.name) || (i > 0 && counts.sign + counts.words >= all * 0.6))
  })
