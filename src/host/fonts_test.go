// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// הגופנים שבמחשב: הקטלוג זהה כשהוא נבנה מהקבצים וכשהוא נבנה ממה שנשמר, וקובץ שהשתנה נקרא שוב
func TestKnownFonts(t *testing.T) {
	list, known := filepath.Join(t.TempDir(), "fonts.txt"), filepath.Join(t.TempDir(), "fonts.bin")
	os.WriteFile(list, []byte("David\n"), 0o600)
	own := t.TempDir()
	open := func(known string) *fontShop {
		at := time.Now()
		s, err := openFontShop(list, filepath.Join(own, "ASC.ttf"), known)
		if err != nil {
			t.Fatal(err)
		}
		t.Log(len(s.faces), "faces", time.Since(at))
		return s
	}
	want := open("").Catalog(true)
	if !bytes.Equal(want, open(known).Catalog(true)) || !bytes.Equal(want, open(known).Catalog(true)) {
		t.Fatal("the saved list gives another catalog")
	}
	all, _ := filepath.Glob(filepath.Join(os.Getenv("WINDIR"), "Fonts", "*.ttf"))
	if len(all) == 0 {
		t.Skip("no fonts")
	}
	data, _ := os.ReadFile(all[0])
	extra := filepath.Join(own, "extra.ttf")
	os.WriteFile(extra, []byte("not a font at all"), 0o600)
	n := len(open(known).faces)
	os.WriteFile(extra, data, 0o600)
	s := open(known)
	if s.Own("extra.ttf") == "" && s.byFile["extra.ttf"] == "" {
		t.Fatal("a font that changed was not read", n, len(s.faces))
	}
	os.WriteFile(known, []byte("broken"), 0o600)
	if len(open(known).faces) != len(s.faces) {
		t.Fatal("a broken list")
	}
}
