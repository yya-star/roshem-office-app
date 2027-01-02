// SPDX-License-Identifier: AGPL-3.0-only
// החלון של רושם: העורך, ולצידו חלונית העימוד. כאן עוברים הקובץ, השמירה וההודעות ביניהם
import { openPrefs, pref, setPref } from '../shared/prefs.js'
import { restore, restored, createCopies } from '../features/roshem-files/window/import.js'
import { reloadIfBroken } from './reload.js'
import { addTab, label, HIDDEN } from './tab.js'
import { addPane } from './pane-frame.js'
import { paneFor } from './engine.js'
import { createOrnaments } from '../features/ornaments/window/ornaments.js'
import { addExtras } from './extras.js'
import { dates } from '../features/toolbox/window/tools.js'
import { createAutosave } from '../features/autosave/window/autosave.js'
import { createBackup } from '../features/autosave/window/backup.js'
import { createJoin } from '../features/join-files/window/join.js'
import { createTyped } from '../features/typed-notes/window/typed.js'
import { createDesk } from '../features/notes-desk/window/desk.js'
import { createFolder } from '../features/folder-search/window/folder.js'
import { createStyled } from '../features/style-notes/window/styled.js'
import { createSplit } from '../features/split-notes/window/split.js'
import { cards, prepare, PRESETS } from '../features/new-book/window/presets.js'
import { builder } from '../shared/dom.js'
import { findNames, knownNames } from '../shared/fontpicker.js'
import { createHeader } from '../features/page-edit/window/header.js'
import { addSwitch } from '../features/view-switch/window/viewswitch.js'

const $ = id => document.getElementById(id)
const query = new URLSearchParams(location.search)
// אותו שרת בכתובת אחרת, כדי שהדפדפן יריץ את העימוד בתהליך נפרד מהעורך
const PANE = `http://localhost:${location.port}`

let doc = null, // { id, name }
  copies = null, // עותקים בסוג אחר: רושם, דף אינטרנט, Markdown
  header = null, // עריכת הכותרת העליונה מתוך העמוד
  editor = null, // RoshemEditor שבתוך העורך
  api = null,
  tab = null,
  viewSwitch = null, // Word או רושם, בשורת המצב
  pane = null, // המסגרת של העימוד, בתוך החלון של העורך
  systems = [],
  extras = null, // החיפוש, הגופנים וכלי הטקסט
  fonts = [],
  about = {}, // הגרסה ותאריך הבנייה
  issues = [], // מה שהעימוד לא הצליח לסדר
  paneReady = false,
  panePage = '', // הדף של החלונית: לכל מנוע עימוד דף משלו
  waiting = []

// ההעדפות נטענות לפני הכול: כל מה שבחלון נשען עליהן
const allPrefs = await fetch('/api/prefs').then(r => r.json(), () => ({}))
// אחת אחרי השנייה: שתי בקשות יחד יכולות להגיע בסדר הפוך, והערך הישן היה נשאר
let lastPref = Promise.resolve()
const savePref = (key, value) => (lastPref = lastPref.then(() => fetch('/api/prefs/' + key, { method: 'POST', body: value, keepalive: value.length < 60000 })).catch(() => {}))
openPrefs(allPrefs, savePref)

const kept = (() => {
  try {
    return JSON.parse(pref('roshem-window')) || {}
  } catch {
    return {}
  }
})()
const keep = change => setPref('roshem-window', JSON.stringify(Object.assign(kept, change)))
// לבד, ולא עם מידות החלון: חלון שני שזוכר ערך ישן היה מחזיר אותו
let autosaves = pref('roshem-autosave') ? pref('roshem-autosave') === '1' : !!kept.autosave

// הגופנים המצורפים. לא ב־index.html: שם הדף היה מחכה לקריאת כל הגופנים, ובינתיים נראה ריק
document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/api/fonts.css' }))

const fail = message => {
  $('wait').hidden = true
  $('error').textContent = message
  $('error').hidden = false
}
let toastTimer = 0
const toast = text => {
  $('toast').textContent = text
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('toast').hidden = true), Math.max(3500, text.length * 70))
}

const toPane = message => {
  if (paneReady) pane.contentWindow.postMessage(message, PANE)
  else waiting.push(message)
}
// המיקוד חוזר לשדה הקלט של העורך עצמו: העימוד יושב בתוך אותו חלון, ואחרי לחיצה בו המיקוד נשאר אצלו
const toEditor = () => {
  const frame = document.querySelector('#writing iframe'),
    area = frame.contentDocument.getElementById('area_id')
  // בלחיצה בחלונית העורך מסמן שהמקלדת אצלו גם כשהיא בחלונית, ואז בקשה נוספת לא עושה כלום. לכן קודם משחררים
  if (frame.contentDocument.activeElement === area) area?.blur()
  frame.focus()
  area?.focus({ preventScroll: true })
}

/** הדפדפן מבטל בקשות כשהרשת מתחלפת או כשהמחשב מתעורר, ואז שואלים שוב. רק למה שמותר לבקש פעמיים
 * @template T @param {() => Promise<T>} request @returns {Promise<T>} */
const surely = request => request().catch(() => new Promise(done => setTimeout(done, 500)).then(() => surely(request)))
const read = (address, how) => surely(() => fetch(address, how).then(r => r.json()))
const post = (what, body) => fetch('/api/' + what, { method: 'POST', body }).catch(() => null)

// העורך נטען שניות אחדות, ולכן הוא מתחיל לפני שיש מסמך: עם מספר של מקום שמור אצל השרת, שהתוכן שלו מגיע כשהמסמך נפתח
let place = '', // המקום השמור
  loading = null, // העורך התחיל להיטען. נגמר כשיש רשימת גופנים ופרטי הגרסה
  opening = false,
  given = () => {}
const shown = new Promise(done => (given = done))

/** @param {string} id */
function load(id) {
  place = id
  $('work').hidden = false
  $('work').inert = true
  loading = Promise.all(['fonts', 'about'].map(x => read('/api/' + x)))
  new DocsAPI.DocEditor('editor', {
    documentType: 'word',
    type: 'desktop',
    width: '100%',
    height: '100%',
    document: { fileType: 'docx', key: id, title: 'רושם', url: '_offline_', permissions: { edit: true, chat: false } },
    editorConfig: {
      mode: 'edit',
      lang: 'he',
      region: 'he-IL',
      user: { id: 'local', name: 'רושם' },
      customization: { zoom: -2, compactHeader: true, autosave: false, forcesave: false, chat: false, help: false, plugins: false, macros: false, spellcheck: false, suggestFeature: false, feedback: false, uiTheme: 'theme-white' }
    },
    events: { onDocumentReady: ready, onError: e => {
      $('work').inert = false // ההודעה של העורך נמצאת בתוכו, וצריך לסגור אותה
      toast('שגיאה בעורך: ' + (e.data?.errorDescription || e.data?.errorCode))
    } }
  })
  reloadIfBroken(document.querySelector('#writing iframe'), () => !!api?.isDocumentModified(), closed)
}
/** העורך לוקח את המקלדת כשהוא נטען, ויש פעמים שהדפדפן משאיר אותה אצלו גם כשהוא inert. לכן גם ההקלדה עצמה נעצרת
 * @param {Window} win */
function closed(win) {
  const stop = e => {
    if (!$('work').inert) return
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  for (const type of ['keydown', 'keypress', 'beforeinput', 'input', 'compositionstart', 'paste', 'drop']) win.addEventListener(type, stop, true)
}
let reserved = null
const reserve = () => (reserved ||= read('/api/slot', { method: 'POST' }).then(({ id }) => load(id)))

// פתיחה: השרת מחזיר מסמך מוכן, או תשובה ריקה כשהמשתמש ביטל בחלון הקבצים
/** @param {string} address @param {string} [preset] חיבור חדש לפי תבנית */
async function open(address, preset = '') {
  if (opening || (doc && !(await leave()))) return
  opening = true
  const edits = doc && editor.edits()
  try {
    $('error').hidden = true
    $('wait').hidden = false
    if (!doc) {
      if (!loading) await reserve()
      // לפני הבקשה: אם הדף ייטען שוב באמצע, הוא ימשיך לאותו מסמך
      history.replaceState(null, '', '/?doc=' + place + (preset && '&new=' + preset))
      address += (address.includes('?') ? '&' : '?') + 'slot=' + place
    }
    const r = await fetch(address, { method: 'POST' }).catch(() => null)
    if (!r) {
      // הבקשה נקטעה, והשרת ממשיך לפתוח. לבקש שוב אי אפשר, וטעינה של הדף מחכה למסמך שבמקום השמור
      if (!doc) return location.reload()
      $('wait').hidden = true
      return toast('המסמך לא נפתח. אפשר לנסות שוב')
    }
    $('wait').hidden = true
    if (!doc && (!r.ok || r.status === 204)) history.replaceState(null, '', '/')
    if (!r.ok) {
      const why = 'המסמך לא נפתח. ' + (await r.text())
      return doc ? toast(why) : fail(why)
    }
    if (r.status === 204) return
    const d = await r.json()
    // מספר אחר מזה שהעורך מחכה לו: בעורך הזה כבר יש מסמך, או שהוא קיבל שגיאה
    if (doc || d.id !== place) {
      // בזמן שהקובץ הומר אפשר היה להמשיך לכתוב
      if (doc && editor.edits() !== edits && !(await leave())) return
      left = true
      // עד שהדף החדש מגיע עוד רואים את המסמך הקודם, ומה שהיה נכתב בו היה נעלם
      $('work').inert = true
      location.href = '/?doc=' + d.id + (preset && '&new=' + preset)
    } else await show(d, preset)
  } finally {
    opening = false
  }
}
const create = preset => open('/api/new', typeof preset === 'string' ? preset : ''),
  pick = () => open('/api/pick')
$('new').onclick = create
$('open').onclick = pick
$('presets').append(...cards(builder(document), create))

async function start() {
  $('start').hidden = false
  $('start').className = ''
  const { files, drafts, lost } = await read('/api/recent')
  // החלון נטען מחדש באמצע עבודה
  if (lost) return location.replace('/?doc=' + lost)
  const day = t => new Date(t).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })
  const row = (name, more, on) => {
    const li = document.createElement('li'),
      b = document.createElement('button'),
      small = document.createElement('small')
    b.className = 'file'
    small.textContent = more
    b.append(name, small)
    b.onclick = on
    li.append(b)
    return li
  }
  $('recent').hidden = !files?.length
  $('recent')
    .querySelector('ul')
    .replaceChildren(...(files || []).map((f, i) => row(f.name, f.dir, () => open(`/api/recent/${i}?path=${encodeURIComponent(f.path)}`))))
  $('drafts').hidden = !drafts.length
  $('drafts')
    .querySelector('ul')
    .replaceChildren(
      ...drafts.map(d => {
        const li = row(d.name, 'גיבוי מ־' + day(d.time), () => open('/api/draft/' + d.id)),
          drop = document.createElement('button')
        drop.textContent = 'מחיקה'
        drop.onclick = async () => {
          if (!confirm(`למחוק את הגיבוי של "${d.name}"? אי אפשר לשחזר אותו.`)) return
          await fetch('/api/draft/' + d.id, { method: 'DELETE' })
          li.remove()
          $('drafts').hidden = !$('drafts').querySelector('li')
        }
        li.append(drop)
        return li
      })
    )
  if (!loading) reserve()
}

let shownWith = '' // ההגדרות שהמסמך מוצג בהן כל עוד לא נבחר בו עימוד. הן לא נרשמות בו
let wantedPreset = '' // התבנית של חיבור חדש
let imported = null // מה שיצא מקובץ של רושם: התבנית שלו, והודעה
async function show(d, preset = '') {
  wantedPreset = preset
  setTitle(d.name + ' – רושם')
  if (d.roshem) {
    $('start').hidden = $('wait').hidden = false
    try {
      imported = await restore(PANE, d)
    } catch (e) {
      history.replaceState(null, '', '/')
      start()
      return fail('הקובץ לא נפתח. ' + e.message)
    }
    $('wait').hidden = true
  } else imported = restored(d.id)
  ;[fonts, about] = await loading
  doc = d
  $('start').hidden = true
  given()
}

/** העורך נטען לפני שהיה ידוע שם המסמך. השם מופיע בראש החלון, ובקבצים שמורידים */
function named() {
  api.documentTitle = doc.name
  api.sendEvent('asc_onDocumentName', doc.name)
}

async function ready() {
  await shown
  const frame = document.querySelector('#writing iframe').contentWindow
  editor = frame.RoshemEditor
  api = frame.Asc.editor
  named()
  const style = frame.document.createElement('style')
  style.textContent = HIDDEN
  frame.document.head.append(style, Object.assign(frame.document.createElement('link'), { rel: 'stylesheet', href: '/api/fonts.css' }))
  panePage = paneFor(editor.settings())
  pane = addPane(frame, `${PANE}/pane/${panePage}`, { width: kept.width, resized: () => api.Resize(), keep: width => keep({ width }), mode: setMode })
  header = createHeader({ api, editor, mode: () => mode, setMode, toast })
  const split = createSplit({ editor, systems: () => systems, label, toast, back: toEditor })
  const styled = createStyled({ editor, systems: () => systems, label, toast, back: toEditor })
  copies = createCopies({ doc: () => doc, bin: () => api.roshem_getFile(), toPane, toast })
  window.RoshemHost.copy = copies.make
  const join = createJoin({ doc: () => doc, editor, pane: PANE, toast, back: toEditor })
  window.RoshemHost.join = join.add
  const ornament = (window.RoshemHost.ornament = createOrnaments({ editor: () => editor, toast, back: toEditor }))
  const desk = createDesk({ editor, systems: () => systems, label, toast, back: toEditor, go: at => editor.place(at) })
  const folder = createFolder({ doc: () => doc, editor, toast, back: toEditor })
  tab = addTab(frame, { folder: folder.open, desk: desk.open, autosave: () => autosaves, setAutosave: on => {
    autosaves = on
    setPref('roshem-autosave', on ? '1' : '0')
    toast(!on ? 'המסמך יישמר לקובץ רק כששומרים' : doc.saved ? 'המסמך יישמר לקובץ לבד, כל כמה דקות' : 'המסמך יישמר לקובץ לבד, אחרי השמירה הראשונה')
  }, join: join.pick, typed: createTyped({ editor, systems: () => systems, label, toast, back: toEditor }).open, presets: PRESETS, copy: copies.save, split: split.open, styled: styled.open, create, open: pick, saveAs: () => save(true), mode: setMode, roshem, template: value => toPane({ type: 'template', value }), design, print: () => print('print'), booklet: () => print('booklet'), addSystem, editSystem, addNote, moveNote, moveMark, ornament, ...tools })
  const views = { office: () => setMode('write'), roshem, beside: () => setMode('side') }
  viewSwitch = addSwitch(frame, { ...views, mode: setMode, notes: () => openNotes(!kept.notes) })
  openNotes(!!kept.notes)
  extras = addExtras(frame, { ...about, editor, fonts, systems: () => systems, label, issues: () => (mode === 'write' ? [] : issues), toPane, toast, back: toEditor, fit, loose, views, design })
  // נפתח במצב שנבחר במתג בפעם האחרונה
  setMode(MODES.includes(kept.mode) ? kept.mode : 'write')
  const touched = api.roshem_isModified()
  if (wantedPreset && prepare(wantedPreset, editor, editor.systems().find(s => s.main)) && !touched) api.roshem_saved() // מסמך ריק, שעוד אין בו מה לשמור
  // רק מכאן אפשר לכתוב: לפני כן החלון לא שואל על מה שלא נשמר
  $('work').inert = false
  toEditor()
  // טעינה מחדש של הדף לא מכינה שוב
  if (wantedPreset) history.replaceState(null, '', '/?doc=' + doc.id)
  if (imported?.settings && !editor.settings()) editor.setSettings(imported.settings, true)
  if (imported?.message && !doc.recovered) toast(imported.message)
  // המערכות מגיעות עם הקריאה הראשונה של המסמך
  else
    setTimeout(() => {
      const hint = split.hint() || styled.hint()
      if (hint) toast(hint)
    }, 1500)
  editor.settingsUndone(text => {
    marked = '' // עד שהחלונית תענה: שמירה בינתיים לא תחזיר את מה שבוטל
    if (!otherEngine()) toPane({ type: 'settings', text: text || shownWith, undone: true })
  })
  const names = knownNames(fonts)
  if (names !== null) fontNames = names
  else setTimeout(async () => {
    fontNames = await findNames(window, fonts)
    toPane({ type: 'names', css: fontNames })
  }, 2000)
  present()
  // תבנית שנשמרה בינתיים בתוכנה אחרת של רושם
  addEventListener('focus', templates)
  api.asc_registerCallback('asc_onDocumentModifiedChanged', showTitle)
  frame.addEventListener('keydown', keys, true)
  links(frame)
  let at = ''
  for (const e of ['asc_onCursorMove', 'asc_onFocusObject', 'asc_onSelectionEnd']) api.asc_registerCallback(e, () => {
    header.moved()
    caret()
  })
  function caret() {
    caret.timer ||= setTimeout(() => {
      caret.timer = 0
      editor.flush()
      const id = editor.caret(),
        sel = editor.cursor(),
        now = JSON.stringify([id, sel])
      if ((id || sel) && now !== at) toPane({ type: 'caret', id, sel })
      if (now !== at) extras.moved()
      at = now
    }, 10)
  }
  api.asc_registerCallback('asc_onZoomChange', (percent, type) => toPane({ type: 'zoom', percent, zoom: type }))
  if (doc.recovered) toast('המסמך שוחזר מגיבוי. כדאי לשמור אותו')
  const autosave = createAutosave({
    on: () => autosaves,
    saved: () => doc.saved,
    modified: () => api.roshem_isModified(),
    edits: () => editor.edits(),
    busy: () => outside || !!saving || !!document.querySelector('dialog[open]'),
    save: () => save(false, true)
  })
  setInterval(autosave.tick, 10000)
  setInterval(backup.tick, 200)
}

let fontNames = null // השמות של הגופנים שבמחשב, כשהם כבר ידועים
/** כל מה שהחלונית צריכה לדעת על המסמך */
function present() {
  toPane({ type: 'settings', text: editor.settings() || shownWith, title: doc.name.replace(/\.\w+$/, '') })
  toPane({ type: 'fonts', list: fonts })
  if (fontNames !== null) toPane({ type: 'names', css: fontNames })
  editor.listen(changed)
  templatesNow = ''
  templates()
  toPane({ type: 'zoom', percent: api.WordControl.m_nZoomValue, zoom: api.WordControl.m_nZoomType })
}

/** המסמך עובר למנוע השני: הדף שלו נטען במקום זה שמוצג, ומקבל הכול מחדש @returns {boolean} האם עבר */
function otherEngine() {
  const page = paneFor(editor.settings())
  if (page === panePage) return false
  panePage = page
  paneReady = again = false
  waiting = []
  pane.load(`${PANE}/pane/${page}`)
  toPane({ type: 'notes', open: !!kept.notes })
  toPane({ type: 'mode', edits: editor.edits(), full: inPane(), flow: strip, leave: false, y: null })
  toPane({ type: 'awake', on: mode !== 'write' })
  present()
  if (designing) toPane({ type: 'design', on: true })
  toPane({ type: 'caret', id: editor.caret(), sel: editor.cursor() })
  return true
}

let templatesNow = ''
async function templates() {
  const r = await fetch('/api/templates').catch(() => null),
    text = r?.ok ? await r.text() : ''
  if (!text || text === templatesNow) return
  templatesNow = text
  toPane({ type: 'templates', list: JSON.parse(text) })
}

function changed(data) {
  systems = data.systems
  tab.systems(systems)
  toPane({ type: 'document', data: { ...data, flow: strip, again, edits: editor.edits() } })
  again = false
  extras.changed()
}

// תצוגת Word: write – דפי הכתיבה; side – ולצידם העימוד.
// תצוגת רושם: page – כותבים בתוך העמוד המעומד; flow – ברצף, בלי עמודים
const MODES = ['write', 'side', 'page', 'flow']
const inPane = () => mode === 'page' || mode === 'flow'
let mode = 'side',
  strip = false, // מה שהחלונית מחזיקה עכשיו הוא התצוגה הרציפה, גם כשהיא סגורה
  designing = false, // טופס העיצוב פתוח בחלונית
  again = false // החלונית ביקשה את המסמך שוב
/** מה שנפתח בתצוגת רושם: מה שהיה בה בפעם האחרונה */
const kind = () => kept.kind || (kept.mode === 'page' ? 'page' : 'flow')
/** @param {string} next @param {boolean} [passing] מעבר לצורך פעולה אחת, שלא משנה מה ייפתח בפעם הבאה */
function setMode(next, passing = false) {
  const was = inPane(),
    y = was ? null : caretTop()
  mode = next
  if (mode === 'side' || mode === 'page') strip = false
  if (mode === 'flow') strip = true
  // העימוד שנפתח לצד הכתיבה רק כדי להדפיס או לעצב לא נבחר במתג, ולכן לא נזכר
  if (!(passing && mode === 'side')) keep({ mode, ...(inPane() && !passing && { kind: mode }) })
  pane.show(mode)
  pane.room(designing && mode === 'side')
  tab.mode(mode, kind())
  viewSwitch.mode(mode)
  extras.mode(mode, designing)
  api.Resize()
  toPane({ type: 'mode', edits: editor.edits(), full: inPane(), flow: strip, leave: was && !inPane(), y: inPane() && y !== null ? y - pane.top() : null })
  toPane({ type: 'awake', on: mode !== 'write' })
  toEditor()
}
/** כל הביאורים בתצוגה הרציפה פתוחים או סגורים */
function openNotes(open) {
  keep({ notes: open })
  viewSwitch.notes(open)
  toPane({ type: 'notes', open })
}
/** הגובה של הסמן בדפי הכתיבה, אם הוא נראה */
function caretTop() {
  const y = editor?.caretTop() ?? null
  return y !== null && y > pane.top() && y < pane.bottom() ? y : null
}
const roshem = () => setMode(kind())
/** view – Word או רושם; kind – רציף או דפים; side – העימוד לצד הכתיבה */
function toggle(to) {
  if (to === 'view') return inPane() ? setMode('write') : roshem()
  if (to === 'kind') return inPane() ? setMode(mode === 'flow' ? 'page' : 'flow') : roshem()
  setMode(mode === 'side' ? 'write' : 'side')
}
/** עיצוב, ליטוש והדפסה הם של העמודים */
function toPages() {
  if (mode === 'flow') setMode('page', true)
  else if (mode === 'write') setMode('side', true)
}
function design() {
  const on = !designing || mode === 'write' || mode === 'flow'
  toPages()
  toPane({ type: 'design', on })
}
/** מדפיסים עמודים, ולכן קודם עוברים אליהם */
function print(type) {
  toPages()
  toPane({ type })
}

const tools = {
  clean: () => extras.tools.clean(),
  brackets: () => extras.tools.brackets(),
  lead: () => extras.tools.lead(),
  chars: () => extras.tools.chars(),
  check: () => extras.review.open(),
  polish: () => extras.polish.open(),
  terms: () => extras.tools.terms(),
  sideHead,
  versions: () => extras.tools.versions(doc, open),
  dates,
  insert(text) {
    if (!editor.insert(text)) toast('אי אפשר להוסיף כאן')
    toEditor()
  }
}

function addNote(id) {
  if (!editor.addNote(id)) {
    // הסמן בתוך הערה: מה שמסומן, או מה שייכתב, הוא הערה בתוכה
    const name = label(systems.find(s => s.id === id)),
      now = editor.inner(id)
    if (!now) toast('יש להעמיד את הסמן בגוף החיבור או בתוך הערה')
    else toast(now === 'on' ? `הערה בתוך ההערה, של "${name}". לחיצה נוספת חוזרת להערה עצמה` : 'חזרה להערה עצמה')
  }
  toEditor()
}
const SIDE_SYSTEM = 'רושם – כותרות צד'
function sideHead() {
  const main = systems.find(s => s.main)
  const id = systems.find(s => s.name === SIDE_SYSTEM)?.id || editor.addSystem({ name: SIDE_SYSTEM.slice(7), color: '#2d6b5e', font: main?.font || '', size: 9 })
  if (id) addNote(id)
}
/** שורה פחות או יותר: העימוד מחפש את הריווח, ולכן הוא צריך להיות פתוח */
function fit(id, dir) {
  toPages()
  toast('מחפש ריווח מתאים…')
  toPane({ type: 'fit', id, dir })
}
function loose(on) {
  if (on) toPages()
  toPane({ type: 'loose', on })
}
function moveMark(dir) {
  const now = editor.moveMark(dir)
  if (now !== 'moved') toast(now ? 'הציון כבר בקצה הפסקה' : 'יש להעמיד את הסמן ליד ציון, או בתוך ההערה שלו')
  toEditor()
}
function moveNote(id) {
  if (!editor.moveNote(id)) toast('יש להעמיד את הסמן בתוך הערה')
  toEditor()
}

const COLORS = ['#7a4b12', '#1f5fa8', '#1f6f5c', '#8f3d3d', '#6a3d8f', '#5b6b2a']
const dialog = $('system'),
  fields = dialog.querySelector('form').elements
/** @returns {Promise<any>} מה שנבחר, או null בביטול */
async function ask(title, look, named) {
  dialog.querySelector('h2').textContent = title
  $('nameRow').hidden = !named
  fields.name.required = named
  for (const k of ['name', 'color', 'size']) fields[k].value = look[k]
  const font = extras.picker.field(look.font, 'כמו בגוף')
  $('fontRow').replaceChildren(font)
  dialog.returnValue = ''
  dialog.showModal()
  ;(named ? fields.name : fields.color).select?.()
  await new Promise(done => dialog.addEventListener('close', done, { once: true }))
  toEditor()
  if (!dialog.returnValue) return null
  return { name: fields.name.value.trim(), color: fields.color.value, font: font.dataset.font, size: +fields.size.value || 10 }
}
async function addSystem() {
  const main = systems.find(s => s.main)
  const look = await ask('מערכת הערות חדשה', { name: '', color: COLORS.find(c => !systems.some(s => s.color === c)) || COLORS[0], font: main?.font || '', size: main?.size || 10 }, true)
  if (look?.name && !editor.addSystem(look)) toast('המערכת לא נוספה')
}
async function editSystem(id) {
  const s = systems.find(x => x.id === id)
  if (!s) return
  const look = await ask('עיצוב: ' + label(s), { name: label(s), color: s.color || '#000000', font: s.font || '', size: s.size || 10 }, !s.main)
  if (!look) return
  if (s.main && !s.color && look.color === '#000000') look.color = null // נשאר "אוטומטי"
  if (!s.main && look.name !== label(s)) {
    if (systems.some(x => label(x) === look.name)) return toast('כבר יש מערכת בשם הזה')
    toPane({ type: 'renamed', from: s.name, to: 'רושם – ' + look.name })
  }
  if (!editor.editSystem(id, look)) toast('המערכת לא שונתה')
}

const setTitle = text => {
  document.title = text
  post('title', text)
}
function showTitle() {
  setTitle((api.roshem_isModified() ? '● ' : '') + doc.name + ' – רושם')
}

// המקשים פועלים מכל מקום בחלון, ולא רק כשהסמן בתוך הטקסט. לפי המקש ולא לפי האות, כי במקלדת עברית האות אחרת
const MOVES = ['ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']
function keys(e) {
  const ctrl = e.ctrlKey || e.metaKey
  let act = null
  const find = extras?.find
  if (ctrl && !e.altKey && e.code === 'KeyS') act = () => save(e.shiftKey)
  else if (ctrl && !e.altKey && !e.shiftKey && e.code === 'KeyO') act = pick
  else if (ctrl && !e.altKey && !e.shiftKey && (e.code === 'KeyF' || e.code === 'KeyH')) act = () => extras.openFind(e.code === 'KeyH')
  else if (e.code === 'F3' && !ctrl && !e.altKey) act = () => (find.state.hits.length ? find.step(e.shiftKey ? -1 : 1) : extras.openFind(false))
  else if (e.code === 'F1' && !ctrl && !e.altKey && !e.shiftKey) act = () => (extras.help.pressed ? extras.help.close() : extras.help.open())
  else if (e.code === 'F8' && !ctrl && !e.altKey) act = () => toggle(e.shiftKey ? 'side' : 'view')
  else if (e.code === 'F8' && ctrl && !e.altKey && !e.shiftKey) act = () => toggle('kind')
  else if (inPane() && ctrl && !e.altKey && !e.shiftKey && e.code === 'KeyP') act = () => print('print')
  else if (inPane() && e.target.id === 'area_id' && !ctrl && !e.altKey) {
    // בעמוד המעומד השורות אחרות משל העורך, ולכן מה שהולך לפי שורות נקבע שם
    if (MOVES.includes(e.code) && editor.cursor()) act = () => toPane({ type: 'move', key: e.code, shift: e.shiftKey })
    else if (e.key !== 'Shift') toPane({ type: 'goal' })
  }
  else if (e.altKey && e.shiftKey && !ctrl && ['ArrowLeft', 'ArrowRight'].includes(e.code) && editor.markNear()) act = () => moveMark(e.code === 'ArrowLeft' ? 1 : -1)
  else if (e.altKey && !ctrl && !e.shiftKey && /^Digit[1-9]$/.test(e.code) && systems[e.code[5] - 1]) act = () => addNote(systems[e.code[5] - 1].id)
  if (!act || document.querySelector('dialog[open]')) return
  e.preventDefault()
  e.stopImmediatePropagation()
  if (tab) act()
}
addEventListener('keydown', keys, true)

let marked = '', // הגדרות העימוד עם הגרסה של המנוע, כמו שהחלונית שלחה
  stamped = false,
  saving = null,
  outside = false // תוכנה אחרת שינתה את הקובץ, והמשתמש עוד לא החליט: השמירה האוטומטית ממתינה
async function askOutside() {
  const box = $('outside')
  box.querySelector('h2').textContent = `"${doc.name}" השתנה בתוכנה אחרת`
  box.returnValue = ''
  box.showModal()
  await new Promise(done => box.addEventListener('close', done, { once: true }))
  return box.returnValue
}
let running = { as: false, quiet: false } // איזו שמירה רצה עכשיו
/** @param {boolean} [as] בשם אחר @param {boolean} [quiet] בלי הודעה, כשהתוכנה שומרת לבד */
async function save(as = false, quiet = false) {
  // שמירה שהתוכנה התחילה לבד לא באה במקום שמירה שביקשו, ובוודאי לא במקום שמירה בשם אחר
  while (saving) {
    if (quiet || !(running.quiet || (as && !running.as))) return saving
    await saving
  }
  running = { as, quiet }
  return (saving = (async () => {
    try {
      await backup.ended()
      // הגרסה של מנוע העימוד נרשמת רק בשמירה שביקשו, ומכאן היא חלק מהמסמך
      if (!quiet && marked) {
        stamped = true
        editor.setSettings(marked, true)
      }
      const send = how => fetch(`/api/doc/${doc.id}/save${how && '?' + how}`, { method: 'POST', body: api.roshem_getFile() })
      let edits = editor.edits(),
        r = await send(as ? 'as' : '')
      if (r.status === 409) {
        outside = true
        if (quiet) return toast('הקובץ השתנה בתוכנה אחרת, ולכן לא נשמר לבד. בשמירה תישאל מה לעשות')
        const how = await askOutside()
        if (!how) return
        edits = editor.edits()
        r = await send(how)
      }
      if (!r.ok) throw new Error(await r.text())
      if (r.status === 204) return
      doc.name = (await r.json()).name
      named()
      doc.saved = true
      outside = false
      // מה שהוקלד בזמן השמירה לא נמצא בקובץ, ולכן המסמך נשאר מסומן כלא שמור
      if (editor.edits() === edits) api.roshem_saved()
      backup.kept(edits)
      showTitle()
      if (!quiet) toast('נשמר')
    } catch (e) {
      toast('המסמך לא נשמר. ' + e.message)
    } finally {
      saving = null
    }
  })())
}
window.RoshemHost = { save: () => save() }

// גיבוי של מה שלא נשמר
const backup = createBackup({
  edits: () => editor?.edits() ?? 0,
  modified: () => !!api?.roshem_isModified(),
  busy: () => !!saving,
  write: () => fetch(`/api/doc/${doc.id}/draft`, { method: 'POST', body: api.roshem_getFile() }).then(r => r.ok, () => false)
})
window.RoshemHost.backup = backup.force
window.RoshemHost.mode = setMode
window.RoshemHost.notes = openNotes

addEventListener('message', async e => {
  if (e.origin !== PANE || e.source !== pane?.contentWindow) return
  const m = e.data
  // הודעה שנשלחה לפני שהדף של המנוע השני נטען שייכת לדף הקודם
  if (!paneReady && m.type !== 'ready') return
  if (m.type === 'ready') {
    paneReady = true
    pane.contentWindow.postMessage({ type: 'prefs', all: allPrefs }, PANE)
    waiting.splice(0).forEach(toPane)
  } else if (m.type === 'resize-image') editor.resizeImage(m.at, m.by) || toast('הגודל לא השתנה')
  else if (m.type === 'resize-columns') editor.resizeColumns(m.at, m.by) || toast('העמודות לא השתנו')
  else if (m.type === 'made-file') copies.arrived(m)
  else if (m.type === 'header') header.open(m.top)
  else if (m.type === 'move-mark') editor.moveMarkTo(m.note, m.to) || toast('הציון נשאר במקומו')
  else if (m.type === 'pref') {
    allPrefs[m.key] = m.value
    savePref(m.key, m.value)
  } else if (m.type === 'place') {
    editor.place(m.anchor, m.head)
    toEditor()
  } else if (m.type === 'menu') {
    if (m.anchor) editor.place(m.anchor)
    toEditor()
    editor.menu(...pane.point(m.x, m.y))
  } else if (m.type === 'pages') {
    tab.pages(m)
    if (m.issues) issues = m.issues
  }
  else if (m.type === 'template') tab.template(m.value)
  else if (m.type === 'image') {
    // לחלונית אין גישה לקובצי המסמך, ולכן התמונה נשלחת אליה
    const url = new URL(m.src, location.origin + '/')
    if (url.origin !== location.origin || !url.pathname.startsWith(`/api/doc/${doc.id}/media/`)) return
    const r = await fetch(url)
    if (r.ok) toPane({ type: 'image', src: m.src, blob: await r.blob() })
  } else if (m.type === 'save') {
    if (editor) save()
  } else if (m.type === 'settings') {
    // תשובה על ביטול: בינתיים אפשר היה לבטל עוד, ואז תבוא עוד אחת
    if (m.undone && (editor.settings() || shownWith) !== m.text) return
    // רק בחירה של המשתמש יוצרת רשומה. פתיחה ושם חדש למערכת הם לא בחירה של עימוד
    if ((m.quiet || m.joined) && !editor?.settings()) {
      shownWith = m.text
      marked = ''
      return
    }
    marked = m.marked
    editor?.setSettings(stamped ? marked : m.text, m.quiet, m.joined)
    if (editor) otherEngine()
  }
  else if (m.type === 'close') setMode('write')
  else if (m.type === 'toggle') toggle(m.mode)
  else if (m.type === 'form') {
    pane.room((designing = m.on) && mode === 'side')
    extras.mode(mode, designing)
  }
  else if (m.type === 'say') toast(m.text)
  else if (m.type === 'undo') m.redo ? api.Redo() : api.Undo()
  else if (m.type === 'asked') toEditor() // חלון של העימוד נסגר
  else if (m.type === 'resend') {
    // אותו מסמך שוב, ולא מסמך אחר: מה שלא השתנה יישאר כמו שהוא
    again = true
    editor.listen(changed)
  } else if (m.type === 'left') {
    const now = m.y === null ? null : editor.caretTop()
    if (now !== null) editor.scrollBy(now - pane.top() - m.y)
  }
  else if (m.type === 'template-save' || m.type === 'template-drop') {
    const save = m.type === 'template-save',
      r = await fetch(`/api/templates/${encodeURIComponent(m.id)}${save ? '?name=' + encodeURIComponent(m.name) : ''}`, { method: save ? 'POST' : 'DELETE', body: save ? m.text : undefined }).catch(() => null)
    if (!r?.ok) toast('התבנית לא ' + (save ? 'נשמרה' : 'נמחקה') + '. ' + (r ? await r.text() : ''))
    templatesNow = ''
  } else if (m.type === 'share') {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([m.text], { type: 'application/json' })), download: `${m.name.replace(/[\\/:*?"<>|]/g, ' ')}.ktlayout` })
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
    toast('התבנית נשמרה בתיקיית ההורדות')
  } else if (m.type === 'fitted') extras.fitted(m)
  else if (m.type === 'find') extras.openFind(m.replace)
})

// קישור מהמסמך נפתח בדפדפן של המשתמש, ולא בחלון נוסף של התוכנה; קובץ מהשרת שלנו פשוט יורד
function links(frame) {
  const go = address => {
    const url = new URL(address, frame.location.href)
    if (url.origin !== location.origin) return post('link', url.href)
    const a = frame.document.createElement('a')
    a.href = url.href
    a.download = ''
    a.click()
  }
  const native = frame.open
  frame.open = (address, ...more) => (address ? (go(address), null) : native.call(frame, address, ...more))
  frame.document.addEventListener(
    'click',
    e => {
      const a = e.target.closest?.('a[target=_blank][href]')
      if (!a || e.defaultPrevented) return
      e.preventDefault()
      go(a.href)
    },
    true
  )
}

// לפני סגירה או מעבר למסמך אחר. true – אפשר לעזוב
const leaving = $('leave')
let left = false
async function leave() {
  if (document.querySelector('dialog[open]')) return false
  if (!api?.roshem_isModified()) return true
  leaving.querySelector('h2').textContent = `לשמור את השינויים ב"${doc.name}"?`
  leaving.returnValue = ''
  leaving.showModal()
  await new Promise(done => leaving.addEventListener('close', done, { once: true }))
  if (leaving.returnValue === 'drop') return true
  if (leaving.returnValue === 'save') await save()
  if (leaving.returnValue === 'save' && !api.roshem_isModified()) return true
  toEditor()
  return false
}

addEventListener('beforeunload', e => {
  if (!left && api?.roshem_isModified()) e.preventDefault()
})

// החלון מבקש להיסגר. התשובה הראשונה אומרת שהדף חי, גם אם המשתמש עוד מתלבט
new EventSource('/api/alive').addEventListener('close', async () => {
  await post('closing')
  if (!(await leave())) return
  left = true
  post('close')
})

const wanted = query.get('doc')
if (wanted) {
  $('start').hidden = $('wait').hidden = false
  $('start').className = 'opening'
  load(wanted)
  const r = await surely(() => fetch('/api/doc/' + encodeURIComponent(wanted)))
  $('wait').hidden = true
  if (r.status === 200) show(await r.json(), query.get('new') || '')
  // מספר שאינו מוכר, למשל אחרי הפעלה מחדש: העורך שהתחיל להיטען לא יקבל תוכן
  else if (r.status === 404) location.replace('/')
  else {
    history.replaceState(null, '', '/')
    start()
    if (!r.ok) fail('המסמך לא נפתח. ' + (await r.text()))
  }
} else start()
