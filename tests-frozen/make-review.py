# SPDX-License-Identifier: AGPL-3.0-only
"""python make-review.py <out.docx>: מסמך עם כל מה שהבדיקה לפני הדפסה אמורה למצוא (review.js)."""
import importlib.util
import sys
from pathlib import Path

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm

source = (Path(__file__).parent / 'make-objects.py').read_text(encoding='utf-8')
space = {}
exec(source[:source.index('d = Document()')], space)
png = space['png']
d = Document()


def para(text='', style=None, font=None):
    p = d.add_paragraph(style=style)
    p._p.get_or_add_pPr().append(OxmlElement('w:bidi'))
    if text:
        pr = p.add_run(text)._r.get_or_add_rPr()
        if font:
            fonts = pr.get_or_add_rFonts()
            for k in ('ascii', 'hAnsi', 'cs'):
                fonts.set(qn('w:' + k), font)
        pr.append(OxmlElement('w:rtl'))
    return p


para('פרק ראשון', 'Heading 1')
para('טקסט עם  רווח כפול , ופסיק')
para('סעיף קטן', 'Heading 3')
para('שָׁלוֹם לְבַיִת', font='Mekorot')
para('אמרו כאן דָּבָ֑ר אֶחָ֖ד', font='Frank Ruhl Libre')
para('שורה בגופן אחר', font='NoSuchFont')
# 99 נקודות על 60 מ"מ הן 42 נקודות לאינץ׳; השנייה חדה
para().add_run().add_picture(png(99, 60, (60, 120, 180)), width=Mm(60))
para().add_run().add_picture(png(600, 200, (180, 90, 60)), width=Mm(60))
para('', 'Heading 2')
para('סוף הבדיקה')
d.save(sys.argv[1])
