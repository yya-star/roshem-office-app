// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestUserItems(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "searches")
	if list, unread, err := readItems(dir); err != nil || len(list) != 0 || unread != 0 {
		t.Fatal("אין עדיין תיקייה", list, unread, err)
	}
	item := func(id, name, find string) []byte {
		return []byte(`{"format":"roshem-item","v":1,"kind":"search","id":"` + id + `","name":"` + name + `","data":{"find":"` + find + `"}}`)
	}
	names := func() string {
		out := []string{}
		files, _ := os.ReadDir(dir)
		for _, f := range files {
			out = append(out, f.Name())
		}
		return strings.Join(out, ";")
	}
	one, other := item("s1", "ענף: א/ב", "ענף"), item("s1", "ענף: א/ב", "עלה")
	file, err := saveItem(dir, "search", "", "", one)
	if err != nil || names() != "ענף א ב-s1.json" {
		t.Fatal("חדש", file, err, names())
	}
	if _, err := saveItem(dir, "search", "", "", one); !errors.Is(err, errItemChanged) {
		t.Fatal("פריט חדש על קובץ קיים", err)
	}

	// תוכנה אחרת שינתה את הקובץ
	os.WriteFile(filepath.Join(dir, file), other, 0o644)
	for _, stamp := range []string{fingerprint(one), ""} {
		for _, name := range []string{"ענף: א/ב", "אחר"} {
			if _, err := saveItem(dir, "search", file, stamp, item("s1", name, "אבן")); !errors.Is(err, errItemChanged) {
				t.Fatal("נדרס", name, err)
			}
		}
		if err := dropItem(dir, file, stamp); !errors.Is(err, errItemChanged) {
			t.Fatal("נמחק", err)
		}
	}
	list, _, _ := readItems(dir)
	if len(list) != 1 || list[0].Text != string(other) || list[0].Stamp != fingerprint(other) {
		t.Fatal("השינוי של התוכנה האחרת", list)
	}

	if _, err := saveItem(dir, "search", file, list[0].Stamp, one); err != nil {
		t.Fatal(err)
	}
	renamed, err := saveItem(dir, "search", file, fingerprint(one), item("s1", "עלה", "ענף"))
	if err != nil || names() != "עלה-s1.json" {
		t.Fatal("שם חדש", err, names())
	}

	for _, bad := range []string{"", "{", `{"format":"x","kind":"search","id":"a"}`, string(item("../a", "x", "y")), `{"format":"roshem-item","kind":"replacements","id":"a"}`} {
		if _, err := saveItem(dir, "search", "", "", []byte(bad)); !errors.Is(err, errItemBad) {
			t.Error("התקבל", bad, err)
		}
	}
	outside := filepath.Join(filepath.Dir(dir), "x.json")
	os.WriteFile(outside, []byte("{}"), 0o644)
	for _, f := range []string{"../x.json", outside, `..\x.json`, "", "a.txt", "x.json:a.json"} {
		if err := dropItem(dir, f, fingerprint([]byte("{}"))); !errors.Is(err, errItemBad) {
			t.Error("נתיב", f, err)
		}
	}

	// קובץ גדול נשאר ונספר, וקובץ פגום נמסר לחלון
	os.WriteFile(filepath.Join(dir, "big.json"), make([]byte, maxItem+1), 0o644)
	os.WriteFile(filepath.Join(dir, "broken.json"), []byte("{"), 0o644)
	if list, unread, err := readItems(dir); err != nil || len(list) != 2 || unread != 1 {
		t.Fatal(len(list), unread, err)
	}
	if err := dropItem(dir, renamed, fingerprint(item("s1", "עלה", "ענף"))); err != nil || names() != "big.json;broken.json" {
		t.Fatal("מחיקה", err, names())
	}
}
