# SPDX-License-Identifier: AGPL-3.0-only
"""Assemble the pagination pane: the two layout engines of Roshem (as they are) and the files next to this script.

    python build.py <engine/source> <out>

index.html is the pane with the new engine (engine-next), and previous.html is the same pane with the previous one.
The pane's own files are the same in both: they import from 'roshem/', and the import map of each page says which engine it is.
"""
import json
import posixpath
import re
import shutil
import sys
from pathlib import Path

here, out = Path(__file__).resolve().parent, Path(sys.argv[2])
src = here.parent
NEXT = src.parent / 'engine-next'
# הפתיחה והשמירה של קובצי רושם נשענות על ממשק רושם כולו, שיש רק במנוע הקודם. הן לא מעמדות דבר
FILES = 'features/roshem-files/'
# הקבצים שלנו נשמרים באותו מבנה תיקיות כמו במקור, ולכן הייבוא ביניהם עובד בלי שינוי
OWN = [f for d in (here, src / 'shared', *sorted(src.glob('features/*/pane'))) for f in sorted(d.rglob('*')) if f.is_file() and '__pycache__' not in f.parts]
ENTRIES = ['layout/choose.js', 'ui/pages/linepages.js']
STYLES = ['01-base', '03-editor', '04-pages', '05-pagewrite', '44-lines-engine']
# כללים של עמודים מעומדים יש גם בקובצי עיצוב של הממשק. משם נלקחים רק הם
PAGE_RULE = re.compile(r'\.(flow-|adaptive-page|lane-|word-object|wo-)')
packages = {}


def page_rules(css):
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    out, start, depth = [], 0, 0
    for m in re.finditer(r'[{}]', css):
        depth += 1 if m[0] == '{' else -1
        if not depth:
            rule = css[start:m.end()].strip()
            start = m.end()
            if not rule.startswith('@') and PAGE_RULE.search(rule.split('{')[0]):
                out.append(rule + '\n')
    return ''.join(out)


def collect(text):
    for m in re.finditer(r"import\s*\{([^}]+)\}\s*from\s*'(prosemirror-[\w-]+|fflate)'", text):
        packages.setdefault(m[2], set()).update(x.strip().split(' as ')[0] for x in m[1].split(',') if x.strip())


def modules(code, own):
    """מה שהעימוד והקבצים שלנו צריכים מהמנוע"""
    found, left = {}, [*ENTRIES, *own]
    for name in left:
        if name in found:
            continue
        file = code / 'src' / name
        if not file.exists():
            sys.exit(f'missing import in the layout engine: {name} ({code})')
        text = found[name] = file.read_text(encoding='utf-8')
        for m in re.finditer(r"""(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]""", text):
            if m[1].startswith('.'):
                left.append(posixpath.normpath(posixpath.join(posixpath.dirname(name), m[1])))
        collect(text)
    return found


asked, files_only = [], []
for f in OWN:
    if f.suffix != '.js':
        continue
    text = f.read_text(encoding='utf-8')
    # גם קובץ שנטען רק כשצריך (import בתוך הקוד) נמצא ב־OWN, ומה שהוא מייבא נאסף מכאן
    (files_only if f.relative_to(src).as_posix().startswith(FILES) else asked).extend(re.findall(r"from 'roshem/([^']+)'", text))
    collect(text)
code = Path(sys.argv[1])
engines = [('', code, modules(code, asked + files_only)), ('-next', NEXT, modules(NEXT, asked))]

if out.exists():
    shutil.rmtree(out)
(out / 'lib').mkdir(parents=True)
for mark, root, found in engines:
    for name, text in found.items():
        p = out / f'roshem{mark}' / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding='utf-8', newline='')
    shutil.copy2(root / 'vendor/runtime.js', out / f'lib/runtime{mark}.js')
    css = ''
    for f in sorted((root / 'src/styles').glob('*.css')):
        text = f.read_text(encoding='utf-8')
        css += text if f.stem in STYLES else page_rules(text)
    (out / f'book{mark}.css').write_text(css, encoding='utf-8')
imports = {}
for name, keys in packages.items():
    (out / 'lib' / f'{name}.js').write_text(f'export const {{ {", ".join(sorted(keys))} }} = window.KYDependencies\n', encoding='utf-8')
    imports[name] = f'./lib/{name}.js'
# מיקום של חלוניות צפות: מיובא בדרך אגב ולא נקרא בעימוד
(out / 'lib/floating-ui.js').write_text('export const computePosition = null, autoUpdate = null, flip = null, shift = null, offset = null, size = null, limitShift = null, hide = null\n', encoding='utf-8')
imports['floating-ui'] = './lib/floating-ui.js'
shutil.copy2(code / 'vendor/fonts.css', out)
for f in OWN:
    if f.suffix == '.css':
        shutil.copy2(f, out)
    if f.suffix != '.js':
        continue
    to = out / f.relative_to(src)
    to.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(f, to)
# הגרסה של מנוע העימוד. היא נרשמת במסמך שנשמר, ולפיה המסמך נפתח שוב באותו מנוע
lock = json.loads((NEXT / 'LOCK.json').read_text(encoding='utf-8'))
VERSIONS = {'': (src.parent / 'ENGINE.txt').read_text(encoding='utf-8').split()[0].removeprefix('v'), '-next': f"{lock['version']}+{lock['commit'][:7]}"}


def page(source, name, mark):
    use = {'imports': {**imports, 'roshem/': f'./roshem{mark}/'}, 'scopes': {f'./{FILES}': {'roshem/': './roshem/'}}}
    text = source.read_text(encoding='utf-8')
    for k, v in {'IMPORTS': json.dumps(use), 'ENGINE': VERSIONS[mark], 'WHICH': 'new' if mark else 'previous', 'MARK': mark}.items():
        text = text.replace('{{' + k + '}}', v)
    (out / name).write_text(text, encoding='utf-8')


for f in OWN:
    if f.name == 'index.html':
        page(f, 'index.html', '-next')
        page(f, 'previous.html', '')
    elif f.suffix == '.html':
        page(f, f.name, '')
print(*(f'{root.name}{mark}: {len(found)} modules' for mark, root, found in engines), sum(f.stat().st_size for f in out.rglob('*') if f.is_file()) // 1024, 'KB')
