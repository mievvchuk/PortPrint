package main

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestExact(t *testing.T) {
	t.Setenv("ALLOWED_IDS", "1234,125")
	if allowed("123", User{123, "private"}) || !allowed("125", User{125, "private"}) {
		t.Fatal("allowlist")
	}
}
func TestGroup(t *testing.T) {
	t.Setenv("ALLOWED_IDS", "23")
	if allowed("23", User{23, "group"}) {
		t.Fatal("group")
	}
}
func TestMismatch(t *testing.T) {
	t.Setenv("ALLOWED_IDS", "23")
	if allowed("23", User{24, "private"}) {
		t.Fatal("chat")
	}
}
func TestEdges(t *testing.T) {
	j := Job{ID: "job", Pages: 2}
	if strings.Contains(keyboard(j, 1), "←") || strings.Contains(keyboard(j, 2), "→") {
		t.Fatal("nav")
	}
}
func TestButtons(t *testing.T) {
	j := Job{ID: strings.Repeat("a", 36), Pages: 20}
	var k struct {
		Rows [][]map[string]string `json:"inline_keyboard"`
	}
	if json.Unmarshal([]byte(keyboard(j, 19)), &k) != nil || len(k.Rows) != 2 {
		t.Fatal("json")
	}
	for _, row := range k.Rows {
		for _, b := range row {
			d := b["callback_data"]
			if len(d) > 64 || !action.MatchString(d) {
				t.Fatal(d)
			}
		}
	}
}
func TestInvalid(t *testing.T) {
	for _, s := range []string{"print/../", "delete/1", "cancel/" + strings.Repeat("b", 36) + "/2"} {
		if click("1", s) == nil {
			t.Fatal("accepted", s)
		}
	}
}
