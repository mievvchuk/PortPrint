param([switch]$AtLogon,[switch]$Live,[string]$Printer='EPSON L3100 Series')
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$node = (Get-Command node.exe).Source
if ([int](& $node -p 'process.versions.node.split(".")[0]') -lt 24) { throw 'Install Node.js 24 LTS' }
if ($Live -and !(Get-Printer | Where-Object Name -eq $Printer)) { throw 'Use Get-Printer and specify -Printer with the exact name' }
npm.cmd ci
if ($LASTEXITCODE) { throw 'npm ci failed' }
npm.cmd run build
if ($LASTEXITCODE) { throw 'Build failed' }
if (Get-Command go.exe -ErrorAction SilentlyContinue) {
    Push-Location bot
    try {
        go.exe build -o ..\portprint.exe .
        if ($LASTEXITCODE) { throw 'Go build failed' }
    } finally { Pop-Location }
}
if (!(Test-Path .\portprint.exe)) { throw 'Install Go 1.24.6+ and rerun' }
