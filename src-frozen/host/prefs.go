// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

// ההעדפות של החלון ושל העימוד. בדפדפן הן נשמרות לפי הכתובת, ולכל חלון יציאה אחרת; כאן הן אחת לכולם.
// קובץ לכל העדפה: כל חלון הוא תוכנה נפרדת, ובקובץ אחד אחת הייתה דורסת את מה שהשנייה כתבה באותו רגע

const maxPref = 200 << 10

var prefKey = regexp.MustCompile(`^roshem-[\w-]{1,40}$`)

func (h *host) prefsDir() string { return filepath.Join(h.base, "prefs") }

func (h *host) prefs() map[string]string {
	all := map[string]string{}
	files, _ := filepath.Glob(filepath.Join(h.prefsDir(), "*.json"))
	for _, f := range files {
		key := strings.TrimSuffix(filepath.Base(f), ".json")
		if data, err := os.ReadFile(f); err == nil && prefKey.MatchString(key) {
			all[key] = string(data)
		}
	}
	return all
}

func (h *host) setPref(key, value string) error {
	if !prefKey.MatchString(key) || len(value) > maxPref {
		return errors.New("העדפה לא תקינה")
	}
	if err := os.MkdirAll(h.prefsDir(), 0o700); err != nil {
		return err
	}
	// חלון שנסגר באמצע הכתיבה לא משאיר חצי קובץ
	tmp, err := os.CreateTemp(h.prefsDir(), "new-*")
	if err != nil {
		return err
	}
	_, err = tmp.WriteString(value)
	if e := tmp.Close(); err == nil {
		err = e
	}
	if err == nil {
		err = os.Rename(tmp.Name(), filepath.Join(h.prefsDir(), key+".json"))
	}
	if err != nil {
		os.Remove(tmp.Name())
	}
	return err
}
