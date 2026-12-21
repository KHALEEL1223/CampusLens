# CampusLens one-time setup (Windows PowerShell). Run from the campuslens folder:
#   powershell -ExecutionPolicy Bypass -File .\setup.ps1
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$py = "python"
if (Get-Command py -ErrorAction SilentlyContinue) {
    foreach ($v in "3.12", "3.11", "3.10") {
        try { py -$v -c "print(1)" 2>$null | Out-Null; if ($LASTEXITCODE -eq 0) { $py = "py -$v"; break } } catch { }
    }
}
if ($py -eq "python") {
    Write-Host "Python 3.10-3.12 not found. Install it with:  py install 3.12   (or from python.org), then run setup again." -ForegroundColor Yellow
    exit 1
}
Write-Host "Using $py" -ForegroundColor Cyan

if (-not (Test-Path ".venv")) { Invoke-Expression "$py -m venv .venv" }
& .\.venv\Scripts\python.exe -m pip install --upgrade pip
& .\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt

Write-Host "Downloading face models (about 190 MB, one time)..." -ForegroundColor Cyan
& .\.venv\Scripts\python.exe backend\scripts\download_models.py

if (-not (Test-Path "backend\.env")) { Copy-Item backend\env.example backend\.env }
Write-Host "`nSetup done. Start the server with:  .\start.ps1" -ForegroundColor Green
