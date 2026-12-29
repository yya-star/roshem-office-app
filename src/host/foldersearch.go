// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"archive/zip"
	"encoding/json"
	"html"
	"io"
	"io/fs"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"
)

// חיפוש בכל קובצי Word ורושם שבתיקייה ובתיקיות שבתוכה. הטקסט נקרא ישר מהקובץ, בלי לפתוח אותו בעורך

const (
	searchFiles  = 3000      // יותר מזה היא כנראה לא תיקייה של חיבורים
	searchBig    = 200 << 20 // קובץ גדול מזה לא נקרא
	searchTime   = 60 * time.Second
	searchPlaces = 20 // מופעים שמוצגים מכל קובץ
)

type place struct {
	Before string `json:"before"`
	Match  string `json:"match"`
	After  string `json:"after"`
	Note   bool   `json:"note"`
}

type foundFile struct {
	Path   string  `json:"path"`
	Name   string  `json:"name"`
	Dir    string  `json:"dir"`
	Count  int     `json:"count"`
	Places []place `json:"places"`
}

var (
	wordPart = regexp.MustCompile(`(?s)<w:t(?:\s[^>]*)?>([^<]*)</w:t>|<w:(?:tab|br|cr)(?:\s[^>]*)?/>|</w:p>`)
	points   = regexp.MustCompile(`[\x{0591}-\x{05BD}\x{05BF}-\x{05C7}]`)
)

// plainWord – הטקסט של חלק ממסמך Word, פסקה בשורה
func plainWord(xml string) string {
	var out strings.Builder
	for _, m := range wordPart.FindAllStringSubmatch(xml, -1) {
		switch {
		case strings.HasPrefix(m[0], "</w:p"):
			out.WriteByte('\n')
		case strings.HasPrefix(m[0], "<w:t>"), strings.HasPrefix(m[0], "<w:t "):
			out.WriteString(html.UnescapeString(m[1]))
		default:
			out.WriteByte(' ')
		}
	}
	return out.String()
}

// readText מחזיר את הטקסט של הגוף ושל ההערות
func readText(path string) (body, notes string, err error) {
	if st, err := os.Stat(path); err != nil || st.Size() > searchBig {
		return "", "", err
	}
	if strings.EqualFold(filepath.Ext(path), ".ktav") {
		data, err := os.ReadFile(path)
		if err != nil {
			return "", "", err
		}
		var file struct{ Doc node }
		if err := json.Unmarshal(data, &file); err != nil {
			return "", "", err
		}
		var b, n strings.Builder
		file.Doc.write(&b, &n)
		return b.String(), n.String(), nil
	}
	z, err := zip.OpenReader(path)
	if err != nil {
		return "", "", err
	}
	defer z.Close()
	for _, f := range z.File {
		if f.Name != "word/document.xml" && f.Name != "word/footnotes.xml" && f.Name != "word/endnotes.xml" {
			continue
		}
		r, err := f.Open()
		if err != nil {
			return "", "", err
		}
		data, err := io.ReadAll(io.LimitReader(r, searchBig))
		r.Close()
		if err != nil {
			return "", "", err
		}
		if text := plainWord(string(data)); f.Name == "word/document.xml" {
			body = text
		} else {
			notes += text
		}
	}
	return body, notes, nil
}

type node struct {
	Type    string
	Text    string
	Content []node
}

func (n node) write(body, notes *strings.Builder) {
	if n.Type == "note" {
		for _, k := range n.Content {
			k.write(notes, notes)
		}
		notes.WriteByte('\n')
		return
	}
	body.WriteString(n.Text)
	for _, k := range n.Content {
		k.write(body, notes)
	}
	if n.Type == "paragraph" || n.Type == "heading" {
		body.WriteByte('\n')
	}
}

// matcher מחפש בלי תלות בניקוד, בסוג המרכאות ובמספר הרווחים
func matcher(words string) (*regexp.Regexp, error) {
	var out strings.Builder
	for _, w := range strings.Fields(points.ReplaceAllString(words, "")) {
		if out.Len() > 0 {
			out.WriteString(`[\s\x{05BE}]+`)
		}
		for _, r := range w {
			switch r {
			case '"', '״', '”', '“':
				out.WriteString(`["״”“]`)
			case '\'', '׳', '’':
				out.WriteString(`['׳’]`)
			default:
				out.WriteString(regexp.QuoteMeta(string(r)))
			}
		}
	}
	return regexp.Compile(`(?i)` + out.String())
}

func around(text string, at []int, note bool) place {
	line := strings.LastIndexByte(text[:at[0]], '\n') + 1
	end := len(text)
	if i := strings.IndexByte(text[at[1]:], '\n'); i >= 0 {
		end = at[1] + i
	}
	before, after := []rune(text[line:at[0]]), []rune(text[at[1]:end])
	return place{string(before[max(0, len(before)-50):]), text[at[0]:at[1]], string(after[:min(50, len(after))]), note}
}

// searchFolder – הקבצים שיש בהם המילים, הרבים קודם; ואלה שלא נקראו
func searchFolder(dir, words string) (found []foundFile, unread []string, err error) {
	re, err := matcher(words)
	if err != nil {
		return nil, nil, err
	}
	// רשימה ריקה ולא nil: ב־JSON זה ההבדל בין [] ל־null
	found, unread = []foundFile{}, []string{}
	var paths []string
	filepath.WalkDir(dir, func(p string, e fs.DirEntry, err error) error {
		ext := strings.ToLower(filepath.Ext(p))
		if err == nil && !e.IsDir() && (ext == ".docx" || ext == ".ktav") && !strings.HasPrefix(e.Name(), "~$") {
			paths = append(paths, p)
		}
		if len(paths) >= searchFiles {
			return filepath.SkipAll
		}
		return nil
	})
	var mu sync.Mutex
	var wait sync.WaitGroup
	next, until := make(chan string), time.Now().Add(searchTime)
	for range max(1, min(4, runtime.NumCPU()-1)) {
		wait.Go(func() {
			for p := range next {
				body, notes, err := readText(p)
				name := strings.TrimSuffix(filepath.Base(p), filepath.Ext(p))
				if err != nil {
					mu.Lock()
					unread = append(unread, filepath.Base(p))
					mu.Unlock()
					continue
				}
				f := foundFile{Path: p, Name: name}
				f.Dir, _ = filepath.Rel(dir, filepath.Dir(p))
				for i, text := range []string{body, notes} {
					text = points.ReplaceAllString(text, "")
					for _, at := range re.FindAllStringIndex(text, -1) {
						if f.Count++; len(f.Places) < searchPlaces {
							f.Places = append(f.Places, around(text, at, i == 1))
						}
					}
				}
				if f.Count > 0 {
					mu.Lock()
					found = append(found, f)
					mu.Unlock()
				}
			}
		})
	}
	for _, p := range paths {
		if time.Now().After(until) {
			unread = append(unread, filepath.Base(p))
			continue
		}
		next <- p
	}
	close(next)
	wait.Wait()
	sort.Slice(found, func(a, b int) bool {
		if found[a].Count != found[b].Count {
			return found[a].Count > found[b].Count
		}
		return found[a].Path < found[b].Path
	})
	return found, unread, nil
}

// folderSearch מחפש בתיקייה של המסמך הפתוח
func (h *host) folderSearch(w http.ResponseWriter, r *http.Request) {
	d := h.doc(r)
	if d == nil {
		http.NotFound(w, r)
		return
	}
	words := strings.TrimSpace(r.URL.Query().Get("words"))
	if d.path == "" || words == "" {
		reply(w, map[string]any{"dir": "", "files": []foundFile{}, "unread": []string{}})
		return
	}
	dir := filepath.Dir(d.path)
	files, unread, err := searchFolder(dir, words)
	if err != nil {
		fail(w, err)
		return
	}
	h.mu.Lock()
	h.offered = map[string]bool{}
	for _, f := range files {
		h.offered[f.Path] = true
	}
	h.mu.Unlock()
	reply(w, map[string]any{"dir": dir, "files": files, "unread": unread})
}

// openBeside פותח חלון נוסף, ורק של קובץ שהחיפוש האחרון הציע
func (h *host) openBeside(w http.ResponseWriter, r *http.Request) {
	path, _ := io.ReadAll(io.LimitReader(r.Body, 32768))
	h.mu.Lock()
	known := h.offered[string(path)]
	h.mu.Unlock()
	if !known {
		http.NotFound(w, r)
		return
	}
	exe, err := os.Executable()
	if err == nil {
		err = exec.Command(exe, string(path)).Start()
	}
	if err != nil {
		fail(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
