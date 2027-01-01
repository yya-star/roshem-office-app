// SPDX-License-Identifier: AGPL-3.0-only
// שמירה אוטומטית לקובץ, למי שבחר בה. הגיבוי של מה שלא נשמר עובד תמיד, גם בלעדיה.
// שומרים רק בהפסקה בכתיבה, ורק מסמך שכבר יש לו קובץ: אחרת היה נפתח חלון באמצע העבודה
const EVERY = 3 * 60000

/** @param {{ on: () => boolean, saved: () => boolean, modified: () => boolean, edits: () => number, busy: () => boolean, save: () => Promise<any>, now?: () => number, every?: number }} act */
export function createAutosave(act) {
  const now = act.now || Date.now,
    every = act.every || EVERY
  let last = now(),
    seen = 0
  return {
    /** נקרא כל כמה שניות @returns {boolean} נשמר עכשיו */
    tick() {
      const edits = act.edits(),
        resting = edits === seen
      seen = edits
      if (!act.on() || !act.saved() || !act.modified()) {
        // מסמך שאין בו שינויים: הזמן נספר מהשינוי הראשון
        if (!act.modified()) last = now()
        return false
      }
      if (!resting || act.busy() || now() - last < every) return false
      last = now()
      act.save()
      return true
    }
  }
}
