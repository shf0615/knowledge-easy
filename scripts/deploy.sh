#!/bin/bash
# =========================================
# 知识库一键部署脚本
# =========================================
# 用法:
#   ./deploy.sh              部署并启动（默认端口 3210）
#   ./deploy.sh 8080         指定端口
#   ./deploy.sh --autostart  部署 + 开机自启动
#   ./deploy.sh 8080 --autostart
# =========================================

set -e

# ---- 参数解析 ----
PORT=3210
AUTOSTART=false
for arg in "$@"; do
  case "$arg" in
    --autostart) AUTOSTART=true ;;
    [0-9]*) PORT="$arg" ;;
  esac
done

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SERVICE_NAME="knowledge-base"
SERVICE_FILE="/etc/systemd/system/${SERVICE_NAME}.service"
LOG_FILE="$PROJECT_DIR/.knowledge-base.log"

cd "$PROJECT_DIR"

echo "========================================="
echo "  知识库一键部署"
echo "========================================="
echo "  项目目录: $PROJECT_DIR"
echo "  端口:     $PORT"
echo "  开机自启: $AUTOSTART"
echo "========================================="
echo ""

# =========================================
# 1. 检查并安装依赖
# =========================================
echo "[1/6] 检查系统依赖..."

# Node.js
if command -v node &>/dev/null; then
  echo "  [ok] Node.js $(node -v)"
else
  echo "  [..] 未找到 Node.js，正在安装..."
  if command -v apt &>/dev/null; then
    # Debian/Ubuntu
    curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - 2>/dev/null
    sudo apt-get install -y nodejs 2>/dev/null
  elif command -v yum &>/dev/null; then
    # CentOS/RHEL
    curl -fsSL https://rpm.nodesource.com/setup_20.x | sudo bash - 2>/dev/null
    sudo yum install -y nodejs 2>/dev/null
  elif command -v pacman &>/dev/null; then
    # Arch
    sudo pacman -S --noconfirm nodejs npm 2>/dev/null
  else
    echo "  [x] 无法自动安装 Node.js，请手动安装 v18+"
    echo "      https://nodejs.org/"
    exit 1
  fi
  echo "  [ok] Node.js $(node -v) 已安装"
fi

# npm
if command -v npm &>/dev/null; then
  echo "  [ok] npm $(npm -v)"
else
  echo "  [x] 未找到 npm，请检查 Node.js 安装"
  exit 1
fi

# curl（用于健康检查）
if ! command -v curl &>/dev/null; then
  echo "  [..] 安装 curl..."
  sudo apt-get install -y curl 2>/dev/null || sudo yum install -y curl 2>/dev/null || true
fi

# fuser（用于端口检查）
if ! command -v fuser &>/dev/null; then
  echo "  [..] 安装 psmisc..."
  sudo apt-get install -y psmisc 2>/dev/null || sudo yum install -y psmisc 2>/dev/null || true
fi

# =========================================
# 2. 安装项目依赖
# =========================================
echo ""
echo "[2/6] 安装项目依赖..."
if [ ! -d "node_modules" ] || [ "package.json" -nt "node_modules/.package-lock.json" ] 2>/dev/null; then
  npm install 2>&1 | tail -3
  echo "  [ok] 依赖安装完成"
else
  echo "  [ok] 依赖已是最新"
fi

# =========================================
# 3. 初始化数据库
# =========================================
echo ""
echo "[3/6] 初始化数据库..."
npx prisma generate --no-hints 2>/dev/null
if [ ! -f "$PROJECT_DIR/dev.db" ] || [ "$(stat -c%s "$PROJECT_DIR/dev.db" 2>/dev/null || echo 0)" -lt 100 ]; then
  npx prisma migrate deploy 2>/dev/null || npx prisma db push --accept-data-loss 2>/dev/null
  echo "  [ok] 数据库已初始化"
else
  echo "  [ok] 数据库已存在"
fi

# =========================================
# 4. 检查端口
# =========================================
echo ""
echo "[4/6] 检查端口 $PORT..."
if fuser "$PORT/tcp" 2>/dev/null; then
  echo "  [!] 端口 $PORT 已被占用，尝试停止旧服务..."
  fuser -k "$PORT/tcp" 2>/dev/null || true
  sleep 2
  if fuser "$PORT/tcp" 2>/dev/null; then
    echo "  [x] 无法释放端口 $PORT"
    exit 1
  fi
fi
echo "  [ok] 端口 $PORT 可用"

# =========================================
# 5. 启动服务
# =========================================
echo ""
echo "[5/6] 启动服务..."

# 如果设置了 autostart 且有 systemd，通过 systemd 管理
if [ "$AUTOSTART" = true ] && command -v systemctl &>/dev/null; then
  echo "  配置 systemd 服务..."

  # 获取 node 和 npx 的绝对路径
  NODE_PATH=$(which node)
  NPX_PATH=$(which npx)
  CURRENT_USER=$(whoami)

  sudo tee "$SERVICE_FILE" > /dev/null <<EOF
[Unit]
Description=Knowledge Base Service
After=network.target

[Service]
Type=simple
User=$CURRENT_USER
WorkingDirectory=$PROJECT_DIR
ExecStart=$NPX_PATH next dev --port $PORT
Restart=on-failure
RestartSec=5
Environment=NODE_ENV=development
Environment=PATH=$(dirname "$NODE_PATH"):/usr/local/bin:/usr/bin:/bin

[Install]
WantedBy=multi-user.target
EOF

  sudo systemctl daemon-reload
  sudo systemctl enable "$SERVICE_NAME" 2>/dev/null
  sudo systemctl restart "$SERVICE_NAME"

  echo "  [ok] systemd 服务已创建并启用"
  echo "  [ok] 开机自启动已配置"

else
  # 普通后台启动
  nohup npx next dev --port "$PORT" > "$LOG_FILE" 2>&1 &
  echo $! > "$PROJECT_DIR/.knowledge-base.pid"
  echo "  [ok] 后台进程已启动 (PID: $(cat "$PROJECT_DIR/.knowledge-base.pid"))"
fi

# =========================================
# 6. 健康检查
# =========================================
echo ""
echo "[6/6] 等待服务就绪..."
READY=false
for i in $(seq 1 20); do
  if curl -s "http://localhost:$PORT/api/notes" > /dev/null 2>&1; then
    READY=true
    break
  fi
  sleep 1
  printf "."
done
echo ""

if [ "$READY" = true ]; then
  LAN_IP=$(ip -4 addr show 2>/dev/null | grep "inet " | grep -v "127.0.0.1" | grep -v "172.1[78]" | head -1 | awk '{print $2}' | cut -d/ -f1)

  echo ""
  echo "========================================="
  echo "  部署成功!"
  echo "========================================="
  echo ""
  echo "  本地访问:   http://localhost:$PORT"
  [ -n "$LAN_IP" ] && \
  echo "  局域网访问: http://$LAN_IP:$PORT"
  echo ""
  if [ "$AUTOSTART" = true ] && [ -f "$SERVICE_FILE" ]; then
    echo "  服务管理:"
    echo "    状态: sudo systemctl status $SERVICE_NAME"
    echo "    停止: sudo systemctl stop $SERVICE_NAME"
    echo "    日志: sudo journalctl -u $SERVICE_NAME -f"
  else
    echo "  日志: tail -f $LOG_FILE"
  fi
  echo ""
  echo "  卸载: scripts/undeploy.sh"
  echo "========================================="
else
  echo "  [x] 启动超时，查看日志排查:"
  if [ -f "$SERVICE_FILE" ]; then
    echo "      sudo journalctl -u $SERVICE_NAME -n 30"
  else
    echo "      tail -30 $LOG_FILE"
  fi
  exit 1
fi
