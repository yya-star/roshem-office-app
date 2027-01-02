// SPDX-License-Identifier: AGPL-3.0-only

// רושם על בסיס ONLYOFFICE: שרת מקומי שמגיש את העורך ואת חלונית העימוד, וממיר מ־Word ואליו
package main

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

type document struct {
	id, dir, name string
	path          string // ריק במסמך חדש, עד השמירה הראשונה
	from          string // הגיבוי שהמסמך שוחזר ממנו
	roshem        string // קובץ של רושם שעוד לא הומר: ktav או docx
	kept          bool   // נשמר עותק של הקובץ כמו שהיה לפני השמירה הראשונה
	ready         bool   // התוכן כתוב בתבנית של העורך
	known         string // טביעת התוכן של הקובץ, כמו שנקרא או נכתב כאן לאחרונה
	last          string // מה חדש יותר ממה שנפתח: saved – מה שנשמר, draft – הגיבוי. ריק – אין
	again         bool   // מה שמוצג נטען מהגיבוי, ועוד לא נשמר
	mu            sync.Mutex
}

type host struct {
	root, base, work, token string
	fonts                   func() *fontShop // מחכה עד שהקטלוג מוכן
	port                    int
	mu                      sync.Mutex
	window                  *window
	docs                    map[string]*document
	shown                   *document // המסמך שבחלון
	since                   time.Time // ומתי נטען
	slots                   map[string]*slot
	bell                    chan struct{}     // נסגר כשמסמך נפתח, ומעיר את מי שמחכה לו
	parts                   map[string][]byte // מסמכים שמגיעים בחלקים, לפי מפתח
	offered                 map[string]bool   // הקבצים שהחיפוש בתיקייה מצא, ומותר לפתוח מהם
	templates               string            // התיקייה של תבניות העימוד
	titles                  map[string]string // קובץ מוכן להורדה → השם שהמשתמש יקבל
}

const maxFile = 512 << 20

func secret() string {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		log.Fatal(err)
	}
	return hex.EncodeToString(b)
}

func (h *host) open(name, path, ext string, docx []byte) (*document, error) {
	if ext == ".docx" {
		if err := checkDocx(docx); err != nil {
			return nil, err
		}
	}
	d := &document{id: secret(), name: name, path: path}
	d.dir = filepath.Join(h.work, d.id)
	if err := os.Mkdir(d.dir, 0o700); err != nil {
		return nil, err
	}
	if err := h.fill(d, ext, docx); err != nil {
		return nil, err
	}
	h.mu.Lock()
	h.docs[d.id], d.ready = d, true
	h.mu.Unlock()
	return d, nil
}

// fill כותב את התוכן של המסמך בתבנית של העורך
func (h *host) fill(d *document, ext string, docx []byte) error {
	if ext == ".doc" {
		// הממיר לא עובר מ־doc ישר לתבנית של העורך
		old, mid := filepath.Join(d.dir, "old.doc"), filepath.Join(d.dir, "old.docx")
		if err := os.WriteFile(old, docx, 0o600); err != nil {
			return err
		}
		if err := h.convert(old, mid); err != nil {
			return err
		}
		data, err := os.ReadFile(mid)
		if err != nil {
			return err
		}
		docx, ext = data, ".docx"
	}
	docx = unwrap(docx)
	src := filepath.Join(d.dir, "source"+ext)
	if err := os.WriteFile(src, docx, 0o600); err != nil {
		return err
	}
	return h.convert(src, filepath.Join(d.dir, "Editor.bin"))
}

// refresh מכין טעינה מחדש של מסמך פתוח, למשל אחרי שהרכיב שמצייר את החלון קרס: התוכן הוא האחרון שהגיע לכאן, ולא מה שנפתח בהתחלה
func (h *host) refresh(d *document) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.last == "" {
		return nil
	}
	docx, err := os.ReadFile(filepath.Join(d.dir, d.last+".docx"))
	if err == nil {
		err = h.fill(d, ".docx", docx)
	}
	if err != nil {
		return err
	}
	d.last, d.again = "", d.last == "draft"
	return nil
}

// show רושם מה מוצג בחלון. lost – המסמך שהיה פתוח כשהחלון חזר למסך הפתיחה בלי שביקשו.
// מסמך שרק עכשיו נטען לא נפתח שוב לבד, כדי שקובץ שמפיל את החלון לא יחזור בלי סוף
func (h *host) show(d *document) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.shown, h.since = d, time.Now()
}

// arrive – החלון עובר למסמך, והתוכן שלו עוד לא נמסר. העורך מבקש את התוכן במקביל, ולכן הוא יכול להימסר גם קודם
func (h *host) arrive(d *document) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.shown != d {
		h.shown = nil
	}
	h.since = time.Now()
}

// enter – רק החלון עצמו מגיע עם המפתח. פעם שנייה היא אחרי קריסה, ואז הכתובת היא של המסמך שהתוכנה הופעלה איתו:
// המסמך שבחלון יכול להיות אחר, ומסמך שמפיל את החלון מיד לא נפתח שוב
func (h *host) enter(q url.Values) {
	h.mu.Lock()
	crashed := h.shown != nil
	h.mu.Unlock()
	if id := h.lost(); id != "" {
		q.Set("doc", id)
	} else if crashed {
		q.Del("doc")
	}
}

func (h *host) lost() string {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.shown == nil || time.Since(h.since) < time.Minute {
		return ""
	}
	return h.shown.id
}

func (h *host) doc(r *http.Request) *document {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.docs[r.PathValue("id")]
}

// toDocx ממיר את מה שהעורך שלח ל־Word
func (h *host) toDocx(d *document, bin []byte, name string) ([]byte, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	return h.asWord(d, bin, name)
}

// asWord – כמו toDocx, כשהמסמך כבר נעול. שמירה וגיבוי נועלים עד סופם, כדי שטעינה מחדש באמצע תחכה להם
func (h *host) asWord(d *document, bin []byte, name string) ([]byte, error) {
	// לממיר דרושה תיקיית media ליד הקובץ, ולכן הקובץ נכתב בתיקיית המסמך
	from, made, to := filepath.Join(d.dir, name+".bin"), filepath.Join(d.dir, name+".new.docx"), filepath.Join(d.dir, name+".docx")
	os.Remove(made)
	if err := os.WriteFile(from, bin, 0o600); err != nil {
		return nil, err
	}
	if err := h.convert(from, made); err != nil {
		return nil, err
	}
	// רק עכשיו: אחרי קריסה חוזרים אל הקודם, ולכן המרה שנכשלה לא מוחקת אותו
	if err := os.Rename(made, to); err != nil {
		return nil, err
	}
	return os.ReadFile(to)
}

// save כותב את המסמך למקומו. לפני השמירה הראשונה מעל קובץ קיים נשמר עותק שלו
func (h *host) save(d *document, bin []byte, path string) (err error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	docx, err := h.asWord(d, bin, "draft")
	if err != nil {
		return err
	}
	d.last = "draft" // עד שהקובץ נכתב. אם הוא לא ייכתב, אחרי קריסה המסמך יחזור כמסמך שעוד לא נשמר
	defer func() {
		if err != nil {
			h.offer(d, docx)
		}
	}()
	if path != d.path || !d.kept {
		if err := keepOriginal(path); err != nil {
			return err
		}
	}
	// גם מה שלא נכתב כאן הוא גרסה: הקובץ כמו שהיה לפני השמירה הראשונה, ומה שתוכנה אחרת שמרה בו בינתיים.
	// גרסה שלא נשמרה אינה סיבה לא לשמור את המסמך
	if old, err := os.ReadFile(path); err == nil && strings.EqualFold(filepath.Ext(path), ".docx") {
		list, at := h.versions(path), time.Now()
		if st, err := os.Stat(path); err == nil && (len(list) == 0 || st.ModTime().After(list[0].Time)) {
			at = st.ModTime()
		}
		h.keepVersion(path, old, at) // מה שכבר נשמר כגרסה לא נשמר שוב
	}
	if err := writeWhole(path, docx); err != nil {
		return err
	}
	h.keepVersion(path, docx, time.Now())
	d.path, d.name, d.kept, d.known = path, filepath.Base(path), true, fingerprint(docx)
	if os.Rename(filepath.Join(d.dir, "draft.docx"), filepath.Join(d.dir, "saved.docx")) == nil {
		d.last = "saved"
	}
	d.again = false
	h.remember(path)
	h.dropDraft(d.id)
	if d.from != "" {
		h.dropDraft(d.from)
	}
	return nil
}

// openPath פותח קובץ מהדיסק. קובץ שאינו docx נפתח כמסמך חדש, כדי שהשמירה לא תחליף אותו בסוג אחר
func (h *host) openPath(path string) (*document, error) {
	d, err := h.load(path)
	if err == nil {
		h.remember(path)
	}
	return d, err
}

// load – כמו openPath, בלי לרשום במסמכים האחרונים
func (h *host) load(path string) (*document, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	name, ext := filepath.Base(path), strings.ToLower(filepath.Ext(path))
	if ext == ".ktav" {
		return h.hold(strings.TrimSuffix(name, filepath.Ext(name))+".docx", "", "ktav", data)
	}
	if ext == ".docx" && fromRoshem(data) {
		if err := checkDocx(data); err != nil {
			return nil, err
		}
		d, err := h.hold(name, path, "docx", data)
		return knowing(d, data), err
	}
	if ext != ".docx" {
		return h.open(strings.TrimSuffix(name, filepath.Ext(name))+".docx", "", ext, data)
	}
	d, err := h.open(name, path, ext, data)
	return knowing(d, data), err
}

func fingerprint(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func knowing(d *document, data []byte) *document {
	if d != nil {
		d.known = fingerprint(data)
	}
	return d
}

// changedOutside – תוכנה אחרת כתבה לקובץ מאז שנקרא או נשמר כאן. לפי התוכן ולא לפי התאריך, שסנכרון של תיקייה משנה.
// קובץ שנמחק או הועבר נכתב מחדש, ולא אובד בזה כלום
func changedOutside(d *document) bool {
	if d.path == "" || d.known == "" {
		return false
	}
	data, err := os.ReadFile(d.path)
	return err == nil && fingerprint(data) != d.known
}

func reply(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, err error) {
	log.Print(err)
	http.Error(w, err.Error(), http.StatusInternalServerError)
}

func keepOriginal(path string) error {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	ext := filepath.Ext(path)
	f, err := os.OpenFile(strings.TrimSuffix(path, ext)+" (לפני רושם)"+ext, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
	if errors.Is(err, os.ErrExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if _, err = f.Write(data); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}

// alive הוא הקו מהחלון אל הדף: כשמבקשים לסגור, הדף הוא שיודע אם יש מה לשמור
func (h *host) alive(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/event-stream")
	fmt.Fprint(w, "retry: 1000\n\n")
	w.(http.Flusher).Flush()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-h.window.ask:
			fmt.Fprint(w, "event: close\ndata: 1\n\n")
			w.(http.Flusher).Flush()
		}
	}
}

// clearOld מוחק תיקיות עבודה שנשארו מהפעלות שנקטעו. בתיקייה של הפעלה פעילה הקובץ lock תפוס ואי אפשר למחוק אותו
func clearOld(base string) {
	old, _ := filepath.Glob(filepath.Join(base, "run-*"))
	for _, dir := range old {
		if err := os.Remove(filepath.Join(dir, "lock")); err == nil || errors.Is(err, os.ErrNotExist) {
			os.RemoveAll(dir)
		}
	}
}

var mediaName = regexp.MustCompile(`^[\w.-]+$`)

// about – מה שהחלון צריך לדעת על מסמך. saved: יש לו קובץ, והשמירה לא תשאל איפה
func about(d *document) map[string]any {
	return map[string]any{"id": d.id, "name": d.name, "recovered": d.from != "" || d.again, "roshem": d.roshem, "saved": d.path != ""}
}

func (h *host) routes() http.Handler {
	files := func(dir string) http.Handler { return packed(filepath.Join(h.root, dir)) }

	private := http.NewServeMux()
	private.HandleFunc("POST /api/slot", func(w http.ResponseWriter, r *http.Request) { reply(w, map[string]string{"id": h.reserve()}) })
	private.HandleFunc("POST /api/new", h.opening(func(r *http.Request) (*document, error) {
		data, err := os.ReadFile(filepath.Join(h.root, "converter", "empty", "he-IL", "new.docx"))
		if err != nil {
			return nil, err
		}
		return h.open("מסמך חדש.docx", "", ".docx", data)
	}))
	private.HandleFunc("POST /api/pick", h.opening(func(r *http.Request) (*document, error) {
		dir := ""
		if list := h.recents(); len(list) > 0 {
			dir = list[0].Dir
		}
		path := pickFile(false, "", dir)
		if path == "" {
			return nil, nil
		}
		return h.openPath(path)
	}))
	private.HandleFunc("GET /api/recent", func(w http.ResponseWriter, r *http.Request) {
		reply(w, map[string]any{"files": h.recents(), "drafts": h.drafts(), "lost": h.lost()})
	})
	private.HandleFunc("POST /api/recent/{n}", h.opening(func(r *http.Request) (*document, error) {
		list := h.recents()
		n, err := strconv.Atoi(r.PathValue("n"))
		if err != nil || n < 0 || n >= len(list) || list[n].Path != r.URL.Query().Get("path") {
			return nil, errNoFile
		}
		return h.openPath(list[n].Path)
	}))
	private.HandleFunc("GET /api/prefs", func(w http.ResponseWriter, r *http.Request) { reply(w, h.prefs()) })
	private.HandleFunc("POST /api/prefs/{key}", func(w http.ResponseWriter, r *http.Request) {
		value, err := io.ReadAll(io.LimitReader(r.Body, maxPref+1))
		if err == nil {
			err = h.setPref(r.PathValue("key"), string(value))
		}
		if err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	private.HandleFunc("GET /api/templates", func(w http.ResponseWriter, r *http.Request) {
		list := []string{}
		for _, f := range h.templateFiles() {
			list = append(list, f.text)
		}
		reply(w, list)
	})
	private.HandleFunc("POST /api/templates/{template}", func(w http.ResponseWriter, r *http.Request) {
		text, err := io.ReadAll(io.LimitReader(r.Body, maxTemplate+1))
		if err == nil {
			err = h.saveTemplate(r.PathValue("template"), r.URL.Query().Get("name"), text)
		}
		if err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	private.HandleFunc("DELETE /api/templates/{template}", func(w http.ResponseWriter, r *http.Request) {
		if err := h.dropTemplate(r.PathValue("template")); err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	for _, method := range []string{"GET", "POST", "DELETE"} {
		private.HandleFunc(method+" /api/items/{kind}", h.items)
	}
	private.HandleFunc("GET /api/doc/{id}/versions", func(w http.ResponseWriter, r *http.Request) {
		d := h.doc(r)
		if d == nil {
			http.NotFound(w, r)
			return
		}
		reply(w, h.versions(d.path))
	})
	// גרסה קודמת נפתחת כמסמך חדש, בלי לגעת בקובץ עצמו
	private.HandleFunc("POST /api/doc/{id}/versions/{name}", func(w http.ResponseWriter, r *http.Request) {
		d, name := h.doc(r), r.PathValue("name")
		if d == nil || d.path == "" || !versionName.MatchString(name) {
			http.NotFound(w, r)
			return
		}
		data, err := os.ReadFile(filepath.Join(h.versionDir(d.path), name))
		if err != nil {
			fail(w, err)
			return
		}
		ms, _ := strconv.ParseInt(name[:13], 10, 64)
		title := strings.TrimSuffix(d.name, filepath.Ext(d.name)) + time.UnixMilli(ms).Format(" (2.1.2006 15.04)") + ".docx"
		old, err := h.open(title, "", ".docx", data)
		h.answer(w, r, old, err)
	})
	private.HandleFunc("DELETE /api/draft/{draft}", func(w http.ResponseWriter, r *http.Request) {
		for _, f := range h.drafts() {
			if f.ID == r.PathValue("draft") {
				h.dropDraft(f.ID)
				w.WriteHeader(http.StatusNoContent)
				return
			}
		}
		http.NotFound(w, r)
	})
	private.HandleFunc("POST /api/draft/{draft}", h.opening(func(r *http.Request) (*document, error) {
		for _, f := range h.drafts() {
			if f.ID != r.PathValue("draft") {
				continue
			}
			data, err := os.ReadFile(h.draftFile(f.ID, ".docx"))
			if err != nil {
				return nil, err
			}
			d, err := h.open(f.Name, f.Path, ".docx", data)
			if err == nil {
				d.from, d.known = f.ID, f.Known
			}
			return d, err
		}
		return nil, errNoFile
	}))
	private.HandleFunc("POST /upload/{id}", h.upload)
	private.HandleFunc("POST /downloadas/{id}", h.downloadAs)
	private.HandleFunc("GET /api/doc/{id}/file/{file}", h.file)
	private.HandleFunc("POST /api/doc/{id}/draft", func(w http.ResponseWriter, r *http.Request) {
		d := h.doc(r)
		if d == nil {
			http.NotFound(w, r)
			return
		}
		bin, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxFile))
		if err == nil {
			err = h.keepDraft(d, bin)
		}
		if err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	private.HandleFunc("GET /api/alive", h.alive)
	private.HandleFunc("GET /api/doc/{id}", h.describe)
	private.HandleFunc("GET /api/doc/{id}/roshem", func(w http.ResponseWriter, r *http.Request) {
		if d := h.doc(r); d != nil && d.roshem != "" {
			if data, err := h.held(d); err == nil {
				w.Header().Set("Content-Type", "application/octet-stream")
				w.Write(data)
				return
			}
		}
		http.NotFound(w, r)
	})
	private.HandleFunc("POST /api/doc/{id}/roshem", func(w http.ResponseWriter, r *http.Request) {
		d := h.doc(r)
		if d == nil {
			http.NotFound(w, r)
			return
		}
		docx, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxFile))
		if err == nil {
			err = h.converted(d, docx)
		}
		if err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	private.HandleFunc("POST /api/doc/{id}/docx", h.asDocx)
	private.HandleFunc("POST /api/doc/{id}/join", h.joinPick)
	private.HandleFunc("GET /api/doc/{id}/pictures", h.pictures)
	private.HandleFunc("GET /api/doc/{id}/folder", h.folderSearch)
	private.HandleFunc("POST /api/beside", h.openBeside)
	private.HandleFunc("POST /api/doc/{id}/copy/{kind}", h.saveCopy)
	private.HandleFunc("GET /api/doc/{id}/Editor.bin", h.content)
	private.HandleFunc("GET /api/doc/{id}/media/{file}", func(w http.ResponseWriter, r *http.Request) {
		if d, f := h.doc(r), r.PathValue("file"); d != nil && mediaName.MatchString(f) {
			http.ServeFile(w, r, filepath.Join(d.dir, "media", f))
			return
		}
		http.NotFound(w, r)
	})
	private.HandleFunc("POST /api/doc/{id}/save", func(w http.ResponseWriter, r *http.Request) {
		d := h.doc(r)
		if d == nil {
			http.NotFound(w, r)
			return
		}
		bin, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxFile))
		if err != nil {
			fail(w, err)
			return
		}
		path, ask := d.path, r.URL.Query()
		if !ask.Has("as") && !ask.Has("over") && changedOutside(d) {
			http.Error(w, "הקובץ השתנה בתוכנה אחרת", http.StatusConflict)
			return
		}
		if path == "" || ask.Has("as") {
			dir := filepath.Dir(d.path)
			if d.path == "" {
				dir = ""
			}
			if path = pickFile(true, d.name, dir); path == "" {
				w.WriteHeader(http.StatusNoContent) // המשתמש ביטל
				return
			}
			if !strings.EqualFold(filepath.Ext(path), ".docx") {
				path += ".docx"
			}
		}
		if err := h.save(d, bin, path); err != nil {
			fail(w, err)
			return
		}
		reply(w, map[string]string{"name": d.name})
	})
	private.HandleFunc("GET /sdkjs/common/AllFonts.js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		w.Write(h.fonts().Catalog(false))
	})
	private.HandleFunc("POST /api/title", func(w http.ResponseWriter, r *http.Request) {
		t, _ := io.ReadAll(io.LimitReader(r.Body, 2048))
		h.window.title(string(t))
	})
	private.HandleFunc("POST /api/closing", func(w http.ResponseWriter, r *http.Request) { h.window.heard.Store(true) })
	private.HandleFunc("POST /api/close", func(w http.ResponseWriter, r *http.Request) { h.window.allowClose() })
	private.HandleFunc("POST /api/link", func(w http.ResponseWriter, r *http.Request) {
		a, _ := io.ReadAll(io.LimitReader(r.Body, 8192))
		if !webLink(string(a)) {
			http.Error(w, "הקישור לא נפתח", http.StatusBadRequest)
			return
		}
		openLink(string(a))
	})
	private.HandleFunc("GET /api/about", func(w http.ResponseWriter, r *http.Request) {
		reply(w, map[string]string{"version": version, "dated": built})
	})
	for path, file := range map[string]string{"/license": "LICENSE-ONLYOFFICE.txt", "/license/3dparty": "3DPARTYLICENSE.txt", "/license/components": "COMPONENTS.txt", "/license/notice": "NOTICE.txt"} {
		private.HandleFunc("GET "+path, func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			http.ServeFile(w, r, filepath.Join(h.root, file))
		})
	}
	private.HandleFunc("GET /api/fonts", func(w http.ResponseWriter, r *http.Request) { reply(w, h.fonts().Shown()) })
	private.HandleFunc("GET /api/fonts.css", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/css; charset=utf-8")
		io.WriteString(w, h.fonts().CSS())
	})
	private.HandleFunc("GET /own-fonts/{file}", func(w http.ResponseWriter, r *http.Request) {
		path := h.fonts().Own(r.PathValue("file"))
		if path == "" {
			http.NotFound(w, r)
			return
		}
		http.ServeFile(w, r, path)
	})
	private.HandleFunc("GET /sdkjs/common/Images/{file}", func(w http.ResponseWriter, r *http.Request) {
		// הדוגמאות של רשימת הגופנים של העורך: פס אחד ריק. במקומה נפתח הבורר של רושם
		if strings.HasPrefix(r.PathValue("file"), "fonts_thumbnail") {
			w.Write([]byte{0, 0, 1, 44, 0, 0, 0, 28, 0, 0, 0, 1})
			return
		}
		files("editors").ServeHTTP(w, r)
	})
	private.HandleFunc("GET /fonts/{file}", func(w http.ResponseWriter, r *http.Request) {
		shop, name := h.fonts(), r.PathValue("file")
		tag := shop.Tag(name)
		if tag != "" {
			w.Header().Set("ETag", tag)
			if r.Header.Get("If-None-Match") == tag {
				w.WriteHeader(http.StatusNotModified)
				return
			}
		}
		data, err := shop.File(name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		w.Write(data)
	})
	private.Handle("GET /sdkjs/", files("editors"))
	private.Handle("GET /web-apps/", files("editors"))
	private.Handle("GET /", files("ui"))

	pane := http.StripPrefix("/pane", files("pane"))
	own := fmt.Sprintf("127.0.0.1:%d", h.port)
	other := fmt.Sprintf("localhost:%d", h.port)
	// עוגייה משותפת לכל היציאות באותה כתובת, ולכן לכל חלון שם משלו; אחרת חלון שני היה חוסם את הראשון
	cookie := fmt.Sprintf("roshem-%d", h.port)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		if strings.HasPrefix(r.URL.Path, "/api/") {
			w.Header().Set("Cache-Control", "no-store") // תוכן המסמך לא נשאר במטמון של הדפדפן
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		// החלונית מוגשת מכתובת אחרת כדי שהדפדפן יריץ אותה בתהליך נפרד, והעימוד לא יעצור את ההקלדה.
		// אין בה מידע: המסמך מגיע אליה מהחלון
		if r.Host == other {
			if r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/pane/") {
				pane.ServeHTTP(w, r)
				return
			}
			http.NotFound(w, r)
			return
		}
		if r.Host != own {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		if t := r.URL.Query().Get("token"); t == h.token && r.URL.Path == "/" {
			http.SetCookie(w, &http.Cookie{Name: cookie, Value: h.token, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode})
			q := r.URL.Query()
			q.Del("token")
			h.enter(q)
			http.Redirect(w, r, "/?"+q.Encode(), http.StatusSeeOther)
			return
		}
		if c, err := r.Cookie(cookie); err != nil || c.Value != h.token {
			http.Error(w, "יש לפתוח את החלון מתוך רושם", http.StatusForbidden)
			return
		}
		if o := r.Header.Get("Origin"); r.Method != http.MethodGet && o != "http://"+own {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}
		private.ServeHTTP(w, r)
	})
}

// לתוכנה אין חלון שורת פקודה, ולכן שגיאה בפתיחה מוצגת בהודעה
func stop(err error) {
	log.Print(err)
	message("רושם לא נפתח.\n"+err.Error(), errorIcon)
	os.Exit(1)
}

// listen מעדיף יציאות קבועות: הדפדפן שומר את ההגדרות ואת הקבצים שכבר טען לפי הכתובת, כולל היציאה.
// חלון נוסף מקבל את הבאה בתור
func listen(port int) (net.Listener, error) {
	if port != 0 {
		return net.Listen("tcp4", fmt.Sprintf("127.0.0.1:%d", port))
	}
	for p := 47610; p < 47620; p++ {
		if ln, err := net.Listen("tcp4", fmt.Sprintf("127.0.0.1:%d", p)); err == nil {
			return ln, nil
		}
	}
	return net.Listen("tcp4", "127.0.0.1:0")
}

// נקבעים בבנייה
var version, built = "", ""

func main() {
	exe, _ := os.Executable()
	root := flag.String("root", filepath.Dir(exe), "תיקיית התוכנה")
	quiet := flag.Bool("server", false, "שרת בלבד, בלי לפתוח חלון")
	data := flag.String("data", "", "תיקיית הנתונים; ברירת המחדל בפרופיל המשתמש")
	port := flag.Int("port", 0, "יציאה קבועה")
	inspect := flag.Int("inspect", 0, "יציאה לכלי הבדיקה של החלון; לבדיקות בלבד")
	flag.Parse()

	base, err := os.UserCacheDir()
	if err != nil {
		stop(err)
	}
	base = filepath.Join(base, "RoshemOffice")
	if *data != "" {
		base, _ = filepath.Abs(*data)
	}
	if err := os.MkdirAll(base, 0o700); err != nil {
		stop(err)
	}
	clearOld(base)
	work, err := os.MkdirTemp(base, "run-")
	if err != nil {
		stop(err)
	}
	lock, err := os.Create(filepath.Join(work, "lock"))
	if err != nil {
		stop(err)
	}
	defer os.RemoveAll(work)
	defer lock.Close()

	// קריאת הגופנים וההמרה נמשכות כמה שניות, ולכן הן ברקע והחלון נפתח מיד
	fonts := sync.OnceValue(func() *fontShop {
		s, err := openFontShop(filepath.Join(*root, "fonts.txt"), filepath.Join(*root, "fonts", "ASC.ttf"), filepath.Join(base, "fonts.bin"))
		if err != nil {
			stop(err)
		}
		return s
	})
	go fonts()
	ln, err := listen(*port)
	if err != nil {
		stop(err)
	}
	h := &host{root: *root, base: base, templates: templateDir(*data), work: work, parts: map[string][]byte{}, titles: map[string]string{}, token: secret(), fonts: fonts, port: ln.Addr().(*net.TCPAddr).Port, window: newWindow(), docs: map[string]*document{}, slots: map[string]*slot{}}

	q := url.Values{"token": {h.token}}
	if path := flag.Arg(0); path != "" {
		path, _ = filepath.Abs(path)
		id, begun := h.reserve(), make(chan struct{})
		go h.into(id, func() (*document, error) {
			close(begun)
			return h.openPath(path)
		})
		<-begun
		q.Set("doc", id)
	}
	address := fmt.Sprintf("http://127.0.0.1:%d/?%s", h.port, q.Encode())
	srv := &http.Server{Handler: h.routes(), ReadHeaderTimeout: 10 * time.Second}
	if *quiet {
		fmt.Println(address)
		log.Print(srv.Serve(ln))
		return
	}
	go srv.Serve(ln)
	if err := h.window.run(address, base, *inspect); err != nil {
		stop(err)
	}
}
