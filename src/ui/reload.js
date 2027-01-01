// SPDX-License-Identifier: AGPL-3.0-only
// כשהרשת במחשב מתחלפת – למשל Wi‑Fi שמתחבר – הדפדפן מבטל טעינות גם מהמחשב עצמו, והעורך נשאר בלי חלק מהקוד.
// לפני שמשהו נכתב אפשר לטעון את הדף שוב
const KEY = 'roshem-reloads'

/** @param {HTMLIFrameElement} iframe @param {() => boolean} changed האם יש מה לאבד @param {(win: Window) => void} begun הדף של העורך התחיל להיטען */
export function reloadIfBroken(iframe, changed, begun) {
  let seen = null
  const failed = e => {
    const again = +(sessionStorage.getItem(KEY) || 0)
    if (e.target?.tagName !== 'SCRIPT' || changed() || again >= 3) return
    sessionStorage.setItem(KEY, String(again + 1))
    location.reload()
  }
  const watch = setInterval(() => {
    const win = iframe.contentWindow
    if (!win || win.location.href === 'about:blank' || win.document === seen) return
    seen = win.document
    win.addEventListener('error', failed, true)
    begun(win)
  }, 10)
  setTimeout(() => clearInterval(watch), 60000)
}
