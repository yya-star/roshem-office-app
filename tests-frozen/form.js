// טופס העיצוב של העימוד: בחירה לפי השם שלצד השדה, בלשונית שהוא נמצא בה
module.exports = pane => ({
  /** @param {string} tab @param {string} label @param {any} value @param {string} [system] שם המערכת, בלשונית ההערות */
  set: (tab, label, value, system) =>
    pane.evaluate(
      (tab, label, value, system) => {
        document.querySelector(`#form [data-tab=${tab}]`).click()
        if (system) [...document.querySelectorAll('#fields .pick button')].find(b => b.textContent === system)?.click()
        const l = [...document.querySelectorAll('#fields label')].find(x => x.textContent.startsWith(label))
        if (!l) throw new Error('no field: ' + label)
        const f = l.querySelector('select, input')
        f.type === 'checkbox' ? (f.checked = value) : (f.value = value)
        f.onchange()
      },
      tab, label, value, system
    ),
  /** השמות של כל השדות בלשונית */
  names: tab => pane.evaluate(tab => (document.querySelector(`#form [data-tab=${tab}]`).click(), [...document.querySelectorAll('#fields label')].map(l => l.firstChild.textContent)), tab)
})
