@echo off
title MyTool - Student Utility Hub (Local)
cd /d "%~dp0"
echo ==================================================
echo   MyTool - Student Utility Hub (Versi Lokal)
echo   URL : http://127.0.0.1:8000
echo ==================================================
powershell -NoProfile -Command "try { Invoke-WebRequest -Uri 'http://127.0.0.1:8000/api/health' -TimeoutSec 1 -UseBasicParsing | Out-Null; exit 0 } catch { exit 1 }"
if %errorlevel%==0 (
  echo Server sudah berjalan! Membuka browser...
  start "" http://127.0.0.1:8000
  exit /b 0
)
start "" /b cmd /c "timeout /t 2 /nobreak >nul && start http://127.0.0.1:8000"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000
) else (
  uv run python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
)
pause
