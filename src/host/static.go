// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"mime"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// הסוגים לא נלקחים מהרישום של Windows, כי תוכנות אחרות משנות אותם שם
func init() {
	for ext, kind := range map[string]string{".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".html": "text/html; charset=utf-8"} {
		mime.AddExtensionType(ext, kind)
	}
}

// packed מגיש תיקייה שחלק מהקבצים בה שמורים דחוסים (src/slim.py). הדפדפן פותח אותם בעצמו
func packed(dir string) http.Handler {
	plain := http.FileServer(http.Dir(dir))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := path.Clean("/" + r.URL.Path)
		if strings.HasSuffix(r.URL.Path, "/") {
			name = path.Join(name, "index.html")
		}
		full := filepath.Join(dir, filepath.FromSlash(name))
		if _, err := os.Stat(full); err == nil {
			plain.ServeHTTP(w, r)
			return
		}
		f, err := os.Open(full + ".gz")
		if err != nil {
			plain.ServeHTTP(w, r)
			return
		}
		defer f.Close()
		st, err := f.Stat()
		if err != nil {
			fail(w, err)
			return
		}
		kind := mime.TypeByExtension(path.Ext(name))
		if kind == "" {
			kind = "application/octet-stream"
		}
		w.Header().Set("Content-Type", kind)
		w.Header().Set("Content-Encoding", "gzip")
		http.ServeContent(w, r, "", st.ModTime(), f)
	})
}
