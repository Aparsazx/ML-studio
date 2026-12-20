@echo off
setlocal EnableDelayedExpansion
chcp 65001 >nul
title ML Studio AI - Windows Setup & Installer
cd /d "%~dp0"

echo ============================================================
echo   ML Studio AI - Windows Installer & Environment Setup
echo ============================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is not installed on this computer.
  echo Please install Node.js 22 LTS or newer from: https://nodejs.org/
  echo After installing Node.js, double-click this file again.
  echo.
  pause
  exit /b 1
)

for /f "delims=" %%v in ('node -e "console.log(process.versions.node.split('.')[0])"') do set NODE_MAJOR=%%v
if !NODE_MAJOR! LSS 22 (
  echo [ERROR] Node.js 22 LTS or newer is required for built-in SQLite.
  echo Detected Node.js major version: !NODE_MAJOR!
  echo Please install Node.js 22+ from: https://nodejs.org/
  echo.
  pause
  exit /b 1
)

echo [1/5] Node.js v!NODE_MAJOR! detected. Checking environment config...
if not exist ".env" (
  if exist ".env.example" (
    copy ".env.example" ".env" >nul
    echo       Created .env from .env.example
  )
)

echo [2/5] Installing Node.js dependencies (npm install)...
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo       Retrying with --legacy-peer-deps...
  call npm install --legacy-peer-deps --no-audit --no-fund
  if errorlevel 1 (
    echo [ERROR] npm install failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)

echo [3/5] Checking Python for PyTorch NN & RAG Studio Service (optional)...
where python >nul 2>&1
if errorlevel 1 (
  echo       Python not detected. NN Studio & RAG Studio will use the built-in Node engines.
) else (
  if not exist "python_service\.venv\Scripts\python.exe" (
    echo       Creating Python virtual environment in python_service\.venv ...
    python -m venv python_service\.venv
  )
  if exist "python_service\.venv\Scripts\python.exe" (
    echo       Installing FastAPI, PyTorch, PyMuPDF, FAISS, ChromaDB & SentenceTransformers...
    call "python_service\.venv\Scripts\python.exe" -m pip install --upgrade pip --quiet
    call "python_service\.venv\Scripts\python.exe" -m pip install -r python_service\requirements.txt
    if errorlevel 1 (
      echo [WARN] Python package installation encountered issues. Built-in Node NN & RAG engines remain active.
    )
  )
)

echo [4/5] Building production bundle...
call npm run build
if errorlevel 1 (
  echo [ERROR] Production build failed.
  pause
  exit /b 1
)

echo [5/5] Creating Desktop shortcut "ML Studio AI"...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $sc = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\ML Studio AI.lnk'); $sc.TargetPath = '%~dp0start-ml-studio.bat'; $sc.WorkingDirectory = '%~dp0'; $sc.IconLocation = '%SystemRoot%\System32\shell32.dll,13'; $sc.Description = 'Launch ML Studio AI'; $sc.Save()" >nul 2>&1

echo.
echo ============================================================
echo   Installation complete!
echo   A shortcut "ML Studio AI" has been added to your Desktop.
echo   Launching ML Studio AI at http://localhost:3000 ...
echo ============================================================
echo.

call "%~dp0start-ml-studio.bat"
