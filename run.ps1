Set-Location $PSScriptRoot
Write-Host "Starting AI Customer Support on http://127.0.0.1:8000"
python -m uvicorn support_app.main:app --host 127.0.0.1 --port 8000
