// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"context"
	"errors"
	"net/http"
	"path/filepath"
)

// מקום שמור למסמך שעוד לא נפתח. טעינת העורך ארוכה מההמרה, ולכן העורך נטען עם המספר של המקום השמור,
// בזמן שהקובץ מומר או שהמשתמש עוד בוחר, ומחכה רק לתוכן

type slot struct {
	busy int    // פתיחות שעוד לא נגמרו. בקשה שנקטעה נמשכת כאן, והמשתמש יכול לפתוח בינתיים מסמך אחר
	err  string // הפתיחה האחרונה נכשלה
}

func (h *host) reserve() string {
	id := secret()
	h.mu.Lock()
	defer h.mu.Unlock()
	h.slots[id] = &slot{}
	return id
}

// ring מעיר את מי שמחכה. נקראת כש־mu נעול
func (h *host) ring() {
	if h.bell != nil {
		close(h.bell)
	}
	h.bell = make(chan struct{})
}

// until מחכה עד ש־done נכון. done נקראת כש־mu נעול
func (h *host) until(ctx context.Context, done func() bool) bool {
	for {
		h.mu.Lock()
		if done() {
			h.mu.Unlock()
			return true
		}
		if h.bell == nil {
			h.bell = make(chan struct{})
		}
		bell := h.bell
		h.mu.Unlock()
		select {
		case <-bell:
		case <-ctx.Done():
			return false
		}
	}
}

// into פותח מסמך לתוך מקום שמור. id שלא נשמר, או שכבר נמסר בו מסמך – המסמך החדש מקבל מספר משלו:
// העורך שקיבל את הקודם היה מציג אותו בשם של החדש. מסמך ריק בלי שגיאה: המשתמש ביטל
func (h *host) into(id string, open func() (*document, error)) (*document, error) {
	taken := func() bool { return h.docs[id] != nil && h.docs[id].ready }
	h.mu.Lock()
	s := h.slots[id]
	if s == nil && h.docs[id] != nil {
		// קובץ של רושם שלא הומר: העורך כבר מחכה למספר שלו, ומקבל את המסמך שנבחר במקומו
		s = &slot{}
		h.slots[id] = s
	}
	if taken() {
		s = nil
	}
	if s != nil {
		s.busy++
		s.err = ""
	}
	h.mu.Unlock()
	d, err := open()
	if s == nil {
		return d, err
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	s.busy--
	if !taken() {
		if err != nil {
			s.err = err.Error()
		} else if d != nil {
			delete(h.docs, d.id)
			d.id, s.err = id, ""
			h.docs[id] = d
		}
	}
	h.ring()
	return d, err
}

var errNoFile = errors.New("המסמך לא נמצא")

// opening – בקשה מהחלון לפתוח מסמך
func (h *host) opening(open func(r *http.Request) (*document, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		d, err := h.into(r.URL.Query().Get("slot"), func() (*document, error) { return open(r) })
		h.answer(w, r, d, err)
	}
}

func (h *host) answer(w http.ResponseWriter, r *http.Request, d *document, err error) {
	switch {
	case errors.Is(err, errNoFile):
		http.NotFound(w, r)
	case err != nil:
		fail(w, err)
	case d == nil:
		w.WriteHeader(http.StatusNoContent)
	default:
		reply(w, about(d))
	}
}

// describe – מה שהחלון צריך לדעת על המסמך. כשהוא עוד נפתח, התשובה מחכה לו
func (h *host) describe(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var d *document
	var s slot
	known := false
	if !h.until(r.Context(), func() bool {
		d = h.docs[id]
		if p := h.slots[id]; p != nil {
			s, known = *p, true
		}
		return s.busy == 0 || d != nil && d.ready
	}) {
		return
	}
	var err error
	if s.err != "" {
		d, err = nil, errors.New(s.err)
	} else if d == nil && !known {
		err = errNoFile
	} else if d != nil {
		h.arrive(d)
		err = h.refresh(d)
	}
	h.answer(w, r, d, err)
}

// content – המסמך בתבנית של העורך. מסמך במקום שמור, או קובץ של רושם, מגיע כשהוא מוכן
func (h *host) content(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var d *document
	lost := false
	if !h.until(r.Context(), func() bool {
		d = h.docs[id]
		lost = d == nil && h.slots[id] == nil
		return lost || d != nil && d.ready
	}) {
		return
	}
	if lost {
		http.NotFound(w, r)
		return
	}
	// העורך לא מחכה לפרטי המסמך, ולכן גם כאן: אחרי טעינה חוזרת מוסרים את מה שנשמר, ולא את מה שנפתח
	if err := h.refresh(d); err != nil {
		fail(w, err)
		return
	}
	// קובץ שמצטרף לחיבור נקרא מאותה כתובת, והוא לא המסמך שבחלון
	if !r.URL.Query().Has("part") {
		h.show(d)
	}
	http.ServeFile(w, r, filepath.Join(d.dir, "Editor.bin"))
}
