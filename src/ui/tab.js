// SPDX-License-Identifier: AGPL-3.0-only
// הלשונית "רושם" בסרגל של העורך: מערכות ההערות, כלי הטקסט, העימוד והקובץ. בנויה מהכפתורים של העורך עצמו

/**
 * @param {any} frame החלון של העורך
 * @param {Record<string, any>} act מה כל כפתור עושה
 */
export function addTab(frame, act) {
  const { $, Common } = frame,
    toolbar = frame.DE.getController('Toolbar').toolbar
  const slot = id => `<span class="btn-slot text x-huge" id="roshem-${id}"></span>`
  const panel = $(
    '<section class="panel" data-tab="roshem" role="tabpanel" aria-labelledby="roshem">' +
      `<div class="group" id="roshem-systems"></div><div class="group">${slot('add')}${slot('more')}</div>` +
      `<div class="separator long"></div><div class="group">${slot('clean')}${slot('brackets')}${slot('lead')}${slot('insert')}${slot('check')}</div>` +
      `<div class="separator long"></div><div class="group">${slot('write')}${slot('roshem')}${slot('side')}</div>` +
      `<div class="separator long"></div><div class="group">${slot('template')}${slot('design')}${slot('polish')}${slot('print')}${slot('booklet')}</div>` +
      `<div class="separator long"></div><div class="group">${slot('new')}${slot('open')}${slot('as')}${slot('versions')}</div>` +
      '</section>'
  )
  const button = (place, icon, caption, hint, on, more = {}) => {
    const b = new Common.UI.Button({ cls: 'btn-toolbar x-huge icon-top', iconCls: 'toolbar__icon ' + icon, caption, hint, ...more })
    b.render(place)
    if (on) b.on('click', () => on(b))
    return b
  }
  const at = id => panel.find('#roshem-' + id)
  toolbar.addTab({ action: 'roshem', caption: 'רושם' }, panel, 1)

  button(at('add'), 'btn-add-text', 'מערכת חדשה', 'מערכת הערות נוספת, בצבע ובגופן משלה', act.addSystem)
  const more = button(at('more'), 'btn-settings', 'הערות', 'שולחן ההערות, עיצוב של מערכת, העברת הערות ממערכת למערכת, והפיכת מסמך ישן למערכות', null, { menu: true, split: false })
  button(at('clean'), 'btn-clearstyle', 'ניקוי טקסט', 'ניקוד, טעמים, גרשיים, מקפים ורווחים', act.clean)
  button(at('brackets'), 'btn-controls', 'סוגריים', 'עיצוב הסוגריים, הפיכתם להערות ובחזרה', act.brackets)
  button(at('lead'), 'btn-dropcap', 'מילים ראשונות', 'עיצוב המילים הראשונות של כל פסקה או הערה', act.lead)
  const insert = button(at('insert'), 'btn-symbol', 'הוספה', 'כותרת צד, ערך למפתח, תווים מיוחדים, עיטור ותאריך עברי', null, { menu: true, split: false })
  insert.setMenu(new Common.UI.Menu({ items: OWN }))
  insert.menu.on('item:click', (m, i) => (OWN.some(x => x.value === i.value) ? act[i.value]() : act.insert(i.caption)))
  insert.menu.on('show:before', () => {
    while (insert.menu.items.length > OWN.length) insert.menu.removeItem(insert.menu.items[OWN.length])
    for (const caption of act.dates()) insert.menu.addItem({ caption })
  })
  button(at('check'), 'btn-ic-review', 'בדיקה', 'הערות ריקות, גופנים חסרים, רווחים כפולים וסוגריים לא סגורים', act.check)
  const modes = {}
  for (const [id, icon, name, hint] of [
    ['write', 'btn-big-text', 'תצוגת Word', 'דפי הכתיבה, כמו ב־Word (F8)'],
    ['roshem', 'btn-edit-text', 'תצוגת רושם', 'כתיבה כמו ברושם, על אותו מסמך (F8). בחץ בוחרים רציף או דפים'],
    ['side', 'btn-columns', 'זה לצד זה', 'דפי הכתיבה, ולצידם העימוד (Shift+F8)']
  ])
    modes[id] = button(at(id), icon, name, hint, id === 'roshem' ? act.roshem : () => act.mode(id), { enableToggle: true, toggleGroup: 'roshem-mode', allowDepress: false, ...(id === 'roshem' && { split: true, menu: true }) })
  modes.roshem.setMenu(
    new Common.UI.Menu({
      items: [
        { caption: 'רציף – בלי עמודים, וההערות אחרי כל פסקה', value: 'flow', checkable: true, toggleGroup: 'roshem-kind' },
        { caption: 'דפים – כמו שיודפס', value: 'page', checkable: true, toggleGroup: 'roshem-kind' }
      ]
    })
  )
  modes.roshem.menu.on('item:click', (m, i) => act.mode(i.value))
  const template = button(at('template'), 'btn-pagesize', 'תבנית', 'תבנית העימוד', null, { menu: true, split: false })
  template.setMenu(new Common.UI.Menu({ items: Object.entries(TEMPLATES).map(([value, caption]) => ({ caption, value, checkable: true, toggleGroup: 'roshem-template' })) }))
  template.menu.on('item:click', (m, i) => act.template(i.value))
  button(at('design'), 'btn-pagemargins', 'עיצוב העימוד', 'גודל הדף, השוליים, הגופנים והמקום של כל מערכת', act.design)
  button(at('polish'), 'btn-linespace', 'ליטוש', 'התאמת פסקה לעימוד: מעבר עמוד, שורה פחות או יותר, אות פתיחה וטורים', act.polish)
  button(at('print'), 'btn-make-final', 'הדפסת העימוד', 'הדפסת העמודים המעומדים', act.print)
  button(at('booklet'), 'btn-page-orient', 'חוברת', 'הדפסת העימוד כחוברת: שני עמודים על כל צד, לקיפול באמצע', act.booklet)
  // בעמוד המעומד מספר העמודים הוא של העימוד, ולא של דפי הכתיבה
  const pages = $('<label id="roshem-pages" class="status-label"></label>').insertAfter(frame.document.getElementById('label-pages'))
  const fresh = button(at('new'), 'btn-blankpage', 'מסמך חדש', 'מסמך חדש במקום הנוכחי. בחץ – חיבור לפי תבנית', () => act.create(), { split: true, menu: true })
  fresh.setMenu(new Common.UI.Menu({ items: act.presets.map(p => ({ caption: `${p.name} – ${p.hint}`, value: p.id })) }))
  fresh.menu.on('item:click', (m, i) => act.create(i.value))
  const files = button(at('open'), 'btn-text-from-file', 'פתיחה', 'פתיחת מסמך (Ctrl+O). בחץ – הוספת קבצים לחיבור הזה', () => act.open(), { split: true, menu: true })
  files.setMenu(new Common.UI.Menu({ items: [{ caption: 'הוספת קבצים לחיבור…', value: 'join' }, { caption: 'חיפוש בכל הקבצים שבתיקייה…', value: 'folder' }] }))
  files.menu.on('item:click', (m, i) => act[i.value]())
  const as = button(at('as'), 'btn-save', 'שמירה בשם', 'שמירה בקובץ אחר (Ctrl+Shift+S). בחץ – עותק לרושם, לאינטרנט ול־Markdown', act.saveAs, { split: true, menu: true })
  as.setMenu(new Common.UI.Menu({ items: [{ caption: 'עותק לתוכנת רושם (.ktav)…', value: 'ktav' }, { caption: 'דף אינטרנט, וההערות בסוף לפי מערכות (.html)…', value: 'html' }, { caption: 'טקסט עם סימני Markdown (.md)…', value: 'md' }, { caption: '--' }, { caption: 'שמירה אוטומטית לקובץ', value: 'auto', checkable: true }] }))
  const auto = as.menu.items.at(-1)
  as.menu.on('show:before', () => auto.setChecked(act.autosave(), true))
  as.menu.on('item:click', (m, i) => (i.value === 'auto' ? act.setAutosave(i.checked) : act.copy(i.value)))
  button(at('versions'), 'btn-version-history', 'גרסאות קודמות', 'כל שמירה נשמרת גם כאן, ואפשר לפתוח אותה שוב', act.versions)
  toolbar.setVisible('roshem', true)

  let shown = ''
  return {
    /** @param {string} kind מה ייפתח בתצוגת רושם */
    mode(now, kind) {
      for (const id in modes) modes[id].toggle(id === now || (id === 'roshem' && (now === 'flow' || now === 'page')), true)
      for (const i of modes.roshem.menu.items) i.setChecked(i.value === kind, true)
    },
    template(value) {
      for (const i of template.menu.items) i.setChecked(i.value === value, true)
    },
    pages: ({ page, count }) => pages.text(`עמוד ${page + 1} מתוך ${count}`),
    /** כפתור לכל מערכת: מוסיף הערה במקום הסמן */
    systems(list) {
      const state = JSON.stringify(list.map(s => [s.id, s.name, s.color]))
      if (state === shown) return
      shown = state
      const box = at('systems').empty()
      list.forEach((s, i) => {
        const place = $('<span class="btn-slot text x-huge"></span>').appendTo(box)
        const b = button(place, 'btn-notes', label(s), `הוספת הערה במקום הסמן; בתוך הערה – הערה בתוך ההערה${i < 9 ? ` (Alt+${i + 1})` : ''}`, () => act.addNote(s.id))
        b.$el.css('box-shadow', 'inset 0 3px ' + (s.color || '#444'))
      })
      const item = (s, value) => ({ caption: label(s), value })
      more.setMenu(
        new Common.UI.Menu({
          items: [
            { caption: 'שולחן ההערות: עריכת כולן ברצף…', value: 'desk' },
            { caption: 'עיצוב המערכת', menu: new Common.UI.Menu({ menuAlign: 'tl-tr', items: list.map(s => item(s, s.id)) }) },
            { caption: 'הציון שבסמן: מילה קדימה (Alt+Shift+←)', value: 1 },
            { caption: 'הציון שבסמן: מילה אחורה (Alt+Shift+→)', value: -1 },
            { caption: 'העברת ההערה שבסמן אל', menu: new Common.UI.Menu({ menuAlign: 'tl-tr', items: list.map(s => item(s, s.id)) }) },
            { caption: 'הפרדת ההערות למערכות…', value: 'split' },
            { caption: 'הערות שהוקלדו ביד…', value: 'typed' },
            { caption: 'סגנון שהופך להערות…', value: 'styled' }
          ]
        })
      )
      more.menu.items[1].menu.on('item:click', (m, i) => act.editSystem(i.value))
      more.menu.items[4].menu.on('item:click', (m, i) => act.moveNote(i.value))
      more.menu.on('item:click', (m, i) => i.value && (act[i.value] ? act[i.value]() : act.moveMark(i.value)))
      toolbar.processPanelVisible?.(null, true)
    }
  }
}

const OWN = [
  { caption: 'כותרת צד', value: 'sideHead' },
  { caption: 'ערך למפתח העניינים…', value: 'terms' },
  { caption: 'תווים מיוחדים…', value: 'chars' },
  { caption: 'עיטור…', value: 'ornament' }
]

const TEMPLATES = { regular: 'עימוד רגיל', classic: 'ספר קלאסי – הערות בשני טורים', mb: 'משנה ברורה', 'mb:print': 'משנה ברורה – כמו בספר מודפס', sa: 'שולחן ערוך', gemara: 'דף גמרא', parallel: 'טקסט מקביל – הערות מול הפסקה', 'gemara:nehardea': 'גמרא, נהרדעא', 'sa:friedman': 'שולחן ערוך, פריעדמאן' }

export const label = s => (s.main ? 'הערת שוליים' : s.name.replace(/^רושם – /, ''))

/** מה שמיועד לעבודה מול שרת משותף ולא עובד במחשב יחיד */
export const HIDDEN = `
  .ribtab:has(> a[data-tab=protect]), .ribtab:has(> a[data-tab=plugins]),
  .group:has(> #slot-btn-coauthmode), .group:has(> #slot-btn-coauthmode) + .separator,
  .group:has(> #slot-btn-compare), .separator:has(+ .group > #slot-btn-compare),
  .group:has(> #slot-btn-mailrecepients), .separator:has(+ .group > #slot-btn-mailrecepients),
  #slot-btn-text-from-file, .format-item:has(> [aria-label=PNG]), .format-item:has(> [aria-label=JPG]),
  #header-logo, #slot-btn-user-name, .btn-current-user { display: none !important; }
`
