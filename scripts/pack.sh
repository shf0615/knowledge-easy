#!/bin/bash
# =========================================
# 知识库打包脚本
# =========================================
# 用法:
#   ./pack.sh              打包到当前目录
#   ./pack.sh /tmp         打包到指定目录
# =========================================

set -e

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUTPUT_DIR="${1:-$PROJECT_DIR}"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
PACK_NAME="knowledge-base_${TIMESTAMP}.tar.gz"
PACK_PATH="$OUTPUT_DIR/$PACK_NAME"

cd "$PROJECT_DIR"

echo "========================================="
echo "  知识库打包"
echo "========================================="
echo ""

echo "[1/2] 打包中..."

tar -czf "$PACK_PATH" \
  --exclude='node_modules' \
  --exclude='.next' \
  --exclude='.git' \
  --exclude='dev.db' \
  --exclude='src/generated' \
  --exclude='.knowledge-base.pid' \
  --exclude='.knowledge-base.log' \
  --exclude='knowledge-base_*.tar.gz' \
  src/ \
  prisma/ \
  public/ \
  knowledge-base/ \
  package.json \
  package-lock.json \
  tsconfig.json \
  next.config.ts \
  prisma.config.ts \
  postcss.config.mjs \
  eslint.config.mjs \
  next-env.d.ts \
  .env \
  .gitignore \
  README.md \
  scripts/

echo "[2/2] 完成"
echo ""

SIZE=$(du -h "$PACK_PATH" | cut -f1)
FILE_COUNT=$(tar -tzf "$PACK_PATH" | wc -l)

echo "========================================="
echo "  打包成功!"
echo "========================================="
echo ""
echo "  文件: $PACK_PATH"
echo "  大小: $SIZE"
echo "  包含: $FILE_COUNT 个文件"
echo ""
echo "  部署方式:"
echo "    1. 拷贝到目标机器"
echo "    2. mkdir knowledge-base && tar -xzf $PACK_NAME -C knowledge-base"
echo "    3. cd knowledge-base && scripts/deploy.sh --autostart"
echo "========================================="
