function Find-Office {
    foreach ($base in @($env:ProgramFiles, ${env:ProgramFiles(x86)})) {
        if (!$base) { continue }
        $file = Join-Path $base 'LibreOffice\program\soffice.com'
        if (Test-Path -LiteralPath $file) { return $file }
    }
}

function Ensure-Dependencies {
    if (!(Test-Path "$env:WINDIR\System32\vcruntime140_1.dll") -or !(Test-Path "$env:WINDIR\System32\msvcp140.dll")) {
        Show-ProgressText 'Встановлюємо Microsoft Visual C++…'
        $vc = Join-Path $PSScriptRoot 'vc_redist.x64.exe'
        Invoke-WebRequest -UseBasicParsing -Uri 'https://aka.ms/vs/17/release/vc_redist.x64.exe' -OutFile $vc
        $signature = Get-AuthenticodeSignature -FilePath $vc
        if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation,') {
            throw 'Підпис пакета Visual C++ не підтверджено.'
        }
        $p = Start-Process -FilePath $vc -ArgumentList '/install /quiet /norestart' -Wait -PassThru
        if ($p.ExitCode -notin @(0,3010,1638)) { throw 'Помилка встановлення Visual C++.' }
    }
    if (!(Find-Office)) {
        Show-ProgressText 'Завантажуємо LibreOffice. Це може тривати кілька хвилин…'
        $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
        if ($winget) {
            $argsList = 'install --id TheDocumentFoundation.LibreOffice --exact --source winget --silent --accept-source-agreements --accept-package-agreements --disable-interactivity'
            $null = Start-Process -FilePath $winget.Source -ArgumentList $argsList -Wait -PassThru -WindowStyle Hidden
        } else {
            # Pinned fallback for Windows installations without App Installer.
            $msi = Join-Path $PSScriptRoot 'LibreOffice.msi'
            $url = 'https://download.documentfoundation.org/libreoffice/stable/26.8.4/win/x86_64/LibreOffice_26.8.4_Win_x86-64.msi'
            Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $msi
            if ((Get-FileHash -LiteralPath $msi).Hash -ne 'EE44CBDB322E78EB730CCC4F6A3363443F71918B8AC7970DD3297A44DA4588DB') {
                throw 'Не вдалося підтвердити цілісність LibreOffice.'
            }
            $null = Start-Process -FilePath "$env:WINDIR\System32\msiexec.exe" -ArgumentList ('/i "' + $msi + '" /qn /norestart') -Verb RunAs -Wait -PassThru
        }
    }
    if (!(Find-Office)) { throw 'LibreOffice не встановлено. Перевірте інтернет і дозвольте встановлення у вікні Windows.' }
}
