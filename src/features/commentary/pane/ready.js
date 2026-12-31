// SPDX-License-Identifier: AGPL-3.0-only
// דפים מוכנים לפי ספרים מודפסים. המידות מגיעות מרושם, ונכנסות לכאן כמו תבנית מקובץ
import { PRINTED_PAGES } from 'roshem/doc/readypages.js'
import { defaultSystems, readyLayout } from 'roshem/doc/model.js'
import { roleIndex } from 'roshem/doc/looks.js'

export const READY = Object.fromEntries(Object.entries(PRINTED_PAGES).map(([k, p]) => [k, { name: p.name, base: p.base }]))

export function readyRecord(key) {
  const systems = defaultSystems(),
    roles = roleIndex(systems),
    layout = JSON.parse(JSON.stringify(readyLayout(key, systems))),
    { look } = PRINTED_PAGES[key]
  for (const s of layout.sections) s.roles = (s.systems || []).map(id => roles.get(id)).filter(Boolean)
  // המקום הרביעי בדף מחכה למערכת שהמשתמש יוסיף
  const free = layout.sections.find(s => s.id === 'x4')
  if (free && !free.roles.length) free.roles = [{ role: 'main', n: 1 }]
  return { base: PRINTED_PAGES[key].base, layout, style: { body: { size: look['para.body.size'], lh: look['para.body.lh'], spaceAfter: 0 } } }
}
