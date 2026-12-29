// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"unsafe"
)

type openFileName struct {
	size                    uint32
	owner, instance         uintptr
	filter                  *uint16
	customFilter            *uint16
	maxCustom, filterIndex  uint32
	file                    *uint16
	maxFile                 uint32
	title                   *uint16
	maxTitle                uint32
	initialDir, dialogTitle *uint16
	flags                   uint32
	fileOffset, extOffset   uint16
	defaultExt              *uint16
	custData, hook          uintptr
	template                *uint16
	reserved                uintptr
	reserved2, flagsEx      uint32
}

// מחרוזת של זוגות "שם|תבנית" כמו שחלון הקבצים מצפה לה: אפס אחרי כל חלק, ועוד אפס בסוף
func filterText(s string) *uint16 {
	u := []uint16{}
	for _, part := range strings.Split(s, "|") {
		p, _ := syscall.UTF16FromString(part)
		u = append(u, p...)
	}
	return &append(u, 0)[0]
}

// pickFile מציג את חלון הקבצים של Windows מעל החלון של רושם. מחזיר נתיב ריק כשהמשתמש ביטל.
// כך מתקבל הנתיב עצמו: אפשר לשמור לאותו קובץ, לשמור עותק של המקור, ולזכור מסמכים אחרונים
func pickFile(save bool, name, dir string) string {
	if list := chosen(fileDialog(save, false, name, dir)); len(list) > 0 {
		return list[0]
	}
	return ""
}

// pickFiles – כמה קבצים יחד
func pickFiles(dir string) []string { return chosen(fileDialog(false, true, "", dir)) }

// chosen מפרק את התשובה של החלון: נתיב אחד, או תיקייה ואחריה שמות
func chosen(buf []uint16) (out []string) {
	parts := []string{}
	for len(buf) > 0 && buf[0] != 0 {
		n := 0
		for n < len(buf) && buf[n] != 0 {
			n++
		}
		parts = append(parts, syscall.UTF16ToString(buf[:n]))
		buf = buf[min(n+1, len(buf)):]
	}
	if len(parts) < 2 {
		for _, p := range parts {
			out = append(out, filepath.Clean(p))
		}
		return out
	}
	for _, name := range parts[1:] {
		out = append(out, filepath.Join(parts[0], name))
	}
	return out
}

func fileDialog(save, many bool, name, dir string) []uint16 {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	ole := syscall.NewLazyDLL("ole32.dll")
	ole.NewProc("CoInitializeEx").Call(0, 2)
	defer ole.NewProc("CoUninitialize").Call()
	owner, _, _ := syscall.NewLazyDLL("user32.dll").NewProc("GetForegroundWindow").Call()

	buf := make([]uint16, 32768)
	if save {
		n, _ := syscall.UTF16FromString(name)
		copy(buf, n)
	}
	const noChangeDir, hideReadOnly, overwritePrompt, pathMustExist, fileMustExist, explorer, severalFiles = 0x8, 0x4, 0x2, 0x800, 0x1000, 0x80000, 0x200
	o := openFileName{owner: owner, file: &buf[0], maxFile: uint32(len(buf)), filterIndex: 1}
	o.size = uint32(unsafe.Sizeof(o))
	o.defaultExt, _ = syscall.UTF16PtrFromString("docx")
	if dir != "" {
		o.initialDir, _ = syscall.UTF16PtrFromString(dir)
	}
	dll, proc := syscall.NewLazyDLL("comdlg32.dll"), "GetOpenFileNameW"
	if save {
		proc = "GetSaveFileNameW"
		o.filter = filterText("מסמך Word|*.docx")
		if kind := strings.TrimPrefix(filepath.Ext(name), "."); copyKinds[kind] != "" {
			o.filter = filterText(copyKinds[kind])
			o.defaultExt, _ = syscall.UTF16PtrFromString(kind)
		}
		o.dialogTitle, _ = syscall.UTF16PtrFromString("שמירת המסמך")
		o.flags = explorer | noChangeDir | hideReadOnly | overwritePrompt | pathMustExist
	} else {
		o.filter = filterText("מסמכים|*.docx;*.ktav;*.doc;*.odt;*.rtf|מסמך Word|*.docx|קובץ של רושם|*.ktav|כל הקבצים|*.*")
		o.dialogTitle, _ = syscall.UTF16PtrFromString("פתיחת מסמך")
		o.flags = explorer | noChangeDir | hideReadOnly | fileMustExist | pathMustExist
		if many {
			o.flags |= severalFiles
			o.dialogTitle, _ = syscall.UTF16PtrFromString("הקבצים שיתווספו לחיבור")
		}
	}
	ok, _, _ := dll.NewProc(proc).Call(uintptr(unsafe.Pointer(&o)))
	if ok == 0 {
		return nil
	}
	return buf
}
