// SPDX-License-Identifier: AGPL-3.0-only
// node minify.cjs <terser> <file>: הסרת רווחים והערות, חוץ מהודעות הרישיון
const fs = require('fs')
const [, , terser, file] = process.argv
require(terser)
  .minify(fs.readFileSync(file, 'utf8'), { compress: false, mangle: false, format: { comments: /^!|licen[sc]e|copyright/i } })
  .then(r => fs.writeFileSync(file, r.code))
