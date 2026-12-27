param([switch]$AtLogon,[switch]$Live,[string]$Printer='EPSON L3100 Series')
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$node = (Get-Command node.exe).Source
if ([int](& $node -p 'process.versions.node.split(".")[0]') -lt 24) { throw 'Install Node.js 24 LTS' }
if ($Live -and !(Get-Printer | Where-Object Name -eq $Printer)) { throw 'Use Get-Printer and specify -Printer with the exact name' }
if (Get-ScheduledTask -TaskName PortPrint -ErrorAction SilentlyContinue) {
    Stop-ScheduledTask -TaskName PortPrint
    Start-Sleep 3
}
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
$token = Read-Host 'Telegram bot token from BotFather' -AsSecureString
if (!$token.Length) { throw 'Token required' }
$users = (Read-Host 'Trusted numeric Telegram IDs separated by commas (blank for /id only)') -replace '\s',''
if ($users -and $users -notmatch '^[1-9]\d*(,[1-9]\d*)*$') { throw 'Invalid IDs' }
$null = New-Item -ItemType Directory -Path data -Force
$key = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
$mode = if ($Live) { 'live' } else { 'test' }
[pscustomobject]@{
    Token=$token
    Key=(ConvertTo-SecureString $key -AsPlainText -Force)
    Users=$users
    Node=$node
    Mode=$mode
    Printer=$Printer
} | Export-Clixml -LiteralPath 'data/settings.xml'
$script = Join-Path $PSScriptRoot 'scripts\run.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $script + '"') -WorkingDirectory $PSScriptRoot
$options = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([timespan]::Zero) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 10 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
if ($AtLogon) {
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
    $auth = @{User=$user}
} else {
    $trigger = New-ScheduledTaskTrigger -AtStartup
    $password = Read-Host "Windows password for $user (not PIN), used by Task Scheduler" -AsSecureString
    $auth = @{User=$user;Password=[Net.NetworkCredential]::new('', $password).Password}
}
$null = Register-ScheduledTask -TaskName PortPrint -Action $action -Trigger $trigger -Settings $options @auth -Force
Start-ScheduledTask -TaskName PortPrint
Write-Host "PortPrint ($mode) http://127.0.0.1:4317"
Write-Host "Dashboard key: $key"
