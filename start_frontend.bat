@echo off
echo ========================================
echo   AutoEval - Starting Frontend (Vite)
echo ========================================
cd /d "%~dp0frontend"
echo Starting Vite dev server on port 5173...
npm run dev
pause
