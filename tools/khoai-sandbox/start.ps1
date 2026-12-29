# Starts the Hotel KHOAI backend (read-only source in Restaurant-Management-System) as an ISOLATED SANDBOX on port 5001.
#
# Why this is safe - nothing here can reach the real restaurant database or customers:
#  * It runs the project's own scripts/localSandbox.js, which swaps MONGO_URI for a throwaway in-memory MongoDB replica set on
#    127.0.0.1 BEFORE anything loads, refuses to start otherwise, blanks Twilio/MSG91/PhonePe/Cloudinary, and uses a dummy
#    Firebase key (no SMS, no push, no payments).
#  * The process runs with an EMPTY working directory, so the original .env (Atlas URI, live keys) is never even read.
#  * The port comes from SANDBOX_PORT (process level) - the original .env is not edited.
#  * Mongo + OCR binaries are taken from the existing global caches; nothing is downloaded and nothing is written into the
#    original project folder.
# Data is deleted when the process stops. Usage:  powershell -File tools\khoai-sandbox\start.ps1 [-Port 5001]
param([int]$Port = 5001)
$ErrorActionPreference = "Stop"
$src = "D:\Adds_cafe\Restaurant-Management-System\restaurant-server"
$script = Join-Path $src "scripts\localSandbox.js"
$root = Split-Path (Split-Path $PSScriptRoot)
$work = Join-Path $root ".sandbox\khoai-cwd"          # empty cwd: no .env here
$log = Join-Path $root ".sandbox\khoai.log"
$mongoCache = Join-Path $env:USERPROFILE ".cache\mongodb-binaries"

if (-not (Test-Path $script)) { throw "Sandbox script not found: $script" }
if (-not (Test-Path (Join-Path $mongoCache "mongod-x64-win32-7.0.14.exe"))) { throw "Cached MongoDB 7.0.14 binary not found in $mongoCache - refusing to download anything." }
if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) { throw "Port $Port is already in use." }
New-Item -ItemType Directory -Force $work | Out-Null
if (Get-ChildItem $work -Force) { throw "Working directory $work must stay empty (it must never contain a .env)." }

$env:SANDBOX_PORT = "$Port"
$env:MONGOMS_DOWNLOAD_DIR = $mongoCache               # use the cache; keep lock files out of the original node_modules
$env:MONGOMS_VERSION = "7.0.14"
$env:SANDBOX_JWT_SECRET = "ezrunner-khoai-sandbox-only-secret"
Remove-Item Env:MONGO_URI -ErrorAction SilentlyContinue

Start-Process -FilePath node -ArgumentList "`"$script`"" -WorkingDirectory $work -WindowStyle Hidden -RedirectStandardOutput $log -RedirectStandardError "$log.err"
Write-Host "Started. Log: $log"
