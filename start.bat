@echo off
rem Bring Sally Up Trainer, local version.
rem   start.bat              start (builds the first time) and open the browser
rem   start.bat --rebuild    rebuild after code changes, then start
rem   start.bat --stop       stop the running server
rem   start.bat --shortcuts  create the Start / Stop shortcuts on the desktop
setlocal
cd /d "%~dp0"

if /i "%~1"=="--stop" (
  node local\server.mjs --stop
  timeout /t 2 >nul
  exit /b 0
)
if /i "%~1"=="--shortcuts" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0local\create-shortcut.ps1"
  pause
  exit /b 0
)
title Bring Sally Up Trainer - server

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

node local\server.mjs --open
if errorlevel 1 goto fail
exit /b 0

:fail
echo.
echo Something went wrong. See the messages above.
pause
exit /b 1
