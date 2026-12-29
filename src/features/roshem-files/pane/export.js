// SPDX-License-Identifier: AGPL-3.0-only
// המסמך כחיבור של רושם: לקובץ ‎.ktav, ולייצוא של רושם לדף אינטרנט ול־Markdown. הטקסט נקרא מקובץ ה־Word בקוד של רושם, והמערכות והתבנית – ממה שמוצג כאן
import { exportHTML, exportText } from 'roshem/io/export/text.js'
import { readDocx } from 'roshem/io/docx.js'
import { newDocMeta, defaultSystems, ensureSystemsAssigned, FORMAT_VERSION } from 'roshem/doc/model.js'
import { layoutFromRecord, checkRecord } from 'roshem/doc/mylayout.js'
import { Node } from 'prosemirror-model'
import { schema } from 'roshem/doc/schema.js'
import { newId } from 'roshem/util.js'
import { labelOf, roleOf, SIDE, toRecord } from '../../templates/pane/record.js'

const INNER = 'רושם בתוך הערה – '
const FOOT = 'הערות שוליים'
const plain = name => name.replace(/^רושם – /, '')

/** המערכות של רושם: מה שהמסמך זכר מרושם נשאר כמו שהיה, והשאר לפי התפקיד שלהן בעימוד */
function systemsOf(read, shown, settings) {
  const blank = role => defaultSystems().find(s => s.role === role)
  const out = shown.flatMap((s, i) => {
    const known = read.find(x => x.name === (s.main ? FOOT : plain(s.name)))
    if (!known) return []
    const old = known.id && read.kept?.find(x => x.name === known.name),
      { role } = roleOf(s, i),
      { mark, reset } = settings.of(s, i)
    return [{ ...blank(role), ...(old && !s.main ? old : {}), id: known.id, name: known.name, ...(s.color && { color: s.color }), ...(!s.main && s.name !== SIDE && { markFmt: mark, labelFmt: labelOf(settings, s, i), reset }) }]
  })
  for (const role of ['foot', 'end']) if (!out.some(s => s.role === role)) out.push(blank(role))
  return out
}

/** קטע שבסגנון "בתוך הערה" הוא הערה בתוך ההערה */
function nest(node, styles, idOf, inNote = false) {
  const note = node.type === 'note'
  if (!node.content) return
  if (inNote || note) {
    const out = []
    for (const k of node.content) {
      const mark = k.marks?.find(m => m.type === 'wchar' && styles[m.attrs.id]?.startsWith(INNER))
      if (!mark) {
        out.push(k)
        continue
      }
      const name = styles[mark.attrs.id].slice(INNER.length),
        bare = { ...k, marks: k.marks.filter(m => m !== mark) },
        last = out.at(-1)
      if (!bare.marks.length) delete bare.marks
      if (last?.own === name) last.content.push(bare)
      else out.push({ type: 'note', attrs: { id: newId('n'), sys: idOf(name) }, content: [bare], own: name })
    }
    node.content = out.map(({ own, ...k }) => k)
  }
  for (const k of node.content) nest(k, styles, idOf, inNote || note)
}

/** @param {'ktav'|'html'|'md'} kind @param {ArrayBuffer} docx @param {{ title: string, look: any, settings: any, systems: any[] }} now look – מה שנמסר למנוע; systems – לפי הסדר בעימוד
 * @returns {Promise<{ text: string, notes: number, warnings: string[] }>} */
export async function toFile(kind, docx, { title, look, settings, systems }) {
  const r = await readDocx(docx),
    meta = newDocMeta(title),
    styles = Object.fromEntries(Object.entries(r.textStyles || {}).map(([id, s]) => [id, s.name || '']))
  const read = r.systems
  read.kept = r.ktMeta?.systems
  meta.systems = systemsOf(read, systems, settings)
  const idOf = name => meta.systems.find(s => s.name === name)?.id || meta.systems.find(s => s.role === 'foot').id
  const json = r.doc.toJSON()
  nest(json, styles, idOf)
  // מערכת שלא מוצגת כאן, אבל יש בה הערות
  let notes = 0
  const check = n => {
    if (n.type === 'note') {
      notes++
      if (!meta.systems.some(s => s.id === n.attrs.sys)) meta.systems.push({ ...defaultSystems()[0], ...read.find(s => s.id === n.attrs.sys) })
    }
    n.content?.forEach(check)
  }
  check(json)

  const template = settings.values.template,
    rec = checkRecord(toRecord(look, settings, systems, { id: newId('t'), name: title, base: template === 'classic' ? 'regular' : template }))
  meta.layout = layoutFromRecord(rec, meta.systems)
  delete meta.layout.mine // העימוד של החיבור הזה, ולא תבנית מהספרייה
  if (r.page && settings.values.paper === 'doc') Object.assign(meta.layout.page, r.page)
  ensureSystemsAssigned(meta)
  meta.styles.heading = look.styles.heading
  for (const k of ['font', 'size', 'lh', 'spaceAfter', 'lastCenter', 'num']) meta.styles.para.body[k] = look.styles.para.body[k]
  meta.styles.wchars = Object.fromEntries(Object.entries({ ...meta.styles.wchars, ...r.textStyles }).filter(([, s]) => !s.name?.startsWith(INNER)))
  for (const k of ['sideHead', 'noteRule', 'toraniRule']) if (look.settings[k]) meta.settings[k] = look.settings[k]
  if (r.bookmarks) meta.settings.bookmarks = r.bookmarks
  if (r.comments) meta.settings.comments = r.comments
  const doc = Node.fromJSON(schema, json)
  doc.check()
  const write = {
    ktav: () => JSON.stringify({ format: 'ktav-yad', version: FORMAT_VERSION, generator: 'רושם אופיס', docId: newId('d'), saved: new Date().toISOString(), meta, doc: json, orphans: [] }),
    html: () => exportHTML(doc, meta),
    md: () => exportText(doc, meta, true)
  }
  return {
    text: write[kind](),
    notes,
    warnings: r.warnings
  }
}
