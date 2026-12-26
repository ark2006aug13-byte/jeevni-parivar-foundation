param([int]$Port = 3210, [switch]$PublicOnly)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 24 or later is required.' }
$major = [int](& node -p 'process.versions.node.split(".")[0]')
if ($major -lt 24) { throw 'Please install Node.js 24 or later before running JPF.' }
Write-Host 'Jeevni Parivar Foundation — local development server' -ForegroundColor Green
if (-not $PublicOnly) {
  Write-Host 'For the first run, choose an admin email and a strong private password. Existing accounts are not reset.'
  $email = Read-Host 'Admin email (leave blank to use existing database accounts)'
  if ($email) {
    $secret = Read-Host 'Admin password (at least 12 characters recommended)' -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    try { $env:JPF_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
    $env:JPF_ADMIN_EMAIL = $email
  }
} else {
  Write-Host 'Public preview mode: no new administrator will be created; existing staff login stays available.'
}
$env:JPF_PORT = [string]$Port
Write-Host "Public website: http://127.0.0.1:$Port/"
Write-Host "Admin workspace: http://127.0.0.1:$Port/admin/"
Write-Host 'Press Ctrl+C to stop the server.'
try { & node server.mjs } finally {
  Remove-Item Env:JPF_ADMIN_PASSWORD -ErrorAction SilentlyContinue
  Remove-Item Env:JPF_ADMIN_EMAIL -ErrorAction SilentlyContinue
  Remove-Item Env:JPF_PORT -ErrorAction SilentlyContinue
}
