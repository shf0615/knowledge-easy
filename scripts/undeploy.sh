#!/bin/bash
# =========================================
# 知识库一键卸载脚本
# =========================================
# 用法:
#   ./undeploy.sh          停止服务（保留数据）
#   ./undeploy.sh --clean  停止服务 + 清理缓存和数据库
#   ./undeploy.sh --all    停止服务 + 删除整个项目（需确认）
#
# 所有模式都会自动移除开机自启动配置。
# =========================================

set -e

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SERVICE_NAME="knowledge-base"
SERVICE_FILE="/etc/systemd/system/${SERVICE_NAME}.service"
PID_FILE="$PROJECT_DIR/.knowledge-base.pid"
LOG_FILE="$PROJECT_DIR/.knowledge-base.log"
PORT=3210

echo "========================================="
echo "  知识库卸载"
echo "========================================="
echo ""

# =========================================
# 1. 停止服务
# =========================================
echo "[1/3] 停止服务..."

# systemd 方式
if [ -f "$SERVICE_FILE" ]; then
  echo "  检测到 systemd 服务"
  sudo systemctl stop "$SERVICE_NAME" 2>/dev/null || true
  echo "  [ok] systemd 服务已停止"
fi

# PID 文件方式
if [ -f "$PID_FILE" ]; then
  PID=$(cat "$PID_FILE")
  if kill -0 "$PID" 2>/dev/null; then
    echo "  停止进程 PID: $PID"
    kill "$PID" 2>/dev/null || true
    sleep 2
    kill -9 "$PID" 2>/dev/null || true
  fi
  rm -f "$PID_FILE"
fi

# 兜底：端口查杀
if command -v fuser &>/dev/null && fuser "$PORT/tcp" 2>/dev/null; then
  echo "  停止端口 $PORT 上的进程..."
  fuser -k "$PORT/tcp" 2>/dev/null || true
  sleep 1
fi

echo "  [ok] 服务已停止"

# =========================================
# 2. 移除开机自启动
# =========================================
echo ""
echo "[2/3] 移除开机自启动..."

if [ -f "$SERVICE_FILE" ]; then
  sudo systemctl disable "$SERVICE_NAME" 2>/dev/null || true
  sudo rm -f "$SERVICE_FILE"
  sudo systemctl daemon-reload 2>/dev/null || true
  echo "  [ok] systemd 服务已移除"
else
  echo "  [ok] 未配置开机自启动，跳过"
fi

# =========================================
# 3. 数据清理
# =========================================
echo ""
echo "[3/3] 数据处理..."

case "${1:-}" in
  --clean)
    echo "  清理缓存和数据..."
    rm -f "$PROJECT_DIR/dev.db"
    rm -f "$PROJECT_DIR/prisma/dev.db"
    rm -f "$LOG_FILE"
    rm -rf "$PROJECT_DIR/.next"
    echo "  [ok] 已清理: 数据库、日志、构建缓存"
    echo ""
    echo "========================================="
    echo "  卸载完成（数据已清理）"
    echo "  重新部署: scripts/deploy.sh"
    echo "========================================="
    ;;

  --all)
    echo ""
    echo "  [!] 警告: 即将删除整个项目目录!"
    echo "      $PROJECT_DIR"
    echo ""
    read -p "  输入 yes 确认删除: " confirm
    if [ "$confirm" = "yes" ]; then
      echo "  删除项目目录..."
      cd /
      rm -rf "$PROJECT_DIR"
      echo ""
      echo "========================================="
      echo "  卸载完成（项目已删除）"
      echo "========================================="
    else
      echo "  [ok] 取消删除，仅停止服务"
      echo ""
      echo "========================================="
      echo "  卸载完成（数据保留）"
      echo "  重新部署: scripts/deploy.sh"
      echo "========================================="
    fi
    ;;

  *)
    echo "  [ok] 数据保留"
    echo ""
    echo "========================================="
    echo "  卸载完成（数据保留）"
    echo ""
    echo "  重新部署:   ./deploy.sh"
    echo "  重新部署+自启: scripts/deploy.sh --autostart"
    echo "  清理数据:   ./undeploy.sh --clean"
    echo "  完全删除:   ./undeploy.sh --all"
    echo "========================================="
    ;;
esac
