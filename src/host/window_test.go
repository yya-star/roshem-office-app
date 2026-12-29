// SPDX-License-Identifier: AGPL-3.0-only

package main

import "testing"

func TestWebLink(t *testing.T) {
	for address, want := range map[string]bool{
		"https://example.com/a?b=1": true, "http://example.com": true, "mailto:a@example.com": true, "HTTPS://example.com": true,
		"file:///C:/Windows/System32/calc.exe": false, `C:\Windows\System32\calc.exe`: false, "calc.exe": false, "": false,
		"javascript:alert(1)": false, "ms-settings:": false, "https:": false, `\\server\share\a.exe`: false,
	} {
		if got := webLink(address); got != want {
			t.Errorf("webLink(%q) = %v", address, got)
		}
	}
}
