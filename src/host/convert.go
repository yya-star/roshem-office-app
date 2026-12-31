// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"
)

// Word → הפורמט הפנימי של העורך ובחזרה, בממיר x2t. הוא מקבל קובץ משימה ב־XML
func (h *host) convert(from, to string) error { return h.run(task{From: from, To: to}) }

type task struct {
	XMLName    xml.Name `xml:"TaskQueueDataConvert"`
	From       string   `xml:"m_sFileFrom"`
	To         string   `xml:"m_sFileTo"`
	FormatFrom int      `xml:"m_nFormatFrom,omitempty"`
	FormatTo   int      `xml:"m_nFormatTo,omitempty"`
	AllFonts   string   `xml:"m_sAllFontsPath"`
	FontDir    string   `xml:"m_sFontDir"`
	Temp       string   `xml:"m_sTempDir"`
	NoBase64   bool     `xml:"m_bIsNoBase64"`
	Options    string   `xml:"m_sJsonParams,omitempty"`
}

func (h *host) run(t task) error {
	tmp, err := os.MkdirTemp(h.work, "x2t-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	fonts := filepath.Join(tmp, "AllFonts.js")
	catalog, selection := h.fonts().catalog(true)
	if err := os.WriteFile(fonts, catalog, 0o600); err != nil {
		return err
	}
	// יצירת PDF מחפשת גופנים בקובץ הזה, ובלעדיו הממיר קורס
	if err := os.WriteFile(filepath.Join(tmp, "font_selection.bin"), selection, 0o600); err != nil {
		return err
	}
	os.Mkdir(filepath.Join(tmp, "t"), 0o700)
	t.AllFonts, t.FontDir, t.Temp, t.NoBase64 = fonts, tmp, filepath.Join(tmp, "t"), true
	data, err := xml.Marshal(t)
	if err != nil {
		return err
	}
	job := filepath.Join(tmp, "task.xml")
	if err := os.WriteFile(job, append([]byte(xml.Header), data...), 0o600); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancel()
	cmd := exec.CommandContext(ctx, filepath.Join(h.root, "converter", "x2t.exe"), job)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	out, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("ההמרה נכשלה: %w %s", err, bytes.TrimSpace(out))
	}
	if st, err := os.Stat(t.To); err != nil || st.Size() == 0 {
		return errors.New("ההמרה לא יצרה קובץ")
	}
	return nil
}
