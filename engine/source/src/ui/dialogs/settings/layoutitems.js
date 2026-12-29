// קטלוג הגדרות העימוד: רשימה אחת לחלון "הגדרות עימוד" (layout.js) וליוצר התבניות (../layoutmaker/).
// topic – הנושא בחלון ההגדרות; make – הנושא ביוצר, כשהוא אחר; only – צורות הדף שההגדרה נוגעת להן (בלי ערך: כולן);
// keys – השדות בעימוד שההגדרה קובעת. בדיקה (tests/chrome/v384t.js) מוודאת שכל שדה של עימוד רשום כאן, כדי שהגדרה
// חדשה לא תישכח ביוצר; own – שורה שהיוצר בונה בעצמו; classic – פועלת גם בשיטת "מדורים קלאסיים".
import { userPrefs } from '../../../ctx/prefs.js'
import { TEMPLATES } from '../../../doc/model.js'

const TORANI = ['mb', 'gemara', 'sa', 'parallel']
export const LAYOUT_ITEMS = {
  method: { topic: 'shape', only: TORANI, keys: ['body.engine'], classic: true },
  mbExpand: { topic: 'shape', only: ['mb'], keys: ['body.expand'] },
  pairRatio: { topic: 'shape', only: ['mb'], keys: ['body.pairRatio'] },
  pairGaps: { topic: 'shape', only: ['mb'], keys: ['body.pairGap', 'body.pairBelow'] },
  crownLines: { topic: 'shape', only: ['gemara'], keys: ['body.crownLines'] },
  notesPlace: { topic: 'shape', only: ['gemara', 'sa', 'parallel', 'regular'], keys: ['body.notesPlace'] },
  columns: { topic: 'text', only: ['regular', 'mb'], keys: ['body.columns'] },
  lastCenter: { topic: 'text', only: ['regular', 'mb', 'sa', 'gemara'], keys: ['body.lastCenter'], classic: true },
  noteGap: { topic: 'shape', make: 'gaps', only: ['mb', 'sa', 'gemara', 'regular'], keys: ['body.noteGap'] },
  mbPrint: { topic: 'shape', only: ['mb'], keys: ['body.print', 'body.titleSize', 'body.pairLines'] },
  mbNew: { topic: 'text', make: 'shape', only: ['mb'], keys: ['look'] },
  alignCols: { topic: 'text', keys: ['body.alignCols'] },
  pageSize: { topic: 'page', keys: ['page.size', 'page.w', 'page.h'], classic: true },
  marginsV: { topic: 'page', keys: ['page.top', 'page.bottom'], classic: true },
  marginsH: { topic: 'page', keys: ['page.inner', 'page.outer'], classic: true },
  mirror: { topic: 'page', keys: ['page.mirror'], classic: true },
  marginPresets: { topic: 'page', keys: [], classic: true },
  gutter: { topic: 'page', keys: ['page.gutter'], classic: true },
  edges: { topic: 'heads', keys: ['page.headerEdge', 'page.footerEdge'], classic: true },
  headGaps: { topic: 'heads', keys: ['page.headerGap', 'page.footerGap'], classic: true },
  pageNum: { topic: 'heads', keys: ['page.pageNum', 'page.pageNumFmt', 'page.firstPage'], classic: true },
  header: { topic: 'heads', keys: ['page.header', 'page.headerText', 'page.headerRule'], classic: true },
  hfFont: { topic: 'heads', keys: ['page.hfFont', 'page.hfSize'], classic: true },
  sideWidth: { topic: 'shape', only: ['gemara', 'sa'], keys: ['body.sideWidth'], classic: true },
  chapterStart: { topic: 'text', keys: ['chapterStart.mode', 'chapterStart.level'] },
  chapterDrop: { topic: 'text', keys: ['chapterStart.drop'], classic: true },
  vAlign: { topic: 'text', only: ['regular', 'mb'], keys: ['body.vAlign', 'body.vLines', 'body.vParas'] },
  widows: { topic: 'text', keys: ['widows', 'orphans'], classic: true },
  notesGap: { topic: 'notes', make: 'gaps', keys: ['notesGap'], classic: true },
  notesShort: { topic: 'notes', make: 'gaps', keys: ['notesShort'] },
  fillPage: { topic: 'notes', make: 'gaps', keys: ['fillPage'] },
  ruleWidth: { topic: 'notes', make: 'gaps', keys: ['ruleWidth'], classic: true },
  noteRule: { topic: 'notes', make: 'gaps', keys: [], classic: true },
  toraniRule: { topic: 'notes', make: 'gaps', keys: ['marks.toraniRule'], classic: true },
  sideHeads: { topic: 'notes', make: 'gaps', keys: ['marks.sideHead'], classic: true },
  headZones: {
    own: true,
    topic: 'heads',
    keys: ['page.hfZones', 'page.hfPrev', 'page.hdrDiffOddEven', 'page.hdrFirst', 'page.hdrOdd', 'page.hdrEven'],
    classic: true
  },
  bodyCols: {
    own: true,
    topic: 'text',
    only: ['regular', 'mb'],
    keys: ['body.colGap', 'body.colRule', 'body.headInCols']
  },
  sideGap: { own: true, topic: 'shape', only: ['gemara', 'sa'], keys: ['body.sideGap'], classic: 'only' }
}

const CLASSIC = 'מדורים קלאסיים ברוחב קבוע'
const names = list => list.map(t => '"' + TEMPLATES[t].name + '"').join(', ')

/** למה הגדרה לא פועלת בעימוד הזה, או '' אם היא פועלת */
export function itemOff(id, L) {
  const it = LAYOUT_ITEMS[id]
  if (it.only && !it.only.includes(L.template)) return 'פועל רק בצורות הדף: ' + names(it.only)
  const classic = L.body.engine === 'classic'
  if (classic && !it.classic) return 'לא פועל בשיטת "' + CLASSIC + '"'
  if (!classic && it.classic === 'only') return 'פועל רק בשיטת "' + CLASSIC + '"'
  const { layoutEngine, linesSides } = userPrefs.prefs || {}
  if (
    id === 'notesPlace' &&
    (L.template === 'sa' || L.template === 'gemara') &&
    layoutEngine === 'lines' &&
    linesSides === 'on'
  )
    return 'לא פועל במנוע העימוד החדש'
  if (id === 'vAlign' && layoutEngine !== 'lines') return 'פועל רק במנוע העימוד החדש'
  if ((id === 'bodyCols' || (id === 'notesPlace' && L.template === 'regular')) && (L.body.columns || 1) < 2)
    return 'פועל כשהטקסט בשני טורים או בשלושה'
  return ''
}

/** שדות המדור (noteSections.js, bodynotes.js, mblook.js) */
export const SECTION_FIELDS = [
  'position columns widthFrac sideBySide runIn font fontSize lh align title showTitle sep lead leadN',
  'indent2 lastCenter labelBold contMark colRule'
]
  .join(' ')
  .split(' ')

const SIDE = new Set(['inner', 'outer', 'right', 'left'])
const inPair = (sec, L) => L.template === 'mb' && sec.position === 'bottom' && (sec.id === 'x1' || sec.id === 'x2')
/** מדור שמתחת לזוג הביאורים של משנה ברורה: רק שם אפשר מפריד משלו */
export const underPair = (sec, L) => L.template === 'mb' && sec.position === 'bottom' && !inPair(sec, L)

/** למה שדה של מדור לא פועל בעימוד הזה, או '' אם הוא פועל */
export function sectionOff(field, sec, L) {
  if (L.body.engine === 'classic')
    return ['indent2', 'lastCenter', 'sep'].includes(field) ? 'לא פועל בשיטת "' + CLASSIC + '"' : ''
  if (['widthFrac', 'sideBySide', 'labelBold', 'contMark', 'order', 'colRule'].includes(field))
    return 'פועל רק בשיטת "' + CLASSIC + '"'
  if (field === 'columns')
    return L.template === 'mb'
      ? 'במשנה ברורה שני סוגי ההערות הראשונים תמיד זה לצד זה, והשאר בטור אחד'
      : L.template === 'parallel'
        ? 'בצורת הדף הזאת ההערות בטור אחד'
        : 'מספר הטורים אחד לכל ההערות שבתחתית, ונקבע בראש הנושא'
  if (field === 'sep') return underPair(sec, L) ? '' : 'פועל רק במדורים שמתחת לזוג של משנה ברורה'
  if (field === 'showTitle') {
    if (inPair(sec, L) || underPair(sec, L) || sec.position === 'end') return ''
    if (L.template === 'sa' && SIDE.has(sec.position)) return ''
    return 'בצורת הדף הזאת השם לא מוצג במקום הזה'
  }
  return ''
}
