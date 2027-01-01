// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestSearchFolder(t *testing.T) {
	dir := t.TempDir()
	put := func(name string, data []byte) {
		p := filepath.Join(dir, name)
		os.MkdirAll(filepath.Dir(p), 0o700)
		if err := os.WriteFile(p, data, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	word := func(body, notes string) []byte {
		return zipped(t, map[string]string{"word/document.xml": body, "word/footnotes.xml": notes})
	}
	put("סימן א.docx", word(`<w:p><w:r><w:t>שָׁלוֹם </w:t></w:r><w:r><w:tab/><w:t xml:space="preserve">רב &amp; ברכה</w:t></w:r></w:p><w:p><w:r><w:t>שלום רב</w:t></w:r></w:p>`, `<w:p><w:t>הערה: שלום רב</w:t></w:p>`))
	put("חלק ב/סימן ב.ktav", []byte(`{"format":"ktav-yad","doc":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"אמר רש״י "},{"type":"note","content":[{"type":"text","text":"שלום רב"}]}]}]}}`))
	put("~$סימן א.docx", []byte("temp"))
	put("שבור.docx", []byte("not a zip"))
	put("אחר.txt", []byte("שלום רב"))

	found, unread, err := searchFolder(dir, "שלום רב")
	if err != nil || len(found) != 2 {
		t.Fatalf("נמצאו %v, %v", found, err)
	}
	if a := found[0]; a.Name != "סימן א" || a.Count != 3 || !a.Places[2].Note || a.Places[2].Before != "הערה: " || a.Places[0].After != " & ברכה" {
		t.Errorf("%+v", a)
	}
	if b := found[1]; b.Name != "סימן ב" || b.Dir != "חלק ב" || b.Count != 1 || !b.Places[0].Note {
		t.Errorf("%+v", b)
	}
	if len(unread) != 1 || unread[0] != "שבור.docx" {
		t.Errorf("לא נקראו: %v", unread)
	}
	if none, left, _ := searchFolder(t.TempDir(), "שלום"); none == nil || left == nil {
		t.Error("בתיקייה ריקה חוזרות רשימות ריקות")
	}
	if found, _, _ := searchFolder(dir, `רש"י`); len(found) != 1 {
		t.Errorf("סוג המרכאות: %v", found)
	}
	if found, _, err := searchFolder(dir, `(.*`); err != nil || len(found) != 0 {
		t.Errorf("תווים מיוחדים הם טקסט: %v %v", found, err)
	}
}
