@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul

cd /d "%~dp0.."
echo [AnyD] 检查构建环境...
where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js，请先安装 Node.js 20+ 后重试。
  exit /b 1
)

python --version >nul 2>nul
if errorlevel 1 (
  py -3 --version >nul 2>nul
  if errorlevel 1 (
    echo [错误] 未检测到 Python 3，请先安装 Python 3 后重试。
    exit /b 1
  )
)

echo [AnyD] 1/4 校验工程与安装桌面依赖...
call npm install
if errorlevel 1 exit /b 1

echo [AnyD] 2/4 准备单文件 HTML 与应用图标...
call npm run prepare
if errorlevel 1 exit /b 1

echo [AnyD] 3/4 运行文件系统桥接单测与 Electron 冒烟测试...
call npm test
if errorlevel 1 exit /b 1
call npm run smoke
if errorlevel 1 exit /b 1

echo [AnyD] 4/4 打包 Windows 安装版与绿色便携版...
call npm run dist:win
if errorlevel 1 exit /b 1

echo.
echo [AnyD] 构建完成！产物位置：%CD%\dist
dir /b "%CD%\dist\AnyD-*"
endlocal
