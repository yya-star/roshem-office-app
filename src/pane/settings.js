// SPDX-License-Identifier: AGPL-3.0-only
// הגדרות העימוד: מה שנבחר בחלונית. נשמרות במסמך; מה שנבחר לאחרונה הוא גם נקודת המוצא של מסמך שאין בו הגדרות
import { pref, setPref } from '../shared/prefs.js'
import { systemDefaults } from './book.js'
import { cleanExtra, fontsOf, fromRecord, roleOf, roleKey, toRecord } from '../features/templates/pane/record.js'
import { flowValues } from '../features/view-switch/pane/folds.js'
import { Library, newId } from '../features/templates/pane/library.js'
import { cleanPages } from '../features/commentary/pane/arrange.js'
import { READY, readyRecord } from '../features/commentary/pane/ready.js'

// אפשרויות של כותרות הצד, ושל כל רמת כותרת
export const SIDE_HEAD = { side: 'right', look: 'plain', align: '', color: '', bold: false, at: 'line' }
export const HEAD = { font: '', size: 0, align: '', deco: '', num: '', numBefore: '', numForm: '', numAfter: '', start: '', drop: 0 }

export const PAPERS = { A4: [210, 297], A5: [148, 210], B5: [176, 250], '17×24': [170, 240], '16×23': [160, 230] }

export const TEMPLATES = {
  regular: 'עימוד רגיל',
  classic: 'ספר קלאסי – הערות בשני טורים',
  mb: 'משנה ברורה',
  'mb:print': 'משנה ברורה – כמו בספר מודפס',
  sa: 'שולחן ערוך',
  gemara: 'דף גמרא',
  parallel: 'טקסט מקביל – הערות מול הפסקה',
  ...Object.fromEntries(Object.entries(READY).map(([k, r]) => [r.base + ':' + k, r.name]))
}
const SHAPES = Object.keys(TEMPLATES).filter(k => !k.includes(':'))

// מקומות להערות. בצדדים: רק בתבניות שהגוף בהן באמצע
const PLACES = { bottom: 'בתחתית העמוד', margin: 'בשולי העמוד', end: 'בסוף החיבור', inner: 'בצד הפנימי', outer: 'בצד החיצוני' }
export const placesOf = template =>
  (['sa', 'gemara'].includes(template) ? ['inner', 'outer', 'bottom', 'margin', 'end'] : template === 'mb' ? ['bottom', 'margin', 'end'] : ['bottom', 'margin', 'end']).map(k => [k, PLACES[k]])

const DEFAULTS = {
  v: 4,
  template: 'regular',
  paper: 'doc', // doc – כמו במסמך
  w: 0, // של דף במידה אחרת
  h: 0,
  margin: 0, // 0 – כמו במסמך; אחרת – של כל צד שלא נקבע לחוד
  top: 0,
  bottom: 0,
  inner: 0,
  outer: 0,
  mirror: true, // הפנימי והחיצוני מתחלפים בין עמוד ימני לשמאלי
  header: 'doc', // מהמסמך; כשאין בו כותרת – הפרק הנוכחי
  pageNum: 'bottom-center',
  pageNumFmt: 'doc',
  firstDaf: 2, // במספור דף ועמוד
  cols: 0, // 0 – כמו במסמך, לפי המקטעים
  colRule: false,
  headIn: false, // כותרות בתוך הטור ולא לרוחב כולם
  alignCols: true, // סוף הטורים באותו גובה, בטקסט ובהערות
  colGrid: false, // שורות הטורים זו מול זו. משנה את מספר העמודים, ולכן רק למי שבחר
  shrink: false,
  paraNum: '', // מספור של פסקאות הטקסט, מחדש בכל כותרת
  font: '',
  size: 0,
  lh: 1.35,
  gap: 2,
  lastCenter: false,
  noteLh: 0, // של ההערות; 0 – כמו בתבנית
  rule: '', // הקו שבין הגוף להערות; ריק – כמו בתבנית
  deco: '', // עיטור הכותרות
  docHeads: false,
  heads: {}, // רמה → מה שנקבע לה
  side: SIDE_HEAD,
  cover: '', // צורת דף השער
  toc: 'doc',
  tocDepth: 2,
  index: true,
  sources: false, // מפתח מקורות בסוף
  print: false, // משנה ברורה במראה של ספר מודפס
  roles: {}, // תפקיד של מערכת → מה שהתבנית קובעת לה
  ready: '', // דף מוכן לפי ספר מודפס, שההגדרות יצאו ממנו
  before: null, // ההגדרות שהיו לפני הדף המוכן. הוא קובע גם דף, שוליים וגודל, והם חוזרים כשעוזבים אותו
  pages: {}, // צורת דף ← סדר המפרשים, זוגות, ומה שנקבע לשני הפירושים שבצדדים
  extra: null, // מה שבתבנית מרושם, ואין לו שדה בטופס
  systems: {}
}
export const SPACING = {
  tight: ['צפוף', { lh: 1.3, gap: 0, noteLh: 1.25 }],
  sefer: ['ספר תורני', { lh: 1.4, gap: 2, noteLh: 1.32 }],
  airy: ['מרווח לעיון', { lh: 1.55, gap: 4, noteLh: 1.45 }]
}
const KEY = 'roshem-pane',
  OLD = 'roshem-designs' // עד 0.10 העיצובים נשמרו בדפדפן

const parse = text => {
  try {
    const v = JSON.parse(text)
    return v && typeof v === 'object' ? v : null
  } catch {
    return null
  }
}

const pick = (base, v) => Object.fromEntries(Object.keys(base).map(k => [k, typeof v?.[k] === typeof base[k] ? v[k] : base[k]]))

// קובץ יכול להגיע ממקום אחר, ולכן נלקחים ממנו רק ערכים מהסוג הנכון
const primitives = s => Object.fromEntries(Object.entries(s).filter(([, x]) => ['string', 'number', 'boolean'].includes(typeof x)))
const clean = v => {
  const out = { ...DEFAULTS, systems: {}, roles: {}, heads: {}, pages: cleanPages(v?.pages, SHAPES), extra: cleanExtra(v?.extra), side: pick(SIDE_HEAD, v?.side) }
  for (const level of [1, 2, 3, 4]) if (v?.heads?.[level]) out.heads[level] = pick(HEAD, v.heads[level])
  for (const k in DEFAULTS) if (typeof DEFAULTS[k] !== 'object' && typeof v?.[k] === typeof DEFAULTS[k]) out[k] = v[k]
  // עד גרסה 0.5 לא היה "כמו במסמך": מה שנשאר כברירת המחדל של אז לא נבחר על ידי המשתמש
  if (v && !v.v) {
    const old = { paper: 'A4', margin: 20, header: 'auto', pageNumFmt: 'heb' }
    for (const k in old) if (out[k] === old[k]) out[k] = DEFAULTS[k]
  }
  // ועד 0.6 לא היו טורים לפי המסמך
  if (v && (v.v || 0) < 3 && out.cols === 1) out.cols = 0
  // ועד 0.13 סוף הטורים לא היה באותו גובה, אלא למי שהדליק
  if (v && (v.v || 0) < 4) out.alignCols = DEFAULTS.alignCols
  out.v = DEFAULTS.v
  if (READY[out.ready]?.base !== out.template) out.ready = ''
  if (out.ready && v.before && typeof v.before === 'object') out.before = clean({ ...v.before, before: null, ready: '' })
  if (!TEMPLATES[out.template] || out.template.includes(':')) out.template = DEFAULTS.template
  for (const [k, r] of Object.entries(v?.roles || {})) if (/^[a-z]+\d+$/.test(k) && r && typeof r === 'object') out.roles[k] = primitives(r)
  for (const [k, s] of Object.entries(v?.systems || {})) {
    if (!s || typeof s !== 'object') continue
    out.systems[k] = primitives(s)
  }
  return out
}

const older = (a, b) => {
  const [x, y] = [a, b].map(v => String(v).split(/[.+]/).slice(0, 3).map(n => parseInt(n) || 0))
  const i = x.findIndex((n, k) => n !== y[k])
  return i >= 0 && x[i] < y[i]
}

export class Settings {
  /** @param {(text: string, quiet: boolean, marked: string, why?: { undone?: boolean, joined?: boolean }) => void} store שמירה במסמך. marked – אותו טקסט עם הגרסה של המנוע, למסמך שהמשתמש שומר
   * @param {(message: any) => void} send אל החלון של התוכנה @param {{ engine?: string, which?: string }} [now] מנוע העימוד שבדף הזה: הגרסה שלו, והאם הוא החדש או הקודם */
  constructor(store, send, { engine = '', which = 'new' } = {}) {
    this.store = store
    this.engine = engine
    this.which = which
    // מה שגרסה אחרת רשמה במסמך ולא מוכר כאן, וגם הגרסה של המנוע. שייך למסמך הזה בלבד, ולכן לא נכנס ל־values:
    // משם הוא היה עובר להעדפות, לתבניות ולמסמכים אחרים
    this.foreign = {}
    this.library = new Library(send)
    this.recall()
  }

  /** ההגדרות האחרונות: מהן מתחיל מסמך שאין בו הגדרות */
  recall() {
    this.values = clean(parse(pref(KEY)))
  }

  /** ההגדרות של המסמך שנפתח; מסמך בלי הגדרות מקבל את האחרונות */
  open(text, undone = false) {
    const own = parse(text)
    this.foreign = Object.fromEntries(Object.entries(own || {}).filter(([k]) => !Object.hasOwn(DEFAULTS, k)))
    if (!own) return this.save(true)
    this.values = clean(own)
    // הרשומה כמו שהיא בקובץ: שמירה של מסמך שההגדרות שלו לא השתנו רק מוסיפה את הגרסה
    this.store(text, true, this.marked(own, text), { undone })
  }

  save(quiet = false, why = {}) {
    const text = JSON.stringify(this.values)
    if (!quiet) setPref(KEY, text)
    const all = { ...this.values, ...this.foreign }
    this.store(JSON.stringify(all), quiet, this.marked(all), why)
  }

  /** סימון של מנוע חדש מזה שכאן נשאר; סימון ישן מתחלף, כי המסמך מוצג עכשיו במנוע אחר */
  marked(record, text = JSON.stringify(record)) {
    return !this.engine || (record.engine && !older(record.engine, this.engine)) ? text : JSON.stringify({ ...record, engine: this.engine })
  }

  /** המנוע של המסמך הזה. שום הגדרה אחרת לא משתנה, והחלון טוען את הדף של המנוע שנבחר @param {'new' | 'previous'} which */
  chooseEngine(which) {
    delete this.foreign.engine
    this.foreign.layoutEngine = which
    this.save()
  }
  /** האם המנוע הקודם נבחר לכל המסמכים שלא נבחר בהם מנוע */
  get previousForAll() {
    return pref('roshem-engine') === 'previous'
  }
  set previousForAll(on) {
    setPref('roshem-engine', on ? 'previous' : '')
  }

  set(k, v) {
    this.values[k] = v
    this.save()
  }

  /** כמה הגדרות יחד */
  assign(values) {
    Object.assign(this.values, values)
    this.save()
  }

  /** התבנית שבחרו ברשימה. צורה של אותה תבנית כתובה אחרי נקודתיים @param {string} value */
  pick(value) {
    const [template, look] = value.split(':'),
      before = this.values.before || { ...this.values, before: null, ready: '' }
    if (READY[look]) {
      this.values = clean({ ...fromRecord(readyRecord(look)), ready: look, before })
      return this.save()
    }
    if (this.values.ready) this.values = clean(before)
    this.assign({ template, print: look === 'print', roles: {}, extra: null, ...(this.values.header === 'zones' && { header: 'doc' }) })
  }
  get picked() {
    const { template, print, ready } = this.values
    return template + (ready ? ':' + ready : template === 'mb' && print ? ':print' : '')
  }

  /** שמירת מה שרואים כתבנית @param {string} name @param {any} meta @param {any[]} systems לפי הסדר בעימוד */
  saveAs(name, meta, systems) {
    const { template, before } = this.values
    const rec = this.library.save(toRecord(meta, this, systems, { id: this.library.byName(name)?.id || newId(), name, base: template === 'classic' ? 'regular' : template }))
    // מכאן החיבור משתמש בתבנית ששמרו, והיא מוצגת כבחירה
    this.use(rec.id)
    // מה שהיה לפני הדף המוכן נשאר, כדי שאפשר יהיה לחזור אליו
    if (before && this.values.ready) this.assign({ before })
    return rec
  }
  /** עיצובים מהגרסאות הקודמות נכנסים לתיקייה המשותפת, פעם אחת */
  moveOld(meta, systems) {
    const old = parse(localStorage.getItem(OLD))
    if (!old) return
    for (const [name, values] of Object.entries(old)) if (!this.library.byName(name)) this.keep({ kind: 'roshem-design', name, values }, meta, systems)
    localStorage.removeItem(OLD)
  }
  /** תבנית מקובץ @returns {any} */
  keep(rec, meta, systems) {
    if (rec.kind !== 'roshem-design') return this.library.save(rec)
    // עיצוב מגרסה קודמת: ההגדרות בלבד, לפי שמות המערכות
    const values = clean(rec.values),
      now = Object.create(this, { values: { value: values } })
    return this.library.save(toRecord(meta(now), now, systems, { id: newId(), name: String(rec.name).trim().slice(0, 60), base: values.template === 'classic' ? 'regular' : values.template }))
  }
  /** @returns {string[]} הגופנים שהתבנית מבקשת */
  use(id) {
    const rec = this.library.byId(id)
    if (!rec) return []
    this.values = clean(fromRecord(rec))
    this.save()
    return fontsOf(this.values)
  }
  /** התבנית השמורה שהחיבור נראה בדיוק כמוה, או ריק */
  get current() {
    const plain = v => JSON.stringify({ ...clean(v), before: null }),
      now = plain(this.values)
    return this.library.records.find(r => plain(fromRecord(r)) === now)?.id || ''
  }

  reset() {
    if (this.values.ready) return this.pick(this.picked)
    this.values = { ...clean(null), template: this.values.template, print: this.values.print }
    this.save()
  }

  /** מידות הדף במ״מ @param {any} page הדף של המסמך */
  paper(page) {
    const { paper, w, h } = this.values
    if (paper === 'own' && w >= 50 && h >= 50) return [w, h]
    return PAPERS[paper] || (page ? [page.w, page.h] : PAPERS.A4)
  }

  /** אותן הגדרות לתצוגה רציפה: הגופנים, הריווח והציונים נשארים, ומה ששייך לעמודים יורד */
  flowing(base) {
    return Object.create(this, { values: { value: flowValues(this.values, base) } })
  }

  key(s) {
    return this.values.template + '|' + (s.main ? '' : s.name)
  }

  /** ההגדרות של מערכת אחת: ברירת המחדל שלה בתבנית הזו, ומעליה מה שהמשתמש שינה */
  of(s, i) {
    return { ...systemDefaults(s, i, this.values.template), ...this.values.roles[roleKey(roleOf(s, i))], ...this.values.systems[this.key(s)] }
  }

  /** חזרה למה שהתבנית קובעת */
  clearSystem(s, k) {
    const { [k]: _, ...rest } = this.values.systems[this.key(s)] || {}
    this.values.systems[this.key(s)] = rest
    this.save()
  }

  /** מה שנקבע במפורש למערכת: בתבנית, ומעליה מה שהמשתמש בחר */
  own(s, i) {
    return [this.values.roles[roleKey(roleOf(s, i))], this.values.systems[this.key(s)]]
  }

  /** הסידור של צורת הדף הנוכחית @param {{ order?: string[], pairs?: string[][] | null, sides?: any }} change */
  setPage(change) {
    const { template, pages } = this.values
    this.values.pages = { ...pages, [template]: { order: [], pairs: null, sides: {}, ...pages[template], ...change } }
    this.save()
  }

  /** @param {any} page הסדר והזוגות @param {[any, any][]} moves מערכת ← המקום שלה */
  arrange(page, moves) {
    for (const [s, at] of moves) {
      const { marginSide, ...rest } = this.values.systems[this.key(s)] || {}
      this.values.systems[this.key(s)] = { ...rest, ...at }
    }
    this.setPage(page)
  }

  setHead(level, k, v) {
    this.values.heads = { ...this.values.heads, [level]: { ...HEAD, ...this.values.heads[level], [k]: v } }
    this.save()
  }

  setSide(k, v) {
    this.values.side = { ...this.values.side, [k]: v }
    this.save()
  }

  setSystem(s, k, v) {
    this.values.systems[this.key(s)] = { ...this.values.systems[this.key(s)], [k]: v }
    this.save()
  }

  /** ההגדרות שמורות לפי שם המערכת, ועוברות יחד איתו */
  rename(from, to) {
    // גם במה שיחזור כשיוצאים מדף מוכן
    for (const systems of [this.values.systems, this.values.before?.systems || {}])
      for (const k of Object.keys(systems)) {
        const [template, name] = k.split('|')
        if (name === from) systems[template + '|' + to] = systems[k]
      }
    this.save(false, { joined: true })
  }
}
