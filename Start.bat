@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1"
if errorlevel 1 (
    echo.
    echo Khong khoi dong duoc. Doc thong bao loi o tren.
    pause
    exit /b 1
)
