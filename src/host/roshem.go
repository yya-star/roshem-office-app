// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// קבצים של רושם: ‎.ktav, או מסמך Word שנשמר מרושם, עם ההגדרות שלו, והמערכות בו עוד לא כתובות כמו שהעורך כאן מצפה.
// בלי ההגדרות אין מה להמיר: את השם הישן של הסגנונות העורך מכיר, והוא נשאר כמו בקובץ (note-systems/editor/systems.js).
// ההמרה נעשית בחלון, בקוד של רושם (src/features/roshem-files/pane/import.js), ועד אז המסמך ממתין כאן כמו שהוא

var (
	oldSystem = regexp.MustCompile(`<w:name\s[^>]*w:val="כתביא – `)
	listNote  = regexp.MustCompile(`<w:bookmarkStart\s[^>]*w:name="n_`)
)

func fromRoshem(docx []byte) bool {
	z, err := zip.NewReader(bytes.NewReader(docx), int64(len(docx)))
	if err != nil {
		return false
	}
	old, list, meta := false, false, false
	for _, f := range z.File {
		custom := strings.HasPrefix(f.Name, "customXml/item")
		if !custom && f.Name != "word/styles.xml" && f.Name != "word/document.xml" {
			continue
		}
		r, err := f.Open()
		if err != nil {
			return false
		}
		data, err := io.ReadAll(io.LimitReader(r, maxFile))
		r.Close()
		switch {
		case err != nil:
			return false
		case custom:
			meta = meta || bytes.Contains(data, []byte("urn:ktavya:meta"))
		case f.Name == "word/styles.xml":
			old = oldSystem.Match(data)
		default:
			list = listNote.Match(data)
		}
	}
	return (old || list) && meta
}

// hold מחזיק קובץ של רושם עד שהחלון ימיר אותו
func (h *host) hold(name, path, kind string, data []byte) (*document, error) {
	d := &document{id: secret(), name: name, path: path, roshem: kind}
	d.dir = filepath.Join(h.work, d.id)
	if err := os.Mkdir(d.dir, 0o700); err != nil {
		return nil, err
	}
	if err := os.WriteFile(filepath.Join(d.dir, "roshem"), data, 0o600); err != nil {
		return nil, err
	}
	h.mu.Lock()
	h.docs[d.id] = d
	h.mu.Unlock()
	return d, nil
}

func (h *host) held(d *document) ([]byte, error) { return os.ReadFile(filepath.Join(d.dir, "roshem")) }

// converted מקבל את המסמך המוכן. docx ריק – ההמרה לא הצליחה, ומסמך Word נפתח כמו שהוא
func (h *host) converted(d *document, docx []byte) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.roshem == "" {
		return nil
	}
	if len(docx) == 0 {
		var err error
		if docx, err = h.held(d); err != nil {
			return err
		}
	}
	if err := h.fill(d, ".docx", docx); err != nil {
		return err
	}
	d.roshem = ""
	h.mu.Lock()
	d.ready = true
	h.ring()
	h.mu.Unlock()
	return nil
}

// asDocx – המסמך כמו שהוא עכשיו, כקובץ Word שלא נשמר בדיסק של המשתמש
func (h *host) asDocx(w http.ResponseWriter, r *http.Request) {
	d := h.doc(r)
	if d == nil {
		http.NotFound(w, r)
		return
	}
	bin, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxFile))
	var docx []byte
	if err == nil {
		docx, err = h.toDocx(d, bin, "roshem-copy")
	}
	if err != nil {
		fail(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Write(docx)
}

// הסוגים שהחלון יודע לכתוב בעצמו, ומה שמופיע בחלון השמירה
var copyKinds = map[string]string{"ktav": "חיבור של רושם|*.ktav", "html": "דף אינטרנט|*.html", "md": "Markdown|*.md"}

// saveCopy שומר עותק בסוג אחר, במקום שהמשתמש בוחר
func (h *host) saveCopy(w http.ResponseWriter, r *http.Request) {
	d, kind := h.doc(r), r.PathValue("kind")
	if d == nil || copyKinds[kind] == "" {
		http.NotFound(w, r)
		return
	}
	text, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxFile))
	var head struct{ Format string }
	if kind == "ktav" && err == nil && (json.Unmarshal(text, &head) != nil || head.Format != "ktav-yad") {
		err = errors.New("זה אינו חיבור של רושם")
	}
	if err != nil {
		fail(w, err)
		return
	}
	dir := ""
	if d.path != "" {
		dir = filepath.Dir(d.path)
	}
	path := pickFile(true, strings.TrimSuffix(d.name, filepath.Ext(d.name))+"."+kind, dir)
	if path == "" {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if !strings.EqualFold(filepath.Ext(path), "."+kind) {
		path += "." + kind
	}
	if err := writeWhole(path, text); err != nil {
		fail(w, err)
		return
	}
	reply(w, map[string]string{"name": filepath.Base(path)})
}
