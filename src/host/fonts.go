// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"bufio"
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
)

// הקטלוג שהעורך והממיר קוראים (AllFonts.js, גרסה 2): הגופנים שמצורפים לרושם, ואלה שמותקנים ב־Windows.
// הקבצים עצמם נקראים רק כשמשתמשים בגופן

type face struct {
	Path, File    string
	Index         int
	Family        string
	Names         []string
	Italic, Bold  bool
	Fixed         bool
	Panose        [10]byte
	Unicode       [4]uint32
	Codepage      [2]uint32
	Weight, Width uint16
	FamilyClass   int16
	Format        int16
	Avg, Asc, Desc, Gap,
	Xheight, Capheight int16
	FsType uint16
	Ranges [][2]int
	Own    bool // מצורף לרושם
}

type fontShop struct {
	mu     sync.Mutex
	faces  []*face
	byFile map[string]string // שם הקובץ → הנתיב המלא
	first  map[string]int    // הגופנים שמהם נלקח תחליף לתו חסר, לפי הסדר
	built  [2]struct {       // הקטלוג לעורך ולממיר. הבנייה עוברת על כל התווים של כל הגופנים
		once          sync.Once
		js, selection []byte
	}
}

func fontKey(s string) string { return strings.ToLower(strings.TrimSpace(s)) }

func fontDirs() []string {
	win := os.Getenv("WINDIR")
	if win == "" {
		win = `C:\Windows`
	}
	return []string{
		filepath.Join(win, "Fonts"),
		filepath.Join(os.Getenv("LOCALAPPDATA"), "Microsoft", "Windows", "Fonts"),
	}
}

// openFontShop – list הוא fonts.txt, asc גופן הסימנים של העורך, ו־known הקובץ שבו נשמר מה שכבר נקרא
func openFontShop(list, asc, known string) (*fontShop, error) {
	s := &fontShop{byFile: map[string]string{}, first: map[string]int{}}
	f, err := os.Open(list)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	for sc := bufio.NewScanner(f); sc.Scan(); {
		line := strings.TrimPrefix(sc.Text(), "\ufeff")
		if line = strings.TrimSpace(line); line != "" && !strings.HasPrefix(line, "#") {
			s.first[fontKey(line)] = len(s.first)
		}
	}
	var files []string
	for _, dir := range append([]string{filepath.Dir(asc)}, fontDirs()...) {
		entries, _ := os.ReadDir(dir)
		for _, e := range entries {
			switch strings.ToLower(filepath.Ext(e.Name())) {
			case ".ttf", ".otf", ".ttc":
				files = append(files, filepath.Join(dir, e.Name()))
			}
		}
	}
	found := readAll(files, known)
	own := map[string]bool{}
	for _, ff := range found {
		for _, f := range ff {
			f.Own = filepath.Dir(f.Path) == filepath.Dir(asc)
			if f.Own {
				own[f.Family] = true
			}
		}
	}
	for _, ff := range found {
		for _, f := range ff {
			// גופן שמצורף גובר על המותקן באותו שם: העימוד מצויר בו, והשורות חייבות להיות זהות
			if old, ok := s.byFile[f.File]; (ok && old != f.Path) || (own[f.Family] && !f.Own) || strings.HasPrefix(f.Family, "@") {
				continue
			}
			s.byFile[f.File] = f.Path
			s.faces = append(s.faces, f)
		}
	}
	return s, nil
}

type shownFont struct {
	Name  string `json:"name"`
	Title string `json:"title"` // עם השם העברי, אם יש
	He    bool   `json:"he"`
	Own   bool   `json:"own"`
	Nikud bool   `json:"nikud"`
	Taam  bool   `json:"taam"`
}

// count – כמה תווים יש בגופן מתוך הטווח. הם יכולים להיות מחולקים לכמה רצפים
func (f *face) count(from, to int) int {
	n := 0
	for _, r := range f.Ranges {
		n += max(0, min(r[1], to)-max(r[0], from)+1)
	}
	return n
}

func (f *face) hebrew() bool { return f.count(0x5D0, 0x5EA) >= 27 }

// nikud – משווא עד חולם, קובוץ ודגש, ונקודות השי״ן
func (f *face) nikud() bool {
	return f.count(0x5B0, 0x5B9)+f.count(0x5BB, 0x5BC)+f.count(0x5C1, 0x5C2) == 14
}

// taam – הטעמים. סימנים נדירים חסרים גם בגופנים שיש בהם טעמים
func (f *face) taam() bool { return f.count(0x591, 0x5AE) >= 24 }

// Shown – המשפחות לבורר הגופנים
func (s *fontShop) Shown() []shownFont {
	set, out := map[string]bool{}, []shownFont{}
	for _, f := range s.faces {
		if set[f.Family] || f.Family == "ASCW3" {
			continue
		}
		set[f.Family] = true
		x := shownFont{Name: f.Family, Title: f.Family, He: f.hebrew(), Own: f.Own, Nikud: f.nikud(), Taam: f.taam()}
		for _, n := range f.Names {
			if strings.ContainsFunc(n, func(r rune) bool { return r >= 0x5D0 && r <= 0x5EA }) {
				x.Title += " – " + n
				break
			}
		}
		out = append(out, x)
	}
	sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name) })
	return out
}

// CSS של הגופנים המצורפים, כדי שגם הדוגמאות שבבורר יצוירו בהם
func (s *fontShop) CSS() string {
	var b strings.Builder
	for _, f := range s.faces {
		if f.Own && f.Family != "ASCW3" {
			weight := 400
			if f.Bold {
				weight = 700
			}
			fmt.Fprintf(&b, "@font-face{font-family:%q;font-weight:%d;src:url(%q)}\n", f.Family, weight, "/own-fonts/"+f.File)
		}
	}
	return b.String()
}

// Own – קובץ של גופן מצורף, כמו שהוא
func (s *fontShop) Own(name string) string {
	for _, f := range s.faces {
		if f.Own && f.File == name {
			return f.Path
		}
	}
	return ""
}

// Catalog בונה את AllFonts.js. לממיר – עם נתיבים מלאים; לעורך – עם שמות קבצים בלבד
func (s *fontShop) Catalog(full bool) []byte {
	js, _ := s.catalog(full)
	return js
}

func (s *fontShop) catalog(full bool) (js, selection []byte) {
	b := &s.built[0]
	if full {
		b = &s.built[1]
	}
	b.once.Do(func() { b.js, b.selection = s.build(full) })
	return b.js, b.selection
}

func (s *fontShop) build(full bool) (js, selection []byte) {
	faces := s.faces
	where := func(f *face) string {
		if full {
			return filepath.ToSlash(f.Path)
		}
		return f.File
	}
	files, at := []string{}, map[string]int{}
	type family struct {
		name  string
		slots [8]int
		faces []*face
	}
	families, byName := []*family{}, map[string]*family{}
	var bin bytes.Buffer
	long := func(b *bytes.Buffer, v int) { binary.Write(b, binary.LittleEndian, int32(v)) }
	str := func(b *bytes.Buffer, v string) { long(b, len(v)); b.WriteString(v) }
	flag := func(b *bytes.Buffer, v bool) {
		if v {
			long(b, 1)
		} else {
			long(b, 0)
		}
	}
	long(&bin, len(faces))
	for _, f := range faces {
		path := where(f)
		if _, ok := at[path]; !ok {
			at[path] = len(files)
			files = append(files, path)
		}
		fam := byName[f.Family]
		if fam == nil {
			fam = &family{name: f.Family, slots: [8]int{-1, -1, -1, -1, -1, -1, -1, -1}}
			byName[f.Family] = fam
			families = append(families, fam)
		}
		fam.faces = append(fam.faces, f)
		// הסדר בקטלוג: רגיל, נטוי, מודגש, מודגש נטוי
		slot := 0
		if f.Italic {
			slot++
		}
		if f.Bold {
			slot += 2
		}
		if fam.slots[slot*2] < 0 {
			fam.slots[slot*2], fam.slots[slot*2+1] = at[path], f.Index
		}

		var r bytes.Buffer
		str(&r, f.Family)
		long(&r, len(f.Names))
		for _, n := range f.Names {
			str(&r, n)
		}
		str(&r, path)
		long(&r, f.Index)
		flag(&r, f.Italic)
		flag(&r, f.Bold)
		flag(&r, f.Fixed)
		long(&r, 10)
		r.Write(f.Panose[:])
		for _, v := range []any{f.Unicode, f.Codepage, f.Weight, f.Width, f.FamilyClass, f.Format,
			f.Avg, f.Asc, f.Desc, f.Gap, f.Xheight, f.Capheight, f.FsType} {
			binary.Write(&r, binary.LittleEndian, v)
		}
		long(&bin, r.Len()+4)
		bin.Write(r.Bytes())
	}
	sort.SliceStable(families, func(i, j int) bool { return families[i].name < families[j].name })

	infos, ranges := [][]any{}, []int{}
	for _, fam := range families {
		row := []any{fam.name}
		for _, v := range fam.slots {
			row = append(row, v)
		}
		infos = append(infos, row)
	}
	// תחליף לתו שחסר בגופן: הגופן הראשון שיש בו התו, לפי הסדר של fonts.txt ואחריו כל השאר
	prefer := make([]int, len(families))
	for i := range prefer {
		prefer[i] = i
	}
	rank := func(f *family) int {
		if n, ok := s.first[fontKey(f.name)]; ok {
			return n
		}
		if f.faces[0].Own {
			return len(s.first)
		}
		return len(s.first) + 1
	}
	sort.SliceStable(prefer, func(i, j int) bool { return rank(families[prefer[i]]) < rank(families[prefer[j]]) })
	covered := map[int]bool{}
	for _, i := range prefer {
		fam := families[i]
		if fam.name == "ASCW3" {
			continue
		}
		for _, r := range fam.faces[0].Ranges {
			from := -1
			for c := r[0]; c <= r[1]+1; c++ {
				if c <= r[1] && !covered[c] {
					covered[c] = true
					if from < 0 {
						from = c
					}
				} else if from >= 0 {
					ranges = append(ranges, from, c-1, i)
					from = -1
				}
			}
		}
	}
	// העורך מחפש בטווחים בחיפוש בינרי
	order := make([][3]int, 0, len(ranges)/3)
	for i := 0; i < len(ranges); i += 3 {
		order = append(order, [3]int{ranges[i], ranges[i+1], ranges[i+2]})
	}
	sort.Slice(order, func(i, j int) bool { return order[i][0] < order[j][0] })
	flat := make([]int, 0, len(ranges))
	for _, r := range order {
		flat = append(flat, r[:]...)
	}

	var out bytes.Buffer
	put := func(name string, v any) {
		data, _ := json.Marshal(v)
		fmt.Fprintf(&out, "window[%q] = %s;\n", name, data)
	}
	put("__all_fonts_js_version__", 2)
	put("__fonts_files", files)
	put("__fonts_infos", infos)
	put("__fonts_ranges", flat)
	put("g_fonts_selection_bin", base64.StdEncoding.EncodeToString(bin.Bytes()))
	return out.Bytes(), bin.Bytes()
}

// Tag – סימן של קובץ הגופן. הדפדפן שומר את הגופן ושואל לפיו אם הוא השתנה, ואז הקובץ לא נקרא ולא עובר שוב
func (s *fontShop) Tag(name string) string {
	info, err := os.Stat(s.byFile[name])
	if err != nil {
		return ""
	}
	return fmt.Sprintf(`"%x-%x"`, info.Size(), info.ModTime().UnixNano())
}

// File מחזיר קובץ גופן כמו שגרסת הדפדפן של העורך מצפה לו: 32 הבתים הראשונים מעורבלים
func (s *fontShop) File(name string) ([]byte, error) {
	path, ok := s.byFile[name]
	if !ok {
		return nil, os.ErrNotExist
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	key := [16]byte{0xA0, 0x66, 0xD6, 0x20, 0x14, 0x96, 0x47, 0xfa, 0x95, 0x69, 0xB8, 0x50, 0xB0, 0x41, 0x49, 0x48}
	for i := 0; i < 32 && i < len(data); i++ {
		data[i] ^= key[i%16]
	}
	return data, nil
}
