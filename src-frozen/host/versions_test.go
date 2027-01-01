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
	if len(days) != keepDays || len(list) < keepLast+keepDays-6 || len(list) > keepLast+keepDays {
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
