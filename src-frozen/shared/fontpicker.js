// SPDX-License-Identifier: AGPL-3.0-only
// חיבור של בורר הגופנים של רושם (roshem/ui/fontpicker.js) לכל מקום שיש בו שדה של גופן, גם בסרגל ובחלונות של העורך.
// הבורר של רושם נפתח מתוך select. כאן נבנה בשבילו select שקוף מעל השדה, והקבוצות והסדר שלהן נקבעים בו
import { pref, setPref } from './prefs.js'
import { builder } from './dom.js'

const HERE = new URL('../picker/', import.meta.url).href
const FOREIGN = 'AaBbCc 123',
  RECENT = 6

const STYLE = `
.fp-box { position: fixed; z-index: 10000; width: min(368px, calc(100vw - 14px)); display: flex; flex-direction: column; box-sizing: border-box; background: #fff; border: 1px solid #c8ccd2; border-radius: 6px; box-shadow: 0 8px 26px #0003; font: 13px 'Segoe UI', Arial, sans-serif; color: #222; overflow: hidden; direction: rtl; }
.fp-box .fp-search { flex: none; margin: 9px 10px 5px; padding: 5px 9px; font: inherit; border: 1px solid #c8ccd2; border-radius: 4px; width: auto; height: auto; box-sizing: border-box; outline-color: #2b4a6f; }
.fp-example { flex: none; padding: 4px 14px 8px; border-bottom: 1px solid #e1e4e8; }
.fp-preview { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 22px; line-height: 1.55; text-align: center; }
.fp-list { overflow: auto; min-height: 0; max-height: min(420px, 55vh); overscroll-behavior: contain; scroll-padding-block: 30px 6px; padding-bottom: 6px; }
.fp-group { position: sticky; top: 0; z-index: 1; background: #f3f5f8; color: #555; font-size: 12px; font-weight: 600; padding: 4px 10px; }
.fp-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0 10px; min-height: 33px; cursor: pointer; }
.fp-row:hover, .fp-row.fp-active { background: #e8eff8; }
.fp-row.cur { box-shadow: inset -3px 0 #2b4a6f; }
.fp-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fp-sample { flex: none; max-width: 46%; font-size: 19px; line-height: 30px; height: 30px; overflow: hidden; white-space: nowrap; }
.fp-empty { padding: 12px; margin: 0; color: #777; }
.fp-box .fp-reset { flex: none; margin: 6px 10px 8px; padding: 5px; font: inherit; color: inherit; background: #fff; border: 1px solid #c8ccd2; border-radius: 4px; cursor: pointer; }
.fp-box .fp-reset:hover { background: #f0f3f7; }
.fp-box [hidden] { display: none; }
.fp-field { cursor: pointer; }
.fp-anchor { position: fixed; opacity: 0; pointer-events: none; }
.fp-anchor select { width: 100%; height: 100%; min-width: 0; min-height: 0; margin: 0; padding: 0; border: 0; }
`

const recent = () => {
  try {
    return JSON.parse(pref('roshem-fonts')) || []
  } catch {
    return []
  }
}

/** הקוד של רושם פועל על החלון שבו נטען, ולכן הוא נטען בכל חלון לעצמו */
function roshemIn(win) {
  win.RoshemFonts ||= new Promise((done, failed) => {
    win.RoshemFontsReady = done
    const s = win.document.createElement('script')
    s.type = 'module'
    s.onerror = () => failed(new Error('font picker'))
    s.textContent = `import { showFontPicker } from '${HERE}ui/fontpicker.js'
import { docState } from '${HERE}ctx/doc.js'
import { loadByFullName } from '${HERE}doc/fonts.js'
window.RoshemFontsReady({ showFontPicker, docState, loadByFullName })`
    win.document.head.append(s)
  })
  return win.RoshemFonts
}

// גופן שהשם שלו ברשימה אינו שם המשפחה שהדפדפן מכיר ("BA Franknatan Bold") נטען לפי שמו המלא, ולא מוצג בגופן אחר.
// הבדיקה של מאות גופנים נמשכת כמה שניות, ולכן היא נעשית פעם אחת, במקטעים, ונשמרת עד שרשימת הגופנים משתנה
const NAMES = 'roshem-font-names'
const listKey = fonts => {
  let h = 0
  for (const c of fonts.map(f => f.name).join('|')) h = (h * 31 + c.charCodeAt(0)) | 0
  return fonts.length + '.' + h
}
/** הכללים שכבר ידועים, או null @param {any[]} fonts */
export function knownNames(fonts) {
  try {
    const saved = JSON.parse(pref(NAMES))
    return saved.key === listKey(fonts) ? saved.css : null
  } catch {
    return null
  }
}
/** @param {any} win @param {any[]} fonts @returns {Promise<string>} */
export async function findNames(win, fonts) {
  const { loadByFullName } = await roshemIn(win),
    names = fonts.filter(f => !f.own).map(f => f.name)
  for (let i = 0; i < names.length; i += 5) {
    await new Promise(done => win.requestIdleCallback(done, { timeout: 500 }))
    await loadByFullName(names.slice(i, i + 5))
  }
  const css = [...win.document.querySelectorAll('[data-font-full-name]')].map(e => e.textContent).join('')
  setPref(NAMES, JSON.stringify({ key: listKey(fonts), css }))
  return css
}
/** @param {any} win @param {string | null} css @returns {boolean} האם נוסף משהו */
export function useNames(win, css) {
  if (!css || win.document.querySelector('[data-font-full-name]')) return false
  win.document.head.append(builder(win.document)('style', { 'data-font-full-name': '' }, css))
  return true
}

/** @param {any} win החלון שבו הבורר נפתח @param {{ name: string, he: boolean, own: boolean, title: string }[]} fonts */
export function createPicker(win, fonts) {
  const { document } = win,
    el = builder(document),
    known = new Map(fonts.map(f => [f.name, f]))
  document.head.append(el('style', {}, STYLE))
  if (fonts.length) roshemIn(win)
  let now = null
  const boxOf = () => document.querySelector('.fp-box')
  /** סגירה כמו ב־Escape. quiet – המיקוד כבר במקום אחר, ולא מחזירים אותו */
  function close(quiet) {
    if (now) now.quiet = quiet
    boxOf()?.querySelector('.fp-search').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  }
  win.addEventListener('blur', () => close(true))

  /**
   * @param {HTMLElement} host @param {string} value @param {(name: string, key?: string) => void} on key – גופן של ערכת הנושא
   * @param {{ cancel?: () => void, empty?: string, theme?: { key: string, name: string, title: string }[], sample?: string }} [more]
   *   empty – הכיתוב של חזרה לבחירה בלי גופן; sample – הטקסט המסומן, שמוצג בכל גופן שעוברים עליו
   */
  async function show(host, value, on, { cancel, empty, theme = [], sample = '' } = {}) {
    if (boxOf()) return close()
    const { showFontPicker, docState } = await roshemIn(win)
    useNames(win, knownNames(fonts))
    const keys = new Map(theme.map(t => [`${t.name}", "${t.key}`, t])), // הערך הוא גם הגופן של הדוגמה, ושני גופנים בערכה יכולים להיות זהים
      option = f => el('option', { value: f.name, title: f.he ? f.name : 'בגופן הזה אין אותיות עבריות' }, f.title),
      group = (label, list) => (list.length ? el('optgroup', { label }, list) : null)
    const select = el(
      'select',
      { 'data-font-picker': '', tabIndex: -1 },
      el('option', { value: '' }),
      group('גופני ערכת נושא', [...keys].map(([v, t]) => el('option', { value: v, title: t.name }, `${t.name} (${t.title})`))),
      group('גופנים שהיו בשימוש לאחרונה', recent().flatMap(n => (known.has(n) ? [option(known.get(n))] : []))),
      group('גופנים בעברית', fonts.filter(f => f.he).map(option)),
      group('שאר הגופנים', fonts.filter(f => !f.he).map(option))
    )
    select.value = value || ''
    const r = host.getBoundingClientRect(),
      parent = host.closest('dialog') || document.body,
      anchor = el('div', { class: 'office-font fp-anchor' }, select),
      mine = (now = { quiet: false })
    Object.assign(anchor.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' })
    parent.append(anchor)
    let chosen = false
    select.onchange = () => {
      chosen = true
      const t = keys.get(select.value),
        name = t ? t.name : select.value
      if (name && !t) setPref('roshem-fonts', JSON.stringify([name, ...recent().filter(n => n !== name)].slice(0, RECENT)))
      on(name, t?.key)
    }
    // הבורר מחזיר את המיקוד ל־select כשהוא נסגר, ומכאן הוא עובר למקום הנכון
    select.focus = () => {
      anchor.remove()
      if (!chosen && !mine.quiet) cancel?.()
    }
    docState.activeView = () => ({ state: { selection: { empty: !sample, from: 0, to: sample.length }, doc: { textBetween: (from, to) => sample.slice(from, to) } } })
    showFontPicker(select)
    const box = boxOf(),
      search = box.querySelector('.fp-search'),
      reset = box.querySelector('.fp-reset'),
      list = box.querySelector('.fp-list')
    if (parent !== document.body) {
      // מעל חלון נעול מוצג רק מה שבתוכו
      parent.append(box)
      search.focus()
    }
    reset.textContent = empty || ''
    reset.hidden = !empty
    // מקשים שהבורר לא משתמש בהם לא מגיעים אל העורך
    box.addEventListener('keydown', e => e.stopPropagation())
    // בגופן בלי עברית הדוגמה העברית הייתה מוצגת בגופן אחר
    const latin = () => {
      for (const row of list.querySelectorAll('.fp-row')) {
        const f = known.get(row.dataset.f),
          s = row.querySelector('.fp-sample')
        if (f && !f.he && s.textContent !== FOREIGN) s.textContent = FOREIGN
      }
    }
    latin()
    // הרשימה נפתחת מראשה, כמו ב־Word, ולא על הגופן הנוכחי: אחרת גופני הערכה והאחרונים מוסתרים מעליה
    if (theme.length) list.scrollTop = 0
    new win.MutationObserver(latin).observe(list, { childList: true })
  }

  /** שדה של גופן בטופס: לחיצה או Enter פותחים את הבורר; ריק – empty */
  function field(value, empty, on) {
    const titleOf = v => known.get(v)?.title || v
    const i = el('input', { type: 'text', readOnly: true, class: 'fp-field', placeholder: empty || '', value: titleOf(value) })
    const set = v => {
      i.dataset.font = v || ''
      i.value = titleOf(v || '')
    }
    const start = () =>
      show(i, i.dataset.font, v => {
        set(v)
        i.focus()
        on?.(v)
      }, { cancel: () => i.focus(), empty })
    set(value)
    i.addEventListener('mousedown', e => {
      e.preventDefault()
      start()
    })
    i.addEventListener('keydown', e => {
      if (['Enter', ' ', 'ArrowDown'].includes(e.key)) start()
      else if (['Delete', 'Backspace'].includes(e.key) && empty) {
        set('')
        on?.('')
      } else return
      e.preventDefault()
    })
    return Object.assign(i, { setFont: set })
  }
  return { show, field }
}

/** הבורר במקום רשימת הגופנים של העורך, בסרגל ובכל חלון שלו @param {any} frame @param {any[]} fonts @param {any} editor */
export function installFontPicker(frame, fonts, editor) {
  const { $, Common } = frame,
    picker = createPicker(frame, fonts),
    Combo = Common.UI.ComboBoxFonts.prototype
  const combos = new WeakMap()
  // הרשימה שבסרגל כבר בנויה; אלה שבחלונות נבנות כשהם נפתחים
  const bar = frame.DE.getController('Toolbar').toolbar.cmbFontName
  combos.set($(bar.el)[0], bar)
  const render = Combo.render
  Combo.render = function () {
    const out = render.apply(this, arguments)
    combos.set($(this.el)[0], this)
    return out
  }
  const comboOf = node => {
    for (let n = node; n; n = n.parentElement) if (combos.has(n)) return combos.get(n)
    return null
  }
  const show = combo => {
    const back = () => combo.trigger('hide:after', combo)
    const choose = (name, key) => {
      // בסרגל אפשר גם לבחור גופן של ערכת הנושא, שמתחלף יחד איתה, ולחזור לגופן של הסגנון
      if (key || !name) {
        editor.themeFont(key || '')
        return back()
      }
      const record = combo.store.findWhere({ name })
      combo.setRawValue(name)
      if (!record) return
      combo.selectRecord(record)
      combo.trigger('selected', combo, record.toJSON(), {})
    }
    picker.show($(combo.el)[0], combo.getRawValue(), choose, combo === bar ? { cancel: back, empty: 'גופן לפי הסגנון', theme: editor.themeFonts(), sample: editor.picked().replace(/[\u0002\ufffc\s]+/g, ' ').trim().slice(0, 64) } : { cancel: back })
  }

  // הרשימה של העורך לא נפתחת ולא מצוירת, ובמקומה הבורר
  Combo.updateVisibleFontsTiles = () => {}
  $(frame.document).on('show.bs.dropdown', e => {
    const combo = comboOf(e.target)
    if (!combo) return
    e.preventDefault()
    show(combo)
  })
  const take = e => {
    const toggle = e.target.closest?.('.dropdown-toggle'),
      typed = e.target.tagName === 'INPUT'
    if (e.button || !(typed || toggle)) return
    const combo = comboOf(e.target)
    if (!combo) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.type === 'mousedown' && !combo.isDisabled()) show(combo)
  }
  for (const type of ['mousedown', 'mouseup', 'click']) frame.document.addEventListener(type, take, true)
  return picker
}
