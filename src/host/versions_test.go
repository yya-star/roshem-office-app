// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"fmt"
	"testing"
	"time"
)

func TestVersions(t *testing.T) {
	h := &host{base: t.TempDir()}
	path := `C:\ספרים\חיבור.docx`
	at := time.Date(2026, 1, 1, 9, 0, 0, 0, time.Local)
	// שלוש שמירות ביום, חמישים ימים
	for d := 0; d < 50; d++ {
		for i := 0; i < 3; i++ {
			if err := h.keepVersion(path, []byte(fmt.Sprint(d, i)), at.AddDate(0, 0, d).Add(time.Duration(i)*time.Hour)); err != nil {
				t.Fatal(err)
			}
		}
	}
	list := h.versions(`c:\ספרים\חיבור.docx`)
	days := map[string]int{}
	for _, v := range list {
		days[v.Time.Format("0102")]++
	}
	// ועוד הראשונה מכולן
	if len(days) != keepDays+1 || len(list) < keepLast+keepDays-5 || len(list) > keepLast+keepDays+1 {
		t.Fatal(len(list), "versions of", len(days), "days")
	}
	if !list[0].Time.After(list[1].Time) {
		t.Fatal("order")
	}
	n := len(list)
	if h.keepVersion(path, []byte(fmt.Sprint(49, 2)), at.AddDate(0, 0, 60)); len(h.versions(path)) != n {
		t.Fatal("the same content was kept twice")
	}
	if len(h.versions(`C:\ספרים\אחר.docx`)) != 0 || len(h.versions("")) != 0 {
		t.Fatal("versions of another file")
	}
}

// שלוש שנים של שמירות, פעמיים ביום. אחרי כל שמירה מוחקים את המיותר, כמו בתוכנה
func TestSurplus(t *testing.T) {
	first := time.Date(2024, 1, 1, 9, 0, 0, 0, time.Local)
	var list []savedVersion
	lastOf, all := map[string]string{}, []string{}
	for d := 0; d < 3*365; d++ {
		for i := 0; i < 2; i++ {
			at := first.AddDate(0, 0, d).Add(time.Duration(i) * time.Hour)
			name := at.Format("2006-01-02 15")
			lastOf[at.Format("2006-01")] = name
			all = append(all, name)
			list = append([]savedVersion{{Name: name, Time: at}}, list...)
			gone := map[string]bool{}
			for _, n := range surplus(list) {
				gone[n] = true
			}
			kept := []savedVersion{}
			for _, v := range list {
				if !gone[v.Name] {
					kept = append(kept, v)
				}
			}
			list = kept
		}
	}
	have := map[string]bool{}
	for _, v := range list {
		have[v.Name] = true
	}
	must := append([]string{all[0]}, all[len(all)-keepLast:]...)
	for d := 0; d < keepDays; d++ {
		must = append(must, all[len(all)-1-2*d])
	}
	for _, name := range lastOf {
		must = append(must, name)
	}
	wanted := map[string]bool{}
	for _, name := range must {
		wanted[name] = true
		if !have[name] {
			t.Error("lost", name)
		}
	}
	if len(lastOf) != 36 || len(have) != len(wanted) {
		t.Error(len(have), "kept,", len(wanted), "wanted,", len(lastOf), "months")
	}
	if len(surplus(nil)) != 0 || len(surplus(list[:1])) != 0 {
		t.Error("a short list")
	}
}
