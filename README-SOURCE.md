# רושם אופיס – קוד המקור

הגרסה בקובץ `VERSION`. רישיון: AGPL-3.0 עם התנאים הנוספים של ONLYOFFICE (`LICENSE.txt`), כמו ONLYOFFICE שעליו התוכנה בנויה. זכויות היוצרים ומה ששונה – `NOTICE.txt`.

| תיקייה | מה יש בה |
|---|---|
| `src/addon` | התוספת לעורך: פתיחה ושמירה מקומיות, מערכות הערות, הסמן, קריאת הפסקאות |
| `src/pane` | העמוד המעומד והכתיבה בתוכו |
| `src/ui` | החלון, הלשונית "רושם" ושלושת המצבים |
| `src/host` | התוכנה עצמה (Go): שרת מקומי, חלון, גופנים, המרה, גיבויים |
| `src/installer` | המתקין (NSIS) |
| `engine` | מנוע העימוד של רושם, מהתגית שב־`ENGINE.txt` |
| `tests` | הבדיקות |

## מה לא נמצא כאן, ומאיפה לוקחים
- `upstream/sdkjs` ו־`upstream/web-apps` – המקור הרשמי, בלי שום שינוי, בתגית שב־`TAG.txt`:
  https://github.com/ONLYOFFICE/sdkjs ו־https://github.com/ONLYOFFICE/web-apps
- `app` – התיקייה של ONLYOFFICE Desktop Editors מאותה גרסה. ממנה נלקחים הממיר (`converter`), `fonts/ASC.ttf` והרישיונות. קוד המקור של הממיר, באותה תגית: https://github.com/ONLYOFFICE/core
- `src/bundle.cjs` כותב את הקבצים הקטנים של ממשק העורך לתוך קובץ אחד.
- `src/slim.py` מחליף ספריות של הממיר שלא בשימוש בספריות ריקות.

## בנייה (Windows)
צריך Python 3.12, Node.js, Go 1.26 ומעלה ו־NSIS. קודם בונים את `upstream/web-apps` ואת התלויות של `upstream/sdkjs/build` לפי ההוראות שם, ואחר כך:

    python build.py                  הכול, לתיקייה dist
    python build.py pane host        רק חלקים; לשני אלה לא צריך את upstream ואת app
    python build.py installer        המתקין
    python build.py source           קובץ קוד המקור הזה

הבדיקות משתמשות ב־puppeteer-core וב־Chrome. הנתיב אל puppeteer-core נלקח מהמשתנה `PUPPETEER`, ו־Chrome מ־`CHROME`. מסמכי הבדיקה נוצרים ב־`python tests/make-all.py` (צריך python-docx), ואחר כך:

    node tests/run.js --dist=dist

על כל בקשת מיזוג אל `next` הן רצות ב־GitHub (`.github/workflows/tests.yml`): העורך והממיר מקובץ ההתקנה שפורסם, והחלונית, הממשק והמפעיל מהענף. שינוי ב־`src/addon` או ב־`src/bundle.cjs` לא נבדק שם.
