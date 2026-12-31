// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// המקום השמור: מי ששואל על מסמך שעוד נפתח מחכה לו, ומקבל אותו או את השגיאה
func TestSlot(t *testing.T) {
	h := &host{docs: map[string]*document{}, slots: map[string]*slot{}}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{id}", h.describe)
	mux.HandleFunc("GET /{id}/content", h.content)
	ask := func(path string) chan *httptest.ResponseRecorder {
		out := make(chan *httptest.ResponseRecorder, 1)
		go func() {
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
			out <- w
		}()
		return out
	}
	get := func(c chan *httptest.ResponseRecorder, code int) {
		t.Helper()
		select {
		case w := <-c:
			if w.Code != code {
				t.Errorf("got %d %s, want %d", w.Code, w.Body, code)
			}
		case <-time.After(5 * time.Second):
			t.Fatal("no answer")
		}
	}
	get(ask("/unknown"), 404)
	get(ask("/unknown/content"), 404)

	id := h.reserve()
	get(ask("/"+id), 204) // המשתמש עוד לא בחר
	content := ask("/" + id + "/content")
	if _, err := h.into(id, func() (*document, error) { return nil, errors.New("damaged") }); err == nil {
		t.Error("the error was lost")
	}
	get(ask("/"+id), 500)

	begun, finish := make(chan struct{}), make(chan struct{})
	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, "Editor.bin"), []byte("DOCY"), 0o600)
	go h.into(id, func() (*document, error) {
		close(begun)
		<-finish
		d := &document{id: "own", dir: dir, ready: true}
		h.mu.Lock()
		h.docs[d.id] = d
		h.mu.Unlock()
		return d, nil
	})
	<-begun
	about := ask("/" + id)
	select {
	case <-about:
		t.Error("answered before the document was open")
	case <-content:
		t.Error("content before the document was open")
	case <-time.After(100 * time.Millisecond):
	}
	close(finish)
	get(about, 200)
	get(content, 200)
	if h.docs["own"] != nil || h.docs[id] == nil {
		t.Error("the document must be known only by the reserved number")
	}
}

// אחרי קריסה העורך מבקש את התוכן במקביל לפרטי המסמך, ולפעמים לפניהם
func TestContentFirst(t *testing.T) {
	dir := t.TempDir()
	os.WriteFile(filepath.Join(dir, "Editor.bin"), []byte("DOCY"), 0o600)
	d, other := &document{id: "a", dir: dir, ready: true}, &document{id: "b", dir: dir, ready: true}
	h := &host{docs: map[string]*document{"a": d, "b": other}, slots: map[string]*slot{}}
	ask := func(answer http.HandlerFunc, id, query string) int {
		w, r := httptest.NewRecorder(), httptest.NewRequest("GET", "/"+query, nil)
		r.SetPathValue("id", id)
		answer(w, r)
		return w.Code
	}
	ask(h.content, "a", "")
	h.since = h.since.Add(-2 * time.Minute) // החלון נטען שוב, הרבה אחרי שהמסמך נפתח
	ask(h.describe, "a", "")
	ask(h.content, "b", "?part") // מצטרף לחיבור
	if h.shown != d || h.lost() != "" {
		t.Error("the document in the window was forgotten, or comes back for ever")
	}
	ask(h.describe, "b", "")
	if h.shown != nil {
		t.Error("the window moved to a document that did not arrive yet")
	}
	d.last = "saved" // והקובץ חסר
	if code := ask(h.content, "a", ""); code != 500 {
		t.Error("the content is from before the save", code)
	}
}

// קובץ של רושם שלא הומר, שנפתח מתוך מסמך: העורך מחכה למספר שלו, ומה שנבחר אחריו מגיע לשם
func TestAfterFailedImport(t *testing.T) {
	h := &host{docs: map[string]*document{"a": {id: "a", roshem: "ktav"}, "open": {id: "open", ready: true}}, slots: map[string]*slot{}}
	next := func() (*document, error) { return &document{id: "own", ready: true}, nil }
	if d, _ := h.into("a", next); d.id != "a" || h.docs["a"] != d {
		t.Error("the editor would wait for ever")
	}
	if d, _ := h.into("open", next); d.id != "own" {
		t.Error("an open document was replaced")
	}
}

// בקשה שנקטעה נמשכת אצל השרת, ומסמך שנפתח אחריה לא נכנס למקום שכבר נמסר ממנו מסמך אחר
func TestSlotTaken(t *testing.T) {
	h := &host{docs: map[string]*document{}, slots: map[string]*slot{}}
	id := h.reserve()
	give := func(name string) func() (*document, error) {
		return func() (*document, error) { return &document{id: name, ready: true}, nil }
	}
	slow, _ := h.into(id, func() (*document, error) {
		if d, _ := h.into(id, give("quick")); d.id != id {
			t.Error("the first document that is ready gets the place")
		}
		return give("slow")()
	})
	if slow.id != "slow" || h.docs[id] == slow {
		t.Error("the editor shows one document under the name of another")
	}
	if d, _ := h.into(id, give("next")); d.id != "next" {
		t.Error("the place was given twice")
	}
	h.into(id, func() (*document, error) { return nil, errors.New("damaged") })
	if s := h.slots[id]; s.busy != 0 || s.err != "" {
		t.Error("a failure belongs to the document that failed", s)
	}
}

func TestEnter(t *testing.T) {
	h := &host{}
	doc := func() string {
		q := url.Values{"doc": {"first"}}
		h.enter(q)
		return q.Get("doc")
	}
	if doc() != "first" {
		t.Error("the document the program was started with")
	}
	h.show(&document{id: "second"})
	if doc() != "" {
		t.Error("a document that crashes right away comes back for ever")
	}
	h.since = h.since.Add(-2 * time.Minute)
	if doc() != "second" {
		t.Error("the document in the window")
	}
}
