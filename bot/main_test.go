package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestExact(t *testing.T) {
	mockPairing(t)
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

func mockPairing(t *testing.T) {
	t.Helper()
	t.Setenv("APP_KEY", "testing")
	var paired bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer testing" || r.Header.Get("X-Owner") != "777" {
			w.WriteHeader(403)
			return
		}
		if r.URL.Path == "/claim" && r.Method == "POST" && !paired {
			b, _ := io.ReadAll(r.Body)
			if string(b) == "123456" {
				paired = true
				w.WriteHeader(204)
				return
			}
		}
		if r.URL.Path == "/access" && paired {
			w.WriteHeader(204)
			return
		}
		w.WriteHeader(403)
	}))
	old := pairingURL
	pairingURL = srv.URL
	t.Cleanup(func() { pairingURL = old; srv.Close() })
}
func TestPrivatePairing(t *testing.T) {
	mockPairing(t)
	t.Setenv("ALLOWED_IDS", "")
	m := Message{Chat: User{777, "private"}, From: User{777, ""}, Text: "123456"}
	if allowed("777", m.Chat) {
		t.Fatal("premature access")
	}
	m.Chat.Type = "group"
	if claim("777", m) {
		t.Fatal("group")
	}
	m.Chat.Type = "private"
	m.From.ID = 999
	if claim("777", m) {
		t.Fatal("mismatch")
	}
	m.From.ID = 777
	if !claim("777", m) || !allowed("777", m.Chat) || claim("777", m) {
		t.Fatal("single grant")
	}
}

func TestPhotoOptions(t *testing.T) {
	j := Job{ID: strings.Repeat("b", 36), Pages: 1, Layout: "m190x277"}
	if !strings.Contains(keyboard(j, 1), "confirm/"+j.ID+"/m190x277") || !strings.Contains(keyboard(j, 1), "Пропорції") {
		t.Fatal("photo controls")
	}
	for _, row := range layoutMenu(j.ID)["inline_keyboard"].([][]Data) {
		for _, b := range row {
			payload := b["callback_data"].(string)
			if len(payload) > 64 || !layoutAction.MatchString(payload) {
				t.Fatal(payload)
			}
		}
	}
	for _, s := range []string{"100x150", "100 х 150", "100×150"} {
		if customSize(s) != "m100x150" {
			t.Fatal(s)
		}
	}
	for _, s := range []string{"191x100", "1x278", "0x5", "x/../"} {
		if customSize(s) != "" {
			t.Fatal(s)
		}
	}
}
