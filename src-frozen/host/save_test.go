// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestChangedOutside(t *testing.T) {
	path := filepath.Join(t.TempDir(), "חיבור.docx")
	write := func(text string) {
		if err := os.WriteFile(path, []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write("one")
	d := knowing(&document{path: path}, []byte("one"))
	if changedOutside(d) {
		t.Fatal("the file is as it was read")
	}
	write("one") // רק התאריך השתנה
	if changedOutside(d) {
		t.Fatal("the same content is not a change")
	}
	write("two")
	if !changedOutside(d) {
		t.Fatal("another program wrote to the file")
	}
	os.Remove(path)
	if changedOutside(d) || changedOutside(&document{}) || changedOutside(&document{path: path}) {
		t.Fatal("nothing to lose")
	}
}

func TestWriteWhole(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "חיבור.docx")
	os.WriteFile(path, []byte("one"), 0o600)
	held, err := os.Open(path) // בלי הרשאה להחליף, כמו תוכנה אחרת שמחזיקה את הקובץ
	if err != nil {
		t.Fatal(err)
	}
	err = writeWhole(path, []byte("two"))
	held.Close()
	files, _ := os.ReadDir(dir)
	if err == nil || len(files) != 1 {
		t.Fatal("a failed save left its file behind", err, len(files))
	}
	if err := writeWhole(path, []byte("two")); err != nil {
		t.Fatal(err)
	}
}

func TestLost(t *testing.T) {
	h := &host{}
	if h.lost() != "" {
		t.Fatal("nothing was open")
	}
	h.show(&document{id: "a"})
	if h.lost() != "" {
		t.Fatal("a file that fails right away would come back for ever")
	}
	h.since = h.since.Add(-2 * time.Minute)
	if h.lost() != "a" {
		t.Fatal("the open document")
	}
}

func TestDraftsOffered(t *testing.T) {
	base := t.TempDir()
	h := &host{base: base, work: filepath.Join(base, "run-this")}
	other := filepath.Join(base, "run-other")
	os.MkdirAll(filepath.Join(base, "drafts"), 0o700)
	for id, run := range map[string]string{"mine": h.work, "theirs": other, "old": filepath.Join(base, "run-ended")} {
		if id != "old" {
			os.Mkdir(run, 0o700)
			os.WriteFile(filepath.Join(run, "lock"), nil, 0o600)
		}
		data, _ := json.Marshal(draft{ID: id, Run: run})
		os.WriteFile(h.draftFile(id, ".json"), data, 0o600)
	}
	got := map[string]bool{}
	for _, d := range h.drafts() {
		got[d.ID] = true
	}
	if !got["mine"] || !got["old"] || got["theirs"] {
		t.Error("what crashed here and what was left are offered, and not what is open in another window", got)
	}
}
