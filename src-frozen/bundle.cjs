// SPDX-License-Identifier: AGPL-3.0-only
// node bundle.cjs <web-apps/build> <web-apps>: העורך טוען בפתיחה כמאתיים קבצים קטנים, אחד אחד. כאן הם נכתבים לתוך app.js.
// ההגדרות הן של הבנייה הרשמית, והקבצים הבודדים נשארים: מה שנטען אחר כך מחפש אותם
const fs = require('fs'), path = require('path')
const [build, apps] = process.argv.slice(2).map(p => path.resolve(p))
const requirejs = require(path.join(build, 'node_modules/requirejs'))
const { dir, appDir, ...options } = JSON.parse(fs.readFileSync(path.join(build, 'documenteditor.json'), 'utf8')).main.js.requirejs.options
const app = path.join(apps, 'apps/documenteditor/main/app.js'), out = app + '.tmp'
process.chdir(apps)
requirejs.optimize({ ...options, baseUrl: 'apps/', name: 'documenteditor/main/app', out, optimize: 'none', logLevel: 2 }, () => {
  fs.renameSync(out, app)
  console.log('app.js:', (fs.statSync(app).size / 1024) | 0, 'KB')
}, e => {
  console.error(e.message)
  process.exit(1)
})
