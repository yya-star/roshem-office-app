// SPDX-License-Identifier: AGPL-3.0-only
// מה שרושם מוסיף לעורך סביב הכתיבה: חיפוש, גופנים, חלוניות בסרגלי הצד וכלי טקסט
import { pref, setPref } from '../shared/prefs.js'
import { addSide } from '../features/side-bars/window/side.js'
import { createFind } from '../features/find/window/find.js'
import { createNotes, createCheck } from '../features/side-bars/window/panels.js'
import { createData } from '../features/stats/window/data.js'
import { createHelp } from '../features/help/window/help.js'
import { createPolish } from '../features/page-polish/window/polish.js'
import { createTools } from '../features/toolbox/window/toolbox.js'
import { installFontPicker, createPicker } from '../shared/fontpicker.js'

const STYLE = `
.roshem-icon { display: inline-flex; width: 20px; height: 20px; }
.roshem-panel { height: 100%; display: flex; flex-direction: column; box-sizing: border-box; padding: 10px; gap: 7px; font: 13px 'Segoe UI', Arial, sans-serif; color: #222; background: #fff; }
.roshem-panel [hidden] { display: none !important; }
.roshem-panel h3 { margin: 0; font-size: 14px; }
.roshem-panel input:not([type=checkbox]), .roshem-panel select, .roshem-panel .rf-btn { font: inherit; height: 28px; box-sizing: border-box; border: 1px solid #c8ccd2; border-radius: 4px; background: #fff; color: inherit; padding: 2px 7px; min-width: 0; }
.roshem-panel input:focus-visible, .roshem-panel select:focus-visible, .roshem-panel button:focus-visible { outline: 2px solid #2b4a6f; outline-offset: -1px; }
.roshem-panel .rf-btn { cursor: pointer; }
.roshem-panel .rf-btn:hover { background: #eef2f7; }
.rf-head { display: flex; justify-content: space-between; align-items: center; }
.rf-tab { font: 600 13px 'Segoe UI', Arial, sans-serif; border: 0; border-bottom: 2px solid transparent; background: none; padding: 5px 10px; cursor: pointer; color: #666; }
.rf-tab[aria-selected=true] { color: #2b4a6f; border-color: #2b4a6f; }
.roshem-panel .rf-close { border: 0; }
.rf-row { display: flex; gap: 5px; align-items: center; }
.rf-row > .rf-input, .rf-row > select { flex: 1; }
.rf-row > .rf-special { flex: 0 0 72px; color: #555; }
.rf-input[aria-invalid=true] { border-color: #a4262c; }
.rf-replace { display: flex; flex-direction: column; gap: 5px; }
.rf-toggle.on { background: #dfe8f3; border-color: #2b4a6f; }
.rf-format { display: flex; flex-direction: column; gap: 5px; padding: 8px; background: #f5f7fa; border-radius: 5px; }
.rf-format small { color: #666; }
.rf-format .rf-row > select { flex: 1 1 0; padding: 2px 3px; }
.rf-saved .rf-name { height: auto; min-height: 28px; overflow-wrap: anywhere; }
.rf-form { display: flex; flex-direction: column; gap: 6px; }
.rf-form h4 { margin: 6px 0 0; font-size: 12px; color: #555; border-bottom: 1px solid #e6e8eb; padding-bottom: 3px; }
.rf-scope { margin: 0; padding: 5px 8px; background: #f3f5f8; border-radius: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rf-name { flex: 1; }
.rf-value { min-width: 26px; text-align: center; }
.rf-form .rf-row { margin: 0; font-weight: normal; }
.rf-form .rf-row > select { flex: 0 0 112px; }
.rf-form .rf-row > .rf-btn:only-of-type, .rf-form .rf-row:not(:has(.rf-name)) > .rf-btn { flex: 1; }
.roshem-panel .rf-btn:disabled { color: #aaa; cursor: default; background: #fafafa; }
.rf-section.rf-row .rf-btn { height: 22px; font-weight: normal; }
.rf-ticks { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 8px; }
.rf-tick { display: flex; align-items: center; gap: 5px; margin: 0; font-weight: normal; cursor: pointer; }
.rf-tick input { margin: 0; }
.rf-bar { border-top: 1px solid #e6e8eb; padding-top: 7px; }
.rf-count { flex: 1; color: #555; }
.rf-list { flex: 1; min-height: 60px; overflow-y: auto; margin: 0 -10px -10px; padding: 0 6px 8px; user-select: text; }
.rf-section { position: sticky; top: 0; background: #f3f5f8; color: #555; font-size: 12px; font-weight: 600; padding: 4px 8px; margin: 0; }
.rf-hit { display: block; width: 100%; text-align: right; font: inherit; line-height: 1.45; border: 0; border-bottom: 1px solid #eef0f2; background: none; padding: 6px 8px; cursor: pointer; overflow-wrap: anywhere; }
.rf-fixable { display: flex; align-items: center; gap: 6px; border-bottom: 1px solid #eef0f2; padding-inline-end: 6px; }
.rf-fixable .rf-hit { flex: 1; min-width: 0; border-bottom: 0; }
.rf-fixable .rf-btn { flex: none; height: 24px; font-size: 12px; }
.rf-section { flex-wrap: wrap; }
.rf-section .rf-count { flex: 1 0 150px; }
.rf-hit:hover { background: #f0f4f9; }
.rf-hit.cur { background: #dfe8f3; }
.rf-hit mark { background: #ffe58a; color: inherit; padding: 0; }
.rf-hit small { color: #777; }
.roshem-about { padding: 24px 32px 0; max-width: 560px; margin: 0 auto; font: 14px/1.6 'Segoe UI', Arial, sans-serif; color: #222; }
.roshem-about h2 { font-size: 22px; margin: 0 0 10px; }
.roshem-about p { margin: 0 0 10px; }
.roshem-texts { display: flex; flex-wrap: wrap; gap: 6px; }
.roshem-about button { font: inherit; padding: 2px 10px; border: 1px solid #c8ccd2; border-radius: 4px; background: #fff; cursor: pointer; }
.rf-list p { padding: 5px 8px; margin: 0; }
`

/**
 * @param {any} frame החלון של העורך
 * @param {{ editor: any, fonts: any[], systems: () => any[], label: (s: any) => string, issues: () => string[], toPane: (m: any) => void, toast: (t: string) => void, back: () => void, side: () => void }} on
 */
export function addExtras(frame, on) {
  const { editor } = on,
    head = frame.document.head,
    style = frame.document.createElement('style')
  style.textContent = STYLE
  head.append(style)

  const names = on.fonts.map(f => f.name)
  let cache = null
  /** הטקסט של החיבור נקרא שוב רק אחרי שינוי */
  const texts = (look = false) => {
    const at = editor.edits()
    if (!cache || cache.at !== at || (look && !cache.look)) cache = { at, look, blocks: editor.texts(look) }
    return cache.blocks
  }
  const go = (from, to) => {
    editor.place(from, to)
    on.back()
  }
  const smart = v => {
    if (v !== undefined) setPref('roshem-smart', v ? '1' : '0')
    const now = pref('roshem-smart') !== '0'
    editor.smart(now)
    return now
  }
  smart()

  const fontPicker = installFontPicker(frame, on.fonts, editor),
    picker = createPicker(window, on.fonts),
    side = addSide(frame, on.version, on.dated, (title, address) => tools.file(title, address))
  const find = createFind(frame, {
    ...on,
    texts,
    fonts: () => names,
    marked: hits => on.toPane({ type: 'found', hits: hits.map(({ id, last, from, to }) => ({ id, last, from, to })) }),
    moved: () => {},
    closed: () => {
      search.close()
      on.back()
    }
  })
  const search = side.search({ box: find.box, show: find.show, hide: find.hide })
  const notes = createNotes(frame, { ...on, texts, go }),
    notesPanel = side.panel('notes', 'רשימת ההערות', notes),
    review = createCheck(frame, { ...on, texts, go }),
    reviewPanel = side.panel('check', 'בדיקה לפני הדפסה', review),
    polish = createPolish(frame, { ...on, go, fit: (id, dir) => on.fit(id, dir) }),
    polishPanel = side.panel('polish', 'ליטוש העמוד: פסקאות, שורות ואותיות פתיחה', polish),
    data = createData(frame, { ...on, texts, go }),
    dataPanel = side.panel('data', 'נתוני החיבור ומראי מקומות', data),
    help = side.panel('help', 'מדריך (F1)', createHelp(frame)),
    layout = side.layout(on.views, on.design)
  const tools = createTools({ ...on, texts, picker: () => picker, smart })

  const openFind = replace => search.open(replace, editor.picked())
  // כל הדרכים של העורך אל החיפוש שלו
  const { DE } = frame,
    left = DE.getController('LeftMenu'),
    toolbar = DE.getController('Toolbar').toolbar
  left.onShowHideSearch = () => openFind(false)
  frame.Common.NotificationCenter.off('search:show')
  frame.Common.NotificationCenter.on('search:show', () => openFind(false))
  if (toolbar.btnReplace) toolbar.btnReplace.off('click').on('click', () => openFind(true))

  return {
    find,
    openFind,
    fontPicker,
    picker,
    tools,
    review: reviewPanel,
    notes: notesPanel,
    polish: polishPanel,
    help,
    data: dataPanel,
    fitted: polish.fitted,
    moved: polish.changed,
    texts,
    mode: (mode, designing) => layout.mode(mode, designing),
    changed() {
      find.changed()
      notes.changed()
      polish.changed()
      data.changed()
    }
  }
}
