// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestTemplates(t *testing.T) {
	h := &host{templates: filepath.Join(t.TempDir(), "templates")}
	if len(h.templateFiles()) != 0 {
		t.Fatal("not empty")
	}
	body := []byte(`{"kind":"ktav-layout","v":1,"id":"ab12","name":"x"}`)
	if err := h.saveTemplate("ab12", `ספר: "א"/ב..`, body); err != nil {
		t.Fatal(err)
	}
	os.WriteFile(filepath.Join(h.templates, "broken.ktlayout"), []byte("{"), 0o600)
	if l := h.templateFiles(); len(l) != 1 || l[0].id != "ab12" || l[0].text != string(body) {
		t.Fatal(l)
	}
	if err := h.saveTemplate("ab12", "שם אחר", body); err != nil || len(h.templateFiles()) != 1 || len(h.allWithID("ab12")) != 1 {
		t.Fatal("a renamed template was kept twice", err)
	}
	for id, text := range map[string]string{"../x": string(body), "other": string(body), "ab13": `{"id":"ab13"}`} {
		if h.saveTemplate(id, "x", []byte(text)) == nil {
			t.Fatal("saved a bad template", id)
		}
	}
	if h.dropTemplate("ab12"); len(h.templateFiles()) != 0 {
		t.Fatal("not removed")
	}
}
