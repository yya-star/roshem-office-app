// SPDX-License-Identifier: AGPL-3.0-only
// המקום של העימוד בחלון: בתוך העורך, מתחת לסרגל שלו. כך יש חלון אחד וסרגל אחד, והתפריטים של העורך נפתחים מעל העמודים

const STYLE = `
  #editor_sdk { position: relative; }
  #roshem-pane { position: absolute; left: 0; top: 0; width: var(--roshem, 34%); height: 100%; border: 0; z-index: 5; background: #e9ebee; }
  #roshem-grip { position: absolute; left: var(--roshem, 34%); top: 0; width: 6px; height: 100%; z-index: 6; cursor: col-resize; background: #dfe2e6; }
  #roshem-grip:hover { background: #9db4cf; }
  #editor-container[data-roshem=side] > #editor_sdk { width: calc(100% - var(--roshem, 34%) - 6px); margin-left: calc(var(--roshem, 34%) + 6px); }
  #editor-container[data-roshem=page] > #roshem-pane { width: 100%; }
  /* הגלילה של דפי הכתיבה, שלא נראים עכשיו */
  #editor-container[data-roshem=page] :is(#id_panel_right, #id_horscrollpanel) { visibility: hidden !important; }
  /* לא display:none: מסמך בלי מידות לא יכול למדוד טקסט, והעימוד היה נכשל */
  #editor-container[data-roshem=write] > #roshem-pane { left: -9999px; width: 600px; visibility: hidden; }
  #editor-container:not([data-roshem=side]) > #roshem-grip { display: none; }
  #editor-container.roshem-drag iframe { pointer-events: none; }
  #roshem-pages { display: none; }
  body[data-roshem=page] #roshem-pages { display: inline-block; margin: 0 14px; }
  body[data-roshem=page] #label-pages, body[data-roshem=page].roshem-flow #roshem-pages { display: none; }
`

/**
 * @param {any} frame החלון של העורך @param {string} address
 * @param {{ width: string, resized: () => void, keep: (width: string) => void }} on
 */
export function addPane(frame, address, { width, resized, keep }) {
  const doc = frame.document,
    box = doc.getElementById('editor-container'),
    style = doc.createElement('style'),
    pane = doc.createElement('iframe'),
    grip = doc.createElement('div')
  style.textContent = STYLE
  doc.head.append(style)
  pane.id = 'roshem-pane'
  pane.title = 'עימוד'
  pane.src = address
  grip.id = 'roshem-grip'
  grip.title = 'גרירה משנה את רוחב העימוד'
  if (width) box.style.setProperty('--roshem', width)
  box.append(pane, grip)
  grip.onpointerdown = e => {
    grip.setPointerCapture(e.pointerId)
    box.classList.add('roshem-drag')
    const area = box.getBoundingClientRect()
    grip.onpointermove = v => {
      const share = Math.min(0.7, Math.max(0.2, (v.clientX - area.left) / area.width))
      box.style.setProperty('--roshem', share * 100 + '%')
    }
    grip.onpointerup = () => {
      grip.onpointermove = grip.onpointerup = null
      box.classList.remove('roshem-drag')
      keep(box.style.getPropertyValue('--roshem'))
      resized()
    }
  }
  let before = null // הרוחב מלפני שהטופס נפתח
  return {
    /** הטופס נפתח לצד העמודים, והחלונית מתרחבת בשבילו כדי שהעמוד לא יקטן; בסגירה היא חוזרת */
    room(open) {
      const now = box.style.getPropertyValue('--roshem')
      if (open && !before) {
        const share = Math.min(0.7, (pane.getBoundingClientRect().width + 316) / box.getBoundingClientRect().width)
        before = { was: now, set: share * 100 + '%' }
        box.style.setProperty('--roshem', before.set)
      } else if (!open && before) {
        // אם המשתמש גרר בינתיים, הרוחב שהוא בחר נשאר
        if (now === before.set) box.style.setProperty('--roshem', before.was)
        before = null
      } else return
      resized()
    },
    top: () => doc.getElementById('editor_sdk').getBoundingClientRect().top,
    bottom: () => doc.getElementById('editor_sdk').getBoundingClientRect().bottom,
    /** דף אחר באותה מסגרת @param {string} address */
    load: address => (pane.src = address),
    get contentWindow() {
      return pane.contentWindow
    },
    show(mode) {
      // התצוגה הרציפה היא אותה מסגרת, במקום דפי הכתיבה
      box.dataset.roshem = doc.body.dataset.roshem = mode === 'flow' ? 'page' : mode
      doc.body.classList.toggle('roshem-flow', mode === 'flow')
    },
    /** נקודה בעמודים ← הנקודה באזור של העורך */
    point(x, y) {
      const a = pane.getBoundingClientRect(),
        b = doc.getElementById('editor_sdk').getBoundingClientRect()
      return [a.left + x - b.left, a.top + y - b.top]
    }
  }
}
