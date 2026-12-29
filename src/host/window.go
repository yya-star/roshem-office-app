// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"errors"
	"net/url"
	"path/filepath"
	"strconv"
	"sync/atomic"
	"syscall"
	"time"
	"unsafe"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// window הוא החלון של התוכנה: WebView2 בתוך חלון רגיל של Windows, ולא חלון של דפדפן. כך אין בו תוספים, חשבון,
// סנכרון או קיצורים של הדפדפן. הדף מדבר איתו רק דרך השרת
type window struct {
	ask     chan struct{} // בקשת סגירה, בדרך אל הדף
	heard   atomic.Bool   // הדף קיבל את הבקשה, ומטפל בה
	leave   atomic.Bool   // הדף אישר: אין מה לשמור, או שהמשתמש ויתר
	waiting atomic.Bool
	title   func(string)
	close   func()
}

func newWindow() *window {
	return &window{ask: make(chan struct{}, 1), title: func(string) {}, close: func() {}}
}

func (w *window) allowClose() {
	w.leave.Store(true)
	// לא מתוך הבקשה של הדף: הסגירה מסיימת גם אותה
	go w.close()
}

const (
	errorIcon   = 0x10
	yesNo       = 0x4
	warningIcon = 0x30
	secondIsNo  = 0x100
	rightToLeft = 0x80000 | 0x100000
	yes         = 6
)

func message(text string, flags uintptr) bool {
	t, _ := syscall.UTF16PtrFromString(text)
	title, _ := syscall.UTF16PtrFromString("רושם")
	r, _, _ := syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(t)),
		uintptr(unsafe.Pointer(title)), flags|rightToLeft)
	return r == yes
}

// hasWebView: הרכיב של Microsoft שמצייר את החלון מותקן במחשב. רשום לפי המחשב או לפי המשתמש
func hasWebView() bool {
	const key = `Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}`
	path, _ := syscall.UTF16PtrFromString(key)
	name, _ := syscall.UTF16PtrFromString("pv")
	for _, root := range []syscall.Handle{syscall.HKEY_CURRENT_USER, syscall.HKEY_LOCAL_MACHINE} {
		var k syscall.Handle
		const view32 = 0x200
		if syscall.RegOpenKeyEx(root, path, 0, syscall.KEY_QUERY_VALUE|view32, &k) != nil {
			continue
		}
		buf := make([]uint16, 64)
		size := uint32(len(buf) * 2)
		err := syscall.RegQueryValueEx(k, name, nil, nil, (*byte)(unsafe.Pointer(&buf[0])), &size)
		syscall.RegCloseKey(k)
		if v := syscall.UTF16ToString(buf); err == nil && v != "" && v != "0.0.0.0" {
			return true
		}
	}
	return false
}

// run פותח את החלון, וחוזר כשהוא נסגר
func (w *window) run(address, base string, inspect int) error {
	if !hasWebView() {
		return errors.New("במחשב חסר הרכיב Microsoft Edge WebView2 Runtime. יש להתקין אותו מהאתר של Microsoft ולפתוח שוב.")
	}
	args := []string{"--lang=he-IL", "--disable-extensions",
		// העימוד רץ בטיימרים, וחלון מוסתר לא צריך להאט אותו
		"--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"}
	if inspect != 0 {
		args = append(args, "--remote-debugging-port="+strconv.Itoa(inspect))
	}
	app := application.New(application.Options{
		Name: "רושם",
		Windows: application.WindowsOptions{
			WndClass: "RoshemOffice", WebviewUserDataPath: filepath.Join(base, "webview"),
			AdditionalBrowserArgs: args, DisabledFeatures: []string{"CalculateNativeWinOcclusion"},
		},
	})
	win := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name: "main", Title: "רושם", URL: address, Width: 1200, Height: 800, MinWidth: 640, MinHeight: 440,
		StartState: application.WindowStateMaximised, DefaultContextMenuDisabled: true,
	})
	w.title = func(t string) { win.SetTitle(t) }
	w.close = win.Close
	win.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		if w.leave.Load() {
			return
		}
		e.Cancel()
		w.heard.Store(false)
		select {
		case w.ask <- struct{}{}:
		default:
		}
		if w.waiting.CompareAndSwap(false, true) {
			go w.unanswered()
		}
	})
	return app.Run()
}

// unanswered: דף שנתקע לא ישאיר חלון שאי אפשר לסגור
func (w *window) unanswered() {
	defer w.waiting.Store(false)
	time.Sleep(12 * time.Second)
	if !w.heard.Load() && !w.leave.Load() &&
		message("המסמך עדיין לא ענה לבקשת הסגירה. סגירה עכשיו עלולה לאבד מה שלא נשמר. לסגור בכל זאת?", yesNo|warningIcon|secondIsNo) {
		w.allowClose()
	}
}

// openLink פותח קישור מהמסמך בדפדפן של המשתמש
func openLink(address string) {
	a, err := syscall.UTF16PtrFromString(address)
	if err != nil {
		return
	}
	verb, _ := syscall.UTF16PtrFromString("open")
	const show = 1
	syscall.NewLazyDLL("shell32.dll").NewProc("ShellExecuteW").Call(0, uintptr(unsafe.Pointer(verb)), uintptr(unsafe.Pointer(a)), 0, 0, show)
}

// webLink: רק כתובות אינטרנט ודואר. קישור בתוך מסמך יכול להצביע גם על תוכנה במחשב
func webLink(address string) bool {
	u, err := url.Parse(address)
	return err == nil && ((u.Scheme == "http" || u.Scheme == "https") && u.Host != "" || u.Scheme == "mailto")
}
