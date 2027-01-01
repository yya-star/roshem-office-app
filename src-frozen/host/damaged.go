// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"errors"
	"io"
	"path"
	"regexp"
	"strings"
)

// הממיר לא מדווח על docx פגום: הוא מחזיר הצלחה ומסמך ריק או חלקי, והשמירה הייתה כותבת אותו על הקובץ.
// לכן הקובץ נבדק לפני ההמרה

var (
	errDamaged = errors.New("הקובץ פגום, או שאינו מסמך Word. הוא נשאר כמו שהיה")
	errLocked  = errors.New("הקובץ מוגן בסיסמה, ורושם לא פותח קבצים כאלה. אפשר להסיר את הסיסמה ב־Word ולפתוח שוב")

	mainEnd = regexp.MustCompile(`</(?:[\w.-]+:)?document\s*>`)
	// כך כתוב השם בתוך קובץ מוצפן, ב־UTF-16
	encrypted = []byte("E\x00n\x00c\x00r\x00y\x00p\x00t\x00e\x00d\x00P\x00a\x00c\x00k\x00a\x00g\x00e\x00")
)

// checkDocx מחזיר שגיאה כשאי אפשר לקרוא את כל הטקסט של המסמך. תמונה פגומה אינה סיבה לא לפתוח
func checkDocx(data []byte) error {
	if bytes.HasPrefix(data, []byte(`{\rtf`)) {
		return nil // RTF ששמו docx. הממיר מזהה אותו ופותח אותו בשלמותו
	}
	if bytes.HasPrefix(data, []byte("\xD0\xCF\x11\xE0")) && bytes.Contains(data, encrypted) {
		return errLocked
	}
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return errDamaged
	}
	texts := map[string][]byte{}
	for _, f := range z.File {
		name := partName(f.Name)
		if !strings.HasSuffix(name, ".xml") && !strings.HasSuffix(name, ".rels") {
			continue
		}
		r, err := f.Open()
		if err != nil {
			return errDamaged
		}
		keep := io.Discard
		var text bytes.Buffer
		if !strings.HasPrefix(name, "customxml/") {
			keep = &text
		}
		// הקריאה עד הסוף בודקת גם את סכום הביקורת של החלק
		_, err = io.Copy(keep, r)
		r.Close()
		if err != nil {
			return errDamaged
		}
		texts[name] = text.Bytes()
	}
	main, ok := texts[mainPart(texts["_rels/.rels"])]
	if !ok || texts["[content_types].xml"] == nil {
		return errDamaged
	}
	// חלק שנכתב ב־UTF-16 לא נבדק כאן
	if !bytes.HasPrefix(main, []byte("\xFF\xFE")) && !bytes.HasPrefix(main, []byte("\xFE\xFF")) && !mainEnd.Match(main) {
		return errDamaged
	}
	return nil
}

// partName – שמות החלקים אינם תלויים באותיות גדולות, ויש תוכנות שכותבות אותם עם קו נטוי הפוך או בתחילתם
func partName(name string) string {
	return strings.ToLower(strings.TrimPrefix(path.Clean("/"+strings.ReplaceAll(name, `\`, "/")), "/"))
}

// mainPart – השם של המסמך הראשי, כמו שהקובץ מצהיר עליו. לא תמיד word/document.xml
func mainPart(rels []byte) string {
	var list struct {
		Relationship []struct {
			Type   string `xml:",attr"`
			Target string `xml:",attr"`
		}
	}
	if xml.Unmarshal(rels, &list) != nil {
		return ""
	}
	for _, r := range list.Relationship {
		if strings.HasSuffix(r.Type, "/officeDocument") {
			return partName(r.Target)
		}
	}
	return ""
}
