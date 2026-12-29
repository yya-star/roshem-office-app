// נושא "ההערות" ביוצר התבניות: לכל סוג הערות – איפה הוא עומד ואיך הוא נראה, ובמצב המלא כל שדות המדור
import { el } from '../../../util.js'
import { RULE_STYLES } from '../../../doc/notelook.js'
import { linkGrid, sel } from '../controls.js'
import { sectionAccordion } from '../settings/sectiongroups.js'
import { noteSections } from '../settings/noteSections.js'
import { sectionOff, underPair } from '../settings/layoutitems.js'
import { PICTURES, LEAD_CHOICES, leadOfSection, setSectionLead } from '../../styles/bodynotes.js'
import { PLACES, SIDE, SIZES, choice, question, sizeOf } from './parts.js'

const shown = L => L.sections.filter(s => s.systems?.length)

// בתחתית העמוד מספר הטורים אחד לכל המדורים, ולכן בוחרים אותו פעם אחת. במשנה ברורה הזוג עומד תמיד בשני טורים
function bottomColumns(ctx) {
  const L = ctx.meta.layout,
    list = shown(L).filter(s => s.position === 'bottom')
  if (!list.length || L.body.engine === 'classic' || L.template === 'mb' || L.template === 'parallel') return null
  return question(
    'טורים להערות שבתחתית העמוד',
    choice(
      [
        [1, 'טור אחד'],
        [2, 'שני טורים'],
        [3, 'שלושה טורים']
      ],
      Math.min(...list.map(s => s.columns || 1)),
      v => {
        for (const s of L.sections)
          if (s.position === 'bottom') {
            s.columns = v
            s.colsManual = true
          }
        ctx.changed()
        ctx.redraw()
      }
    )
  )
}

function setTitle(s, L, on) {
  s.showTitle = on
  // מתחת לזוג של משנה ברורה השם מוצג רק עם מפריד
  if (on && underPair(s, L) && !s.sep) s.sep = 'name'
}

function card(s, ctx) {
  const L = ctx.meta.layout
  const set = fn => v => {
    fn(v)
    ctx.changed()
    ctx.redraw()
  }
  const toggle = (field, label) =>
    el(
      'button',
      {
        type: 'button',
        class: 'bn-toggle' + (s[field] ? ' on' : ''),
        'aria-pressed': String(!!s[field]),
        onclick: set(() => {
          if (s[field]) delete s[field]
          else s[field] = true
        })
      },
      el('span', { class: 'bn-pic', html: PICTURES[field] }),
      el('span', {}, label)
    )
  const line = (label, ...rest) => el('div', { class: 'lw-row' }, el('span', { class: 'lw-lbl' }, label), ...rest)
  const lead = sel(
    LEAD_CHOICES,
    leadOfSection(s),
    set(v => setSectionLead(s, v))
  )
  lead.setAttribute('aria-label', 'דיבור המתחיל')
  const dot = el('i', { class: 'lw-dot' })
  dot.style.background = ctx.colorOf(s) || 'var(--muted)'
  const out = [
    el('div', { class: 'lw-sec-name' }, dot, ctx.nameOf(s)),
    line(
      'איפה?',
      choice(
        PLACES,
        s.position,
        set(v => (s.position = v)),
        'places'
      )
    )
  ]
  if (s.position !== 'hidden') {
    const noTitle = sectionOff('showTitle', s, L)
    out.push(
      line(
        'האותיות',
        choice(
          SIZES.map(([k, n]) => [k, n]),
          sizeOf(s),
          set(k => (s.fontSize = SIZES.find(x => x[0] === k)[2]))
        )
      ),
      line(
        'הסידור',
        choice(
          [
            [true, 'ברצף, זו אחר זו'],
            [false, 'כל הערה בשורה חדשה']
          ],
          s.runIn !== false,
          set(v => (s.runIn = v))
        )
      ),
      noTitle
        ? null
        : line(
            'שם מעל',
            choice(
              [
                [true, 'כן'],
                [false, 'לא']
              ],
              !!s.showTitle,
              set(v => setTitle(s, L, v))
            ),
            s.showTitle
              ? el('input', {
                  type: 'text',
                  value: s.title || '',
                  maxlength: 40,
                  'aria-label': 'השם שמעל ההערות',
                  onchange: e => {
                    s.title = e.target.value.trim() || s.title
                    ctx.changed()
                    ctx.redraw()
                  }
                })
              : null
          ),
      el(
        'div',
        { class: 'lw-row lw-three' },
        toggle('indent2', 'הזחת שורה שנייה'),
        el('label', { class: 'bn-cell' }, el('span', { class: 'bn-pic', html: PICTURES.lead }), lead),
        toggle('lastCenter', 'שורה אחרונה במרכז')
      )
    )
  }
  return el('div', { class: 'lw-sec' }, ...out)
}

export function sideWidth(ctx) {
  const L = ctx.meta.layout
  if (!shown(L).some(s => SIDE.has(s.position))) return null
  const now = Math.round((L.body.sideWidth || 0.26) * 100),
    out = el('output', {}, now + '%')
  const range = el('input', { type: 'range', min: 15, max: 42, value: now, 'aria-label': 'רוחב הפירושים שבצד' })
  range.addEventListener('input', () => {
    L.body.sideWidth = +range.value / 100
    out.textContent = range.value + '%'
    ctx.paint()
  })
  range.addEventListener('change', () => ctx.changed())
  return question('רוחב הפירושים שבצד', el('div', { class: 'lw-row' }, range, out))
}

export function simpleNotes(ctx) {
  const sections = shown(ctx.meta.layout)
  if (!ctx.organized || sections.length < 2)
    return [sideWidth(ctx), bottomColumns(ctx), ...sections.map(s => card(s, ctx))]
  const accordion = sectionAccordion(ctx.meta, sections)
  return [
    sideWidth(ctx),
    bottomColumns(ctx),
    el(
      'div',
      { class: 'sec-list sec-accordion' },
      ...sections.map(s => accordion.card(s, [card(s, ctx)], true).details)
    )
  ]
}

// העיצוב שמועתק ממדור למדור: איך ההערות נראות, בלי המקום, השם והמערכות
const LOOK = 'font fontSize lh align runIn lead leadN indent2 lastCenter labelBold contMark'.split(' ')
function copyLook(ctx) {
  const L = ctx.meta.layout,
    list = shown(L).filter(s => s.position !== 'hidden')
  if (list.length < 2) return null
  const from = sel(
    list.map(s => [s.id, ctx.nameOf(s)]),
    list[0].id,
    () => {}
  )
  from.setAttribute('aria-label', 'המדור שממנו מעתיקים')
  const go = el(
    'button',
    {
      type: 'button',
      class: 'btn sm',
      onclick: () => {
        const src = list.find(s => s.id === from.value)
        for (const s of list)
          if (s !== src && s.position !== 'margin')
            for (const k of LOOK)
              if (src[k] === undefined) delete s[k]
              else s[k] = src[k]
        ctx.changed()
        ctx.redraw()
      }
    },
    'העתקה לשאר המדורים'
  )
  return el('div', { class: 'lw-row' }, 'להעתיק את העיצוב של ', from, go)
}

export function fullNotes(ctx) {
  const L = ctx.meta.layout,
    host = el('div')
  noteSections(host, ctx.redraw, {
    ...ctx,
    draft: true,
    off: (field, s) => sectionOff(field, s, L)
  })
  // מפריד משלו למדור: רק מתחת לזוג של משנה ברורה
  const own = L.sections.filter(s => s.systems?.length && underPair(s, L))
  const seps = own.length
    ? el(
        'div',
        {},
        el('h4', {}, 'מה מעל כל מדור שמתחת לזוג'),
        linkGrid(
          el(
            'div',
            { class: 'sec-grid' },
            ...own.flatMap(s => [
              el('label', {}, ctx.nameOf(s)),
              sel([['', 'כלום'], ['name', 'השם בלבד'], ...RULE_STYLES], s.sep || '', v => {
                if (v) s.sep = v
                else delete s.sep
                ctx.changed()
              })
            ])
          )
        )
      )
    : null
  return [bottomColumns(ctx), copyLook(ctx), host, seps]
}
