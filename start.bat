@echo off
setlocal
cd /d "%~dp0"
title Reel Studio

rem ---------------------------------------------------------------- .env ----
if not exist ".env" (
  copy /y ".env.example" ".env" >nul
  echo.
  echo Created .env from .env.example. Fill in at least DATABASE_URL, NEON_AUTH_BASE_URL
  echo and PLATFORM_API_KEY, then run start.bat again.
  echo.
  notepad ".env"
  exit /b 1
)

rem -------------------------------------------------------------- python ----
if not exist "venv\Scripts\python.exe" (
  where python >nul 2>nul
  if errorlevel 1 (
    echo Python 3.10+ is not on PATH. Install it from https://www.python.org/downloads/ and rerun.
    pause
    exit /b 1
  )
  echo Creating the virtual environment...
  python -m venv venv || (echo Could not create venv. & pause & exit /b 1)
  echo Installing Python packages ^(first run only - this takes a few minutes^)...
  "venv\Scripts\python.exe" -m pip install --upgrade pip >nul
  "venv\Scripts\python.exe" -m pip install -r requirements.txt || (echo pip install failed. & pause & exit /b 1)
)

rem -------------------------------------------------------------- ffmpeg ----
where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo ffmpeg is not on PATH. Install it ^(winget install Gyan.FFmpeg^) and rerun.
  pause
  exit /b 1
)

rem -------------------------------------------------------------- web UI ----
rem The product UI (web\) is built once into web\dist; rebuild with: cd web ^&^& npm run build
if not exist "web\dist\index.html" (
  where npm >nul 2>nul
  if errorlevel 1 (
    echo Node.js not found - serving the classic UI only. Install Node from https://nodejs.org and rerun for Reel Studio.
  ) else (
    echo Building the web app ^(first run only^)...
    pushd web
    if not exist "node_modules" call npm install --no-audit --no-fund
    call npm run build || (popd & echo Web build failed. & pause & exit /b 1)
    popd
  )
)

rem -------------------------------------------------------------- server ----
set "PORT_TO_OPEN=5151"
for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
  if /i "%%A"=="PORT" if not "%%B"=="" set "PORT_TO_OPEN=%%B"
)
echo Starting Reel Studio on http://localhost:%PORT_TO_OPEN% ...
start "Reel Studio Server" /min "venv\Scripts\python.exe" app.py
timeout /t 4 /nobreak >nul
start "" "http://localhost:%PORT_TO_OPEN%"
endlocal
