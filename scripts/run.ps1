# Compatibility entry point for existing shortcuts.
$root = Split-Path $PSScriptRoot
Start-Process -FilePath (Join-Path $root 'portprint.exe') -ArgumentList '--service' -WorkingDirectory $root
