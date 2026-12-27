package main

import (
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

func init() { startHost = runWindows }
func background(exe string, args ...string) *exec.Cmd {
	c := exec.Command(exe, args...)
	const createNoWindow = 0x08000000
	c.SysProcAttr = &syscall.SysProcAttr{CreationFlags: createNoWindow}
	return c
}

// Use Windows PowerShell only to read the existing user-bound DPAPI settings.
// Credentials travel over a private pipe and are never passed on the command line.
func runWindows(test bool) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	if err = os.Chdir(filepath.Dir(exe)); err != nil {
		return err
	}
	logFile, err := os.Create("data/bot.log")
	if err != nil {
		return err
	}
	defer logFile.Close()
	os.Stdout = logFile
	powershell := filepath.Join(os.Getenv("SystemRoot"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
	data, err := background(powershell, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", "scripts/settings.ps1").Output()
	var cfg struct{ Key, Token, Printer, Mode, Node, Users, Office string }
	if err != nil || json.Unmarshal(data, &cfg) != nil || cfg.Key == "" || cfg.Token == "" {
		fmt.Fprintln(logFile, "Cannot read settings")
		return fmt.Errorf("settings")
	}
	token = cfg.Token
	if test {
		cfg.Mode = "test"
	}
	for k, v := range map[string]string{"APP_KEY": cfg.Key, "ALLOWED_IDS": cfg.Users, "PORTPRINT_BOT_ID": strings.SplitN(token, ":", 2)[0], "PRINTER_NAME": cfg.Printer, "PRINT_MODE": cfg.Mode, "OFFICE": cfg.Office} {
		if err := os.Setenv(k, v); err != nil {
			return err
		}
	}
	os.Unsetenv("BOT_TOKEN")
	serverLog, err := os.Create("data/server.log")
	if err != nil {
		return err
	}
	defer serverLog.Close()
	child := background(cfg.Node, "server/main.ts")
	child.Stdout, child.Stderr = serverLog, serverLog
	if err = child.Start(); err != nil {
		fmt.Fprintln(serverLog, err)
		return err
	}
	done := make(chan error, 1)
	go func() { done <- child.Wait() }()
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	started := false
	for {
		select {
		case err := <-done:
			return err
		case <-tick.C:
			if _, err := os.Stat("data/stop.flag"); err == nil {
				child.Process.Kill()
				<-done
				return nil
			}
			if !started && !test {
				// Only poll Telegram once the API is ready with this installation's key.
				if _, err := request("GET", local, "0", "", nil); err == nil {
					started = true
					go poll()
				}
			}
		}
	}
}
