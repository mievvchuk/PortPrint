$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$settings = Import-Clixml -LiteralPath (Join-Path $PSScriptRoot 'data\settings.xml')
$key = [Net.NetworkCredential]::new('', $settings.Key).Password
$choice = [Windows.Forms.MessageBox]::Show('Скопіювати ключ доступу до буфера обміну? Вставте його у вікні браузера за допомогою Ctrl+V.', 'PortPrint', 'YesNo')
if ($choice -eq 'Yes') { [Windows.Forms.Clipboard]::SetText($key) }
Start-Process 'http://127.0.0.1:4317'
