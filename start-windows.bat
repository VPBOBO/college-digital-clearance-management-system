@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not installed.
  echo Download and install Node.js 22 LTS from https://nodejs.org/ then double-click this file again.
  pause
  exit /b 1
)

node "%~dp0scripts\bootstrap.mjs"
if errorlevel 1 (
  echo.
  echo Setup stopped. Fix the message above, then double-click start-windows.bat again.
  pause
  exit /b 1
)

echo Starting CDCMS Backend and Web Portal in two new windows...
start "CDCMS Backend" /D "%~dp0backend" cmd /k npm run dev
start "CDCMS Web" /D "%~dp0web" cmd /k npm run dev -- --host

timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:5173"

echo.
echo CDCMS is running! Keep the two new windows open while testing.
echo If Windows Security asks about Node.js, tick "Private networks" and click Allow.
echo To stop CDCMS later, just close the "CDCMS Backend" and "CDCMS Web" windows.
echo.
pause
