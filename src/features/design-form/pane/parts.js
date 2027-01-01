// SPDX-License-Identifier: AGPL-3.0-only
// מה שטופס העיצוב מקבל מהמנוע, מההגדרות ומהעימוד. הטופס עצמו לא מייבא אותם
import { PAPERS, SPACING, HEAD, placesOf } from '../../../pane/settings.js'
import { MARK_FORMATS, HEADING_FORMATS, PARA_NUM_FORMATS } from 'roshem/util.js'
import { HEADING_DECOS } from 'roshem/doc/model.js'
import { RULE_STYLES, SIDE_PLACES, SIDE_LOOKS, SIDE_ALIGN, SIDE_COLORS, SIDE_HEIGHTS } from 'roshem/doc/notelook.js'
import { START_ON } from 'roshem/doc/pagerules.js'
import { buildMeta } from '../../../pane/book.js'
import { roleKey, roleOf } from '../../templates/pane/record.js'
import { createFields } from '../../commentary/pane/fields.js'
import { buildPlaces } from '../../commentary/pane/places.js'
import { pageOf } from '../../commentary/pane/arrange.js'

const named = (formats, without) => Object.entries(formats).filter(([k]) => !without.includes(k)).map(([k, f]) => [k, f.name])

export const PARTS = {
  // רשימות: [ערך, שם]
  PAPERS,
  SPACING,
  HEAD,
  MARKS: named(MARK_FORMATS, []),
  HEAD_NUMS: [['', 'בלי'], ...named(HEADING_FORMATS, ['none', 'custom'])],
  PARA_NUMS: [['', 'בלי'], ...named(PARA_NUM_FORMATS, ['none'])],
  DECOS: Object.entries(HEADING_DECOS),
  RULE_STYLES,
  SIDE_PLACES,
  SIDE_LOOKS,
  SIDE_ALIGN,
  SIDE_COLORS,
  SIDE_HEIGHTS,
  STARTS: START_ON.slice(2), // בלי "בהמשך העמוד", שלטופס יש לו שם וערך משלו
  /** המקומות שהתבנית מאפשרת להערות */
  placesOf,
  /** הפריסה שהמנוע מקבל, עם כל ברירות המחדל */
  layoutOf: (book, settings) => buildMeta(book, settings).layout,
  /** המזהה של כל מערכת בפריסה ← התפקיד שלה בתבנית @param {any[]} list */
  keysOf: list => new Map(list.map((s, i) => ['x' + (i + 1), roleKey(roleOf(s, i))])),
  createFields,
  buildPlaces,
  pageOf
}
