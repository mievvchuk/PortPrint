$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot)
$settings = Import-Clixml -LiteralPath 'data/settings.xml'
function Unwrap-Secret($secret) {
    return [Net.NetworkCredential]::new('', $secret).Password
}
$env:APP_KEY = Unwrap-Secret $settings.Key
$env:ALLOWED_IDS = $settings.Users
$env:PRINT_MODE = $settings.Mode
$env:PRINTER_NAME = $settings.Printer
