// SPDX-License-Identifier: AGPL-3.0-only
// node tests/exeversion.js: פרטי הגרסה שבקובץ התוכנה. בלעדיהם רושם אופיס לא מופיע ב"פתח באמצעות" של Windows
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process')
let bad = 0
const ok = (name, v, more = '') => { console.log((v ? 'ok   ' : 'FAIL ') + name, v ? '' : JSON.stringify(more).slice(0, 900)); if (!v) bad++ }
const root = path.join(__dirname, '..'), exe = path.join(process.env.ROSHEM_DIST || path.join(root, 'dist'), 'roshem-office.exe')
const version = fs.readFileSync(path.join(root, 'VERSION'), 'utf8').trim(), name = 'רושם אופיס'
const want = { FileDescription: name, ProductName: name, FileVersion: version, ProductVersion: version }
if (process.platform === 'win32') {
  // כמו ש־Windows עצמו קורא אותם. ב־base64, כי הפלט של PowerShell אינו תמיד UTF-8
  const ask = `$v = (Get-Item -LiteralPath $env:EXE).VersionInfo; $t = (${Object.keys(want).map(k => '$v.' + k).join(', ')}) -join '|'
    [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($t))`
  const r = spawnSync('powershell', ['-NoProfile', '-Command', ask], { encoding: 'utf8', env: { ...process.env, EXE: path.resolve(exe) } })
  const got = Buffer.from((r.stdout || '').trim(), 'base64').toString().split('|')
  Object.entries(want).forEach(([k, v], i) => ok(k, got[i] === v, [got, r.stderr]))
} else {
  const raw = fs.readFileSync(exe)
  for (const [k, v] of Object.entries(want)) {
    const key = Buffer.from(k + '\0', 'utf16le'), at = raw.indexOf(key), after = at + key.length
    const text = at < 0 ? '' : raw.subarray(after, after + 200).toString('utf16le').replace(/^\0+/, '').split('\0')[0]
    ok(k, text === v, text)
  }
}
process.exitCode = bad ? 1 : 0
