@echo off
setlocal
chcp 65001 >nul
title ML Studio AI Server
cd /d "%~dp0"

if not exist "node_modules" (
  echo Dependencies are not installed yet. Running install-windows.bat...
  call "%~dp0install-windows.bat"
  exit /b %errorlevel%
)

node -e "import('node:sqlite').then(()=>process.exit(0)).catch(()=>process.exit(1))" >nul 2>&1
if errorlevel 1 (
  set "NODE_OPTIONS=--experimental-sqlite"
)

if exist "dist\index.html" (
  set "NODE_ENV=production"
)

if exist "python_service\.venv\Scripts\python.exe" (
  echo Starting PyTorch FastAPI Neural Network Service on http://127.0.0.1:8090 ...
  start "ML Studio AI PyTorch Service" /min cmd /c "cd /d %~dp0python_service && .venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8090"
  set "PYTHON_SERVICE_URL=http://127.0.0.1:8090"
)

echo Starting ML Studio AI on http://localhost:3000 ...
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000"
call npx --no-install tsx server.ts

if errorlevel 1 (
  echo.
  echo [ERROR] Server exited with an error.
  pause
)
