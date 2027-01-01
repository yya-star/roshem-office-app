# SPDX-License-Identifier: AGPL-3.0-only
"""The copyright and licence notices that go with the program.

    python notices.py <go> <engine/source/vendor> <dist>

NOTICE.txt says whose the program is, that ONLYOFFICE was modified, and where the source is. COMPONENTS.txt holds the
licences of what is inside it and is not part of ONLYOFFICE, whose own list is 3DPARTYLICENSE.txt.
"""
import json
import subprocess
import sys
from datetime import date
from pathlib import Path

go, vendor, dist = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
root = Path(__file__).resolve().parent.parent
lock = json.loads((root / 'engine-next/LOCK.json').read_text(encoding='utf-8'))
version = (root / 'VERSION').read_text(encoding='utf-8').strip()
tag = (root / 'TAG.txt').read_text(encoding='utf-8').split()[-1]

(dist / 'NOTICE.txt').write_text(f"""Roshem Office {version}

Based on ONLYOFFICE Docs, the original software developed by Ascensio System SIA.
Copyright (C) Ascensio System SIA, 2009-2026

This is a modified version, last modified on {date.today():%Y-%m-%d}. Added: systems of notes, the Roshem page layout,
search and text tools, a local server and a window of its own. Removed: parts that are not in use, among them
converters of file formats that the program does not open. The page layout engine of Roshem is included with its source, under the
same licence, twice: {(root / 'ENGINE.txt').read_text(encoding='utf-8').split()[0]}, and {lock['version']} (commit {lock['commit'][:7]}). So are the libraries that Roshem shares between its programs (src/shared/lib).
Copyright (C) 2026 YYA_STAR, for the additions and the changes

This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General
Public License version 3, with the additional terms that ONLYOFFICE added to it. See LICENSE-ONLYOFFICE.txt.
It is distributed WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A
PARTICULAR PURPOSE.

Icons, illustrations and texts of ONLYOFFICE are licensed under Creative Commons Attribution-ShareAlike 4.0
International: https://creativecommons.org/licenses/by-sa/4.0/legalcode
ONLYOFFICE is a trademark of Ascensio System SIA. Roshem Office is not made or endorsed by Ascensio System SIA.

Source code
  The changes and the additions: Roshem-Office-source-{version}.zip, given together with the installer, and
    https://github.com/yya-star/roshem-office-app
  ONLYOFFICE, unmodified, version {tag}:
    https://github.com/ONLYOFFICE/web-apps/tree/{tag}
    https://github.com/ONLYOFFICE/sdkjs/tree/{tag}
    https://github.com/ONLYOFFICE/core/tree/{tag}

Other components: 3DPARTYLICENSE.txt (of ONLYOFFICE), COMPONENTS.txt (all the others), and the fonts folder.
""", encoding='utf-8')


def module(name):
    out = subprocess.run([go, 'list', '-m', '-f', '{{.Dir}}|{{.Version}}', name], cwd=root / 'src/host', check=True, capture_output=True, encoding='utf-8')
    path, number = out.stdout.strip().split('|')
    return Path(path), number


wails, wails_number = module('github.com/wailsapp/wails/v3')
ole, ole_number = module('github.com/go-ole/go-ole')
system, system_number = module('golang.org/x/sys')
goroot = Path(subprocess.run([go, 'env', 'GOROOT'], check=True, capture_output=True, encoding='utf-8').stdout.strip())
parts = [
    (f'Wails {wails_number} (https://wails.io)', wails / 'LICENSE'),
    ('WebView2 loader, part of Wails', wails / 'internal/webview2/webviewloader/LICENSE'),
    ('go-common-file-dialog, part of Wails', wails / 'internal/go-common-file-dialog/LICENSE'),
    (f'go-ole {ole_number} (https://github.com/go-ole/go-ole)', ole / 'LICENSE'),
    (f'golang.org/x/sys {system_number}', system / 'LICENSE'),
    ('The Go runtime and standard library (https://go.dev)', goroot / 'LICENSE'),
    ('Fonts, and the libraries of the page layout', vendor / 'NOTICES.md'),
    ('Floating UI', vendor / 'floating-ui-LICENSE.txt'),
    ('SIL Open Font License 1.1: David Libre, Frank Ruhl Libre, Noto Serif Hebrew, Noto Rashi Hebrew', vendor / 'OFL-1.1.txt'),
    ('SIL Open Font License 1.1: Mekorot', vendor / 'mekorot-OFL.txt'),
    ('Taamey Frank CLM: the font exception', vendor / 'fonts-src/taamey-frank-clm/LICENSE'),
    ('Taamey Frank CLM: GNU General Public License 2', vendor / 'GPL-2.0.txt'),
]
line = '=' * 100
(dist / 'COMPONENTS.txt').write_text(
    '\n\n'.join(f'{line}\n{name}\n{line}\n\n{path.read_text(encoding="utf-8", errors="replace").strip()}' for name, path in parts) + '\n', encoding='utf-8')
