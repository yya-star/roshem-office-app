"""Hebrew DOCX with footnotes in two styles.  python make-doc.py out.docx [paragraphs]"""
import random, sys, zipfile
n = int(sys.argv[2]) if len(sys.argv) > 2 else 12
random.seed(5)
W = ('אות מילה שורה עמוד ספר כותב קורא לומד בית שער דרך עיר ארץ שמים יום לילה בוקר ערב זמן מקום דבר עניין טעם סדר כלל פרט ראשון שני '
     'שלישי אחרון גדול קטן ארוך קצר ישר ברור פשוט עמוק רחב נכון יפה טוב חדש ישן מן על אל עם בין תחת לפני אחרי כאשר אשר וכן אבל').split()
t = lambda k: ' '.join(random.choice(W) for _ in range(k))
NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
run = lambda s, pr='': f'<w:r><w:rPr>{pr}<w:rtl/></w:rPr><w:t xml:space="preserve">{s}</w:t></w:r>'
body, notes, k = [], [], 0
def note(style):
    global k; k += 1
    notes.append(f'<w:footnote w:id="{k}"><w:p><w:pPr><w:pStyle w:val="{style}"/><w:bidi/></w:pPr><w:r><w:rPr><w:rStyle w:val="Ref"/></w:rPr><w:footnoteRef/></w:r>{run(" " + t(random.randint(6, 30)) + ".")}</w:p></w:footnote>')
    return f'<w:r><w:rPr><w:rStyle w:val="Ref"/></w:rPr><w:footnoteReference w:id="{k}"/></w:r>'
for i in range(n):
    if i % 12 == 0:
        body.append(f'<w:p><w:pPr><w:pStyle w:val="H1"/><w:bidi/></w:pPr>{run("סימן " + str(i // 12 + 1))}</w:p>')
    body.append('<w:p><w:pPr><w:bidi/><w:jc w:val="both"/></w:pPr>' + run(t(3) + ' ', '<w:bCs/>') + run(t(random.randint(10, 40)))
                + note('FN') + run(' ' + t(random.randint(10, 40))) + note('Sys2') + run('.') + '</w:p>')
F = '<w:rFonts w:ascii="{0}" w:hAnsi="{0}" w:cs="{0}"/>'
styles = f'''<w:styles {NS}><w:docDefaults><w:rPrDefault><w:rPr>{F.format('David')}<w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="N"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="H1"><w:name w:val="heading 1"/><w:basedOn w:val="N"/><w:pPr><w:jc w:val="center"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:bCs/><w:szCs w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="FN"><w:name w:val="footnote text"/><w:basedOn w:val="N"/><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:style>
<w:style w:type="paragraph" w:customStyle="1" w:styleId="Sys2"><w:name w:val="רושם – מקורות"/><w:basedOn w:val="FN"/><w:rPr>{F.format('Miriam')}<w:color w:val="1F6F5C"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="Ref"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style></w:styles>'''
H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.'
R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
P = 'http://schemas.openxmlformats.org/package/2006/'
sep = '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>'
with zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('[Content_Types].xml', f'{H}<Types xmlns="{P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="{CT}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="{CT}styles+xml"/><Override PartName="/word/footnotes.xml" ContentType="{CT}footnotes+xml"/></Types>')
    z.writestr('_rels/.rels', f'{H}<Relationships xmlns="{P}relationships"><Relationship Id="r1" Type="{R}officeDocument" Target="word/document.xml"/></Relationships>')
    z.writestr('word/_rels/document.xml.rels', f'{H}<Relationships xmlns="{P}relationships"><Relationship Id="r1" Type="{R}styles" Target="styles.xml"/><Relationship Id="r2" Type="{R}footnotes" Target="footnotes.xml"/></Relationships>')
    z.writestr('word/styles.xml', H + styles)
    z.writestr('word/footnotes.xml', f'{H}<w:footnotes {NS}>{sep}{"".join(notes)}</w:footnotes>')
    z.writestr('word/document.xml', f'{H}<w:document {NS}><w:body>{"".join(body)}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="600" w:footer="600" w:gutter="0"/><w:bidi/></w:sectPr></w:body></w:document>')
print(k, 'notes', sum(len(b) for b in body))
