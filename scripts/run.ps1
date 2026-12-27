$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot)
$settings = Import-Clixml -LiteralPath 'data/settings.xml'
function Unwrap-Secret($secret) {
    return [Net.NetworkCredential]::new('', $secret).Password
}
$env:APP_KEY = Unwrap-Secret $settings.Key
$env:ALLOWED_IDS = $settings.Users
$env:PORTPRINT_BOT_ID = (Unwrap-Secret $settings.Token).Split(':')[0]
$env:PRINT_MODE = $settings.Mode
$env:PRINTER_NAME = $settings.Printer
if ($settings.Office) { $env:OFFICE = $settings.Office }
$nodeProcess = Start-Process -FilePath $settings.Node -ArgumentList 'server/main.ts' -NoNewWindow -PassThru -RedirectStandardError 'data/server.log'
$botProcess = $null
try {
    $headers = @{Authorization = "Bearer $env:APP_KEY"}
    for ($i=0; $i -lt 30; $i++) {
        Start-Sleep 1
        if ($nodeProcess.HasExited) { throw 'PortPrint server stopped' }
        try {
            $null = Invoke-RestMethod 'http://127.0.0.1:4317/api/jobs' -Headers $headers -TimeoutSec 2
            break
        } catch { if ($i -eq 29) { throw } }
    }
    $env:BOT_TOKEN = Unwrap-Secret $settings.Token
    $botProcess = Start-Process -FilePath '.\portprint.exe' -NoNewWindow -PassThru -RedirectStandardOutput 'data/bot.log'
    while (!$nodeProcess.HasExited -and !$botProcess.HasExited) {
        if (Test-Path -LiteralPath "data\stop.flag") { return }
        Start-Sleep 2
    }
    throw 'PortPrint process stopped'
} finally {
    if ($botProcess -and !$botProcess.HasExited) { $botProcess.Kill() }
    if (!$nodeProcess.HasExited) { $nodeProcess.Kill() }
}
