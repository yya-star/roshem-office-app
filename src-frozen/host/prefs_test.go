// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"fmt"
	"path/filepath"
	"sync"
	"testing"
)

func TestPrefs(t *testing.T) {
	dir := t.TempDir()
	one, two := &host{base: dir}, &host{base: dir}
	if len(one.prefs()) != 0 {
		t.Fatal("בהתחלה אין העדפות")
	}
	for _, err := range []error{one.setPref("roshem-window", "a"), two.setPref("roshem-find", "b"), one.setPref("roshem-window", "c")} {
		if err != nil {
			t.Fatal(err)
		}
	}
	if got := two.prefs(); got["roshem-window"] != "c" || got["roshem-find"] != "b" {
		t.Errorf("שני חלונות: %v", got)
	}
	if one.setPref("../x", "") == nil || one.setPref("roshem-big", string(make([]byte, maxPref+1))) == nil {
		t.Error("העדפה לא תקינה התקבלה")
	}
	// שני חלונות שכותבים יחד
	var wait sync.WaitGroup
	for i := range 40 {
		wait.Go(func() { []*host{one, two}[i%2].setPref(fmt.Sprintf("roshem-tool-%d", i), "x") })
	}
	wait.Wait()
	if got := len(one.prefs()); got != 42 {
		t.Errorf("נשארו %d העדפות", got)
	}
	if left, _ := filepath.Glob(filepath.Join(dir, "prefs", "new-*")); len(left) != 0 {
		t.Errorf("נשארו קבצים זמניים: %v", left)
	}
}
