@echo off
title MyTool - Student Utility Hub
echo ==========================================
echo   MyTool - Student Utility Hub
echo   Membuka di http://127.0.0.1:8000
echo ==========================================
start "" http://127.0.0.1:8000
uv run python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
pause
