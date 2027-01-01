// SPDX-License-Identifier: AGPL-3.0-only
// קובץ של רושם נהפך למסמך של העורך בדף נסתר, בכתובת של חלונית העימוד: הקוד של רושם כבר שם, והקובץ לא רץ בחלון עצמו
const LONGEST = 120000

/** @param {string} origin הכתובת של החלונית @param {'ktav'|'docx'} kind @param {ArrayBuffer} data
 * @returns {Promise<{ docx: Uint8Array, settings: string, systems: number, restored: number }>} */
export function convert(origin, kind, data) {
  return new Promise((done, fail) => {
    const frame = document.createElement('iframe')
    const end = (then, value) => {
      clearTimeout(timer)
      removeEventListener('message', heard)
      frame.remove()
      then(value)
    }
    const heard = e => {
      if (e.origin !== origin || e.source !== frame.contentWindow) return
      if (e.data.type === 'import-ready') frame.contentWindow.postMessage({ type: 'import', kind, data }, origin)
      if (e.data.type === 'imported') e.data.error ? end(fail, Error(e.data.error)) : end(done, e.data)
    }
    const timer = setTimeout(() => end(fail, Error('ההמרה ארכה זמן רב מדי')), LONGEST)
    addEventListener('message', heard)
    frame.hidden = true
    frame.src = origin + '/pane/import.html'
    document.body.append(frame)
  })
}

// העיצוב של הקובץ נכתב במסמך רק כשהעורך מוכן. אם הדף נטען שוב, השרת כבר מוסר מסמך שהומר, והעיצוב נלקח מכאן
const KEPT = 'roshem-import'
/** @param {string} id @returns {{ settings: string, message: string } | null} */
export function restored(id) {
  const kept = JSON.parse(sessionStorage.getItem(KEPT) || 'null')
  return kept?.id === id ? { settings: kept.settings, message: '' } : null
}

/** ממיר את הקובץ שממתין אצל השרת. מסמך Word שלא הומר נפתח כמו שהוא
 * @param {string} origin @param {{ id: string, roshem: string }} d
 * @returns {Promise<{ settings: string, message: string }>} */
export async function restore(origin, d) {
  const address = `/api/doc/${d.id}/roshem`
  const give = async body => {
    const r = await fetch(address, { method: 'POST', body })
    if (!r.ok) throw Error(await r.text())
  }
  try {
    const file = await fetch(address)
    if (!file.ok) throw Error('הקובץ לא נקרא')
    const made = await convert(origin, d.roshem, await file.arrayBuffer())
    sessionStorage.setItem(KEPT, JSON.stringify({ id: d.id, settings: made.settings }))
    await give(made.docx)
    const notes = d.roshem === 'ktav' ? 'נפתח מקובץ של רושם. השמירה תהיה לקובץ Word חדש, והקובץ המקורי לא משתנה.' : made.restored ? `${made.restored} ביאורים של רושם חזרו להיות הערות, לפי המערכות שלהם.` : ''
    return { settings: made.settings, message: notes }
  } catch (e) {
    sessionStorage.removeItem(KEPT) // המספר של המסמך יכול לעבור למסמך שייפתח במקומו
    if (d.roshem === 'ktav') throw e
    console.error(e)
    await give(null)
    return { settings: '', message: 'המערכות של רושם לא זוהו בקובץ הזה, והוא נפתח כמו שהוא.' }
  }
}

const KINDS = { ktav: 'עותק לרושם', html: 'דף אינטרנט', md: 'קובץ Markdown' }
/** עותק של המסמך בסוג אחר: של רושם, דף אינטרנט או Markdown. המסמך הפתוח נשאר קובץ Word
 * @param {{ doc: () => any, bin: () => any, toPane: (m: any) => void, toast: (t: string) => void }} on */
export function createCopies(on) {
  let last = 0,
    waiting = null
  /** @returns {Promise<{ text: string, notes: number, warnings: string[] }>} */
  async function make(kind) {
    const d = on.doc(),
      r = await fetch(`/api/doc/${d.id}/docx`, { method: 'POST', body: on.bin() })
    if (!r.ok) throw Error(await r.text())
    const docx = await r.arrayBuffer()
    return new Promise((done, fail) => {
      const id = ++last,
        timer = setTimeout(() => fail(Error('ההמרה ארכה זמן רב מדי')), LONGEST)
      waiting = m => {
        if (m.id !== id) return
        clearTimeout(timer)
        m.error ? fail(Error(m.error)) : done(m)
      }
      on.toPane({ type: 'to-file', kind, id, docx, title: d.name.replace(/\.\w+$/, '') })
    })
  }
  return {
    make,
    arrived: m => waiting?.(m),
    async save(kind) {
      try {
        on.toast('מכין את הקובץ…')
        const { text, warnings } = await make(kind),
          r = await fetch(`/api/doc/${on.doc().id}/copy/${kind}`, { method: 'POST', body: text })
        if (!r.ok) throw Error(await r.text())
        if (r.status === 204) return on.toast('הקובץ לא נשמר')
        on.toast(`נשמר ${KINDS[kind]}: ${(await r.json()).name}${warnings.length ? '. ' + warnings.join(' ') : ''}`)
      } catch (e) {
        on.toast('הקובץ לא נשמר. ' + e.message)
      }
    }
  }
}
