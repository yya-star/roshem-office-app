// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const (
	testRels  = `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`
	testTypes = `<Types/>`
	testMain  = `<w:document><w:body><w:p/></w:body></w:document>`
)

func TestCheckDocx(t *testing.T) {
	file := func(change map[string]string) []byte {
		files := map[string]string{"[Content_Types].xml": testTypes, "_rels/.rels": testRels, "word/document.xml": testMain}
		for name, text := range change {
			if files[name] = text; text == "" {
				delete(files, name)
			}
		}
		return zipped(t, files)
	}
	good := file(nil)
	notes := file(map[string]string{"word/footnotes.xml": strings.Repeat("א", 300)})
	// בתים שהתחלפו בתוך חלק אחד, כשהארכיון עצמו נראה שלם
	at := bytes.Index(notes, []byte("word/footnotes.xml")) + len("word/footnotes.xml")
	copy(notes[at:], "\x55\x55\x55\x55")
	locked := append([]byte("\xD0\xCF\x11\xE0"), encrypted...)

	for _, c := range []struct {
		name string
		data []byte
		want error
	}{
		{"תקין", good, nil},
		{"מסמך ראשי בשם אחר", file(map[string]string{"word/document.xml": "", "word/document2.xml": testMain, "_rels/.rels": strings.Replace(testRels, "word/document", "/word/document2", 1)}), nil},
		{"תקן strict", file(map[string]string{"_rels/.rels": strings.Replace(testRels, "http://schemas.openxmlformats.org/officeDocument/2006", "http://purl.oclc.org/ooxml/officeDocument", 1)}), nil},
		{"קווים נטויים הפוכים", file(map[string]string{"word/document.xml": "", `word\document.xml`: testMain}), nil},
		{"UTF-16", file(map[string]string{"word/document.xml": "\xFF\xFE<\x00"}), nil},
		{"RTF ששמו docx", []byte(`{\rtf1 a}`), nil},
		{"התחלה של ארכיון", append([]byte("PK\x03\x04"), bytes.Repeat([]byte{7}, 400)...), errDamaged},
		{"טקסט", []byte("not a document"), errDamaged},
		{"ריק", nil, errDamaged},
		{"חתוך", good[:len(good)/2], errDamaged},
		{"בלי המסמך הראשי", file(map[string]string{"word/document.xml": ""}), errDamaged},
		{"בלי קשרים", file(map[string]string{"_rels/.rels": ""}), errDamaged},
		{"בלי סוגי התוכן", file(map[string]string{"[Content_Types].xml": ""}), errDamaged},
		{"מסמך ראשי קטוע", file(map[string]string{"word/document.xml": testMain[:30]}), errDamaged},
		{"הערות פגומות", notes, errDamaged},
		{"סיסמה", locked, errLocked},
	} {
		if err := checkDocx(c.data); !errors.Is(err, c.want) {
			t.Errorf("%s: %v", c.name, err)
		}
	}
}

// גם קובץ של רושם, שמחכה להמרה בחלון, נבדק לפני שהוא נפתח
func TestDamagedIsNotOpened(t *testing.T) {
	h := &host{base: t.TempDir(), work: t.TempDir(), docs: map[string]*document{}}
	file := filepath.Join(t.TempDir(), "x.docx")
	for _, data := range [][]byte{
		[]byte("not a document"),
		zipped(t, map[string]string{"word/styles.xml": `<w:name w:val="כתביא – הערות א׳"/>`, "customXml/item1.xml": `<ktavya xmlns="urn:ktavya:meta">{}</ktavya>`}),
	} {
		if err := os.WriteFile(file, data, 0o600); err != nil {
			t.Fatal(err)
		}
		if _, err := h.openPath(file); !errors.Is(err, errDamaged) {
			t.Fatal(err)
		}
		if after, _ := os.ReadFile(file); !bytes.Equal(after, data) || len(h.docs) != 0 || len(h.recents()) != 0 {
			t.Fatal("something was changed or opened")
		}
	}
}
