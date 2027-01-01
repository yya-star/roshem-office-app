// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

// גרסאות קודמות של כל מסמך: עותק בכל שמירה, במחשב הזה בלבד. נשארות האחרונות, אחת לכל יום שלפניהן, אחת לכל חודש והראשונה
const (
	keepLast = 15
	keepDays = 30
)

type savedVersion struct {
	Name string    `json:"name"`
	Time time.Time `json:"time"`
	Size int64     `json:"size"`
}

var versionName = regexp.MustCompile(`^\d{13}\.docx$`)

func (h *host) versionDir(path string) string {
	sum := sha256.Sum256([]byte(strings.ToLower(filepath.Clean(path))))
	return filepath.Join(h.base, "versions", hex.EncodeToString(sum[:12]))
}

// versions – מהחדשה לישנה
func (h *host) versions(path string) []savedVersion {
	list := []savedVersion{}
	if path == "" {
		return list
	}
	files, _ := os.ReadDir(h.versionDir(path))
	for _, f := range files {
		if !versionName.MatchString(f.Name()) {
			continue
		}
		ms, _ := strconv.ParseInt(f.Name()[:13], 10, 64)
		if info, err := f.Info(); err == nil {
			list = append(list, savedVersion{f.Name(), time.UnixMilli(ms), info.Size()})
		}
	}
	sort.Slice(list, func(i, j int) bool { return list[i].Name > list[j].Name })
	return list
}

func (h *host) keepVersion(path string, docx []byte, at time.Time) error {
	dir, list := h.versionDir(path), h.versions(path)
	if len(list) > 0 {
		if last, err := os.ReadFile(filepath.Join(dir, list[0].Name)); err == nil && bytes.Equal(last, docx) {
			return nil
		}
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	if err := writeWhole(filepath.Join(dir, strconv.FormatInt(at.UnixMilli(), 10)+".docx"), docx); err != nil {
		return err
	}
	for _, name := range surplus(h.versions(path)) {
		os.Remove(filepath.Join(dir, name))
	}
	return nil
}

// surplus – מה שכבר לא צריך לשמור, מתוך רשימה מהחדשה לישנה. האחרונה של כל חודש והראשונה מכולן נשארות תמיד:
// טעות שמתגלה אחרי חודשים נמצאת גם בכל העותקים האחרונים
func surplus(list []savedVersion) (out []string) {
	days, months := map[string]bool{}, map[string]bool{}
	for i, v := range list {
		day, month := v.Time.Format("2006-01-02"), v.Time.Format("2006-01")
		keep := i < keepLast || !days[day] && len(days) < keepDays || !months[month] || i == len(list)-1
		if !keep {
			out = append(out, v.Name)
			continue
		}
		days[day], months[month] = true, true
	}
	return out
}
