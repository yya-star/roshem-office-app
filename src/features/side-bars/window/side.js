// SPDX-License-Identifier: AGPL-3.0-only
// כפתורים וחלוניות בסרגלי הצד של העורך: החיפוש, רשימת ההערות והבדיקה בסרגל הניווט, והעימוד בסרגל שלידו הוא נפתח
import { builder, icon } from '../../../shared/dom.js'
import { arrangeBars } from './bars.js'

const ICONS = {
  layout: '<rect x="3.5" y="2.5" width="13" height="15"/><path d="M6 5.5h8M6 7.5h8M6 9.5h8"/><path d="M6 12.5h3.2M6 14.5h3.2M10.8 12.5H14M10.8 14.5H14"/>',
  data: '<path d="M4 16.5V9.5M8 16.5V4M12 16.5v-9M16 16.5v-4"/>',
  help: '<circle cx="10" cy="10" r="7"/><path d="M7.8 8.1a2.2 2.2 0 1 1 3.3 1.9c-.8.5-1.1.9-1.1 1.7M10 13.6v.9"/>',
  design: '<path d="M3.5 5.5h13M3.5 10.5h13M3.5 15.5h13"/><circle cx="7" cy="5.5" r="1.8" fill="#fff"/><circle cx="13" cy="10.5" r="1.8" fill="#fff"/><circle cx="8.5" cy="15.5" r="1.8" fill="#fff"/>',
  notes: '<rect x="3.5" y="2.5" width="13" height="15"/><path d="M6 5.5h8M6 8h8"/><path d="M6 11.5h4"/><circle cx="12.8" cy="13.2" r="2.1"/>',
  polish: '<rect x="3.5" y="2.5" width="13" height="15"/><path d="M6 6h8M6 14.5h8"/><path d="M10 8v4.5M8.4 9.4L10 7.8l1.6 1.6M8.4 11.2L10 12.8l1.6-1.6"/>',
  check: '<rect x="3.5" y="2.5" width="13" height="15"/><path d="M6.5 10l2.3 2.6L13.8 7"/>'
}

/** @param {any} frame @param {string} version @param {string} dated מתי נבנתה @param {(title: string, address: string) => void} license */
export function addSide(frame, version, dated, license) {
  const { $, Common, DE } = frame,
    el = builder(frame.document),
    menu = DE.getController('LeftMenu').leftMenu
  const make = (host, before, name, hint, more) => {
    const b = el('button', { class: 'btn btn-category', id: 'roshem-side-' + name }, icon(el, ICONS[name]))
    host.insertBefore(b, before)
    return new Common.UI.Button({ el: $(b), hint, enableToggle: true, ...more })
  }
  const strip = arrangeBars(frame)
  const left = frame.document.querySelector('#view-left-menu .tool-menu-btns'),
    last = left.querySelector('#left-btn-support')

  const own = []
  const closeAll = menu.close
  menu.close = function () {
    for (const b of own) b.toggle(false)
    return closeAll.apply(this, arguments)
  }

  // הרישיון של ONLYOFFICE מבקש שהמשתמש יוכל לראות מי כתב את העורך, שהוא שונה, ומה הרישיון
  menu.btnAbout.updateHint('אודות ורישיון')
  const text = (name, address) => el('button', { type: 'button', onclick: () => license(name, address) }, name)
  const about = el(
    'div',
    { class: 'roshem-about', dir: 'rtl' },
    el('h2', {}, `רושם אופיס ${version}`),
    el('p', {}, 'עורך המסמכים מבוסס על ONLYOFFICE Docs, שפותח בידי Ascensio System SIA. זו גרסה שונה של התוכנה המקורית, מ־' + dated + ': נוספו בה מערכות הערות, עימוד תורני, חיפוש וכלי טקסט של רושם, והוסרו חלקים שאינם בשימוש.'),
    el('p', { dir: 'ltr' }, 'ONLYOFFICE: Copyright (C) Ascensio System SIA, 2009-2026', el('br'), 'Roshem: Copyright (C) 2026 YYA_STAR'),
    el('p', {}, 'זו תוכנה חופשית: מותר להשתמש בה, להפיץ אותה ולשנות אותה לפי רישיון GNU AGPL גרסה 3, עם התנאים הנוספים של ONLYOFFICE. היא נמסרת בלי שום אחריות.'),
    el('p', {}, 'קוד המקור נמסר יחד עם המתקין. הסמלים והאיורים של ONLYOFFICE הם ברישיון CC BY-SA 4.0, והשם ONLYOFFICE הוא סימן מסחרי של Ascensio System SIA, שאינה אחראית לגרסה הזו.'),
    el('p', { class: 'roshem-texts' }, text('נוסח הרישיון', '/license'), text('זכויות וקוד המקור', '/license/notice'), text('רכיבים של ONLYOFFICE', '/license/3dparty'), text('גופנים ורכיבים נוספים', '/license/components')),
    el('p', {}, 'פרטי התוכנה המקורית:')
  )
  // המסך נבנה בפעם הראשונה שפותחים אותו
  menu.btnAbout.on('toggle', () => frame.document.getElementById('about-menu-panel').prepend(about))

  return {
    /** חלונית של רושם במקום החיפוש של העורך */
    search({ box, show, hide }) {
      const place = frame.document.getElementById('left-panel-search')
      for (const c of place.children) c.style.display = 'none'
      place.append(box)
      let picked = null
      const panel = (menu.panelSearch = {
        $el: $(place),
        show: () => {
          place.style.display = 'block'
          show(...(picked || [false, '']))
          picked = null
        },
        hide: () => {
          place.style.display = 'none'
          hide()
        },
        isVisible: () => place.style.display !== 'none',
        focus: () => {},
        setFindText: () => {},
        setSearchMode: () => {},
        getFocusElement: () => box.querySelector('input')
      })
      const set = menu.setOptionsPanel
      menu.setOptionsPanel = function (name) {
        if (name !== 'advancedsearch') return set.apply(this, arguments)
      }
      const fire = menu.fireEvent
      menu.fireEvent = function (name) {
        if (name !== 'search:aftershow') return fire.apply(this, arguments)
      }
      menu.btnSearchBar.setDisabled(false)
      return {
        open(replace, text) {
          if (panel.isVisible() && menu.btnSearchBar.pressed) return show(replace, text)
          picked = [replace, text]
          menu.btnSearchBar.toggle(true, true)
          for (const b of [menu.btnNavigation, menu.btnComments, menu.btnThumbnails, ...own]) b?.toggle(false)
          menu.onBtnMenuClick(menu.btnSearchBar)
        },
        close() {
          menu.btnSearchBar.toggle(false, true)
          menu.onBtnMenuClick(menu.btnSearchBar)
        }
      }
    },
    /** חלונית נוספת, עם כפתור משלה */
    panel(name, hint, { box, show, hide }) {
      const place = el('div', { id: 'roshem-panel-' + name, class: 'content-box', style: 'display:none' }, box)
      frame.document.querySelector('#view-left-menu .left-panel').append(place)
      const b = make(left, last, name, hint, { toggleGroup: 'leftMenuGroup' })
      own.push(b)
      b.on('toggle', (x, on) => {
        place.style.display = on ? 'block' : 'none'
        on ? show() : hide()
      })
      b.on('click', () => menu.onBtnMenuClick(b))
      menu.buttons.splice(menu.buttons.indexOf(menu.btnSupport) + 1 || menu.buttons.length, 0, b)
      return {
        open() {
          if (b.pressed) return show()
          b.toggle(true)
          menu.onBtnMenuClick(b)
        },
        close() {
          b.toggle(false)
          menu.onBtnMenuClick(b)
        },
        get pressed() {
          return b.pressed
        }
      }
    },
    /** מתג התצוגה. העימוד נפתח לשמאל הכתיבה, ולכן הוא בסרגל שבצד הזה
     * @param {{ office: () => void, roshem: () => void, beside: () => void }} act @param {() => void} design */
    layout(act, design) {
      const choice = (id, title, press, face) => el('button', { id: 'roshem-side-' + id, type: 'button', title, 'aria-pressed': 'false', onclick: press }, face)
      const office = choice('office', 'דפי הכתיבה, כמו ב־Word (F8)', act.office, 'Word'),
        roshem = choice('roshem', 'כתיבה בתצוגה של רושם (F8)', act.roshem, 'רושם'),
        beside = choice('layout', 'זה לצד זה: דפי הכתיבה, ולצידם העימוד (Shift+F8)', act.beside, icon(el, ICONS.layout))
      beside.setAttribute('aria-label', 'זה לצד זה')
      strip.append(el('div', { id: 'roshem-side-view', role: 'group', 'aria-label': 'תצוגה' }, office, roshem, beside))
      const form = make(strip, null, 'design', 'עיצוב העימוד')
      form.on('click', () => design())
      return {
        mode(now, designing) {
          form.toggle(!!designing && (now === 'side' || now === 'page'), true)
          for (const [b, on] of [[office, now === 'write'], [roshem, now === 'page' || now === 'flow'], [beside, now === 'side']]) b.setAttribute('aria-pressed', String(on))
        }
      }
    }
  }
}
