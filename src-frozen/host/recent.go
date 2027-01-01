// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"time"
)

type recent struct {
	Path string    `json:"path"`
	Name string    `json:"name"`
	Dir  string    `json:"dir"`
	Time time.Time `json:"time"`
}

// מסמכים אחרונים. הקובץ משותף לכל החלונות, ולכן נקרא מחדש לפני כל שינוי
func (h *host) recents() []recent {
	var all, live []recent
	data, _ := os.ReadFile(filepath.Join(h.base, "recent.json"))
	json.Unmarshal(data, &all)
	for _, r := range all {
		if st, err := os.Stat(r.Path); err == nil && !st.IsDir() {
			live = append(live, r)
		}
	}
	return live
}

func (h *host) remember(path string) {
	list := []recent{{Path: path, Name: filepath.Base(path), Dir: filepath.Dir(path), Time: time.Now()}}
	for _, r := range h.recents() {
		if !strings.EqualFold(r.Path, path) && len(list) < 12 {
			list = append(list, r)
		}
	}
	data, _ := json.Marshal(list)
	writeWhole(filepath.Join(h.base, "recent.json"), data)
}

// גיבוי של מסמך שעוד לא נשמר. נמחק בשמירה; אם נשאר, מסך הפתיחה מציע אותו
type draft struct {
	ID    string    `json:"id"`
	Name  string    `json:"name"`
	Path  string    `json:"path"`
	Run   string    `json:"run"`
	Known string    `json:"known"`
	Time  time.Time `json:"time"`
}

func (h *host) draftFile(id, ext string) string { return filepath.Join(h.base, "drafts", id+ext) }

func (h *host) keepDraft(d *document, bin []byte) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	docx, err := h.asWord(d, bin, "draft")
	if err != nil {
		return err
	}
	return h.offer(d, docx)
}

// offer – הגיבוי שמסך הפתיחה מציע. נקראת כש־d.mu נעול
func (h *host) offer(d *document, docx []byte) error {
	if err := os.MkdirAll(filepath.Join(h.base, "drafts"), 0o700); err != nil {
		return err
	}
	if err := writeWhole(h.draftFile(d.id, ".docx"), docx); err != nil {
		return err
	}
	d.last = "draft"
	info, _ := json.Marshal(draft{ID: d.id, Name: d.name, Path: d.path, Run: h.work, Known: d.known, Time: time.Now()})
	return writeWhole(h.draftFile(d.id, ".json"), info)
}

func (h *host) dropDraft(id string) {
	os.Remove(h.draftFile(id, ".json"))
	os.Remove(h.draftFile(id, ".docx"))
}

// drafts – הגיבויים שמסך הפתיחה מציע. גיבוי של חלון אחר שעוד פתוח שייך לו; של החלון הזה – מוצע,
// כי במסך הפתיחה אין בו מסמך: הוא נסגר אחרי שהמסמך הפיל אותו
func (h *host) drafts() []draft {
	list := []draft{}
	files, _ := filepath.Glob(filepath.Join(h.base, "drafts", "*.json"))
	for _, f := range files {
		var d draft
		data, _ := os.ReadFile(f)
		if json.Unmarshal(data, &d) != nil || d.ID+".json" != filepath.Base(f) {
			continue
		}
		if _, err := os.Stat(filepath.Join(d.Run, "lock")); err == nil && d.Run != h.work {
			continue
		}
		list = append(list, d)
	}
	return list
}

// writeWhole כותב לקובץ זמני ומחליף, כדי שקריסה באמצע לא תשאיר קובץ חתוך
func writeWhole(path string, data []byte) error {
	tmp := path + ".roshem-tmp"
	err := os.WriteFile(tmp, data, 0o644)
	if err == nil {
		err = os.Rename(tmp, path)
	}
	if err != nil {
		os.Remove(tmp) // קובץ לקריאה בלבד או תפוס: לא משאירים עותק ליד המסמך
	}
	return err
}
