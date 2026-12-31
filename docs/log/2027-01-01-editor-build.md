<!-- SPDX-License-Identifier: AGPL-3.0-only -->
# 1.1.2027 – בניית העורך ב־GitHub (פריט 1ב)

**מה:** `python build.py upstream` מוריד את המקור של ONLYOFFICE בתגית שב־`TAG.txt` ובונה אותו. ב־`tests.yml` העבודה `editor` בונה ממנו את העורך עם `src/addon`, והבדיקות על Windows רצות עליו. המקור הבנוי נשמר במטמון.

**למה:** עד עכשיו הבדיקות רצו על העורך שפורסם, ושינוי ב־`src/addon` או ב־`src/bundle.cjs` לא נבדק.

**שימו לב לסדר:** הסמלים, אחריהם החלק המשותף, ואז העורך. בסדר אחר חסר `formats@2.5x.svg`, או ש־`index.html` נשאר בלי הסמלים המשובצים.
