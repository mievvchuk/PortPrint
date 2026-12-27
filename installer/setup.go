//go:build windows

package main

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"fmt"
	"io"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"
	"unsafe"
)

//go:embed payload.zip
var payload []byte

func extract(dir string) error {
	archive, err := zip.NewReader(bytes.NewReader(payload), int64(len(payload)))
	if err != nil {
		return err
	}
	for i, file := range archive.File {
		if i%150 == 0 {
			log.Printf("Extracting PortPrint... %d%%", 100*i/len(archive.File))
		}
		if !filepath.IsLocal(file.Name) {
			return os.ErrInvalid
		}
		path := filepath.Join(dir, file.Name)
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			return err
		}
		in, err := file.Open()
		if err != nil {
			return err
		}
		out, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			in.Close()
			return err
		}
		_, err = io.Copy(out, in)
		in.Close()
		closeErr := out.Close()
		if err != nil {
			return err
		}
		if closeErr != nil {
			return closeErr
		}
	}
	return nil
}
func launch(smoke bool) error {
	dir, err := os.MkdirTemp("", "PortPrint-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	if err = extract(dir); err != nil {
		return err
	}
	args := []string{"-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-File", filepath.Join(dir, "wizard.ps1")}
	if smoke {
		args = append(args, "-Smoke")
	}
	cmd := exec.Command(filepath.Join(os.Getenv("SystemRoot"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), args...)
	cmd.Dir = dir
	// A console launcher shows progress immediately. Do not set SW_HIDE:
	// Windows may apply that flag to the first form shown by PowerShell.
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	log.Print("Opening the setup window...")
	marker := filepath.Join(dir, "window.ready")
	if err = cmd.Start(); err != nil {
		return err
	}
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	tick := time.NewTicker(250 * time.Millisecond)
	defer tick.Stop()
	visible := smoke
	for {
		select {
		case err = <-done:
			if err != nil {
				return err
			}
			if !visible {
				if _, err = os.Stat(marker); err != nil {
					return fmt.Errorf("wizard exited before opening")
				}
			}
			return nil
		case <-tick.C:
			if !visible {
				if handle, readErr := os.ReadFile(marker); readErr == nil && len(handle) > 0 {
					visible = true
					log.Printf("Window ready: %s", handle)
				}
			}
		}
	}
}
func main() {
	smoke := len(os.Args) == 2 && os.Args[1] == "--smoke"
	log.SetOutput(os.Stdout)
	log.Print("PortPrint 1.1.1 - Starting setup. Please keep this window open.")
	path := filepath.Join(os.TempDir(), "PortPrint-Setup.log")
	if f, e := os.Create(path); e == nil {
		defer f.Close()
		log.SetOutput(io.MultiWriter(os.Stdout, f))
	}
	if err := launch(smoke); err != nil {
		log.Print(err)
		if !smoke {
			msg, _ := syscall.UTF16PtrFromString("Не вдалося запустити майстер PortPrint. Перевірте вільне місце та доступ до Windows PowerShell.\n" + err.Error())
			title, _ := syscall.UTF16PtrFromString("PortPrint")
			syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(msg)), uintptr(unsafe.Pointer(title)), 16)
		}
		os.Exit(1)
	}
	log.Print("Setup closed")
}
