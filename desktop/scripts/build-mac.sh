#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

echo "[AnyD] 检查 macOS 构建环境..."
if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 未检测到 Node.js，请先安装 Node.js 20+（例如：brew install node）。" >&2
  exit 1
fi
if ! command -v python3 >/dev/null 2>&1; then
  echo "[错误] 未检测到 Python 3，请先安装 Python 3（例如：brew install python）。" >&2
  exit 1
fi

ARCH_MODE="${1:-all}"
case "$ARCH_MODE" in
  arm64|x64|all) ;;
  *)
    echo "用法: bash scripts/build-mac.sh [arm64|x64|all]" >&2
    exit 1
    ;;
esac

echo "[AnyD] 1/4 安装桌面依赖..."
npm install

echo "[AnyD] 2/4 准备单文件 HTML 与 1024px 应用图标..."
npm run prepare

echo "[AnyD] 3/4 运行文件系统桥接单测与 Electron 冒烟测试..."
npm test
npm run smoke

echo "[AnyD] 4/4 打包 macOS .dmg 安装镜像 ($ARCH_MODE)..."
if [ -z "${CSC_LINK:-}" ]; then
  export CSC_IDENTITY_AUTO_DISCOVERY=false
fi

if [ "$ARCH_MODE" = "arm64" ]; then
  npm run dist:mac:arm64
elif [ "$ARCH_MODE" = "x64" ]; then
  npm run dist:mac:x64
else
  npm run dist:mac
fi

echo ""
echo "[AnyD] 构建完成！产物位置：$PWD/dist"
ls -lh "$PWD"/dist/AnyD-*.dmg
