// SPDX-License-Identifier: AGPL-3.0-only
// הפריטים של המשתמש בתיקייה המשותפת, דרך השרת (host/useritems.go). המבנה עצמו: shared/lib/useritems.js.
// מה שתוכנה אחרת שינתה בינתיים לא נדרס: השינוי שלנו נשמר כעותק לצידו
import { readItem, writeItem } from '../../../shared/lib/useritems.js'

/** @typedef {{ state: 'ok' | 'newer', item: any, file: string, stamp: string }} Entry */

const CHANGED = 409
async function ask(method, kind, { file = '', stamp = '' } = {}, body) {
  const r = await fetch(`/api/items/${kind}?${new URLSearchParams({ file, stamp })}`, { method, body })
  if (r.ok) return r.json()
  throw Object.assign(Error(await r.text()), { status: r.status })
}

export const newId = () => 'u' + crypto.randomUUID().replaceAll('-', '').slice(0, 12)

/** @param {string} kind @returns {Promise<{ entries: Entry[], unread: number }>} לפי השם. unread – קבצים שלא נקראו */
export async function listItems(kind) {
  const { items, unread } = await ask('GET', kind),
    entries = []
  for (const { file, text, stamp } of items) {
    const read = readItem(text)
    if (read.state !== 'skip' && read.item.kind === kind) entries.push({ ...read, file, stamp })
  }
  return { entries: entries.sort((a, b) => a.item.name.localeCompare(b.item.name, 'he')), unread }
}

/** @param {Entry | null} entry הפריט שהשתנה, או null לפריט חדש @returns {Promise<{ file: string, copied: boolean }>} copied – הקובץ השתנה בינתיים, והשינוי שלנו נשמר לצידו */
export async function saveItem(entry, item) {
  try {
    return { ...(await ask('POST', item.kind, entry || {}, writeItem(item))), copied: false }
  } catch (e) {
    if (e.status !== CHANGED) throw e
    return { ...(await ask('POST', item.kind, {}, writeItem({ ...item, id: newId(), name: item.name + ' (עותק)' }))), copied: true }
  }
}

/** @param {Entry} entry @returns {Promise<boolean>} false – הקובץ השתנה בינתיים, ולכן לא נמחק */
export async function removeItem(entry) {
  try {
    await ask('DELETE', entry.item.kind, entry)
    return true
  } catch (e) {
    if (e.status !== CHANGED) throw e
    return false
  }
}
