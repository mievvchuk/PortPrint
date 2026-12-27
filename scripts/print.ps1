param([string]$Folder,[int]$Pages,[string]$Printer)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
$doc = New-Object System.Drawing.Printing.PrintDocument
$doc.PrinterSettings.PrinterName = $Printer
if (!$doc.PrinterSettings.IsValid) { throw "Check Windows printer name" }
