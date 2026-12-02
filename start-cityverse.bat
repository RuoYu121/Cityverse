@echo off
setlocal
title CITYVERSE dev server

REM Official one-click launcher for Cityverse (lives in the project root).
REM Falls back to the WorkBuddy bundled portable Node when no system Node exists.

REM 1. Check Node.js (project requires >= 22.12)
where node >nul 2>nul
if errorlevel 1 (
    set "WB_NODE_DIR="
    for /d %%d in ("%LOCALAPPDATA%\..\..\.workbuddy\binaries\node\versions\*") do set "WB_NODE_DIR=%%d"
)
if defined WB_NODE_DIR if exist "%WB_NODE_DIR%\node.exe" set "PATH=%WB_NODE_DIR%;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js not found. Please install Node.js 22.12+ first.
    pause
    exit /b 1
)
for /f "tokens=*" %%v in ('node --version') do set NODE_VER=%%v
echo [INFO] Node %NODE_VER% detected.

REM 2. Install dependencies on first run
if not exist "node_modules" (
    echo [INFO] First run: installing dependencies ^(this may take a few minutes^)...
    call npm ci
    if errorlevel 1 (
        echo [WARN] npm ci failed, trying npm install instead...
        call npm install
        if errorlevel 1 (
            echo [ERROR] Dependency install failed. Check your network and retry.
            pause
            exit /b 1
        )
    )
)

REM 3. Start dev server
echo [INFO] Starting CITYVERSE dev server...
echo [INFO] Open the local address shown below, e.g. http://127.0.0.1:5173
echo [INFO] Press Ctrl+C in this window to stop the server.
call npm run dev

pause
