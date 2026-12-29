// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// תבניות העימוד של המשתמש, בתיקייה שמשותפת לתוכנות של רושם. קובץ לכל תבנית; המזהה שבתוכו קובע, ולא שם הקובץ
const (
	maxTemplate  = 1 << 20
	maxTemplates = 300
)

var templateID = regexp.MustCompile(`^[\w-]{1,40}$`)

type templateFile struct {
	path, id, text string
}

func templateDir(data string) string {
	if data != "" {
		return filepath.Join(data, "templates")
	}
	return filepath.Join(os.Getenv("LOCALAPPDATA"), "Roshem", "templates")
}

func (h *host) templateFiles() []templateFile {
	list := []templateFile{}
	files, _ := filepath.Glob(filepath.Join(h.templates, "*.ktlayout"))
	sort.Strings(files)
	seen := map[string]bool{}
	for _, f := range files {
		st, err := os.Stat(f)
		if err != nil || st.Size() > maxTemplate || len(list) == maxTemplates {
			continue
		}
		data, err := os.ReadFile(f)
		var head struct {
			ID string `json:"id"`
		}
		if err != nil || json.Unmarshal([]byte(strings.TrimPrefix(string(data), "\ufeff")), &head) != nil || !templateID.MatchString(head.ID) || seen[head.ID] {
			continue
		}
		seen[head.ID] = true
		list = append(list, templateFile{f, head.ID, strings.TrimPrefix(string(data), "\ufeff")})
	}
	return list
}

func (h *host) dropTemplate(id string) error {
	for _, f := range h.templateFiles() {
		if f.id == id {
			return os.Remove(f.path)
		}
	}
	return nil
}

var badInName = regexp.MustCompile(`[\\/:*?"<>|\x00-\x1f.]+`)

func (h *host) saveTemplate(id, name string, text []byte) error {
	var head struct {
		ID   string `json:"id"`
		Kind string `json:"kind"`
	}
	if !templateID.MatchString(id) || len(text) > maxTemplate || json.Unmarshal(text, &head) != nil || head.ID != id || head.Kind != "ktav-layout" {
		return errors.New("התבנית אינה תקינה")
	}
	if err := os.MkdirAll(h.templates, 0o755); err != nil {
		return err
	}
	clean := []rune(strings.TrimSpace(badInName.ReplaceAllString(name, " ")))
	path := filepath.Join(h.templates, string(clean[:min(len(clean), 60)])+"-"+id+".ktlayout")
	if err := writeWhole(path, text); err != nil {
		return err
	}
	// שם חדש לאותה תבנית: הקובץ הקודם שלה יורד
	for _, f := range h.allWithID(id) {
		if !strings.EqualFold(f, path) {
			os.Remove(f)
		}
	}
	return nil
}

func (h *host) allWithID(id string) (out []string) {
	files, _ := filepath.Glob(filepath.Join(h.templates, "*-"+id+".ktlayout"))
	return files
}
