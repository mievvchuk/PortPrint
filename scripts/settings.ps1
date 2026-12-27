$ErrorActionPreference = 'Stop'
if (![Console]::IsOutputRedirected) { throw "Settings are only available to the background process." }
$settings = Import-Clixml -LiteralPath (Join-Path (Split-Path $PSScriptRoot) 'data\settings.xml')
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
[pscustomobject]@{
    Token = [Net.NetworkCredential]::new('', $settings.Token).Password
    Key = [Net.NetworkCredential]::new('', $settings.Key).Password
    Users = [string]$settings.Users
    Node = $settings.Node
    Mode = $settings.Mode
    Printer = $settings.Printer
    Office = [string]$settings.Office
} | ConvertTo-Json -Compress
