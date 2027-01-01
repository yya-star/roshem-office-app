// SPDX-License-Identifier: AGPL-3.0-only
// סרגלי הצד: כל מה ששייך לכתיבה – ניווט, חיפוש, והגדרות של פסקה, טבלה ותמונה – בסרגל אחד בימין. בשמאל נשאר רק
// העימוד של רושם. בעורך המקורי ההגדרות נפתחות בצד השני, צמוד לעימוד, ונראו כחלק ממנו
const STRIP = 40 // הרוחב של סרגל כפתורים

const STYLE = `
  #left-menu { z-index: 2; }
  #left-menu .tool-menu-btns { background: var(--background-pane, #f1f1f1); overflow: hidden auto; scrollbar-width: none; }
  #right-menu { z-index: 1; }
  #right-menu .tool-menu-btns { display: none; }
  #view-right-menu .right-panel { padding: 0 ${STRIP + 4}px 7px 3px; border: 0; }
  #left-menu .roshem-split { height: 1px; margin: 4px 3px 11px; background: var(--border-divider, #d5d8dc); }
  #roshem-strip { height: 100%; }
  #roshem-strip .tool-menu-btns { left: 0; }
  #roshem-side-view { display: flex; flex-direction: column; width: 34px; margin: 6px 0 12px -3px; padding: 2px; border: 1px solid #c8ccd2; border-radius: 6px; background: #fff; }
  #roshem-side-view button { border: 0; background: none; padding: 0; height: 22px; font: 11px/22px 'Segoe UI', Arial, sans-serif; color: #444; border-radius: 4px; cursor: pointer; }
  #roshem-side-view #roshem-side-layout { display: flex; justify-content: center; align-items: center; height: 26px; }
  #roshem-side-view button:hover { background: #e6ebf1; }
  #roshem-side-view button:focus-visible { outline: 2px solid #2b4a6f; outline-offset: 1px; }
  #roshem-side-view button[aria-pressed=true] { background: #2b4a6f; color: #fff; }
  #id-right-menu-mail-merge { display: none !important; }
`

/** @param {any} frame החלון של העורך @returns {HTMLElement} הסרגל השמאלי, לכפתורים של רושם */
export function arrangeBars(frame) {
  const { DE, Common, $ } = frame,
    doc = frame.document,
    box = doc.getElementById('viewport-hbox-layout'),
    settings = DE.getController('RightMenu').getView('RightMenu'),
    menu = DE.getController('LeftMenu').leftMenu,
    layout = DE.getController('Viewport').getView('Viewport').hlayout
  const style = doc.createElement('style')
  style.textContent = STYLE
  doc.head.append(style)

  const strip = doc.createElement('div')
  strip.id = 'roshem-strip'
  strip.className = 'layout-item'
  strip.innerHTML = '<div class="tool-menu"><div class="tool-menu-btns" role="menubar" aria-label="עימוד"></div></div>'
  box.prepend(strip)

  // הכפתורים של ההגדרות עוברים לסרגל שבימין, מתחת לניווט. החלונית שלהם נפתחת לידו
  const buttons = menu.el.querySelector('.tool-menu-btns'),
    line = doc.createElement('div')
  line.className = 'roshem-split'
  buttons.append(line, ...settings.el.querySelectorAll('.tool-menu-btns > button'))

  const panel = (alias, id, resize) => ({ el: $('#' + id), rely: true, alias, resize: { hidden: true, autohide: false, ...resize } })
  // להגדרות יש סרגל משלהן ברוחב קבוע, והוא נמצא עכשיו מתחת לסרגל שלידן
  const width = layout.getElementWidth
  layout.getElementWidth = el => width.call(layout, el) - (el[0]?.id === 'right-menu' ? STRIP : 0)
  layout.changeLayout([
    { el: $(strip), width: STRIP, alias: 'roshem' },
    { el: $('#editor-container'), stretch: true },
    panel('history', 'left-panel-history', { min: -600, max: -300 }),
    panel('right', 'right-menu', { min: -600, max: -260 }),
    panel('left', 'left-menu', { min: -600, max: -300 })
  ])

  // חלונית אחת בכל פעם
  const open = settings.onBtnMenuClick,
    openLeft = menu.onBtnMenuClick
  settings.onBtnMenuClick = function (b) {
    if (b?.pressed) menu.close()
    return open.apply(this, arguments)
  }
  menu.onBtnMenuClick = function (b) {
    if (b?.pressed && !settings.minimizedMode) settings.clearSelection()
    return openLeft.apply(this, arguments)
  }
  Common.NotificationCenter.trigger('layout:changed', 'main')
  return strip.querySelector('.tool-menu-btns')
}
