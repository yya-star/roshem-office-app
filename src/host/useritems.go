// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

// הפריטים של המשתמש, בתיקייה שמשותפת לתוכנות של רושם: קובץ JSON לכל פריט. המבנה: docs/shared-libs.md ברושם.
// החלון בודק את התוכן (shared/lib/useritems.js). כאן נבדק שלא דורסים ולא מוחקים קובץ שהשתנה מאז שנקרא

const (
	maxItem  = 1 << 20
	maxItems = 300
)

// הסוג של הפריט ← התיקייה שלו
var itemFolders = map[string]string{"search": "searches", "replacements": "replacements", "ornament": "ornaments"}

var (
	errItemBad     = errors.New("הפריט אינו תקין")
	errItemChanged = errors.New("הפריט השתנה בתוכנה אחרת")
	itemsBusy      sync.Mutex
)

type itemFile struct {
	File  string `json:"file"`
	Text  string `json:"text"`
	Stamp string `json:"stamp"`
}

// readItems – unread הוא מספר הקבצים שלא נקראו, כדי שהמשתמש יידע שהם קיימים
func readItems(dir string) (list []itemFile, unread int, err error) {
	list = []itemFile{}
	files, err := os.ReadDir(dir)
	if errors.Is(err, fs.ErrNotExist) {
		return list, 0, nil
	}
	if err != nil {
		return list, 0, err
	}
	for _, f := range files {
		if f.IsDir() || !strings.EqualFold(filepath.Ext(f.Name()), ".json") {
			continue
		}
		info, err := f.Info()
		if err != nil || info.Size() > maxItem || len(list) == maxItems {
			unread++
			continue
		}
		data, err := os.ReadFile(filepath.Join(dir, f.Name()))
		if err != nil {
			unread++
			continue
		}
		list = append(list, itemFile{f.Name(), string(data), fingerprint(data)})
	}
	return list, unread, nil
}

// itemPath: שם של קובץ שבתיקייה עצמה, ולא נתיב. stamp – טביעת הקובץ כשנקרא
func itemPath(dir, file, stamp string) (string, error) {
	if file == "" || filepath.Base(file) != file || strings.ContainsAny(file, `/\:`) || !strings.EqualFold(filepath.Ext(file), ".json") {
		return "", errItemBad
	}
	path := filepath.Join(dir, file)
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) || err == nil && fingerprint(data) != stamp {
		return "", errItemChanged
	}
	return path, err
}

// saveItem – בלי file זה פריט חדש. מחזירה את שם הקובץ
func saveItem(dir, kind, file, stamp string, text []byte) (string, error) {
	var head struct{ Format, Kind, ID, Name string }
	if len(text) > maxItem || json.Unmarshal(text, &head) != nil || head.Format != "roshem-item" || head.Kind != kind || !templateID.MatchString(head.ID) {
		return "", errItemBad
	}
	old := ""
	if file != "" {
		var err error
		if old, err = itemPath(dir, file, stamp); err != nil {
			return "", err
		}
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	clean := []rune(strings.Join(strings.Fields(badInName.ReplaceAllString(head.Name, " ")), " "))
	path := filepath.Join(dir, strings.TrimSpace(string(clean[:min(len(clean), 60)]))+"-"+head.ID+".json")
	if !strings.EqualFold(old, path) {
		if _, err := os.Lstat(path); err == nil {
			return "", errItemChanged
		}
	}
	if err := writeWhole(path, text); err != nil {
		return "", err
	}
	// שם חדש לאותו פריט: הקובץ בשם הקודם יורד, אם לא השתנה בינתיים
	if old != "" && !strings.EqualFold(old, path) {
		if _, err := itemPath(dir, file, stamp); err == nil {
			os.Remove(old)
		}
	}
	return filepath.Base(path), nil
}

func dropItem(dir, file, stamp string) error {
	path, err := itemPath(dir, file, stamp)
	if err != nil {
		return err
	}
	return os.Remove(path)
}

// items – GET: הרשימה. POST: שמירה. DELETE: מחיקה
func (h *host) items(w http.ResponseWriter, r *http.Request) {
	kind, q := r.PathValue("kind"), r.URL.Query()
	if itemFolders[kind] == "" {
		http.NotFound(w, r)
		return
	}
	// התיקייה ליד התבניות, שגם היא משותפת; בבדיקות שתיהן בתיקיית הנתונים
	dir := filepath.Join(filepath.Dir(h.templates), itemFolders[kind])
	itemsBusy.Lock()
	defer itemsBusy.Unlock()
	var out any
	var err error
	switch r.Method {
	case http.MethodGet:
		var list []itemFile
		var unread int
		list, unread, err = readItems(dir)
		out = map[string]any{"items": list, "unread": unread}
	case http.MethodPost:
		var text []byte
		if text, err = io.ReadAll(io.LimitReader(r.Body, maxItem+1)); err == nil {
			var file string
			file, err = saveItem(dir, kind, q.Get("file"), q.Get("stamp"), text)
			out = map[string]string{"file": file, "stamp": fingerprint(text)}
		}
	case http.MethodDelete:
		err = dropItem(dir, q.Get("file"), q.Get("stamp"))
		out = true
	}
	switch {
	case errors.Is(err, errItemChanged):
		http.Error(w, err.Error(), http.StatusConflict)
	case err != nil:
		fail(w, err)
	default:
		reply(w, out)
	}
}
