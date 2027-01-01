// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"
)

// ROSHEM_PAGES הוא קובץ עמודים שהעורך שלח להדפסה
func TestPDF(t *testing.T) {
	pages := os.Getenv("ROSHEM_PAGES")
	if pages == "" {
		t.Skip("ROSHEM_PAGES")
	}
	root, _ := filepath.Abs(filepath.Join("..", "..", "dist"))
	asc, _ := filepath.Glob(filepath.Join(root, "fonts", "ASC.ttf"))
	path := ""
	if len(asc) > 0 {
		path = asc[0]
	}
	fonts, err := openFontShop(filepath.Join(root, "fonts.txt"), path, "")
	if err != nil {
		t.Fatal(err)
	}
	h := &host{root: root, work: t.TempDir(), fonts: func() *fontShop { return fonts }}
	to := filepath.Join(h.work, "out.pdf")
	if err := h.run(task{From: pages, To: to, FormatFrom: formatPages, FormatTo: formatPDF}); err != nil {
		t.Fatal(err)
	}
	data, _ := os.ReadFile(to)
	if !bytes.HasPrefix(data, []byte("%PDF-")) {
		t.Fatal("not a PDF")
	}
	t.Log(len(data), "bytes")
}
