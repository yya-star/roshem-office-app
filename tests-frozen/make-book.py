"""python make-book.py <out.docx>: שני מקטעים (טור אחד ושני טורים), תוכן עניינים של Word, כותרות וטקסט."""
import sys
from docx import Document
from docx.enum.section import WD_SECTION
from docx.oxml import OxmlElement
from docx.oxml.ns import qn


def rtl(p):
    p._p.get_or_add_pPr().append(OxmlElement('w:bidi'))
    for r in p.runs:
        r._r.get_or_add_rPr().append(OxmlElement('w:rtl'))
    return p


d = Document()
for n, name in ((1, 'toc 1'), (2, 'toc 2')):
    d.styles.add_style(name, 1)
for name, text in (('toc 1', 'פרק א\t1'), ('toc 2', 'סימן א\t1'), ('toc 1', 'פרק ב\t3')):
    rtl(d.add_paragraph(text, style=name))
words = 'והנה טקסט לבדיקה של העימוד לפי הדף של המסמך '
rtl(d.add_heading('פרק א', 1))
rtl(d.add_heading('סימן א', 2))
for i in range(24):
    rtl(d.add_paragraph(f'פסקה {i + 1} שבת ' + words * 4))
s = d.add_section(WD_SECTION.CONTINUOUS)
c = s._sectPr.find(qn('w:cols'))
if c is None:
    c = OxmlElement('w:cols')
    s._sectPr.append(c)
c.set(qn('w:num'), '2')
c.set(qn('w:space'), '600')
rtl(d.add_heading('פרק ב', 1))
for i in range(24, 50):
    rtl(d.add_paragraph(f'פסקה {i + 1} ' + words * 4))
d.save(sys.argv[1])
