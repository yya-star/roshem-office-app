// SPDX-License-Identifier: AGPL-3.0-only
// קובץ של רושם ← מסמך Word שבו כל ביאור הוא הערת שוליים בסגנון של המערכת שלו, כמו שהעורך כאן מצפה.
// ‎.ktav נכתב קודם ל־Word בקוד של רושם. בקובץ Word שנשמר מרושם הביאורים יכולים להיות רשימה בסוף או הערות סיום, והם חוזרים להערות
import { zipSync, strToU8 } from 'fflate'
import { Node } from 'prosemirror-model'
import { schema } from 'roshem/doc/schema.js'
import { parseFile } from 'roshem/io/storage.js'
import { zipParts } from 'roshem/io/docx/parts.js'
import { exportDOCX } from 'roshem/io/export/docx.js'
import { writeWordDocx } from 'roshem/word/wordmode/write.js'
import { layoutToRecord, checkRecord } from 'roshem/doc/mylayout.js'
import { fromRecord, SIDE } from '../../templates/pane/record.js'

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  RELS = 'http://schemas.openxmlformats.org/package/2006/relationships',
  TYPES = 'http://schemas.openxmlformats.org/package/2006/content-types',
  META = 'urn:ktavya:meta',
  OWN = 'רושם – ',
  INNER = 'רושם בתוך הערה – ',
  FOOT = 'הערות שוליים', // כך קוראים למערכת הזו בתוך הערות (addon/word/inner.js)
  NESTED = 'nested' // בזמן הייצוא: ביאור שבתוך ביאור הולך לרשימה שבסוף, ומשם למקומו
const OLD_NAME = /^(?:כתביא|רושם)\s*[–-]\s*(.+?)(\s*[–-]\s*ציון)?$/

const strFromU8 = bytes => new TextDecoder().decode(bytes)
async function unzip(bytes) {
  const read = zipParts(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)),
    files = {}
  for (const name of read.names()) if (!name.endsWith('/')) files[name] = await read(name, true)
  return files
}
const parse = text => {
  const x = new DOMParser().parseFromString(text, 'text/xml')
  if (x.getElementsByTagName('parsererror').length) throw Error('הקובץ פגום')
  return x
}
const all = (node, name) => [...node.getElementsByTagNameNS(W, name)]
const attr = (node, name) => node?.getAttributeNS(W, name) || ''
const kid = (node, name) => [...(node?.children || [])].find(n => n.namespaceURI === W && n.localName === name)
const make = (doc, name, attrs = {}, ...kids) => {
  const n = doc.createElementNS(W, 'w:' + name)
  for (const [k, v] of Object.entries(attrs)) n.setAttributeNS(W, 'w:' + k, v)
  n.append(...kids)
  return n
}
const styleOf = p => attr(kid(kid(p, 'pPr'), 'pStyle'), 'val')

/** החיבור שבקובץ ‎.ktav, כתוב ל־Word */
async function toWord(text) {
  const f = parseFile(text)
  if (f.meta.word) return new Uint8Array((await writeWordDocx(f.doc, f.meta, f.wordPkg)).bytes)
  const meta = structuredClone(f.meta),
    inside = new Set()
  const walk = (node, inNote) => {
    const note = node.type === 'note'
    if (note && inNote) {
      inside.add(node.attrs.sys)
      node.attrs = { ...node.attrs, sys: NESTED + node.attrs.sys }
    }
    for (const k of node.content || []) walk(k, inNote || note)
  }
  const json = f.doc.toJSON()
  walk(json, false)
  for (const id of inside) meta.systems.push({ ...(meta.systems.find(s => s.id === id) || {}), id: NESTED + id })
  const modes = Object.fromEntries(meta.systems.map(s => [s.id, s.id.startsWith(NESTED) ? 'end' : s.role === 'end' ? 'endnote' : 'footnote']))
  const { blob } = exportDOCX(Node.fromJSON(schema, json), meta, { modes })
  return new Uint8Array(await blob.arrayBuffer())
}

/** ההגדרות שרושם שומר בתוך קובץ Word */
function metaOf(files) {
  for (const name in files) {
    if (!/^customXml\/item\d+\.xml$/.test(name)) continue
    const text = strFromU8(files[name])
    if (!text.includes(META)) continue
    try {
      const root = parse(text).documentElement
      if (root.namespaceURI !== META) continue
      const meta = JSON.parse(root.textContent)
      if (Array.isArray(meta.systems)) return { ...meta, systems: meta.systems.filter(s => s && typeof s.name === 'string' && !String(s.id).startsWith(NESTED)) }
    } catch {
      // חלק שנערך ביד. המערכות מזוהות גם לפי שמות הסגנונות
    }
  }
  return null
}

class Restore {
  constructor(files) {
    this.files = files
    this.meta = metaOf(files)
    const xml = name => files[name] && parse(strFromU8(files[name]))
    this.doc = xml('word/document.xml')
    this.styles = xml('word/styles.xml')
    if (!this.doc || !this.styles) throw Error('זה אינו מסמך Word')
    this.foot = xml('word/footnotes.xml') || parse(`<w:footnotes xmlns:w="${W}"/>`)
    this.hadFoot = !!files['word/footnotes.xml']
    this.end = xml('word/endnotes.xml')
    this.systems = new Map() // שם ← המערכת והסגנונות שלה
    this.next = Math.max(0, ...all(this.foot, 'footnote').map(n => +attr(n, 'id') || 0)) + 1
    this.nested = new Map(this.stylesOf('character').map(s => [this.name(s), attr(s, 'styleId')]))
    this.restored = 0
  }
  stylesOf(type) {
    return all(this.styles, 'style').filter(s => attr(s, 'type') === type)
  }
  name(style) {
    return attr(kid(style, 'name'), 'val').trim()
  }
  /** המזהה של סגנון מובנה של Word. אצל Word עברי המזהים שונים, והשם קבוע */
  builtin(type, name, id, base) {
    const known = this.stylesOf(type).find(s => this.name(s).toLowerCase() === name)
    if (known) return attr(known, 'styleId')
    const s = make(this.styles, 'style', { type, styleId: id }, make(this.styles, 'name', { val: name }), ...(base || []))
    this.styles.documentElement.append(s)
    return id
  }
  footText() {
    return (this.footTextId ||= this.builtin('paragraph', 'footnote text', 'FootnoteText'))
  }
  footRef() {
    return (this.footRefId ||= this.builtin('character', 'footnote reference', 'FootnoteReference', [make(this.styles, 'rPr', {}, make(this.styles, 'vertAlign', { val: 'superscript' }))]))
  }

  /** השם של המערכת כאן. הערות שוליים הן הסגנון של Word עצמו, ולכותרות צד יש שם קבוע שלפיו הן עומדות בצד */
  target(name) {
    const s = this.meta?.systems.find(x => x.name === name)
    if (s?.role === 'foot' && s === this.meta.systems.find(x => x.role === 'foot')) return { kind: 'foot', style: '', own: FOOT }
    if (s?.role === 'end') return { kind: 'end', style: '', own: '' }
    const style = s?.role === 'side' ? SIDE : OWN + name
    return { kind: 'own', style, own: style.slice(OWN.length), color: /^#[0-9a-f]{6}$/i.test(s?.color || '') ? s.color.slice(1) : '' }
  }
  /** @returns {{ kind: string, own: string, color?: string, text: string, ref: string }} הסגנונות של המערכת במסמך; מה שחסר נוצר */
  system(name) {
    const known = this.systems.get(name)
    if (known) return known
    const t = this.target(name),
      out = { ...t, text: this.footText(), ref: this.footRef() }
    this.systems.set(name, out)
    if (t.kind !== 'own') return out
    const X = this.styles,
      n = this.systems.size,
      find = (type, title) => this.stylesOf(type).find(s => this.name(s) === title),
      color = () => (t.color ? [make(X, 'color', { val: t.color })] : [])
    let text = find('paragraph', t.style),
      ref = find('character', t.style + ' – ציון')
    if (!text) {
      text = make(X, 'style', { type: 'paragraph', customStyle: '1', styleId: 'RoshemNote' + n }, make(X, 'name', { val: t.style }), make(X, 'basedOn', { val: this.footText() }), make(X, 'qFormat'), make(X, 'rPr', {}, ...color()))
      X.documentElement.append(text)
    } else if (t.color && !kid(kid(text, 'rPr'), 'color')) {
      let pr = kid(text, 'rPr')
      if (!pr) text.append((pr = make(X, 'rPr')))
      // הסדר של המאפיינים קבוע בפורמט: הצבע בא אחרי הגופן וההדגשה
      const after = [...pr.children].filter(c => ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike'].includes(c.localName)).at(-1)
      after ? after.after(...color()) : pr.prepend(...color())
    }
    if (!ref) {
      ref = make(X, 'style', { type: 'character', customStyle: '1', styleId: 'RoshemRef' + n }, make(X, 'name', { val: t.style + ' – ציון' }), make(X, 'basedOn', { val: this.footRef() }), make(X, 'rPr', {}, ...color()))
      X.documentElement.append(ref)
    }
    out.text = attr(text, 'styleId')
    out.ref = attr(ref, 'styleId')
    return out
  }
  inner(own, color) {
    const name = INNER + own,
      known = this.nested.get(name)
    if (known) return known
    const id = 'RoshemInner' + (this.nested.size + 1),
      X = this.styles
    X.documentElement.append(make(X, 'style', { type: 'character', customStyle: '1', styleId: id }, make(X, 'name', { val: name }), make(X, 'rPr', {}, make(X, 'color', { val: color || '5A5A5A' }))))
    this.nested.set(name, id)
    return id
  }

  /** "כתביא – הערות א׳" ← "רושם – הערות א׳"; וסגנונות של הערות שוליים, של הערות סיום ושל מערכות שאין בהן כלום מוחלפים ויורדים */
  rename() {
    this.byStyle = new Map() // מזהה של סגנון ← שם המערכת
    for (const s of [...this.stylesOf('paragraph'), ...this.stylesOf('character')]) {
      const m = OLD_NAME.exec(this.name(s))
      if (!m || (s.getAttributeNS(W, 'type') === 'paragraph' && m[2])) continue
      const t = this.target(m[1])
      this.byStyle.set(attr(s, 'styleId'), m[1])
      if (t.kind === 'own') kid(s, 'name').setAttributeNS(W, 'w:val', t.style + (m[2] ? ' – ציון' : ''))
    }
  }
  tidy() {
    const parts = [this.doc, this.foot, this.end].filter(Boolean),
      used = new Set(parts.flatMap(x => [...all(x, 'pStyle'), ...all(x, 'rStyle')].map(n => attr(n, 'val')))),
      order = (this.meta?.systems || []).filter(s => this.target(s.name).kind === 'own'),
      last = order.findLastIndex(s => s.role !== 'side' && this.systems.has(s.name)),
      drop = new Set(order.filter((s, i) => i > last && !this.systems.has(s.name)).map(s => s.name))
    // מערכת ריקה באמצע נשארת: התבנית נותנת לכל מערכת מקום לפי הסדר
    for (const s of [...all(this.styles, 'style')]) {
      const name = this.byStyle.get(attr(s, 'styleId'))
      if (name === undefined || used.has(attr(s, 'styleId'))) continue
      if (this.target(name).kind !== 'own' || drop.has(name)) s.remove()
    }
    // הסדר של הסגנונות הוא הסדר של המערכות
    const texts = new Map(this.stylesOf('paragraph').map(s => [this.name(s), s]))
    for (const s of order) if (texts.has(this.target(s.name).style)) this.styles.documentElement.append(texts.get(this.target(s.name).style))
  }

  mark(sys, id) {
    return make(this.doc, 'r', {}, make(this.doc, 'rPr', {}, make(this.doc, 'rStyle', { val: sys.ref }), make(this.doc, 'rtl')), make(this.doc, 'footnoteReference', { id }))
  }
  /** הערה חדשה בסוף footnotes.xml, מהפסקאות שלה */
  add(sys, paragraphs, from) {
    const X = this.foot,
      id = this.next++,
      note = make(X, 'footnote', { id })
    paragraphs.forEach((p, i) => {
      const copy = X.importNode(p, true),
        pr = kid(copy, 'pPr') || make(X, 'pPr')
      kid(pr, 'pStyle')?.remove()
      kid(pr, 'spacing')?.remove()
      pr.prepend(make(X, 'pStyle', { val: sys.text }))
      copy.prepend(pr)
      if (!i) pr.after(make(X, 'r', {}, make(X, 'rPr', {}, make(X, 'rStyle', { val: sys.ref }), make(X, 'rtl')), make(X, 'footnoteRef')), this.space(X))
      note.append(copy)
    })
    X.documentElement.append(note)
    this.links(note, from)
    this.restored++
    return id
  }
  space(X) {
    const t = make(X, 't')
    t.textContent = ' '
    t.setAttribute('xml:space', 'preserve')
    return make(X, 'r', {}, t)
  }
  /** קישורים ותמונות רשומים לכל חלק של הקובץ לחוד */
  links(note, from) {
    const list = part => {
      const name = `word/_rels/${part}.xml.rels`
      this.rels ||= {}
      return (this.rels[name] ||= this.files[name] ? parse(strFromU8(this.files[name])) : parse(`<Relationships xmlns="${RELS}"/>`))
    }
    for (const n of note.getElementsByTagName('*'))
      for (const a of [...n.attributes]) {
        if (a.namespaceURI !== R) continue
        const old = [...list(from).documentElement.children].find(x => x.getAttribute('Id') === a.value)
        if (!old) continue
        const to = list('footnotes').documentElement,
          copy = to.ownerDocument.importNode(old, true)
        copy.setAttribute('Id', 'rIdNote' + (to.children.length + 1))
        to.append(copy)
        a.value = copy.getAttribute('Id')
      }
  }

  /** הביאורים שנכתבו כרשימה בסוף: מזהה ← שם המערכת והפסקאות */
  list() {
    const body = kid(this.doc.documentElement, 'body'),
      out = new Map(),
      idOf = p => attr(all(p, 'bookmarkStart').find(b => attr(b, 'name').startsWith('n_')), 'name').slice(2),
      names = new Set((this.meta?.systems || []).map(s => s.name)),
      title = p => p?.localName === 'p' && !idOf(p) && (names.has(p.textContent.trim()) || (!names.size && attr(kid(kid(p, 'pPr'), 'jc'), 'val') === 'center')) && p.textContent.trim()
    let name = '',
      open = null,
      head = null,
      between = []
    for (const p of [...body.children]) {
      const id = p.localName === 'p' ? idOf(p) : ''
      if (id) {
        if (head) {
          name = head.textContent.trim()
          open = null
        }
        // פסקה שנוספה ב־Word אחרי ביאור ולפני הביאור הבא שייכת אליו
        if (open) open.paragraphs.push(...between)
        between = []
        open = { name, paragraphs: [p], head }
        head = null
        out.set(id, open)
      } else if (title(p)) head = p
      else {
        head = null
        if (open && p.localName === 'p') between.push(p)
        else open = null
      }
    }
    return out
  }
  /** התוכן בלי האות שבראש הביאור, שמחזירה אל הציון */
  strip(p) {
    const back = all(p, 'hyperlink').find(h => attr(h, 'anchor').startsWith('r_'))
    if (back) {
      const after = back.nextElementSibling,
        gap = after?.localName === 'bookmarkEnd' ? after.nextElementSibling : after
      if (gap?.localName === 'r' && gap.textContent === ' ') gap.remove()
      back.remove()
    }
    for (const b of all(p, 'bookmarkStart').filter(b => attr(b, 'name').startsWith('n_'))) this.unmark(p, b)
  }
  unmark(node, start) {
    all(node, 'bookmarkEnd')
      .find(e => attr(e, 'id') === attr(start, 'id'))
      ?.remove()
    start.remove()
  }

  fromList() {
    const list = this.list()
    if (!list.size) return
    const done = new Set(),
      ready = new Set()
    const pointers = node => all(node, 'hyperlink').filter(h => list.has(attr(h, 'anchor').slice(2)) && attr(h, 'anchor').startsWith('n_'))
    // ביאור שהציון שלו בתוך ביאור אחר נכתב בתוכו, בסגנון תו משלו
    const nest = (node, deep = 0) => {
      for (const h of pointers(node)) {
        const id = attr(h, 'anchor').slice(2),
          item = list.get(id)
        if (done.has(id) || deep > 8) continue
        done.add(id)
        const X = h.ownerDocument,
          t = this.target(item.name),
          style = this.inner(t.own || FOOT, t.color),
          runs = item.paragraphs.flatMap(p => {
            const copy = X.importNode(p, true)
            this.strip(copy)
            nest(copy, deep + 1)
            return [...copy.children].filter(c => c.localName !== 'pPr')
          })
        for (const r of runs.flatMap(r => (r.localName === 'r' ? [r] : all(r, 'r')))) {
          let pr = kid(r, 'rPr')
          if (!pr) r.prepend((pr = make(X, 'rPr')))
          if (kid(pr, 'rStyle')) continue
          pr.prepend(make(X, 'rStyle', { val: style }))
        }
        const start = h.previousElementSibling
        h.replaceWith(...runs)
        if (start?.localName === 'bookmarkStart' && attr(start, 'name') === 'r_' + id) this.unmark(X, start)
      }
    }
    const listed = new Set([...list.values()].flatMap(x => x.paragraphs))
    const inList = h => {
      for (let n = h; n; n = n.parentElement) if (listed.has(n)) return true
      return false
    }
    for (const h of pointers(this.doc)) {
      const id = attr(h, 'anchor').slice(2),
        item = list.get(id)
      if (inList(h) || done.has(id)) continue
      done.add(id)
      ready.add(item)
      this.strip(item.paragraphs[0])
      for (const p of item.paragraphs) nest(p)
      const at = this.add(this.system(item.name || FOOT), item.paragraphs, 'document'),
        start = h.previousElementSibling
      h.replaceWith(this.mark(this.system(item.name || FOOT), at))
      if (start?.localName === 'bookmarkStart' && attr(start, 'name') === 'r_' + id) this.unmark(this.doc, start)
    }
    // ביאור שהציון שלו נמחק ב־Word נשאר ברשימה, כדי שלא יאבד
    nest(this.foot)
    const left = new Set()
    for (const [id, item] of list) if (!done.has(id)) left.add(item.name)
    for (const [id, item] of list) {
      if (done.has(id)) item.paragraphs.forEach(p => p.remove())
      if (item.head && !left.has(item.name)) item.head.remove()
    }
  }

  /** הערות סיום של מערכות שאינן "הערות סוף" */
  fromEndnotes() {
    if (!this.end) return
    for (const note of all(this.end, 'endnote')) {
      const p = kid(note, 'p'),
        name = this.byStyle.get(styleOf(p))
      if (name === undefined || this.target(name).kind === 'end') continue
      const ref = all(this.doc, 'endnoteReference').find(r => attr(r, 'id') === attr(note, 'id'))
      if (!ref) continue
      const sign = all(note, 'endnoteRef')[0]?.parentElement,
        gap = sign?.nextElementSibling
      if (gap?.localName === 'r' && gap.textContent === ' ') gap.remove()
      sign?.remove()
      const sys = this.system(name)
      ref.parentElement.replaceWith(this.mark(sys, this.add(sys, [...note.children].filter(n => n.localName === 'p'), 'endnotes')))
      note.remove()
    }
  }

  /** הערות שכבר במקומן: הסגנון של המערכת, ובהערות שוליים והערות סיום – הסגנון של Word */
  fromNotes() {
    const change = (X, kind) => {
      for (const note of all(X, kind)) {
        const p = kid(note, 'p'),
          name = this.byStyle.get(styleOf(p))
        if (name === undefined) continue
        const sys = this.system(name)
        const text = sys.kind === 'end' ? this.builtin('paragraph', 'endnote text', 'EndnoteText') : sys.text
        for (const q of all(note, 'pStyle')) if (this.byStyle.get(attr(q, 'val')) === name) q.setAttributeNS(W, 'w:val', text)
      }
    }
    change(this.foot, 'footnote')
    if (this.end) change(this.end, 'endnote')
    for (const X of [this.doc, this.foot, this.end].filter(Boolean))
      for (const r of all(X, 'rStyle')) {
        const name = this.byStyle.get(attr(r, 'val'))
        if (name === undefined) continue
        const kind = this.target(name).kind
        if (kind === 'foot') r.setAttributeNS(W, 'w:val', this.footRef())
        if (kind === 'end') r.setAttributeNS(W, 'w:val', this.builtin('character', 'endnote reference', 'EndnoteReference'))
      }
  }

  /** התבנית שהחיבור מעומד בה ברושם, כהגדרות של החלונית */
  settings() {
    const M = this.meta
    if (!M?.layout || Object.keys(this.files).some(n => /^customXml\/item\d+\.xml$/.test(n) && strFromU8(this.files[n]).includes('urn:roshem:layout'))) return ''
    try {
      const rec = checkRecord(layoutToRecord(M, 'חיבור')),
        count = {}
      rec.style = {
        v: 1,
        headings: Object.fromEntries(Object.entries(M.styles?.heading || {}).map(([level, h]) => [level, { deco: h.deco }])),
        marks: M.systems.map(s => ({ role: s.role, n: (count[s.role] = (count[s.role] ?? -1) + 1), mark: s.markFmt, ...(s.labelFmt !== s.markFmt && { label: s.labelFmt }), reset: s.reset }))
      }
      return JSON.stringify(fromRecord(rec))
    } catch (e) {
      console.warn(e)
      return ''
    }
  }

  pack() {
    const write = (name, x) => (this.files[name] = strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + new XMLSerializer().serializeToString(x.documentElement)))
    write('word/document.xml', this.doc)
    write('word/styles.xml', this.styles)
    if (this.end) write('word/endnotes.xml', this.end)
    if (this.hadFoot || this.restored) write('word/footnotes.xml', this.foot)
    for (const name in this.rels || {}) write(name, this.rels[name])
    if (this.restored && !this.hadFoot) {
      const types = parse(strFromU8(this.files['[Content_Types].xml'])),
        t = types.createElementNS(TYPES, 'Override'),
        main = 'word/_rels/document.xml.rels',
        rels = this.rels?.[main] || parse(strFromU8(this.files[main])),
        r = rels.createElementNS(RELS, 'Relationship')
      t.setAttribute('PartName', '/word/footnotes.xml')
      t.setAttribute('ContentType', 'application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml')
      types.documentElement.append(t)
      r.setAttribute('Id', 'rIdRoshemNotes')
      r.setAttribute('Type', R + '/footnotes')
      r.setAttribute('Target', 'footnotes.xml')
      rels.documentElement.append(r)
      write('[Content_Types].xml', types)
      write(main, rels)
    }
    return zipSync(this.files)
  }

  run() {
    this.rename()
    // המערכות של החיבור לפי הסדר שלהן ברושם
    this.fromList()
    this.fromEndnotes()
    this.fromNotes()
    this.tidy()
    return { docx: this.pack(), settings: this.settings(), systems: [...this.systems.values()].filter(s => s.kind !== 'end').length, restored: this.restored }
  }
}

/** @param {'ktav'|'docx'} kind @param {ArrayBuffer} data */
export async function convert(kind, data) {
  const bytes = kind === 'ktav' ? await toWord(new TextDecoder().decode(data)) : new Uint8Array(data)
  return new Restore(await unzip(bytes)).run()
}

// החלון של התוכנה פותח את הדף הזה בצד, מוסר קובץ ומקבל מסמך
const HOST = `http://127.0.0.1:${location.port}`
addEventListener('message', async e => {
  if (e.origin !== HOST || e.data?.type !== 'import') return
  let out
  try {
    out = { type: 'imported', ...(await convert(e.data.kind, e.data.data)) }
  } catch (x) {
    console.error(x)
    out = { type: 'imported', error: x.message }
  }
  parent.postMessage(out, HOST)
})
if (parent !== window) parent.postMessage({ type: 'import-ready' }, HOST)
