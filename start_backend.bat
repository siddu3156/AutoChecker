@echo off
echo ========================================
echo   AutoEval - Starting Backend Server
echo ========================================
cd /d "%~dp0backend"
call venv\Scripts\activate
echo [1/2] Running database seed...
python seed.py
echo [2/2] Starting FastAPI server on port 8000...
uvicorn server:app --host 0.0.0.0 --port 8000 --reload
pause
