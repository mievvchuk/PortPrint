package main
import("testing";"strings";"encoding/json")
func TestExact(t *testing.T){
 t.Setenv("ALLOWED_IDS","1234,125")
 if allowed("123",User{123,"private"})||!allowed("125",User{125,"private"}){t.Fatal("allowlist")}
}
