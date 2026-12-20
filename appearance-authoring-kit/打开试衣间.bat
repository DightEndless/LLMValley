@echo off
cd /d "%~dp0"
node build.mjs
if errorlevel 1 (
  pause
  exit /b 1
)
start "" "..\tmp\wardrobe.html"
