// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
)

// joinList – כמה קבצים שהמשתמש בחר, כל אחד מוכן כמסמך של העורך. קובץ שלא נפתח חוזר עם הסיבה, והאחרים ממשיכים
func (h *host) joinList(paths []string) []map[string]any {
	out := []map[string]any{}
	for _, p := range paths {
		name := strings.TrimSuffix(filepath.Base(p), filepath.Ext(p))
		d, err := h.load(p)
		if err != nil {
			out = append(out, map[string]any{"name": name, "error": err.Error()})
			continue
		}
		out = append(out, map[string]any{"id": d.id, "name": name, "roshem": d.roshem})
	}
	return out
}

func (h *host) joinPick(w http.ResponseWriter, r *http.Request) {
	d := h.doc(r)
	if d == nil {
		http.NotFound(w, r)
		return
	}
	dir := ""
	if d.path != "" {
		dir = filepath.Dir(d.path)
	}
	reply(w, h.joinList(pickFiles(dir)))
}

// pictures – שמות התמונות של מסמך, כמו שהם רשומים בו
func (h *host) pictures(w http.ResponseWriter, r *http.Request) {
	d := h.doc(r)
	if d == nil {
		http.NotFound(w, r)
		return
	}
	names := []string{}
	files, _ := os.ReadDir(filepath.Join(d.dir, "media"))
	for _, f := range files {
		if mediaName.MatchString(f.Name()) {
			names = append(names, f.Name())
		}
	}
	reply(w, names)
}
