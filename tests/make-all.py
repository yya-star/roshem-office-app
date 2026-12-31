# SPDX-License-Identifier: AGPL-3.0-only
"""python make-all.py [folder]: כל מסמכי הבדיקה, לתיקייה fixtures שליד tests (או לתיקייה אחרת)."""
import shutil
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
out = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else here.parent / 'fixtures'


def make(script, target, *args):
    (out / target).parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([sys.executable, str(here / script), str(out / target), *args], check=True)


out.mkdir(parents=True, exist_ok=True)
make('make-doc.py', 'clean.docx', '40')
make('make-doc.py', 'feat12.docx', '12')
make('make-doc.py', 'big.docx', '300')
make('make-sections.py', 'sections.docx')
make('make-review.py', 'review.docx')
make('make-tables.py', 'tables.docx')
make('make-book.py', 'other/book.docx')
make('make-objects.py', 'other/objects.docx')
make('make-float.py', 'other/float.docx')
make('make-page.py', 'other/page.docx')
make('make-page.py', 'other/plain.docx', 'plain')
subprocess.run([sys.executable, str(here / 'make-foreign.py'), str(out / 'foreign')], check=True)
# Word הבינרי ו־RTF: ‏Python לא כותב אותם, ולכן הם שמורים ב־git (docs/README.md)
for name in ('page.doc', 'page-word.rtf'):
    shutil.copy2(here / 'docs' / name, out / 'other' / name)

# many: מסמכים מסוגים שונים, שכל אחד מהם נפתח, מעומד ונשמר
make('make-mix.py', 'many/mix.docx')
make('make-doc.py', 'many/doc.docx', '30')
# book.docx לא כאן: תוכן העניינים שבו נבנה מחדש בעימוד, ולכן מילותיו אינן מושוות (book.js בודק אותו)
for name in ('sections.docx', 'other/objects.docx', 'other/float.docx', 'other/page.docx', 'other/plain.docx',
             'foreign/plain.docx', 'foreign/sources.docx', 'foreign/styled.docx', 'foreign/tangled.docx', 'foreign/typed.docx', 'foreign/ruled.docx'):
    shutil.copy2(out / name, out / 'many' / Path(name).name.replace('plain.docx', name.split('/')[0] + '-plain.docx'))
print('made', sum(1 for f in out.rglob('*') if f.is_file()), 'files in', out)
