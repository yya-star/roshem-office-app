"""words.py <docx>...: the words of each document straight from its XML, as {name: {body, notes, drawings}}"""
import json, re, sys, zipfile
from xml.etree import ElementTree as E
# מילה כמו ש־many.js רואה אותה בעמוד: ניקוד וטעמים הם חלק ממנה. ‏\w לבדו שובר אותה בהם
WORD = r'[\w\u0300-\u036f\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]+'
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
SKIP = {W + 'del', W + 'instrText', '{http://schemas.openxmlformats.org/markup-compatibility/2006}Fallback'}


def words(x, out, boxes):
    if x.tag in SKIP or (x.tag == W + 'rPr'):
        return
    if x.tag == W + 'r' and x.find(f'{W}rPr/{W}vanish') is not None:
        return
    if x.tag == W + 'txbxContent':
        out = boxes
    if x.tag == W + 't':
        out.append(x.text or '')
    for c in x:
        words(c, out, boxes)
    if x.tag in (W + 'p', W + 'tab', W + 'br'):
        out.append(' ')


res = {}
for path in sys.argv[1:]:
    with zipfile.ZipFile(path) as z:
        got = {}
        for part in ('document', 'footnotes', 'endnotes'):
            out, boxes = [], []
            if f'word/{part}.xml' in z.namelist():
                words(E.fromstring(z.read(f'word/{part}.xml')), out, boxes)
            got[part] = re.findall(WORD, ''.join(out))
            if boxes:
                got[part + 'Boxes'] = len(re.findall(WORD, ''.join(boxes)))
        res[path] = got
print(json.dumps(res))
