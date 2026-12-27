Set-Location -LiteralPath (Split-Path $PSScriptRoot)
$settings = Import-Clixml -LiteralPath 'data/settings.xml'
[Net.NetworkCredential]::new('', $settings.Key).Password
