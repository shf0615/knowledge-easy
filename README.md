# Knowledge Base - 智能知识库

一个人和 AI 都能使用的知识库系统，支持双链笔记、Markdown 编辑、AI 辅助和云端同步。

## 核心功能

- **笔记管理** — 创建、编辑、删除、分类，支持标签和全文搜索
- **Markdown 编辑** — 格式化工具栏、快捷键、分栏预览
- **双链笔记** — `[[笔记标题]]` 语法自动建立双向链接，可视化反向引用
- **AI 助手** — 常驻侧边栏，可对话、总结笔记、建议标签，支持直接增删改查知识库
- **云端同步** — WebDAV 协议对接坚果云/百度云盘等，本地变更实时上传，云端变更自动拉取
- **REST API** — 完整的 API 接口，人和 AI 均可调用

## 技术栈

Next.js + TypeScript + Tailwind CSS + Prisma + SQLite + WebDAV

## 部署与卸载

所有脚本位于 `scripts/` 目录下。

### 一键部署

```bash
scripts/deploy.sh                  # 默认端口 3210
scripts/deploy.sh 8080             # 自定义端口
scripts/deploy.sh --autostart      # 开机自启动
scripts/deploy.sh 8080 --autostart # 自定义端口 + 开机自启动
```

部署脚本会自动完成：检查并安装 Node.js → 安装项目依赖 → 初始化数据库 → 启动服务 → 健康检查。

开机自启动通过 systemd 管理，崩溃后 5 秒自动重启：

```bash
sudo systemctl status knowledge-base   # 查看状态
sudo journalctl -u knowledge-base -f   # 查看日志
```

### 一键卸载

```bash
scripts/undeploy.sh          # 停止服务，保留数据
scripts/undeploy.sh --clean  # 停止服务，清理数据库和缓存
scripts/undeploy.sh --all    # 停止服务，删除整个项目（需确认）
```

所有模式都会自动移除开机自启动配置。

### 打包分发

```bash
scripts/pack.sh         # 打包到项目目录
scripts/pack.sh /tmp    # 打包到指定目录
```

在目标机器上部署：

```bash
mkdir knowledge-base && tar -xzf knowledge-base_*.tar.gz -C knowledge-base
cd knowledge-base
# 编辑 .env 配置 API Key 等
scripts/deploy.sh --autostart
```

## 配置

编辑项目根目录的 `.env` 文件：

```bash
# AI 模型（支持 kimi / claude / openai）
AI_PROVIDER="kimi"
KIMI_API_KEY="你的Key"

# 云同步（坚果云示例，密码使用应用密码）
WEBDAV_URL="https://dav.jianguoyun.com/dav/"
WEBDAV_USERNAME="your@email.com"
WEBDAV_PASSWORD="应用密码"
```

> AI 和云同步为可选功能，不配置不影响笔记核心功能。

## 使用方法

### 界面布局

| 区域 | 功能 |
|------|------|
| 左侧边栏 | 分类管理，点击筛选笔记 |
| 顶部栏 | 搜索、新建笔记、云同步 |
| 中间区域 | 笔记列表 / Markdown 编辑器 |
| 右侧面板 | AI 助手（可拖拽调整宽度） |

### 编辑器

- **工具栏** — H1-H3、加粗、斜体、列表、代码块、表格等一键插入
- **快捷键** — `Ctrl+B` 粗体、`Ctrl+I` 斜体、`Ctrl+K` 链接、`Tab` 缩进
- **双链** — 输入 `[[` 触发笔记搜索，选择后自动插入链接
- **视图** — 编辑 / 分栏 / 预览 三种模式

### AI 助手

用自然语言操作知识库：

```
"帮我创建一篇关于 Docker 的笔记"
"知识库里有哪些笔记？"
"把测试笔记的标签改成编程"
"总结一下 AI学习笔记"
```

### API

```
GET/POST        /api/notes           笔记列表/创建
GET/PUT/DELETE  /api/notes/:id       笔记详情/修改/删除
GET             /api/search?q=xx     搜索
GET/POST        /api/categories      分类列表/创建
PUT/DELETE      /api/categories/:id  分类修改/删除
GET             /api/links?noteId=xx 双链查询
POST            /api/ai              AI 对话
POST            /api/sync            手动同步
```

### 局域网访问

部署后局域网内其他设备可直接通过 IP 访问，部署脚本会输出局域网地址。
