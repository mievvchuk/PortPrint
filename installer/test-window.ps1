# Launch exactly like Explorer, with no smoke switches or credentials.
$ErrorActionPreference = 'Stop'
Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public class WindowProbe {
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder value, int count);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr w, IntPtr l);
}
'@
$trace = Join-Path $env:TEMP 'PortPrint-Setup.log'
$process = Start-Process .\PortPrint-Setup.exe -PassThru
try {
    for ($i=0; $i -lt 180; $i++) {
        Start-Sleep -Milliseconds 500
        if ($process.HasExited) { throw 'Installer closed before showing its window' }
        $text = Get-Content -Raw -LiteralPath $trace -ErrorAction SilentlyContinue
        if ($text -match 'Window ready: (\d+)') {
            $h = [IntPtr]::new([long]$Matches[1])
            $title = New-Object Text.StringBuilder 256
            $null = [WindowProbe]::GetWindowText($h, $title, 256)
            if (![WindowProbe]::IsWindowVisible($h) -or !$title.ToString().StartsWith('PortPrint')) { throw 'Wizard is not visible' }
            Write-Output 'PortPrint wizard visible on Windows'
            $null = [WindowProbe]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero)
            if (!$process.WaitForExit(30000) -or $process.ExitCode -ne 0) { throw 'Wizard did not exit cleanly' }
            exit 0
        }
    }
    throw 'Installer launch timed out'
} finally {
    Get-Content -LiteralPath $trace -ErrorAction SilentlyContinue
    if (!$process.HasExited) { taskkill /PID $process.Id /T /F }
}
