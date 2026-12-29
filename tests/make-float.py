"""python make-float.py <out.docx>: a picture at the left of a paragraph and one at the right, with the text around them, and one that stands between lines."""
import importlib.util
import sys
from pathlib import Path

from docx import Document
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn
from docx.shared import Mm

here = Path(__file__).parent
source = (here / 'make-objects.py').read_text(encoding='utf-8')
space = {}
exec(source[:source.index('d = Document()')], space)
png = space['png']
d = Document()
words = 'מילים שממלאות את השורה כדי שהטקסט יעטוף את התמונה מכל הצדדים '
EMU = 36000


def paragraph(text, wrap, align, color):
    p = d.add_paragraph()
    p._p.get_or_add_pPr().append(OxmlElement('w:bidi'))
    run = p.add_run()
    run.add_picture(png(100, 100, color), width=Mm(40))
    inline = run._r.find('.//' + qn('wp:inline'))
    graphic, extent, pr = inline.find(qn('a:graphic')), inline.find(qn('wp:extent')), inline.find(qn('wp:docPr'))
    anchor = parse_xml(
        '<wp:anchor xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="2" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">'
        f'<wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="margin"><wp:align>{align}</wp:align></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>'
        f'<wp:extent cx="{extent.get("cx")}" cy="{extent.get("cy")}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>{wrap}<wp:docPr id="{pr.get("id")}" name="p"/><wp:cNvGraphicFramePr/></wp:anchor>')
    anchor.append(graphic)
    inline.getparent().replace(inline, anchor)
    p.add_run(text)


paragraph('ראשונה ' + words * 7, '<wp:wrapSquare wrapText="bothSides"/>', 'left', (60, 120, 180))
paragraph('שנייה ' + words * 7, '<wp:wrapSquare wrapText="bothSides"/>', 'right', (180, 90, 60))
paragraph('שלישית ' + words * 3, '<wp:wrapTopAndBottom/>', 'center', (90, 150, 90))
d.save(sys.argv[1])
