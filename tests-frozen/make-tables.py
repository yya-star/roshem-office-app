# SPDX-License-Identifier: AGPL-3.0-only
"""python make-tables.py <out.docx>: טבלאות עם כל צירופי הקווים, טבלה ארוכה עם שורת כותרת, ותאים ממוזגים (tables.js)."""
import sys

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm

d = Document()


def element(name, **values):
    e = OxmlElement('w:' + name)
    for k, v in values.items():
        e.set(qn('w:' + k), str(v))
    return e


def rtl(p, text=''):
    p._p.get_or_add_pPr().append(element('bidi'))
    if text:
        p.add_run(text)._r.get_or_add_rPr().append(element('rtl'))
    return p


def table(rows, cols, lines):
    rtl(d.add_paragraph(), 'טבלה')
    t = d.add_table(rows=rows, cols=cols)
    t._tbl.tblPr.append(element('bidiVisual'))
    borders = element('tblBorders')
    for side in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        borders.append(element(side, val='single' if side in lines else 'nil', sz=8, color='000000'))
    t._tbl.tblPr.append(borders)
    return t


def fill(t, text):
    for r, row in enumerate(t.rows):
        for c, cell in enumerate(row.cells):
            rtl(cell.paragraphs[0], text(r, c))


OUT, ENDS = ('top', 'bottom'), ('left', 'right')
# all, outer, inner, horiz, none
for lines in (OUT + ENDS + ('insideH', 'insideV'), OUT + ENDS, ('insideH', 'insideV'), OUT + ('insideH',), ()):
    fill(table(2, 2, lines), lambda r, c: f'תא {r + 1} {c + 1}')

# צירוף שאין לו שם, ושורת כותרת שחוזרת בכל עמוד
t = table(60, 2, ENDS + ('insideH',))
fill(t, lambda r, c: 'כותרת' if not r else f'{r} {c}')
t.rows[0]._tr.get_or_add_trPr().append(element('tblHeader'))
for cell in t.rows[0].cells:
    cell._tc.get_or_add_tcPr().append(element('shd', val='clear', color='auto', fill='DDE8F3'))

t = table(4, 3, OUT + ENDS + ('insideH', 'insideV'))
tall = t.cell(0, 0).merge(t.cell(2, 0))
wide = t.cell(3, 1).merge(t.cell(3, 2))
for cell, text in ((tall, 'גבוה'), (wide, 'רחב'), (t.cell(3, 0), 'תא')):
    for extra in cell.paragraphs[1:]:
        extra._p.getparent().remove(extra._p)
    rtl(cell.paragraphs[0], text)
for r in range(3):
    for c in (1, 2):
        rtl(t.cell(r, c).paragraphs[0], f'תא {r + 1} {c + 1}')
for r in range(4):
    t.rows[r].height = Mm(12)
tall._tc.get_or_add_tcPr().append(element('vAlign', val='center'))
t.cell(0, 1)._tc.get_or_add_tcPr().append(element('vAlign', val='bottom'))
rtl(d.add_paragraph(), 'סוף')
d.save(sys.argv[1])
