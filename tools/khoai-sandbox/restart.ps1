# Stops the sandbox (only the process on :5001 and its own in-memory mongod) and starts a fresh one; waits until healthy.
$ErrorActionPreference = "Stop"
$c = Get-NetTCPConnection -LocalPort 5001 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($c) { Stop-Process -Id $c.OwningProcess -Force; Start-Sleep 2 }
Get-CimInstance Win32_Process -Filter "Name='mongod.exe'" | Where-Object { $_.CommandLine -match 'mongo-mem-' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
& powershell -NoProfile -File (Join-Path $PSScriptRoot "start.ps1") -Port 5001 | Out-Null
for ($i = 0; $i -lt 60; $i++) { Start-Sleep 1; try { if ((Invoke-RestMethod http://localhost:5001/api/health).status -eq "OK") { Start-Sleep 3; "sandbox ready"; exit 0 } } catch { } }
throw "sandbox did not become healthy"
