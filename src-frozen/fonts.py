# SPDX-License-Identifier: AGPL-3.0-only
"""The fonts Roshem brings with it, as files the editor and the converter can read.

    python fonts.py <vendor> <out>

fonts.css embeds every face as WOFF2, the Hebrew part apart from the Latin one. The editor reads only whole TrueType files.
"""
import base64
import io
import re
import shutil
import sys
import tempfile
from pathlib import Path

from fontTools.merge import Merger, Options
from fontTools.ttLib import TTFont

vendor, out = Path(sys.argv[1]), Path(sys.argv[2])
STYLE = {'400': 'Regular', '700': 'Bold'}


def field(rule, name):
    return re.search(name + r':\s*"?([^";}]+)', rule)[1]


def rename(font, family, weight):
    style, names = STYLE[weight], font['name']
    for record in [n for n in names.names if n.nameID in (1, 2, 4, 6, 16, 17, 21, 22, 25)]:
        names.removeNames(record.nameID)
    for i, text in {1: family, 2: style, 4: f'{family} {style}', 6: f'{family}-{style}'.replace(' ', '')}.items():
        names.setName(text, i, 3, 1, 0x409)
    bold = weight == '700'
    font['OS/2'].usWeightClass = int(weight)
    font['OS/2'].fsSelection = font['OS/2'].fsSelection & ~0b1100001 | (0b100000 if bold else 0b1000000)
    font['head'].macStyle = int(bold)
    # אותיות עבריות, גם כשהקובץ המקורי לא מצהיר עליהן
    font['OS/2'].ulCodePageRange1 = getattr(font['OS/2'], 'ulCodePageRange1', 0) | 1 << 5 | 1
    font['OS/2'].ulUnicodeRange1 |= 1 << 11


faces = {}
css = (vendor / 'fonts.css').read_text(encoding='utf-8')
for rule in re.findall(r'@font-face\s*\{(.*?)\}', css, re.S):
    data = base64.b64decode(re.search(r'base64,([^)"\']+)', rule)[1])
    faces.setdefault((field(rule, 'font-family'), field(rule, 'font-weight')), []).append(data)

out.mkdir(parents=True, exist_ok=True)
for (family, weight), parts in faces.items():
    fonts = []
    for data in parts:
        f = TTFont(io.BytesIO(data))
        f.flavor = None
        fonts.append(f)
    if len(fonts) > 1:
        with tempfile.TemporaryDirectory() as tmp:
            files = []
            for i, f in enumerate(fonts):
                files.append(f'{tmp}/{i}.ttf')
                f.save(files[-1])
            font = Merger(Options(drop_tables=['STAT', 'DSIG', 'meta'])).merge(files)
    else:
        font = fonts[0]
    rename(font, family, weight)
    font.save(out / f'{family.replace(" ", "")}-{STYLE[weight]}.ttf')
for name in ('OFL-1.1.txt', 'mekorot-OFL.txt', 'GPL-2.0.txt'):
    shutil.copy2(vendor / name, out / name)
shutil.copytree(vendor / 'fonts-src/taamey-frank-clm', out / 'taamey-frank-clm', dirs_exist_ok=True)
shutil.copy2(vendor / 'NOTICES.md', out / 'NOTICES.md')
print(len(faces), 'faces')
