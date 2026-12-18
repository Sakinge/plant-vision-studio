@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title PlantVision Studio

echo ============================================================
echo   PlantVision Studio  -  Plant Recognition Workbench
echo ============================================================
echo.

REM ---------- 1. Check Python ----------
where python >nul 2>&1
if errorlevel 1 (
    echo [Error] python command not found.
    echo         Please install Python 3.8+ and check "Add Python to PATH".
    echo.
    pause
    exit /b 1
)

REM ---------- 2. Check Dependencies ----------
python -c "import flask, requests" >nul 2>&1
if errorlevel 1 (
    echo [Info] Missing flask / requests, installing...
    python -m pip install -r requirements.txt
    if errorlevel 1 (
        echo [Error] Dependency installation failed. Please check your network and retry.
        pause
        exit /b 1
    )
)

REM ---------- 2.5 Check ultralytics (optional, for local detection) ----------
python -c "import ultralytics" >nul 2>&1
if errorlevel 1 (
    echo [Info] ultralytics not found; local YOLOv8 detection is unavailable.
    echo        To enable local detection, run: pip install ultralytics (~2.5 GB)
    echo        You can still use cloud PlantNet or switch the engine in the web UI.
    echo.
)

REM ---------- 3. Free Port 5000 ----------
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":5000" ^| findstr "LISTENING" 2^>nul') do (
    echo [Info] Port 5000 is in use by PID %%a, terminating...
    taskkill /F /PID %%a >nul 2>&1
)

REM ---------- 4. Start Server ----------
echo Starting server, opening browser in 3 seconds...
start "PlantVision Server" cmd /k python app.py
timeout /t 3 >nul
start "" http://127.0.0.1:5000/

echo.
echo ============================================================
echo   Workbench        http://127.0.0.1:5000/
echo   Local Detection  http://127.0.0.1:5000/detect
echo ------------------------------------------------------------
echo   If the browser does not open automatically, visit the URL above.
echo   To stop the server: close the "PlantVision Server" window.
echo ============================================================
echo.
timeout /t 8 >nul
