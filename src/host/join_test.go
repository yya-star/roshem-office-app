// SPDX-License-Identifier: AGPL-3.0-only

package main

import (
	"path/filepath"
	"reflect"
	"syscall"
	"testing"
)

func TestChosen(t *testing.T) {
	text := func(parts ...string) (out []uint16) {
		for _, p := range parts {
			u, _ := syscall.UTF16FromString(p)
			out = append(out, u...)
		}
		return append(out, 0, 0, 0)
	}
	dir := `D:\ספרים`
	for _, c := range []struct {
		buf  []uint16
		want []string
	}{
		{nil, nil},
		{text(filepath.Join(dir, "א.docx")), []string{filepath.Join(dir, "א.docx")}},
		{text(dir, "סימן א.docx", "סימן ב.ktav"), []string{filepath.Join(dir, "סימן א.docx"), filepath.Join(dir, "סימן ב.ktav")}},
	} {
		if got := chosen(c.buf); !reflect.DeepEqual(got, c.want) {
			t.Errorf("%v, ציפינו ל־%v", got, c.want)
		}
	}
}
