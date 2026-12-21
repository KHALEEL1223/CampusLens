# Starts CampusLens on http://localhost:8000 (other PCs on the network: http://<this-pc-ip>:8000)
Set-Location "$PSScriptRoot\backend"
Start-Process "http://localhost:8000"
& ..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
