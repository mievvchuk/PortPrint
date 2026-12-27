//go:build windows

package main

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"unsafe"
)

//go:embed payload.zip
var payload []byte

func extract(dir string) error {
	archive, err := zip.NewReader(bytes.NewReader(payload), int64(len(payload)))
	if err != nil {
		return err
	}
	for _, file := range archive.File {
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
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	if smoke {
		cmd.Stdout = os.Stdout
		cmd.Stderr = os.Stderr
	}
	return cmd.Run()
}
func main() {
	smoke := len(os.Args) == 2 && os.Args[1] == "--smoke"
	if err := launch(smoke); err != nil {
		if !smoke {
			msg, _ := syscall.UTF16PtrFromString("Не вдалося запустити майстер PortPrint. Перевірте вільне місце та доступ до Windows PowerShell.\n" + err.Error())
			title, _ := syscall.UTF16PtrFromString("PortPrint")
			syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(msg)), uintptr(unsafe.Pointer(title)), 16)
		}
		os.Exit(1)
	}
}
