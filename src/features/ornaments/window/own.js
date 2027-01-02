// SPDX-License-Identifier: AGPL-3.0-only
// העיטורים של המשתמש, מהתיקייה שמשותפת לתוכנות של רושם. הם נוצרים ברושם מקובץ SVG, וכאן מציגים אותם
import { ornamentProblems } from '../../../shared/lib/ornaments/format.js'
import { addOwn } from '../../../shared/lib/ornaments/registry.js'
import { listItems } from '../../saved-items/window/items.js'

/** הקובץ יכול להגיע ממקום אחר: ציור שיש בו משהו שלא מכירים לא מצויר */
function piece(id, { box, paths }) {
  // ציור רחב תופס חלק גדול מהשורה, וציור גבוה נשאר נמוך, כמו ברושם
  const wide = Math.min(0.6, Math.max(0.03, (0.14 * box[0]) / box[1])),
    rec = { id, name: 'עיטור', group: 'lines', kind: 'divider', motif: true, wide, box, paths }
  return ornamentProblems(rec).length ? null : rec
}

/** @returns {Promise<{ id: string, name: string, kind: 'own', entry: any, newer: boolean }[]>} */
export async function ownOrnaments() {
  const { entries } = await listItems('ornament')
  return entries.flatMap((entry, i) => {
    const id = 'own-' + i, // בתוך החלון בלבד. המזהה שבקובץ יכול לחזור בשני קבצים
      item = { id, name: entry.item.name, kind: /** @type {const} */ ('own'), entry, newer: entry.state === 'newer' }
    if (item.newer) return [item]
    const rec = piece(id, entry.item.data)
    if (rec) addOwn(rec)
    return rec ? [item] : []
  })
}
