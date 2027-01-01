// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

// הכתובות שהעורך פונה אליהן כשהוא עובד מול שרת מסמכים: העלאת תמונה, והמרה לצורך הדפסה והורדה

var imageTypes = map[string]string{"image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/bmp": "bmp", "image/webp": "webp", "image/svg+xml": "svg", "image/x-emf": "emf", "image/x-wmf": "wmf"}
var imageNumber = regexp.MustCompile(`^image(\d+)\.`)

// addImage שומר תמונה בתיקיית המסמך ומחזיר את השם שלה, כמו שהוא נרשם במסמך: media/image7.png
func (d *document) addImage(data []byte) (string, error) {
	kind := http.DetectContentType(data)
	ext, ok := imageTypes[strings.Split(kind, ";")[0]]
	if !ok && strings.Contains(string(data[:min(len(data), 512)]), "<svg") {
		ext, ok = "svg", true
	}
	if !ok {
		return "", errors.New("סוג התמונה לא נתמך")
	}
	dir := filepath.Join(d.dir, "media")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	last := 0
	files, _ := os.ReadDir(dir)
	for _, f := range files {
		if m := imageNumber.FindStringSubmatch(f.Name()); m != nil {
			if n, _ := strconv.Atoi(m[1]); n > last {
				last = n
			}
		}
	}
	name := fmt.Sprintf("image%d.%s", last+1, ext)
	return "media/" + name, os.WriteFile(filepath.Join(dir, name), data, 0o600)
}

func (h *host) upload(w http.ResponseWriter, r *http.Request) {
	d := h.doc(r)
	if d == nil {
		http.NotFound(w, r)
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 100<<20))
	if err != nil {
		fail(w, err)
		return
	}
	name, err := d.addImage(data)
	if err != nil {
		http.Error(w, err.Error(), http.StatusUnsupportedMediaType)
		return
	}
	reply(w, map[string]string{name: "/api/doc/" + d.id + "/" + name})
}

const formatPDF, formatPDFA, formatPages = 0x0201, 0x0209, 0x2004

var formats = map[int]string{0x0041: "docx", 0x0043: "odt", 0x0044: "rtf", 0x0045: "txt", 0x0046: "html", 0x0048: "epub", 0x0049: "fb2", 0x004b: "docm", 0x004c: "dotx", 0x004f: "ott", 0x005c: "md", formatPDF: "pdf", formatPDFA: "pdf"}

// downloadAs מקבל את המסמך בחלקים, ממיר, ומחזיר כתובת של הקובץ המוכן. ל־PDF העורך שולח את העמודים כמו שהוא
// מצייר אותם, ולכן ההדפסה זהה למה שעל המסך
func (h *host) downloadAs(w http.ResponseWriter, r *http.Request) {
	d := h.doc(r)
	if d == nil {
		http.NotFound(w, r)
		return
	}
	var cmd struct {
		C       string          `json:"c"`
		Format  int             `json:"outputformat"`
		Title   string          `json:"title"`
		Type    int             `json:"savetype"`
		Key     string          `json:"savekey"`
		Inline  int             `json:"inline"`
		Options json.RawMessage `json:"jsonparams"`
	}
	failed := func(err error) {
		fmt.Fprintln(os.Stderr, "downloadas:", err)
		reply(w, map[string]any{"type": cmd.C, "status": "err", "data": -80})
	}
	if err := json.Unmarshal([]byte(r.URL.Query().Get("cmd")), &cmd); err != nil {
		failed(err)
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxFile))
	if err != nil {
		failed(err)
		return
	}
	const partStart, part, complete, completeAll = 0, 1, 2, 3
	if cmd.Type != completeAll {
		h.mu.Lock()
		if cmd.Type == partStart {
			cmd.Key = secret()
		}
		h.parts[cmd.Key] = append(h.parts[cmd.Key], data...)
		data = h.parts[cmd.Key]
		if cmd.Type == complete {
			delete(h.parts, cmd.Key)
		}
		h.mu.Unlock()
		if cmd.Type != complete {
			reply(w, map[string]any{"type": cmd.C, "status": "ok", "data": cmd.Key})
			return
		}
	}
	ext, ok := formats[cmd.Format]
	if !ok || cmd.C != "save" {
		failed(fmt.Errorf("unsupported: %s %d", cmd.C, cmd.Format))
		return
	}
	job := secret()
	// לממיר דרושה תיקיית media ליד הקובץ, ולכן הקבצים בתיקיית המסמך
	from, to := filepath.Join(d.dir, job+".bin"), filepath.Join(d.dir, job+"."+ext)
	defer os.Remove(from)
	t := task{From: from, To: to, FormatTo: cmd.Format, Options: string(cmd.Options)}
	if ext == "pdf" {
		t.FormatFrom = formatPages
	}
	if err = os.WriteFile(from, data, 0o600); err == nil {
		err = h.run(t)
	}
	if err != nil {
		failed(err)
		return
	}
	address := "/api/doc/" + d.id + "/file/" + job + "." + ext
	if cmd.Inline == 0 {
		name := strings.TrimSuffix(filepath.Base(d.name), filepath.Ext(d.name)) + "." + ext
		h.mu.Lock()
		h.titles[job+"."+ext] = name
		h.mu.Unlock()
	}
	reply(w, map[string]any{"type": cmd.C, "status": "ok", "data": address, "filetype": ext})
}

var jobName = regexp.MustCompile(`^[0-9a-f]{32}\.[a-z0-9]{2,4}$`)

func (h *host) file(w http.ResponseWriter, r *http.Request) {
	d, name := h.doc(r), r.PathValue("file")
	if d == nil || !jobName.MatchString(name) {
		http.NotFound(w, r)
		return
	}
	h.mu.Lock()
	title := h.titles[name]
	h.mu.Unlock()
	if title != "" {
		w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": title}))
	}
	http.ServeFile(w, r, filepath.Join(d.dir, name))
}
