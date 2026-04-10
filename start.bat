@echo off

:: Re-launch self inside a persistent cmd /k window (keeps open on error too)
if "%~1"=="run" goto :run
cmd /k "%~f0" run
exit /b

:run
cd /d %~dp0
title Stock Screener

echo ================================
echo   Stock Screener
echo ================================
echo.

:: Kill anything on port 3001
for /f "tokens=5" %%p in ('netstat -ano 2^>nul ^| findstr ":3001 " ^| findstr "LISTENING"') do (
    echo Freeing port 3001 ^(PID %%p^)...
    taskkill /PID %%p /F >nul 2>&1
)

if not exist node_modules (
    echo Installing root dependencies...
    call npm install
)
if not exist backend\node_modules (
    echo Installing backend dependencies...
    call npm install --prefix backend
)
if not exist frontend\node_modules (
    echo Installing frontend dependencies...
    call npm install --prefix frontend
)

echo.
echo Starting servers...
echo.

:: Open browser after 10s in background
start /b cmd /c "timeout /t 10 /nobreak >nul && start http://localhost:5173"

call npm run dev

echo.
echo === Servers stopped ===
