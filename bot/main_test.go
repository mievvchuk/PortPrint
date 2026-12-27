package main
import("testing";"strings";"encoding/json")
func TestExact(t *testing.T){
 t.Setenv("ALLOWED_IDS","1234,125")
 if allowed("123",User{123,"private"})||!allowed("125",User{125,"private"}){t.Fatal("allowlist")}
}
func TestGroup(t *testing.T){
 t.Setenv("ALLOWED_IDS","23")
 if allowed("23",User{23,"group"}){t.Fatal("group")}
}
func TestMismatch(t *testing.T){
 t.Setenv("ALLOWED_IDS","23")
 if allowed("23",User{24,"private"}){t.Fatal("chat")}
}
func TestEdges(t *testing.T){
 j:=Job{ID:"job",Pages:2}
 if strings.Contains(keyboard(j,1),"←")||strings.Contains(keyboard(j,2),"→"){t.Fatal("nav")}
}
