"""make-mix.py <out.docx>: endnotes, a picture in a paragraph, in a table cell and in a footnote, and a drawn shape"""
import struct, sys, zipfile, zlib

W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"'


def png(w, h, rgb):
    raw = b''.join(b'\0' + bytes(rgb) * w for _ in range(h))
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')


n = 0


def inline(mm_w, mm_h, uri, body):
    global n
    n += 1
    return f'<w:r><w:drawing><wp:inline><wp:extent cx="{mm_w * 36000}" cy="{mm_h * 36000}"/><wp:docPr id="{n}" name="d{n}"/><a:graphic><a:graphicData uri="{uri}">{body}</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'


def pic(rid, w, h):
    return inline(w, h, 'http://schemas.openxmlformats.org/drawingml/2006/picture', f'<pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="p"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="{rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{w * 36000}" cy="{h * 36000}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>')


def shape(w, h, text):
    return inline(w, h, 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape', f'<wps:wsp><wps:cNvSpPr/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{w * 36000}" cy="{h * 36000}"/></a:xfrm><a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="F4E3C1"/></a:solidFill></wps:spPr><wps:txbx><w:txbxContent>{p(t(text))}</w:txbxContent></wps:txbx><wps:bodyPr/></wps:wsp>')


t = lambda s: f'<w:r><w:rPr><w:rtl/></w:rPr><w:t xml:space="preserve">{s}</w:t></w:r>'
p = lambda *x: '<w:p><w:pPr><w:bidi/></w:pPr>' + ''.join(x) + '</w:p>'
ref = lambda k, i: f'<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:{k}noteReference w:id="{i}"/></w:r>'
mark = lambda k: f'<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:{k}noteRef/></w:r>'
cell = lambda x: f'<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>{x}</w:tc>'
long = 'מילים רבות של טקסט לדוגמה כדי למלא את השורה ולראות איך היא נשברת בעימוד ' * 3
doc = f'''<w:document {W}><w:body>
{p(t(long), ref('foot', 1), t(' המשך הפסקה.'))}
{p(t('לפני התמונה '), pic('rId1', 90, 30), t(' אחרי התמונה'))}
{p(t('סמל קטן '), pic('rId2', 8, 8), t(' בתוך השורה'), ref('end', 1))}
<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="8000" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid><w:tr>{cell(p(t('תא עם תמונה '), pic('rId2', 20, 20)))}{cell(p(t('תא רגיל')))}</w:tr></w:tbl>
{p(t('תגיות '), '<w:smartTag w:uri="urn:x" w:element="place"><w:customXmlPr><w:attr w:name="a" w:val="b"/></w:customXmlPr>', t('ישנות'), '</w:smartTag>', '<w:customXml w:uri="urn:x" w:element="c"><w:customXmlPr/>', t(' ומותאמות'), '</w:customXml>')}
<w:customXml w:uri="urn:x" w:element="d">{p(t('פסקה עטופה'))}</w:customXml>
{p(shape(60, 25, 'טקסט בצורה'))}
{p(t(long), ref('foot', 2), ref('end', 2))}
<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>'''


def notes(kind, items):
    sep = ''.join(f'<w:{kind}note w:type="{k}" w:id="{i}"><w:p><w:r><w:{e}/></w:r></w:p></w:{kind}note>' for k, i, e in (('separator', -1, 'separator'), ('continuationSeparator', 0, 'continuationSeparator')))
    return f'<w:{kind}notes {W}>{sep}' + ''.join(f'<w:{kind}note w:id="{i}">{p(mark(kind), *x)}</w:{kind}note>' for i, x in enumerate(items, 1)) + f'</w:{kind}notes>'


R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
rels = lambda items: '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + ''.join(f'<Relationship Id="{i}" Type="{R}/{k}" Target="{x}"/>' for i, k, x in items) + '</Relationships>'
images = [('rId1', 'image', 'media/image1.png'), ('rId2', 'image', 'media/image2.png')]
M = 'application/vnd.openxmlformats-officedocument.wordprocessingml.'
with zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>' + f'<Override PartName="/word/document.xml" ContentType="{M}document.main+xml"/><Override PartName="/word/footnotes.xml" ContentType="{M}footnotes+xml"/><Override PartName="/word/endnotes.xml" ContentType="{M}endnotes+xml"/></Types>')
    z.writestr('_rels/.rels', rels([('rId1', 'officeDocument', 'word/document.xml')]))
    z.writestr('word/_rels/document.xml.rels', rels(images + [('rId3', 'footnotes', 'footnotes.xml'), ('rId4', 'endnotes', 'endnotes.xml')]))
    z.writestr('word/_rels/footnotes.xml.rels', rels(images))
    z.writestr('word/document.xml', doc)
    z.writestr('word/footnotes.xml', notes('foot', [[t(' הערה עם תמונה '), pic('rId2', 6, 6), t(' וסוף')], [t(' הערה שנייה')]]))
    z.writestr('word/endnotes.xml', notes('end', [[t(' הערת סיום ראשונה')], [t(' הערת סיום שנייה')]]))
    z.writestr('word/media/image1.png', png(90, 30, (43, 74, 111)))
    z.writestr('word/media/image2.png', png(20, 20, (160, 60, 60)))
