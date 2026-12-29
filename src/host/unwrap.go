// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"archive/zip"
	"bytes"
	"io"
	"regexp"
	"strings"
)

// הממיר משמיט טקסט שנמצא בתוך תגיות XML מותאמות של Word. העטיפה מוסרת לפני ההמרה, והטקסט נשאר
var (
	wrapProps = regexp.MustCompile(`(?s)<w:customXmlPr(?:\s[^>]*?)?(?:/>|>.*?</w:customXmlPr>)`)
	wrapTag   = regexp.MustCompile(`</?w:customXml(?:\s[^>]*)?>`)
)

func unwrap(docx []byte) []byte {
	z, err := zip.NewReader(bytes.NewReader(docx), int64(len(docx)))
	if err != nil {
		return docx
	}
	changed := map[string][]byte{}
	for _, f := range z.File {
		if !strings.HasPrefix(f.Name, "word/") || strings.Count(f.Name, "/") != 1 || !strings.HasSuffix(f.Name, ".xml") {
			continue
		}
		r, err := f.Open()
		if err != nil {
			return docx
		}
		data, err := io.ReadAll(io.LimitReader(r, maxFile))
		r.Close()
		if err != nil {
			return docx
		}
		if wrapTag.Match(data) {
			changed[f.Name] = wrapTag.ReplaceAll(wrapProps.ReplaceAll(data, nil), nil)
		}
	}
	if len(changed) == 0 {
		return docx
	}
	var out bytes.Buffer
	w := zip.NewWriter(&out)
	for _, f := range z.File {
		if data, ok := changed[f.Name]; ok {
			p, err := w.Create(f.Name)
			if err == nil {
				_, err = p.Write(data)
			}
			if err != nil {
				return docx
			}
		} else if w.Copy(f) != nil {
			return docx
		}
	}
	if w.Close() != nil {
		return docx
	}
	return out.Bytes()
}
