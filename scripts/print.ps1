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
