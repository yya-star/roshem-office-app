// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"os"
	"path/filepath"
	"syscall"
	"testing"
	"time"
	"unsafe"
)

// פותח את חלון הקבצים האמיתי ולוחץ בו על אישור או ביטול. רק כשמבקשים, כי הוא קופץ על המסך
func TestDialog(t *testing.T) {
	if os.Getenv("ROSHEM_DIALOG") == "" {
		t.Skip("ROSHEM_DIALOG")
	}
	user := syscall.NewLazyDLL("user32.dll")
	press := func(title string, button uintptr) {
		name, _ := syscall.UTF16PtrFromString(title)
		for i := 0; i < 50; i++ {
			time.Sleep(200 * time.Millisecond)
			if w, _, _ := user.NewProc("FindWindowW").Call(0, uintptr(unsafe.Pointer(name))); w != 0 {
				time.Sleep(700 * time.Millisecond)
				user.NewProc("PostMessageW").Call(w, 0x111, button, 0)
				return
			}
		}
	}
	dir := t.TempDir()
	go press("שמירת המסמך", 1)
	if got, want := pickFile(true, "חיבור חדש.docx", dir), filepath.Join(dir, "חיבור חדש.docx"); got != want {
		t.Errorf("got %q, want %q", got, want)
	}
	go press("פתיחת מסמך", 2)
	if got := pickFile(false, "", dir); got != "" {
		t.Errorf("cancel gave %q", got)
	}
}
