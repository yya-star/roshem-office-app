"""Build Roshem Office into dist/: the editor core with Roshem's add-on, the editor UI, the converter, the pane and the host.

    python build.py            everything
    python build.py core pane  only these parts: core, ui, converter, pane, host, slim (last), upstream and installer (only by name)
    ROSHEM_DIST=dist-next      another output folder
"""
import io
import json
import os
import posixpath
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import zipfile
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / 'src'))
import version_resource

ROOT = Path(__file__).resolve().parent
SRC, UP = ROOT / 'src', ROOT / 'upstream'
# כשהתוכנה פתוחה אי אפשר להחליף אותה, ואז בונים לתיקייה אחרת
DIST = ROOT / os.environ.get('ROSHEM_DIST', 'dist')
VERSION = re.search(r'[\d.]+', (ROOT / 'TAG.txt').read_text(encoding='utf-8')).group().split('.')


def fresh(source, target, ignore=None):
    if target.exists():
        shutil.rmtree(target)
    shutil.copytree(source, target, ignore=ignore)


def release():
    return (ROOT / 'VERSION').read_text(encoding='utf-8').strip()


def upstream():
    """המקור הרשמי של העורך, בתגית שב־TAG.txt, ובנייה של מה ש־core ו־ui צריכים ממנו"""
    for name in ('sdkjs', 'web-apps'):
        if not (UP / name).exists():
            subprocess.run(['git', 'clone', '-q', '--depth', '1', '--branch', 'v' + '.'.join(VERSION), f'https://github.com/ONLYOFFICE/{name}', str(UP / name)], check=True)
    build = UP / 'web-apps/build'
    env = dict(os.environ, PRODUCT_VERSION='.'.join(VERSION[:3]), BUILD_NUMBER=VERSION[3])
    subprocess.run([shutil.which('npm') or 'npm', 'ci', '--no-audit', '--no-fund'], cwd=build, env=env, check=True)
    # הסדר קובע: החלק המשותף מעתיק את formats@2.5x.svg שנוצר עם הסמלים, ו־index.html של העורך משבץ סמלים מהחלק המשותף
    subprocess.run([shutil.which('node') or 'node', 'node_modules/grunt/bin/grunt', '--desktop', 'prebuild-icons-sprite', 'deploy-common-component',
                    'init-build-documenteditor', 'increment-build', 'deploy-app-main'], cwd=build, env=env, check=True)
    # העזרה של ONLYOFFICE אינה בתוכנה
    for d in (UP / 'web-apps/deploy').glob('web-apps/apps/*/main/resources/help'):
        shutil.rmtree(d)
    if not (UP / 'web-apps/deploy/web-apps/apps/common/main/resources/img/doc-formats/formats@2.5x.svg').exists():
        sys.exit('upstream: formats@2.5x.svg is missing')


def core():
    env = dict(os.environ, PYTHONUTF8='1', PRODUCT_VERSION='.'.join(VERSION[:3]), BUILD_NUMBER=VERSION[3])
    subprocess.run([sys.executable, 'build.py', '--product', 'word', '--addon', str(SRC / 'addon')],
                   cwd=UP / 'sdkjs/build', env=env, check=True)
    # השפות והמנועים של דפדפנים ישנים לא נטענים ב־Edge וב־Chrome
    fresh(UP / 'sdkjs/deploy/sdkjs', DIST / 'editors/sdkjs', shutil.ignore_patterns('*_ie.js', 'cell', 'slide', 'pdf', 'visio', '*_native.js', 'Native'))
    # בלי הערות ורווחים: הקובץ יורד בשליש, ונטען מהר יותר
    subprocess.run([shutil.which('node') or 'node', '--max-old-space-size=6000', str(SRC / 'minify.cjs'), str(UP / 'web-apps/build/node_modules/terser'),
                    str(DIST / 'editors/sdkjs/word/sdk-all.js')], check=True)


def ui():
    fresh(UP / 'web-apps/deploy/web-apps', DIST / 'editors/web-apps', shutil.ignore_patterns('monaco'))
    loc = DIST / 'editors/web-apps/apps/documenteditor/main/locale'
    for f in loc.glob('*.json'):
        if f.stem not in ('he', 'en'):
            f.unlink()
    # ניסוחים שתורגמו שם בטעות או בלי ההקשר
    he = loc / 'he.json'
    words, ours = (json.loads(p.read_text(encoding='utf-8')) for p in (he, SRC / 'he.json'))
    # גם מה שיש רק באנגלית: בעברית הכיתוב היה נשאר ריק
    english = json.loads((loc / 'en.json').read_text(encoding='utf-8'))
    unknown = ours.keys() - words.keys() - english.keys()
    if unknown:
        sys.exit(f'src/he.json: no such keys: {sorted(unknown)}')
    he.write_text(json.dumps(words | ours, ensure_ascii=False), encoding='utf-8')
    subprocess.run([shutil.which('node') or 'node', str(SRC / 'bundle.cjs'), str(UP / 'web-apps/build'), str(DIST / 'editors/web-apps')], check=True)


def converter():
    fresh(ROOT / 'app/converter', DIST / 'converter')
    for d in (DIST / 'converter/empty').iterdir():
        if d.name != 'he-IL':
            shutil.rmtree(d)
    (DIST / 'fonts').mkdir(exist_ok=True)
    shutil.copy2(ROOT / 'app/fonts/ASC.ttf', DIST / 'fonts')
    subprocess.run([sys.executable, str(SRC / 'fonts.py'), str(engine() / 'vendor'), str(DIST / 'fonts')], check=True)
    shutil.copy2(ROOT / 'app/LICENSE.txt', DIST / 'LICENSE-ONLYOFFICE.txt')
    shutil.copy2(ROOT / 'app/3DPARTYLICENSE.txt', DIST)


def engine():
    """מנוע העימוד: מגרסה מתויגת של רושם, ולא מתיקיית העבודה שלו, שיש בה גם מה שעוד לא נבדק"""
    wanted = (ROOT / 'ENGINE.txt').read_text(encoding='utf-8').strip()
    target = ROOT / 'engine'
    if (target / 'TAG').exists() and (target / 'TAG').read_text(encoding='utf-8') == wanted:
        return target / 'source'
    # בשורה הראשונה התגית. בכל שורה אחריה: גרסה מאוחרת יותר, והקובץ שנלקח ממנה עד שהתיקון יהיה בתגית
    (tag, *_), *later = (line.split() for line in wanted.splitlines())
    if target.exists():
        shutil.rmtree(target)
    for version, *paths in ([tag, 'source/src', 'source/vendor'], *later):
        data = subprocess.run(['git', '-C', str(ROOT.parent / 'code'), 'archive', version, *paths], check=True, capture_output=True).stdout
        with tarfile.open(fileobj=io.BytesIO(data)) as t:
            t.extractall(target, filter='data')
    (target / 'TAG').write_text(wanted, encoding='utf-8')
    return target / 'source'


def imported(out):
    """ייבוא של קובץ שאינו בבנייה נראה בחלון כדף ריק, ולכן הוא עוצר אותה"""
    missing = []
    for f in sorted(out.rglob('*.js')):
        name = f.relative_to(out).as_posix()
        for m in re.finditer(r"""(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s*)(['"])((?:\.|roshem/)[^'"\n]+)\1""", f.read_text(encoding='utf-8'), re.M):
            path = m[2] if m[2].startswith('roshem/') else posixpath.normpath(posixpath.join(posixpath.dirname(name), m[2]))
            if not (out / path).exists():
                missing.append(f'{out.name}/{name}: {m[2]}')
    if missing:
        sys.exit('missing imports:\n' + '\n'.join(missing))


def shared():
    """העותקים של הספרייה המשותפת ושל מנוע העימוד החדש זהים למה שנלקח מרושם"""
    subprocess.run([sys.executable, str(ROOT / 'take-shared.py'), 'check', str(SRC / 'shared/lib'), str(ROOT / 'tests/shared'), str(ROOT / 'engine-next')], check=True)


def pane():
    shared()
    subprocess.run([sys.executable, str(SRC / 'pane/build.py'), str(engine()), str(DIST / 'pane')], check=True)
    # דפים, עיצוב וסמל בראש התיקייה; הקוד באותו מבנה כמו במקור, ולכן הייבוא בין הקבצים עובד בלי שינוי
    out = DIST / 'ui'
    if out.exists():
        shutil.rmtree(out)
    for d in (SRC / 'ui', SRC / 'shared', *sorted(SRC.glob('features/*/window'))):
        for f in sorted(d.rglob('*')):
            # רישום העותק של הספרייה המשותפת שייך למקור ולא לתוכנה
            if not f.is_file() or f.name == 'LOCK.json':
                continue
            to = out / f.relative_to(SRC) if f.suffix == '.js' else out / f.name
            to.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(f, to)
    # החלונית עומדת בכתובת משלה, ולכן יש בה עותק
    for d in ('ui', 'pane'):
        picker(DIST / d / 'picker')
        imported(DIST / d)


def picker(out):
    """בורר הגופנים של רושם, כמו שהוא. הוא נטען בכל חלון שיש בו שדה של גופן, גם בתוך העורך"""
    code = engine()
    for name in ('ui/fontpicker.js', 'ui/fontselection.js', 'ui/float.js', 'doc/fonts.js', 'ctx/doc.js', 'ctx/services.js', 'util.js'):
        to = out / name
        to.parent.mkdir(parents=True, exist_ok=True)
        to.write_text((code / 'src' / name).read_text(encoding='utf-8').replace("'floating-ui'", "'../floating-ui.js'"), encoding='utf-8', newline='')
    # הרשימה הקבועה של רושם אינה בשימוש כאן: הרשימה באה מהגופנים שבמחשב
    (out / 'doc/model.js').write_text('export const FONTS = []\n', encoding='utf-8')
    # בחלון של העורך יש טוען מודולים משלו, והספרייה הייתה נרשמת אצלו
    text = 'const define = undefined, module = undefined, exports = undefined\n'
    for part in ('core', 'dom'):
        text += (code / f'vendor/floating-ui.{part}.umd.min.js').read_text(encoding='utf-8') + '\n'
    (out / 'floating-ui.js').write_text(text + 'export const { computePosition, flip, shift, offset, size } = globalThis.FloatingUIDOM\n', encoding='utf-8')


def host():
    go = shutil.which('go') or r'C:\Program Files\Go\bin\go.exe'
    # על עותק, כי פרטי הגרסה נכנסים לקובץ המשאבים
    with tempfile.TemporaryDirectory() as folder:
        work = Path(folder) / 'host'
        shutil.copytree(SRC / 'host', work)
        syso = work / 'rsrc_windows_amd64.syso'
        version_resource.add_version(syso, syso, release())
        subprocess.run([go, 'build', '-tags', 'production', '-trimpath', '-ldflags', f'-s -w -H windowsgui -X main.version={release()} -X main.built={date.today():%d.%m.%Y}', '-o', str(DIST / 'roshem-office.exe'), '.'],
                       cwd=work, check=True)
    if os.environ.get('GOOS', os.name) in ('nt', 'windows') and version_resource.details((DIST / 'roshem-office.exe').read_bytes()).get('FileVersion') != release():
        sys.exit('בתוכנה שנבנתה אין פרטי גרסה, ובלעדיהם Windows לא מציג אותה ב"פתח באמצעות"')
    shutil.copy2(SRC / 'host/fonts.txt', DIST)
    subprocess.run([sys.executable, str(SRC / 'notices.py'), go, str(engine() / 'vendor'), str(DIST)], check=True)
    (DIST / 'LICENSE-Wails.txt').unlink(missing_ok=True)


def slim():
    subprocess.run([sys.executable, str(SRC / 'slim.py'), str(DIST)], check=True)


def installer():
    nsis = shutil.which('makensis') or r'C:\Program Files (x86)\NSIS\makensis.exe'
    version = release()
    subprocess.run([nsis, '-V2', '-INPUTCHARSET', 'UTF8', f'-DVERSION={version}', '-DNUMBER=' + '.'.join((version.split('.') + ['0', '0'])[:4]), f'-DSRC={SRC}', f'-DDIST={DIST}',
                    f'-DOUTFILE={ROOT / f"Roshem-Office-Setup-{version}.exe"}', str(SRC / 'installer/setup.nsi')], check=True)



def source():
    """קוד המקור שנמסר יחד עם המתקין, כמו שהרישיון דורש"""
    name = f'Roshem-Office-source-{release()}'
    engine()
    with zipfile.ZipFile(ROOT / f'{name}.zip', 'w', zipfile.ZIP_DEFLATED) as z:
        for f in ('README-SOURCE.md', 'VERSION', 'TAG.txt', 'ENGINE.txt', 'build.py', 'check.py', 'take-shared.py', 'docs/FEATURES.md'):
            z.write(ROOT / f, f'{name}/{f}')
        z.write(ROOT / 'app/LICENSE.txt', f'{name}/LICENSE.txt')
        z.write(DIST / 'NOTICE.txt', f'{name}/NOTICE.txt')
        for d in ('src', 'engine', 'engine-next', 'tests'):
            for f in sorted((ROOT / d).rglob('*')):
                if f.is_file() and '__pycache__' not in f.parts:
                    z.write(f, f'{name}/{f.relative_to(ROOT).as_posix()}')


PARTS = {f.__name__: f for f in (upstream, core, ui, converter, pane, host, slim, installer, source)}
DIST.mkdir(exist_ok=True)
for name in sys.argv[1:] or [p for p in PARTS if p not in ('upstream', 'installer', 'source')]:
    PARTS[name]()
    print('built', name, flush=True)
