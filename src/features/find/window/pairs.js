// SPDX-License-Identifier: AGPL-3.0-only
// כמה החלפות לפי הסדר, כל אחת על התוצאה של הקודמת, בגוף ובהערות. ביטול אחד מחזיר את כולן
import { allOptions } from '../../../shared/lib/useritems.js'
import { replacementParts } from '../../../shared/lib/findcodes.js'
import { PatternError, invalid, replaceEdits, search } from './match.js'

/** מה שאי אפשר לבצע כאן, או ריק @param {any} pair @param {Record<string, boolean>} o */
function problem({ find, replace = '' }, o) {
  // ההחלפה הייתה מוחקת את אותיות השימוש ואת הסיומות
  if ((o.forms || o.sounds) && !o.wild) return 'אי אפשר להחליף לפי צורות המילה או לפי הצליל'
  const codes = replacementParts(replace, o.wild).map(p => p.code)
  if (codes.includes('c')) return 'אי אפשר להדביק כאן מהלוח (^c)'
  if (codes.includes('b')) return 'אי אפשר להכניס כאן מעבר מקטע (^b)'
  return invalid(find, o)
}

/** @param {any} editor @param {any[]} pairs @returns {{ count: number, skipped: string[] }} skipped – השורות שלא בוצעו, והסיבה */
export function runPairs(editor, pairs) {
  const skipped = []
  let count = 0
  editor.together(() =>
    pairs.forEach((pair, i) => {
      if (pair.off || !pair.find) return
      const o = { ...allOptions(pair.options), where: '' },
        skip = why => skipped.push(`שורה ${i + 1}: ${why}`),
        wrong = problem(pair, o)
      if (wrong) return skip(wrong)
      try {
        count += editor.change(replaceEdits(search(editor.texts(), pair.find, o), pair.find, pair.replace || '', o))
      } catch (e) {
        // תבנית שהחיפוש שלה ארוך מדי נעצרת עם הסבר
        if (!(e instanceof PatternError)) throw e
        skip(e.message)
      }
    })
  )
  return { count, skipped }
}
