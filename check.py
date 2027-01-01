# SPDX-License-Identifier: AGPL-3.0-only
"""הכללים של מבנה הקוד שאפשר לבדוק לבד, והקטלוג docs/FEATURES.md.

    python check.py          בדיקה בלבד
    python check.py --write  גם כותב את הקטלוג
"""
import importlib.util
import json
import posixpath
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC, FEATURES = ROOT / 'src', ROOT / 'src/features'
LARGEST = 40 * 1024
BASE = {'window': 'ui', 'pane': 'pane', 'editor': 'addon'}
bad = []
suites = json.loads((ROOT / 'tests/suites.json').read_text(encoding='utf-8'))
code = [f for f in sorted(SRC.rglob('*')) if f.suffix in ('.js', '.go', '.py', '.cjs') and '__pycache__' not in f.parts]


def place(path):
    """(נושא, שכבה) של קובץ; בלי נושא – קובץ של הבסיס"""
    p = path.split('/')
    if p[0] == 'features':
        return p[1], p[2]
    return '', {'ui': 'window', 'pane': 'pane', 'addon': 'editor', 'shared': 'shared'}.get(p[0], p[0])


features = {}
for d in sorted(p for p in FEATURES.iterdir() if p.is_dir()):
    f = d / 'feature.json'
    if not f.exists():
        bad.append(f'{d.name}: אין feature.json')
        continue
    info = features[d.name] = json.loads(f.read_text(encoding='utf-8'))
    if not info['tests']:
        bad.append(f'{d.name}: אין בדיקה')
    bad += [f'{d.name}: אין בדיקה בשם {t}' for t in info['tests'] if t not in suites]
    bad += [f'{d.name}: אין קובץ {h}' for h in info['host'] if not (SRC / 'host' / h).exists()]
    bad += [f'{d.name}: תיקייה לא מוכרת {x.name}' for x in d.iterdir() if x.is_dir() and x.name not in BASE]

for f in code:
    name = f.relative_to(SRC).as_posix()
    text = f.read_text(encoding='utf-8')
    if len(text.encode()) > LARGEST:
        bad.append(f'{name}: מעל 40KB')
    if f.suffix != '.js':
        continue
    topic, layer = place(name)
    for m in re.finditer(r"from '(\.[^']+)'", text):
        to = posixpath.normpath(posixpath.join(posixpath.dirname(name), m[1]))
        if not (SRC / to).exists():
            bad.append(f'{name}: אין {to}')
            continue
        other, there = place(to)
        if there not in (layer, 'shared'):
            bad.append(f'{name}: {layer} לא מייבא מ־{there} ({to})')
        # נושא שנשען על נושא אחר אומר זאת, כדי שמי שמשנה שם ידע
        if topic and other and other != topic and other not in features[topic].get('uses', []):
            bad.append(f'{name}: חסר "{other}" ב־uses')
    if layer == 'editor' and topic and f"../{name}" not in (SRC / 'addon/configs/word.json').read_text(encoding='utf-8'):
        bad.append(f'{name}: לא רשום ב־addon/configs/word.json')

# העותקים של הספרייה המשותפת ושל מנוע העימוד החדש נעולים: מתקנים אותם ברושם, ולוקחים שוב
take = importlib.util.spec_from_file_location('take_shared', ROOT / 'take-shared.py')
tool = importlib.util.module_from_spec(take)
take.loader.exec_module(tool)
for folder in ('src/shared/lib', 'tests/shared', 'engine-next'):
    bad += [f'{folder}: {x}' for x in tool.problems(ROOT / folder)]

for f in sorted((ROOT / 'tests').glob('*.js')):
    if f.stem not in {t.get('file', n) for n, t in suites.items()} and f.stem not in ('run', 'drive', 'native', 'places', 'rects', 'look', 'form', 'open', 'probe', 'speed', 'start', 'tour', 'typing', 'close', 'winprint', 'two'):
        bad.append(f'tests/{f.name}: לא רשום ב־suites.json')

rows = ['# היכולות של רושם אופיס', '', 'נכתב על ידי `python check.py --write`. לא לערוך ביד.', '',
        '| תיקייה | יכולת | מה | בדיקות | נשענת על |', '|---|---|---|---|---|']
for k, i in features.items():
    rows.append(f"| `{k}` | {i['name']} | {i['what']} | {', '.join(i['tests'])} | {', '.join(i.get('uses', [])) or '–'} |")
catalog, text = ROOT / 'docs/FEATURES.md', '\n'.join(rows) + '\n'
if '--write' in sys.argv:
    catalog.parent.mkdir(exist_ok=True)
    catalog.write_text(text, encoding='utf-8', newline='\n')
elif not catalog.exists() or catalog.read_text(encoding='utf-8') != text:
    bad.append('docs/FEATURES.md לא מעודכן: python check.py --write')
sys.stdout.reconfigure(encoding='utf-8')
print('\n'.join(bad) or f'תקין: {len(features)} נושאים, {len(code)} קבצים')
sys.exit(bool(bad))
