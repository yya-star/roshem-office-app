"""python make-page.py <out.docx> [plain]: a document whose page, headers and footers are its own."""
import sys
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt

d = Document()
s = d.sections[0]
s.page_width, s.page_height = Mm(170), Mm(240)
s.top_margin, s.bottom_margin, s.left_margin, s.right_margin = Mm(30), Mm(28), Mm(18), Mm(26)
s.header_distance, s.footer_distance = Mm(14), Mm(12)


def rtl(p):
    p._p.get_or_add_pPr().append(OxmlElement('w:bidi'))
    return p


def run(p, text):
    r = p.add_run(text)
    pr = r._r.get_or_add_rPr()
    f = OxmlElement('w:rFonts')
    for k in ('ascii', 'hAnsi', 'cs'):
        f.set(qn('w:' + k), 'David')
    size = OxmlElement('w:szCs')
    size.set(qn('w:val'), '22')
    pr.append(f)
    pr.append(size)
    pr.append(OxmlElement('w:rtl'))
    return r


def field(p, code):
    for kind, text in (('begin', ''), (None, code), ('separate', ''), ('text', '9'), ('end', '')):
        r = p.add_run()
        if kind == 'text':
            r.text = text
        elif kind is None:
            i = OxmlElement('w:instrText')
            i.set(qn('xml:space'), 'preserve')
            i.text = code
            r._r.append(i)
        else:
            c = OxmlElement('w:fldChar')
            c.set(qn('w:fldCharType'), kind)
            r._r.append(c)


if 'plain' not in sys.argv:
    s.different_first_page_header_footer = True
    d.settings.odd_and_even_pages_header_footer = True
    p = rtl(s.header.paragraphs[0])
    p.paragraph_format.tab_stops.add_tab_stop(Mm(63), WD_TAB_ALIGNMENT.CENTER)
    p.paragraph_format.tab_stops.add_tab_stop(Mm(126), WD_TAB_ALIGNMENT.RIGHT)
    run(p, 'ספר הבדיקה\t')
    run(p, 'חלק ראשון\t')
    run(p, 'צד')
    p = rtl(s.even_page_header.paragraphs[0])
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run(p, 'כותרת זוגית')
    for foot in (s.footer, s.even_page_footer):
        p = rtl(foot.paragraphs[0])
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run(p, 'עמוד ')
        field(p, ' PAGE ')
        run(p, ' מתוך ')
        field(p, ' NUMPAGES ')
    p = rtl(s.first_page_header.paragraphs[0])
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run(p, 'פתיחה')
h = rtl(d.add_heading('פרק א', 1))
for i in range(60):
    run(rtl(d.add_paragraph()), f'פסקה {i + 1} ' + 'והנה טקסט לבדיקה של העימוד לפי הדף של המסמך ' * 4)
d.save(sys.argv[1])
