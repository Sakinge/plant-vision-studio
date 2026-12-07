@echo off
chcp 936 >nul
setlocal
cd /d "%~dp0"
title PlantVision Studio

echo ============================================================
echo   PlantVision Studio  -  植物识别工作台
echo ============================================================
echo.

REM ---------- 1. 检查 Python ----------
where python >nul 2>&1
if errorlevel 1 (
    echo [错误] 没有检测到 python 命令。
    echo        请先安装 Python 3.8 以上版本，安装时勾选 "Add Python to PATH"。
    echo.
    pause
    exit /b 1
)

REM ---------- 2. 检查依赖 ----------
python -c "import flask, requests" >nul 2>&1
if errorlevel 1 (
    echo [提示] 缺少 flask / requests，正在安装...
    python -m pip install -r requirements.txt
    if errorlevel 1 (
        echo [错误] 依赖安装失败，请检查网络后重试。
        pause
        exit /b 1
    )
)

REM ---------- 2.5 检查 ultralytics（本地检测需要，可选）----------
python -c "import ultralytics" >nul 2>&1
if errorlevel 1 (
    echo [提示] 未检测到 ultralytics，本地 YOLOv8 检测暂不可用。
    echo        需要本地检测就运行: pip install ultralytics  约 2.5 GB
    echo        不装也可以用云端 PlantNet 识别，或在网页里把引擎切到云端。
    echo.
)

REM ---------- 3. 释放 5000 端口 ----------
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":5000" ^| findstr "LISTENING" 2^>nul') do (
    echo [提示] 端口 5000 被进程 %%a 占用，正在结束它...
    taskkill /F /PID %%a >nul 2>&1
)

REM ---------- 4. 启动服务 ----------
echo 正在启动服务，3 秒后自动打开浏览器...
start "PlantVision Server" cmd /k python app.py
timeout /t 3 >nul
start "" http://127.0.0.1:5000/

echo.
echo ============================================================
echo   工作台    http://127.0.0.1:5000/
echo   本地检测  http://127.0.0.1:5000/detect
echo ------------------------------------------------------------
echo   浏览器没自动打开，就手动访问上面的地址。
echo   停止服务：关掉 "PlantVision Server" 那个窗口。
echo ============================================================
echo.
timeout /t 8 >nul
