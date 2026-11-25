@echo off
setlocal
title Bring Sally Up Trainer - server
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install the LTS version from https://nodejs.org and try again.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo First run: installing dependencies...
  call npm install
  if errorlevel 1 goto fail
)

rem Build once, or again when started as "start.bat --rebuild" after code changes.
if /i "%~1"=="--rebuild" if exist "dist\" rmdir /s /q "dist"
if not exist "dist\index.html" (
  echo Building the app...
  call npm run build
  if errorlevel 1 goto fail
)

node server.mjs --open
if errorlevel 1 goto fail
exit /b 0

:fail
echo.
echo Something went wrong. See the messages above.
pause
exit /b 1
