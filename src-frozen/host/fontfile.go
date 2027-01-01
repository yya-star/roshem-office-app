// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"bytes"
	"encoding/binary"
	"encoding/gob"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"unicode/utf16"
)

// קריאת קובצי הגופנים, ושמירת מה שנקרא להפעלה הבאה

// knownFont – מה שנקרא מקובץ אחד. כל עוד הגודל והזמן לא השתנו, לא קוראים אותו שוב
type knownFont struct {
	Size, Time int64
	Faces      []*face // ריק – הקובץ אינו גופן שאפשר להשתמש בו
}

// knownFonts.Version משתנה כשנקרא מהגופן משהו נוסף
type knownFonts struct {
	Version int
	Files   map[string]knownFont
}

const knownVersion = 1

func loadKnown(path string) map[string]knownFont {
	var k knownFonts
	data, err := os.ReadFile(path)
	if err != nil || gob.NewDecoder(bytes.NewReader(data)).Decode(&k) != nil || k.Version != knownVersion {
		return nil
	}
	return k.Files
}

// saveKnown כותב לקובץ אחר ומחליף: ייתכן שחלון שני קורא אותו עכשיו
func saveKnown(path string, files map[string]knownFont) {
	var b bytes.Buffer
	if gob.NewEncoder(&b).Encode(knownFonts{knownVersion, files}) != nil {
		return
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), "fonts-*.tmp")
	if err != nil {
		return
	}
	_, err = tmp.Write(b.Bytes())
	if e := tmp.Close(); err != nil || e != nil || os.Rename(tmp.Name(), path) != nil {
		os.Remove(tmp.Name())
	}
}

func readAll(files []string, known string) [][]*face {
	old := loadKnown(known)
	found, now := make([][]*face, len(files)), map[string]knownFont{}
	fresh := false
	var mu sync.Mutex
	var wg sync.WaitGroup
	slots := make(chan struct{}, 8)
	for i, path := range files {
		wg.Add(1)
		go func() {
			defer wg.Done()
			slots <- struct{}{}
			defer func() { <-slots }()
			info, err := os.Stat(path)
			if err != nil {
				return
			}
			k, same := old[path]
			if same = same && k.Size == info.Size() && k.Time == info.ModTime().UnixNano(); !same {
				k = knownFont{Size: info.Size(), Time: info.ModTime().UnixNano()}
				// קובץ שלא נפתח הפעם – למשל תפוס – ייקרא שוב בהפעלה הבאה
				if k.Faces, err = readFaces(path); err != nil && !errors.Is(err, errFont) {
					return
				}
			}
			mu.Lock()
			defer mu.Unlock()
			found[i], now[path] = k.Faces, k
			fresh = fresh || !same
		}()
	}
	wg.Wait()
	if known != "" && (fresh || len(now) != len(old)) {
		saveKnown(known, now)
	}
	return found
}

var errFont = errors.New("not a font")

func readFaces(path string) (out []*face, err error) {
	defer func() {
		if recover() != nil {
			out, err = nil, errFont
		}
	}()
	in, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer in.Close()
	info, err := in.Stat()
	if err != nil {
		return nil, err
	}
	be := binary.BigEndian
	// רק הטבלאות שצריך: ציורי האותיות הם כמעט כל הקובץ, והעורך טוען אותם כשמשתמשים בגופן
	part := func(off, size int64) []byte {
		b := make([]byte, max(0, min(size, info.Size()-off)))
		if n, e := in.ReadAt(b, off); n < len(b) {
			err = e
		}
		return b
	}
	start := part(0, 12)
	if err != nil {
		return nil, err
	}
	offsets := []int64{0}
	if string(start[:4]) == "ttcf" {
		list := part(12, 4*int64(be.Uint32(start[8:])))
		offsets = nil
		for ; len(list) >= 4; list = list[4:] {
			offsets = append(offsets, int64(be.Uint32(list)))
		}
	}
	for i, off := range offsets {
		tables := map[string][]byte{}
		dir := part(off+12, 16*int64(be.Uint16(part(off, 12)[4:])))
		for ; len(dir) >= 16; dir = dir[16:] {
			at, size := int64(be.Uint32(dir[8:])), int64(be.Uint32(dir[12:]))
			switch name := string(dir[:4]); name {
			case "name", "cmap", "OS/2", "head", "post":
				if name == "post" {
					size = min(size, 16)
				}
				tables[name] = part(at, size)
			case "CFF ":
				tables[name] = []byte{}
			}
		}
		if err != nil {
			return nil, err
		}
		f := &face{Path: path, File: filepath.Base(path), Index: i, Format: 1}
		if tables["CFF "] != nil {
			f.Format = 2
		}
		f.Family, f.Names = readNames(tables["name"])
		if f.Family == "" {
			continue
		}
		s16 := func(b []byte) int16 { return int16(be.Uint16(b)) }
		if p := tables["post"]; len(p) >= 16 {
			f.Fixed = be.Uint32(p[12:]) != 0
		}
		scale := func(v int16) int16 { return v }
		if h := tables["head"]; len(h) >= 46 {
			em := int(be.Uint16(h[18:]))
			mac := be.Uint16(h[44:])
			f.Bold, f.Italic = mac&1 != 0, mac&2 != 0
			if em > 0 {
				scale = func(v int16) int16 { return int16(int(v) * 1000 / em) }
			}
		}
		if o := tables["OS/2"]; len(o) >= 78 {
			f.Avg, f.Weight, f.Width, f.FsType = scale(s16(o[2:])), be.Uint16(o[4:]), be.Uint16(o[6:]), be.Uint16(o[8:])
			f.FamilyClass = s16(o[30:])
			copy(f.Panose[:], o[32:42])
			for k := range f.Unicode {
				f.Unicode[k] = be.Uint32(o[42+4*k:])
			}
			sel := be.Uint16(o[62:])
			f.Italic, f.Bold = sel&1 != 0, sel&32 != 0
			f.Asc, f.Desc, f.Gap = scale(s16(o[68:])), scale(s16(o[70:])), scale(s16(o[72:]))
			if len(o) >= 86 {
				f.Codepage = [2]uint32{be.Uint32(o[78:]), be.Uint32(o[82:])}
			}
			if len(o) >= 90 {
				f.Xheight, f.Capheight = scale(s16(o[86:])), scale(s16(o[88:]))
			}
		}
		f.Ranges = readRanges(tables["cmap"])
		out = append(out, f)
	}
	return out, nil
}

// השם באנגלית הוא שם המשפחה; השמות בשאר השפות (למשל "דוד") נשמרים לצידו
func readNames(t []byte) (string, []string) {
	be := binary.BigEndian
	if len(t) < 6 {
		return "", nil
	}
	n, base := int(be.Uint16(t[2:])), int(be.Uint16(t[4:]))
	family, others, seen := "", []string{}, map[string]bool{}
	for i := 0; i < n; i++ {
		r := t[6+12*i:]
		if be.Uint16(r) != 3 || be.Uint16(r[6:]) != 1 {
			continue
		}
		size, off := int(be.Uint16(r[8:])), base+int(be.Uint16(r[10:]))
		u := make([]uint16, size/2)
		for k := range u {
			u[k] = be.Uint16(t[off+2*k:])
		}
		name := string(utf16.Decode(u))
		if be.Uint16(r[4:]) == 0x409 {
			family = name
		} else if !seen[name] {
			seen[name] = true
			others = append(others, name)
		}
	}
	if family == "" && len(others) > 0 {
		family, others = others[0], others[1:]
	}
	return family, others
}

func readRanges(t []byte) (out [][2]int) {
	be := binary.BigEndian
	if len(t) < 4 {
		return nil
	}
	best, score := -1, 0
	for i := 0; i < int(be.Uint16(t[2:])); i++ {
		r := t[4+8*i:]
		p, e, off := be.Uint16(r), be.Uint16(r[2:]), int(be.Uint32(r[4:]))
		s := 0
		switch {
		case p == 3 && e == 10 && be.Uint16(t[off:]) == 12:
			s = 3
		case p == 3 && e == 1 && be.Uint16(t[off:]) == 4:
			s = 2
		case p == 0 && be.Uint16(t[off:]) == 4:
			s = 1
		}
		if s > score {
			best, score = off, s
		}
	}
	if best < 0 {
		return nil
	}
	s := t[best:]
	if be.Uint16(s) == 12 {
		for i := 0; i < int(be.Uint32(s[12:])); i++ {
			g := s[16+12*i:]
			out = append(out, [2]int{int(be.Uint32(g)), int(be.Uint32(g[4:]))})
		}
		return out
	}
	segs := int(be.Uint16(s[6:])) / 2
	for i := 0; i < segs; i++ {
		end, start := int(be.Uint16(s[14+2*i:])), int(be.Uint16(s[16+2*segs+2*i:]))
		if start <= end && start != 0xFFFF {
			out = append(out, [2]int{start, end})
		}
	}
	return out
}
