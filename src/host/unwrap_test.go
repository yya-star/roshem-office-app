// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"archive/zip"
	"bytes"
	"io"
	"testing"
)

func TestUnwrap(t *testing.T) {
	const doc = `<w:p><w:customXml w:uri="a/b" w:element="c"><w:customXmlPr w:x="1/2"/><w:t>א</w:t></w:customXml><w:t>ב</w:t>` +
		`<w:customXml w:element="d"><w:customXmlPr><w:attr/></w:customXmlPr><w:t>ג</w:t></w:customXml><w:customXmlInsRangeStart w:id="1"/></w:p>`
	const want = `<w:p><w:t>א</w:t><w:t>ב</w:t><w:t>ג</w:t><w:customXmlInsRangeStart w:id="1"/></w:p>`
	var b bytes.Buffer
	w := zip.NewWriter(&b)
	for _, n := range []string{"word/document.xml", "customXml/item1.xml"} {
		p, _ := w.Create(n)
		p.Write([]byte(doc))
	}
	w.Close()
	out := unwrap(b.Bytes())
	z, err := zip.NewReader(bytes.NewReader(out), int64(len(out)))
	if err != nil {
		t.Fatal(err)
	}
	for i, expect := range []string{want, doc} {
		r, _ := z.File[i].Open()
		got, _ := io.ReadAll(r)
		if string(got) != expect {
			t.Errorf("%s: %s", z.File[i].Name, got)
		}
	}
	if plain := []byte("not a zip"); !bytes.Equal(unwrap(plain), plain) {
		t.Error("a file that is not a zip was changed")
	}
}
