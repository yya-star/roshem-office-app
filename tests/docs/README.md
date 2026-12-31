<!-- SPDX-License-Identifier: AGPL-3.0-only -->
# מסמכי בדיקה שנשמרים ב־git

`page.doc` ו־`page-word.rtf` הם הפלט של `make-page.py`, שהומר ב־LibreOffice, כי Python לא כותב את הפורמטים האלה. לא נשמרו ב־Word.

    python make-page.py page.docx
    soffice --headless --convert-to doc:"MS Word 97" page.docx
    cp page.docx page-word.docx && soffice --headless --convert-to rtf page-word.docx
