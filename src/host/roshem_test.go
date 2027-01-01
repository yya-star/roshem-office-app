// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"archive/zip"
	"bytes"
	"testing"
)

func zipped(t *testing.T, files map[string]string) []byte {
	t.Helper()
	var out bytes.Buffer
	w := zip.NewWriter(&out)
	for name, text := range files {
		p, err := w.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		p.Write([]byte(text))
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

func TestFromRoshem(t *testing.T) {
	list, meta := `<w:bookmarkStart w:id="3" w:name="n_ab"/>`, `<ktavya xmlns="urn:ktavya:meta">{}</ktavya>`
	for _, c := range []struct {
		name  string
		files map[string]string
		want  bool
	}{
		{"סגנון של רושם", map[string]string{"word/styles.xml": `<w:style><w:name w:val="כתביא – הערות א׳"/></w:style>`, "customXml/item1.xml": meta}, true},
		{"סגנון בשם הישן בלבד", map[string]string{"word/styles.xml": `<w:style><w:name w:val="כתביא – הערות א׳"/></w:style>`}, false},
		{"רשימה בסוף", map[string]string{"word/document.xml": list, "customXml/item1.xml": meta}, true},
		{"סימנייה דומה במסמך אחר", map[string]string{"word/document.xml": list}, false},
		{"כבר הומר", map[string]string{"word/styles.xml": `<w:name w:val="רושם – הערות א׳"/>`, "word/document.xml": `<w:p/>`, "customXml/item1.xml": meta}, false},
	} {
		if got := fromRoshem(zipped(t, c.files)); got != c.want {
			t.Errorf("%s: %v", c.name, got)
		}
	}
	if fromRoshem([]byte("not a zip")) {
		t.Error("קובץ שאינו Word")
	}
}
