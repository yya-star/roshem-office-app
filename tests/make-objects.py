"""python make-objects.py <out.docx>: pictures alone and inside a line, and a table whose columns have different widths."""
import io
import struct
import sys
import zlib

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm


def png(w, h, color):
    raw = b''.join(b'\0' + bytes(color) * w for _ in range(h))
    part = lambda k, d: struct.pack('>I', len(d)) + k + d + struct.pack('>I', zlib.crc32(k + d))
    return io.BytesIO(b'\x89PNG\r\n\x1a\n' + part(b'IHDR', struct.pack('>2I5B', w, h, 8, 2, 0, 0, 0)) + part(b'IDAT', zlib.compress(raw)) + part(b'IEND', b''))


d = Document()


def rtl(p):
    p._p.get_or_add_pPr().append(OxmlElement('w:bidi'))
    return p


rtl(d.add_paragraph('פסקה לפני התמונה, ובה כמה מילים.'))
rtl(d.add_paragraph()).add_run().add_picture(png(120, 80, (60, 120, 180)), width=Mm(60))
p = rtl(d.add_paragraph('תמונה קטנה '))
p.add_run().add_picture(png(40, 40, (180, 90, 60)), width=Mm(8))
p.add_run(' בתוך השורה.')
t = d.add_table(rows=3, cols=3)
t.style = 'Table Grid'
t.autofit = False
t._tbl.tblPr.append(OxmlElement('w:bidiVisual'))
for r, row in enumerate(t.rows):
    for c, (cell, w) in enumerate(zip(row.cells, (30, 75, 45))):
        cell.width = Mm(w)
        rtl(cell.paragraphs[0]).add_run(f'תא {r + 1} {c + 1}')
for g, w in zip(t._tbl.tblGrid.findall(qn('w:gridCol')), (30, 75, 45)):
    g.set(qn('w:w'), str(int(w * 56.7)))
top = t.cell(0, 0).merge(t.cell(0, 1))
rtl(d.add_paragraph('פסקה אחרי הטבלה.'))
d.save(sys.argv[1])
