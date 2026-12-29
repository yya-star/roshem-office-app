"""Word documents that were not written in Roshem, with notes of two kinds.  python make-foreign.py <folder>"""
import sys
import zipfile
from pathlib import Path

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.'
R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
P = 'http://schemas.openxmlformats.org/package/2006/'
LETTERS = 'אבגדהוזחטי'


def run(text, pr=''):
    return f'<w:r><w:rPr>{pr}<w:rtl/></w:rPr><w:t xml:space="preserve">{text}</w:t></w:r>'


def typed():
    """notes typed by hand: marks like (א) in the text, and a list at the end"""
    para = lambda *runs: f'<w:p><w:pPr><w:bidi/></w:pPr>{"".join(runs)}</w:p>'
    bold = '<w:b/><w:bCs/>'
    body = [para(run(f'פסקה מספר {i + 1} של החיבור (ראו גם שם) ({m}) והמשך המשפט.')) for i, m in enumerate(LETTERS)]
    # סימן שני באותה פסקה, וסימן שאין לו הערה
    body[9] = para(run('פסקה מספר 10 של החיבור (י) והמשך (יא) המשפט (יז).'))
    body.append(para(run('הערות', bold)))
    for i, m in enumerate([*LETTERS, 'יא', 'יב']):
        body.append(para(run(f'({m}) '), run('דיבור', bold), run(f' ביאור מספר {i + 1}')))
        if m == 'ג':
            body.append(para(run('פסקה שנייה של הביאור השלישי')))
    body.append(para(run('סוף החיבור', bold)))
    return ''.join(body)


def make(name, look):
    """look(kind, n) -> (custom mark, properties of the mark, start of the note, properties of the note)"""
    body, notes, k, counts = [], [], 0, [0, 0]
    for i in range(8):
        line = run(f'פסקה מספר {i + 1} של החיבור')
        for kind in (0, 1) if i % 2 else (0,):
            k += 1
            counts[kind] += 1
            mark, mark_pr, start, pr = look(kind, counts[kind])
            line += (f'<w:r><w:rPr><w:rStyle w:val="Ref"/>{mark_pr}</w:rPr><w:footnoteReference {"w:customMarkFollows=" + chr(34) + "1" + chr(34) if mark else ""} w:id="{k}"/>'
                     + (f'<w:t>{mark}</w:t>' if mark else '') + '</w:r>' + run(' והמשך המשפט'))
            head = f'<w:t>{mark}</w:t>' if mark else '<w:footnoteRef/>'
            notes.append(f'<w:footnote w:id="{k}"><w:p><w:pPr><w:pStyle w:val="FN"/><w:bidi/></w:pPr><w:r><w:rPr><w:rStyle w:val="Ref"/></w:rPr>{head}</w:r>{run(" " + start + ("ביאור" if not kind else "מקור") + f" מספר {counts[kind]}", pr)}</w:p></w:footnote>')
        body.append(f'<w:p><w:pPr><w:bidi/></w:pPr>{line}</w:p>')
    save(name, ''.join(body), ''.join(notes))


def save(name, body, notes):
    files = {
        '[Content_Types].xml': f'{H}<Types xmlns="{P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="{CT}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="{CT}styles+xml"/><Override PartName="/word/footnotes.xml" ContentType="{CT}footnotes+xml"/></Types>',
        '_rels/.rels': f'{H}<Relationships xmlns="{P}relationships"><Relationship Id="r1" Type="{R}officeDocument" Target="word/document.xml"/></Relationships>',
        'word/_rels/document.xml.rels': f'{H}<Relationships xmlns="{P}relationships"><Relationship Id="r1" Type="{R}styles" Target="styles.xml"/><Relationship Id="r2" Type="{R}footnotes" Target="footnotes.xml"/></Relationships>',
        'word/document.xml': f'{H}<w:document {NS}><w:body>{body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/><w:bidi/></w:sectPr></w:body></w:document>',
        'word/footnotes.xml': f'{H}<w:footnotes {NS}><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>{notes}</w:footnotes>',
        'word/styles.xml': f'{H}<w:styles {NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="David" w:hAnsi="David" w:cs="David"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="N"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="H1"><w:name w:val="heading 1"/><w:basedOn w:val="N"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="FN"><w:name w:val="footnote text"/><w:basedOn w:val="N"/><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:style><w:style w:type="character" w:styleId="Ref"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style></w:styles>',
    }
    with zipfile.ZipFile(out / f'{name}.docx', 'w', zipfile.ZIP_DEFLATED) as z:
        for f, text in files.items():
            z.writestr(f, text)


red = '<w:color w:val="C00000"/>'
make('mark', lambda kind, n: ('*' * (1 + (n - 1) % 3) if kind else '', '', '', ''))
make('lead', lambda kind, n: ('', '', f'[{LETTERS[n - 1]}] ' if kind else f'({LETTERS[n - 1]}) ', ''))
make('color', lambda kind, n: ('', red if kind else '', '', red if kind else ''))
make('plain', lambda kind, n: ('', '', '', ''))
save('typed', typed(), '')


def sources():
    head = lambda t: f'<w:p><w:pPr><w:pStyle w:val="H1"/><w:bidi/></w:pPr>{run(t)}</w:p>'
    para = lambda t, note='': f'<w:p><w:pPr><w:bidi/></w:pPr>{run(t)}{note}</w:p>'
    ref = '<w:r><w:rPr><w:rStyle w:val="Ref"/></w:rPr><w:footnoteReference w:id="1"/></w:r>'
    body = (head('פרק ראשון') + para('עיין שבת דף ל, ב ובבראשית א, ב.', ref) + para('וכן בברכות ב ע"א, ושוב בראשית א, ב.')
            + head('פרק שני') + para('או"ח סימן שכח סעיף ב. יום שבת קודש ודברים שבלב אינם מראי מקומות.'))
    note = f'<w:footnote w:id="1"><w:p><w:pPr><w:pStyle w:val="FN"/><w:bidi/></w:pPr><w:r><w:rPr><w:rStyle w:val="Ref"/></w:rPr><w:footnoteRef/></w:r>{run(" ראו תהלים קיט, א-ח")}</w:p></w:footnote>'
    return body, note


save('sources', *sources())
