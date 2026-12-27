param([string]$Folder,[int]$Pages,[string]$Printer)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
$doc = New-Object System.Drawing.Printing.PrintDocument
$doc.PrinterSettings.PrinterName = $Printer
if (!$doc.PrinterSettings.IsValid) { throw "Check Windows printer name" }
$paper = $doc.PrinterSettings.PaperSizes | Where-Object { $_.Kind -eq 'A4' } | Select-Object -First 1
if (!$paper) { throw "A4 unavailable" }
$doc.DefaultPageSettings.PaperSize = $paper
$doc.DefaultPageSettings.Landscape = $false
$doc.PrintController = New-Object System.Drawing.Printing.StandardPrintController
$doc.DocumentName = "PortPrint"
$script:pageNumber = 1
$doc.add_PrintPage({
    param($sender,$eventArgs)
    $img = [Drawing.Image]::FromFile((Join-Path $Folder "$script:pageNumber.jpg"))
    try {
        $settings = $eventArgs.PageSettings
        $eventArgs.Graphics.TranslateTransform(-$settings.HardMarginX,-$settings.HardMarginY)
        $eventArgs.Graphics.DrawImage($img,$eventArgs.PageBounds)
    } finally { $img.Dispose() }
    $script:pageNumber++
    $eventArgs.HasMorePages = $script:pageNumber -le $Pages
})
try { $doc.Print() } finally { $doc.Dispose() }
