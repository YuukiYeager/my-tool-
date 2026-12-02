@echo off
title MyTool - Student Utility Hub (Local + Mobile WiFi)
cd /d "%~dp0"
echo ==================================================
echo   MyTool - Student Utility Hub (Lokal + Akses HP)
echo   PC   : http://127.0.0.1:8000
echo   HP   : Klik tombol "Buka di HP" di pojok atas untuk scan QR WiFi!
echo ==================================================
powershell -NoProfile -Command "try { Invoke-WebRequest -Uri 'http://127.0.0.1:8000/api/health' -TimeoutSec 1 -UseBasicParsing | Out-Null; exit 0 } catch { exit 1 }"
if %errorlevel%==0 (
  echo Server sudah berjalan! Membuka browser...
  start "" http://127.0.0.1:8000
  exit /b 0
)
start "" /b cmd /c "timeout /t 2 /nobreak >nul && start http://127.0.0.1:8000"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -m uvicorn app.main:app --host 0.0.0.0 --port 8000
) else (
  uv run python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
)
pause
