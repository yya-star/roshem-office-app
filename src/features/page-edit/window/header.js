// SPDX-License-Identifier: AGPL-3.0-only
// לחיצה כפולה על הכותרת העליונה או על מספר העמוד בעמוד המעומד: הכותרת נפתחת לעריכה במסמך עצמו, ובסיום חוזרים לעמוד
/** @param {{ api: any, editor: any, mode: () => string, setMode: (m: string, passing?: boolean) => void, toast: (t: string) => void }} on */
export function createHeader(on) {
  let back = '' // התצוגה שחוזרים אליה
  return {
    open(top) {
      const was = on.mode()
      if (was === 'page') on.setMode('write', true)
      const page = Math.max(0, on.api.getCurrentPage?.() || 0)
      if (!(top ? on.api.GoToHeader(page) : on.api.GoToFooter(page))) {
        if (was === 'page') on.setMode(was)
        return on.toast('הכותרת לא נפתחה. נסו שוב בעוד רגע')
      }
      back = was === 'page' ? was : ''
      on.toast(back ? 'עריכת הכותרת. לחיצה כפולה בטקסט, או Esc, חוזרת לעמוד' : 'עריכת הכותרת')
    },
    /** הסמן זז: אם הוא כבר לא בכותרת, העריכה הסתיימה */
    moved() {
      if (!back || on.editor.inHeader()) return
      const to = back
      back = ''
      // מי שעבר בינתיים לתצוגה אחרת נשאר בה
      // אחרי שהעורך סיים לטפל בלחיצה
      setTimeout(() => on.mode() === 'write' && on.setMode(to))
    }
  }
}
