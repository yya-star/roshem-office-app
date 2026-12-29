"""python make-sections.py <out.docx>: ארבעה מקטעים. לשני כותרת אחרת ועמוד ראשון שונה, השלישי ממשיך אותו באמצע עמוד, ולרביעי שוב כותרת משלו."""
import sys
from docx import Document
from docx.enum.section import WD_SECTION
from docx.oxml import OxmlElement


def rtl(p):
    p._p.get_or_add_pPr().append(OxmlElement('w:bidi'))
    for r in p.runs:
        r._r.get_or_add_rPr().append(OxmlElement('w:rtl'))
    return p


def head(part, text):
    part.is_linked_to_previous = False
    p = part.paragraphs[0]
    p.add_run(text)
    p.alignment = 1
    rtl(p)


def body(name, n):
    rtl(d.add_heading(name, 1))
    for i in range(n):
        rtl(d.add_paragraph(f'{name} {i + 1} ' + 'והנה טקסט לבדיקה של הכותרות שבראש העמוד ' * 5))


d = Document()
body('שער ראשון', 22)
head(d.sections[0].header, 'חלק ראשון')
s = d.add_section(WD_SECTION.NEW_PAGE)
s.different_first_page_header_footer = True
head(s.header, 'חלק שני')
head(s.first_page_header, 'פתיחת החלק השני')
body('שער שני', 22)
s = d.add_section(WD_SECTION.CONTINUOUS)
s.different_first_page_header_footer = False
body('שער שלישי', 14)
s = d.add_section(WD_SECTION.NEW_PAGE)
head(s.header, 'חלק אחרון')
body('שער רביעי', 4)
d.save(sys.argv[1])
