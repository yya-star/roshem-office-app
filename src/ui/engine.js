// SPDX-License-Identifier: AGPL-3.0-only
// באיזה מנוע עימוד המסמך מוצג. לכל מנוע יש לחלונית דף משלו (pane/build.py), ורק אחד מהם נטען.
// המנוע החדש הוא ברירת המחדל, גם למסמך שנשמר לפניו. הקודם – רק כשבחרו בו, במסמך או לכל המסמכים
import { pref } from '../shared/prefs.js'

/** @param {string} text הגדרות העימוד שבמסמך @returns {string} הדף של החלונית */
export function paneFor(text) {
  let chosen = ''
  try {
    chosen = JSON.parse(text)?.layoutEngine
  } catch {
    // אין הגדרות, או שאי אפשר לקרוא אותן
  }
  return (chosen || pref('roshem-engine')) === 'previous' ? 'previous.html' : 'index.html'
}
