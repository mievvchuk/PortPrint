param([switch]$Smoke, [hashtable]$Work)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
. "$PSScriptRoot\dependencies.ps1"

$root = Join-Path $env:LOCALAPPDATA 'PortPrint'
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'PortPrint.lnk'
$desktop = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'PortPrint.lnk'
$wizardFile = $PSCommandPath
$psExe = Join-Path $PSHOME 'powershell.exe'
function Show-ProgressText($message) {
    $Work.Message = $message
}
function Check-Input($secret, $printer) {
    if ($secret -cnotmatch '^[0-9]+:[A-Za-z0-9_-]{20,}$') { throw 'Перевірте формат токена від BotFather.' }
    if (!$printer) { throw 'Оберіть принтер. Якщо список порожній, перевірте драйвер і перезапустіть майстер.' }
}
function Test-Telegram($secret) {
    try {
        $api = "https://api.telegram.org/bot$secret"
        $me = Invoke-RestMethod "$api/getMe" -TimeoutSec 15
        $hook = Invoke-RestMethod "$api/getWebhookInfo" -TimeoutSec 15
    } catch { throw 'Не вдалося перевірити токен. Перевірте BotFather та інтернет.' }
    if (!$me.ok -or !$me.result.is_bot -or !$hook.ok) { throw 'Telegram не підтвердив токен.' }
    if ($hook.result.url) { throw 'Цей бот уже використовує webhook. Створіть окремого бота для PortPrint.' }
    return $me.result.username
}
function New-Launcher($file, $scriptFile) {
    $shell = New-Object -ComObject WScript.Shell
    $link = $shell.CreateShortcut($file)
    if ($scriptFile -eq 'portprint.exe') {
        $link.TargetPath = Join-Path $root $scriptFile
        $link.Arguments = '--service'
    } else {
    $link.TargetPath = $psExe
    $link.Arguments = '-NoProfile -NonInteractive -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + (Join-Path $root $scriptFile) + '"'
    }
    $link.WorkingDirectory = $root
    $link.Save()
}
function Save-Settings($secret,$ids,$printer,$office) {
    $key = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
    $dataPath = Join-Path $root 'data'
    $null = New-Item -ItemType Directory -Path $dataPath -Force
    [pscustomobject]@{
        Key = ConvertTo-SecureString $key -AsPlainText -Force
        Token = ConvertTo-SecureString $secret -AsPlainText -Force
        Users = $ids
        Node = Join-Path $root 'node.exe'
        Mode = 'live'
        Printer = $printer
        Office = $office
    } | Export-Clixml -LiteralPath (Join-Path $dataPath 'settings.xml')
    return $key
}
function Wait-Server($process,$key) {
    for ($i=0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        if ($process.HasExited) { break }
        try {
            $r = Invoke-RestMethod 'http://127.0.0.1:4317/api/jobs' -Headers @{Authorization="Bearer $key"} -TimeoutSec 2
            if ($r.printer) { return }
        } catch { continue }
    }
    throw 'Сервер не запустився. Перевірте порт 4317 і файл data\server.log.'
}
function New-PairingCode($key) {
    $result = Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:4317/api/pairing' -Headers @{ Authorization = "Bearer $key" } -TimeoutSec 5
    if ($result.code -notmatch '^[0-9]{6}$') { throw 'Не вдалося створити код.' }
    return $result.code
}
function Test-Package {
    $root = $PSScriptRoot
    Set-Location -LiteralPath $root
    New-Launcher (Join-Path $root "test.lnk") "panel.ps1"
    $secret = '123:' + ('z' * 35)
    Check-Input $secret 'Test'
    $key = Save-Settings $secret '123,456' 'Test' ''
    $cfg = Import-Clixml -LiteralPath "$root\data\settings.xml"
    if ([Net.NetworkCredential]::new('', $cfg.Token).Password -ne $secret) { throw 'DPAPI failure' }
    $env:APP_KEY = $key
    $env:PRINT_MODE = 'test'
    $env:DATA_DIR = Join-Path $root 'data'
    New-Launcher (Join-Path $root 'startup.lnk') 'portprint.exe'
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $root 'startup.lnk'))
    if ($shortcut.Arguments -ne '--service' -or $shortcut.TargetPath -ne "$root\portprint.exe") { throw 'Bad startup shortcut' }
    $node = Start-Process -FilePath $shortcut.TargetPath -WorkingDirectory $root -ArgumentList '--check-service' -PassThru
    try {
        Wait-Server $node $key
        $node.Refresh()
        if ($node.MainWindowHandle -ne 0) { throw 'Unexpected server window' }
        $testCode = New-PairingCode $key
        $headers = @{Authorization="Bearer $key"; 'X-Owner'='987654321'}
        $null = Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:4317/api/pairing/claim' -Headers $headers -ContentType 'text/plain' -Body $testCode
        $null = Invoke-RestMethod -Uri 'http://127.0.0.1:4317/api/pairing/access' -Headers $headers
        $folder = Join-Path $root 'sample'
        $null = New-Item -ItemType Directory -Path $folder
        $bitmap = New-Object Drawing.Bitmap(80,80)
        $bitmap.Save("$folder\source.png",[Drawing.Imaging.ImageFormat]::Png)
        $bitmap.Dispose()
        & $cfg.Node server/render.ts $folder png
        if ($LASTEXITCODE -or !(Test-Path "$folder\1.jpg")) { throw 'Render failed' }
    } finally {
        $null = New-Item -ItemType File -Path "$root\data\stop.flag" -Force
        if (!$node.WaitForExit(10000)) { throw 'Background process failed to stop' }
    }
}
function Install-HomePrint {
    $secret = $Work.Token
    $ids = ''
    $path = Join-Path $root 'data\settings.xml'
    if (Test-Path -LiteralPath $path) {
        $previous = Import-Clixml -LiteralPath $path
        $oldToken = [Net.NetworkCredential]::new('', $previous.Token).Password
        if ($oldToken.Split(':')[0] -eq $secret.Split(':')[0]) { $ids = $previous.Users }
    }
    $printer = $Work.Printer
    Check-Input $secret $printer
    Show-ProgressText 'Перевіряємо токен у Telegram…'
    $name = Test-Telegram $secret
    $device = New-Object Drawing.Printing.PrinterSettings
    $device.PrinterName = $printer
    if (!$device.IsValid -or !($device.PaperSizes | Where-Object Kind -eq 'A4')) {
        throw 'Для обраного принтера потрібен драйвер Windows із підтримкою A4.'
    }
    $legacy = Get-ScheduledTask -TaskName PortPrint -ErrorAction SilentlyContinue
    if ($legacy -and $legacy.State -ne 'Disabled') {
        throw 'Знайдено стару версію. У Планувальнику завдань зупиніть і вимкніть завдання PortPrint, потім повторіть.'
    }
    Ensure-Dependencies
    Show-ProgressText 'Встановлюємо PortPrint для поточного користувача…'
    $flag = Join-Path $root 'data\stop.flag'
    if (Test-Path -LiteralPath "$root\data\settings.xml") {
        $null = New-Item -ItemType File -Path $flag -Force
        Start-Sleep 4
        Remove-Item -LiteralPath $flag
    }
    if (Get-NetTCPConnection -LocalPort 4317 -State Listen -ErrorAction SilentlyContinue) { throw 'Порт 4317 зайнятий. Зупиніть попередній сервер і повторіть.' }
    $null = New-Item -ItemType Directory -Path $root -Force
    foreach ($component in 'node.exe','portprint.exe','node_modules','server','scripts','dist','package.json','NODE-LICENSE.txt','panel.ps1') {
        Copy-Item -LiteralPath (Join-Path $PSScriptRoot $component) -Destination $root -Recurse -Force
    }
    $key = Save-Settings $secret $ids $printer (Find-Office)
    Show-ProgressText 'Перевіряємо локальний сервер і запуск бота…'
    $run = Start-Process -FilePath (Join-Path $root 'portprint.exe') -ArgumentList '--service' -WorkingDirectory $root -PassThru
    Wait-Server $run $key
    Start-Sleep 2
    if ($run.HasExited -or !(Get-Process -Name portprint -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq "$root\portprint.exe" })) { throw 'Не вдалося запустити Telegram-бота.' }
    New-Launcher $startup 'portprint.exe'
    New-Launcher $desktop 'panel.ps1'
    $Work.Code = New-PairingCode $key
    $Work.Bot = $name
}

if ($Work) {
    try {
        if ($Smoke) { Test-Package; $Work.Passed = $true } else { Install-HomePrint }
    } catch { $Work.Failure = $_.Exception.Message }
    return
}

function Start-Worker {
    $state = [hashtable]::Synchronized(@{
        Token = $tokenBox.Text.Trim()
        Printer = $printers.SelectedItem
        Message = 'Підготовка…'
    })
    $job = [PowerShell]::Create()
    try {
        $null = $job.AddCommand($wizardFile).AddParameter('Work', $state).AddParameter('Smoke', [bool]$Smoke)
        $handle = $job.BeginInvoke()
        while (!$handle.IsCompleted) {
            $status.Text = $state.Message
            [Windows.Forms.Application]::DoEvents()
            Start-Sleep -Milliseconds 120
        }
        $null = $job.EndInvoke($handle)
        if ($Smoke -and !$state.Passed) { throw ('Smoke test failed: ' + $state.Failure + $job.Streams.Error) }
        if ($state.Failure) { throw $state.Failure }
        if (!$Smoke -and !$state.Bot) { throw 'Не вдалося запустити інсталятор.' }
        return $state
    } finally { $job.Dispose() }
}

$form = New-Object Windows.Forms.Form
$form.Text = 'PortPrint  •  Домашній друк'
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.Font = New-Object Drawing.Font('Segoe UI',10)
$form.ClientSize = New-Object Drawing.Size(534,520)
$form.BackColor = [Drawing.Color]::White
function Add-Field($kind,$caption,$top,$height) {
    $item = New-Object "Windows.Forms.$kind"
    $item.SetBounds(28,$top,478,$height)
    $item.Text = $caption
    $form.Controls.Add($item)
    return $item
}
$heading = Add-Field Label 'Налаштуйте PortPrint' 18 48
$heading.Font = New-Object Drawing.Font('Segoe UI',21,[Drawing.FontStyle]::Bold)
$heading.ForeColor = [Drawing.Color]::FromArgb(8,111,95)
$null = Add-Field Label 'Токен бота від @BotFather' 82 24
$tokenBox = Add-Field TextBox '' 107 32
$tokenBox.UseSystemPasswordChar = $true
$null = Add-Field Label 'Принтер для друку на A4' 154 24
$printers = Add-Field ComboBox '' 180 32
$printers.DropDownStyle = 'DropDownList'
$null = Add-Field Label 'Після встановлення буде показано одноразовий код. Надішліть його своєму боту в Telegram для підключення.' 232 68
$null = Add-Field Label 'Друк лише після підтвердження. Автозапуск після входу у Windows. За потреби встановимо LibreOffice та Visual C++.' 304 68
$status = Add-Field Label 'Для перевірки токена потрібен інтернет.' 375 61
$status.ForeColor = [Drawing.Color]::DarkSlateGray
$button = Add-Field Button 'Встановити й запустити' 450 46
$button.FlatStyle = 'Flat'
$button.BackColor = $heading.ForeColor
$button.ForeColor = [Drawing.Color]::White
$form.AcceptButton = $button
$button.Add_Click({
    $tokenBox.Enabled = $printers.Enabled = $false
    $button.Enabled = $false
    $form.ControlBox = $false
    try {
        $pair = Start-Worker
        [void][Windows.Forms.MessageBox]::Show("Відкрийте @$($pair.Bot) у Telegram, натисніть «Старт» і надішліть ці шість цифр окремим повідомленням у приватному чаті.`n`n          $($pair.Code)`n`nКод діє 10 хвилин для одного акаунта. Не передавайте його іншим. Якщо ви вже підключені, повторна прив’язка не потрібна.`n`nНовий код можна створити в панелі через ярлик PortPrint на робочому столі.", 'PortPrint встановлено')
        $form.Close()
    } catch {
        $status.Text = 'Встановлення не завершено.'
        [void][Windows.Forms.MessageBox]::Show($_.Exception.Message, 'PortPrint')
        $tokenBox.Enabled = $printers.Enabled = $true
        $button.Enabled = $true
        $form.ControlBox = $true
    }
})
if ($Smoke) { $null = Start-Worker } else {
    $button.Enabled = $false
    $status.Text = 'Шукаємо принтери Windows…'
    $timer = New-Object Windows.Forms.Timer
    $timer.Interval = 200
    $search = [PowerShell]::Create()
    $scan = @{}
    $form.Add_Shown({
        $form.Activate()
        $form.Refresh()
        $tokenBox.Focus() | Out-Null
        if ($form.Visible -and $form.IsHandleCreated) {
            [IO.File]::WriteAllText((Join-Path $PSScriptRoot 'window.ready'), $form.Handle.ToInt64().ToString())
        }
        $scan.Start = [DateTime]::UtcNow
        $null = $search.AddScript('[System.Drawing.Printing.PrinterSettings]::InstalledPrinters | ForEach-Object { [string]$_ }')
        $scan.Handle = $search.BeginInvoke()
        $timer.Start()
    })
    $timer.Add_Tick({
        if (!$scan.Handle.IsCompleted -and ([DateTime]::UtcNow - $scan.Start).TotalSeconds -lt 15) { return }
        $timer.Stop()
        if (!$scan.Handle.IsCompleted) {
            $status.Text = 'Пошук завис. Перевірте службу «Диспетчер друку» у Windows і запустіть майстер знову.'
            return
        }
        try {
            foreach ($device in $search.EndInvoke($scan.Handle)) {
                $n = $printers.Items.Add([string]$device)
                if ($device -eq 'EPSON L3100 Series') { $printers.SelectedIndex = $n }
            }
            if (!$printers.Items.Count) { throw 'No printers' }
            $status.Text = 'Для перевірки токена потрібен інтернет.'
            $button.Enabled = $true
        } catch {
            $status.Text = 'Немає доступних принтерів. Перевірте драйвер і службу друку, а потім відкрийте майстер знову.'
        }
        $search.Dispose()
    })
    [Windows.Forms.Application]::Run($form)
    $timer.Dispose()
}
$form.Dispose()
