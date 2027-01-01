# SPDX-License-Identifier: AGPL-3.0-only
"""Take out of the converter and the editor what Roshem Office never uses, and store the editor's files compressed.

    python slim.py <dist>

x2t.exe is linked to a library for every format it knows, so a library cannot simply be left out. Those of the formats that
Roshem does not open are replaced by a library with the same exports, which do nothing.
"""
import gzip
import shutil
import struct
import sys
from pathlib import Path

DIST = Path(sys.argv[1])
CONVERTER, EDITORS = DIST / 'converter', DIST / 'editors'
# תבניות שרושם לא פותח: PDF כמסמך לעריכה, ספרים אלקטרוניים, מסמכי Apple והאנגול, וחתימות. וגם מנוע ה־JavaScript של הממיר:
# עימוד ל־PDF נעשה בעורך עצמו, והממיר רק כותב אותו
UNUSED = ['doctrenderer', 'DocxRenderer', 'DjVuFile', 'EpubFile', 'Fb2File', 'HWPFile', 'IWorkFile', 'OFDFile', 'XpsFile', 'ooxmlsignature']
# הממשק לטלפון, מציג ה־PDF, הטפסים וקובצי הניפוי
UNUSED_EDITOR = ['web-apps/apps/documenteditor/mobile', 'web-apps/apps/documenteditor/embed', 'web-apps/apps/documenteditor/forms', 'sdkjs/pdf', 'sdkjs/visio']
PACKED = {'.js', '.css', '.json', '.svg', '.html', '.wasm', '.bin', '.htm', '.txt', '.xml'}


class Library:
    """The parts of a 64-bit Windows library that are needed here."""

    def __init__(self, path):
        d = self.data = path.read_bytes()
        pe = struct.unpack_from('<I', d, 0x3C)[0]
        count, size = struct.unpack_from('<H', d, pe + 6)[0], struct.unpack_from('<H', d, pe + 20)[0]
        self.sections = [struct.unpack_from('<8sIIII', d, pe + 24 + size + 40 * i) for i in range(count)]
        self.dirs = [struct.unpack_from('<II', d, pe + 24 + 112 + 8 * i) for i in range(16)]

    def offset(self, rva):
        return next(rva - va + raw for _, vs, va, rs, raw in self.sections if va <= rva < va + max(vs, rs))

    def text(self, rva):
        at = self.offset(rva)
        return self.data[at:self.data.index(b'\0', at)]

    def imports(self):
        """{library: [names]}, only of UNUSED"""
        out, at = {}, self.offset(self.dirs[1][0])
        while (row := struct.unpack_from('<5I', self.data, at))[3]:
            names, k = [], self.offset(row[0])
            at += 20
            if self.text(row[3]).decode()[:-4] not in UNUSED:
                continue
            while thunk := struct.unpack_from('<Q', self.data, k)[0]:
                if thunk >> 63:
                    raise SystemExit(f'{self.text(row[3])}: import by number')
                names.append(self.text((thunk & 0x7FFFFFFF) + 2))
                k += 8
            out[self.text(row[3]).decode().lower()] = names
        return out

    def export(self, name):
        at = self.offset(self.dirs[0][0])
        count, funcs, names, order = struct.unpack_from('<I', self.data, at + 24)[0], *struct.unpack_from('<3I', self.data, at + 28)
        for i in range(count):
            if self.text(struct.unpack_from('<I', self.data, self.offset(names) + 4 * i)[0]) == name:
                k = struct.unpack_from('<H', self.data, self.offset(order) + 2 * i)[0]
                return self.offset(struct.unpack_from('<I', self.data, self.offset(funcs) + 4 * k)[0])


def write_library(path, names, payload, code):
    """A library whose exports all lead to the start of payload."""
    page, base = 0x1000, 0x1000
    pad = lambda b, n: b + b'\0' * (-len(b) % n)
    body = pad(payload, 16)
    names = sorted(names)
    start = base + len(body)
    table = start + 40
    strings, text = [], b''
    text_at = table + 10 * len(names)
    for n in names:
        strings.append(text_at + len(text))
        text += n + b'\0'
    title = text_at + len(text)
    text += path.name.encode() + b'\0'
    count = len(names)
    body += struct.pack('<IIHHIIIIIII', 0, 0, 0, 0, title, 1, count, count, table, table + 4 * count, table + 8 * count)
    body += struct.pack(f'<{count}I', *[base] * count) + struct.pack(f'<{count}I', *strings) + struct.pack(f'<{count}H', *range(count)) + text
    raw, size = pad(body, 512), -(-(base + len(body)) // page) * page
    head = b'MZ' + b'\0' * 58 + struct.pack('<I', 64)
    head += b'PE\0\0' + struct.pack('<HHIIIHH', 0x8664, 1, 0, 0, 0, 240, 0x2022)
    head += struct.pack('<HBBIIIIIQIIHHHHHHIIIIHHQQQQII', 0x20B, 14, 0, len(raw), 0, 0, 0, base, 0x180000000, page, 512, 6, 0, 0, 0, 6, 0, 0, size, 512, 0,
                        2, 0x160, 1 << 20, page, 1 << 20, page, 0, 16)
    head += struct.pack('<II', start, len(body) - (start - base)) + b'\0' * 120
    head += struct.pack('<8sIIIIIIHHI', b'.text' if code else b'.rdata', len(body), base, len(raw), 512, 0, 0, 0, 0, 0x60000020 if code else 0x40000040)
    path.write_bytes(pad(head, 512) + raw)


def small_icu(path):
    """From ICU's data the converter uses only the character tables; dates, currencies and languages are left out."""
    lib = Library(path)
    name = path.stem.encode() + b'_dat'
    d, at = lib.data, lib.export(name)
    header = struct.unpack_from('<H', d, at)[0]
    toc = at + header
    count = struct.unpack_from('<I', d, toc)[0]
    rows = [struct.unpack_from('<II', d, toc + 4 + 8 * i) for i in range(count)]
    if d[at + 12:at + 16] != b'CmnD':
        raise SystemExit('icudt: not a data package')
    end = lib.offset(lib.sections[0][2]) + lib.sections[0][1]
    items = []
    for i, (n, o) in enumerate(rows):
        title = d[toc + n:d.index(b'\0', toc + n)]
        stop = toc + rows[i + 1][1] if i + 1 < count else end
        if title.endswith((b'.cnv', b'cnvalias.icu')):
            items.append((title, d[toc + o:stop]))
    names, blob = b'', b''
    first = 4 + 8 * len(items)
    offsets = []
    for title, _ in items:
        offsets.append(first + len(names))
        names += title + b'\0'
    data_at = -(-(first + len(names) + header) // 16) * 16 - header
    table = struct.pack('<I', len(items))
    for (title, data), n in zip(items, offsets):
        table += struct.pack('<II', n, data_at + len(blob))
        blob += data + b'\0' * (-len(data) % 16)
    package = (table + names).ljust(data_at, b'\0') + blob
    write_library(path, [name], d[at:at + header] + package, False)


def converter():
    wanted = {}
    libraries = [CONVERTER / 'x2t.exe', *CONVERTER.glob('*.dll')]
    keep = [p for p in libraries if p.stem not in UNUSED]
    for p in keep:
        if p.name != 'icudt74.dll':
            for lib, names in Library(p).imports().items():
                wanted.setdefault(lib, set()).update(names)
    for name in UNUSED:
        path = CONVERTER / f'{name}.dll'
        # xor eax, eax; ret
        write_library(path, wanted[path.name.lower()], b'\x31\xc0\xc3', True)
    small_icu(CONVERTER / 'icudt74.dll')
    for name in ('icudtl.dat', 'icudtl_extra.dat', 'DoctRenderer.config', 'package.config'):
        (CONVERTER / name).unlink(missing_ok=True)


def editors():
    for name in UNUSED_EDITOR:
        shutil.rmtree(EDITORS / name, ignore_errors=True)
    for f in [*EDITORS.rglob('*'), *(DIST / 'pane').rglob('*')]:
        if not f.is_file():
            continue
        if f.suffix == '.map':
            f.unlink()
        elif f.suffix in PACKED and f.stat().st_size > 1024:
            data = f.read_bytes()
            packed = gzip.compress(data, 9, mtime=0)
            if len(packed) < len(data) * 0.9:
                f.with_name(f.name + '.gz').write_bytes(packed)
                f.unlink()


# מי שכבר עבר כאן לא עובר שוב
if (CONVERTER / 'icudtl.dat').exists():
    converter()
editors()
for part in sorted(DIST.iterdir()):
    size = sum(x.stat().st_size for x in part.rglob('*') if x.is_file()) if part.is_dir() else part.stat().st_size
    if size > 200000:
        print(f'{part.name}: {size / 2**20:.1f} MB')
