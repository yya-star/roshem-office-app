// SPDX-License-Identifier: AGPL-3.0-only
// מתי לגבות את מה שלא נשמר. בהפסקה בכתיבה, לכל היותר פעם בדקה; ומי שכותב ברצף לא נשאר בלי גיבוי:
// אחרי שתי דקות די ברגע שבין מילה למילה, ואחרי שלוש לא מחכים יותר.
// הקריאה של המסמך עוצרת את העורך לרגע, ולכן קודם מחפשים רגע שבו לא מקלידים
const MINUTE = 60000,
  /** [זמן מהשינוי הראשון שלא גובה, כמה זמן בלי הקלדה] */
  WHEN = [
    [0, 10000],
    [2 * MINUTE, 400],
    [3 * MINUTE, 0]
  ]

/** @param {{ edits: () => number, modified: () => boolean, busy: () => boolean, write: () => Promise<boolean>, now?: () => number }} act write – true כשהגיבוי נכתב */
export function createBackup(act) {
  const now = act.now || Date.now
  let done = 0, // מספר השינויים שכבר נמצא בגיבוי או בקובץ
    seen = 0,
    typed = now(),
    since = 0, // השינוי הראשון שלא גובה. 0 – אין
    last = now(),
    running = null
  const write = () => {
    const edits = act.edits()
    last = now()
    return (running = act
      .write()
      .then(ok => ok && kept(edits))
      .finally(() => (running = null)))
  }
  /** @param {number} edits מה שכבר כתוב, גם בשמירה */
  const kept = edits => {
    done = Math.max(done, edits)
    // מה שנכתב בזמן הגיבוי מחכה לבא
    since = act.edits() === done ? 0 : now()
  }
  return {
    kept,
    /** הגיבוי שנכתב עכשיו, אם יש: שמירה מחכה לו, כדי שהוא לא ייכתב אחריה ויישאר כמסמך שלא נשמר */
    ended: () => running,
    /** נקרא כמה פעמים בשנייה */
    tick() {
      const edits = act.edits(),
        at = now()
      if (edits !== seen) typed = at
      seen = edits
      if (edits === done || !act.modified()) return void (since = 0)
      since ||= at
      if (running || act.busy() || at - last < MINUTE) return
      if (WHEN.some(([age, rest]) => at - since >= age && at - typed >= rest)) write()
    },
    /** עכשיו, בלי לחכות */
    async force() {
      await running
      if (!act.busy() && act.edits() !== done && act.modified()) await write()
    }
  }
}
