$ErrorActionPreference = 'Stop'
Stop-ScheduledTask -TaskName PortPrint
Unregister-ScheduledTask -TaskName PortPrint -Confirm
Write-Host 'Local history and encrypted settings remain in data.'
