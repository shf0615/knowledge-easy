# Knowledge Base - 系统设计文档

## 1. 项目概述

### 1.1 定位

一个面向个人和 AI 的智能知识库系统。人类通过 Web 界面操作，AI 通过 REST API 或内置对话面板操作，两者共享同一套数据和接口。

### 1.2 设计目标

- **人机共用** — 统一的 REST API，Web UI 和 AI Agent 使用相同的接口
- **知识关联** — 双链笔记建立知识网络，而非孤立的文档集合
- **轻量部署** — SQLite 嵌入式数据库，无外部依赖，一键启动
- **云端同步** — WebDAV 协议对接主流云盘，增量同步
- **AI 原生** — AI 不只是辅助工具，而是知识库的一等公民

### 1.3 技术选型

| 层次 | 技术 | 选型理由 |
|------|------|----------|
| 前端框架 | Next.js 16 (App Router) | 全栈一体，SSR/SSG 灵活 |
| 类型系统 | TypeScript | 前后端统一类型安全 |
| 样式 | Tailwind CSS | 原子化 CSS，无需维护样式文件 |
| ORM | Prisma 7 | 类型安全的数据库访问，自动迁移 |
| 数据库 | SQLite (via libsql) | 零配置、单文件、便于备份和迁移 |
| AI 接口 | 多模型适配 (Kimi/Claude/OpenAI) | OpenAI 兼容格式统一封装 |
| 云同步 | WebDAV (webdav 库) | 通用协议，兼容坚果云、百度云盘等 |

## 2. 系统架构

### 2.1 整体架构

```
┌──────────────────────────────────────────────────────┐
│                     客户端层                          │
│  ┌──────────┐  ┌──────────┐  ┌──────────────────┐   │
│  │ Web 浏览器 │  │ AI Agent │  │ curl / 第三方程序  │   │
│  └─────┬────┘  └─────┬────┘  └────────┬─────────┘   │
│        │             │                │              │
│        └─────────────┼────────────────┘              │
│                      │ HTTP                          │
├──────────────────────┼───────────────────────────────┤
│                  API 层 (Next.js Route Handlers)      │
│  ┌────────┐ ┌──────────┐ ┌──────┐ ┌────┐ ┌──────┐  │
│  │ /notes │ │/categories│ │/links│ │/ai │ │/sync │  │
│  └───┬────┘ └─────┬────┘ └──┬───┘ └─┬──┘ └──┬───┘  │
│      │            │         │       │       │       │
├──────┼────────────┼─────────┼───────┼───────┼───────┤
│      │         服务层 (lib/)        │       │       │
│      │  ┌──────┐ ┌───────┐ ┌──────┐│┌─────┐│       │
│      │  │ db.ts│ │links.ts│ │ ai.ts ││sync.ts│      │
│      │  └──┬───┘ └───────┘ └──┬───┘│└──┬──┘│       │
├──────┼─────┼──────────────────┼────┼───┼───┼───────┤
│      │  数据层              外部服务层              │
│  ┌───┴───┐              ┌───┴───┐ ┌──┴────┐        │
│  │SQLite │              │AI API │ │WebDAV │        │
│  │(dev.db)│              │(Kimi) │ │(坚果云)│        │
│  └───────┘              └───────┘ └───────┘        │
└──────────────────────────────────────────────────────┘
```

### 2.2 目录结构

```
knowledge-easy/
├── scripts/                    # 运维脚本
│   ├── deploy.sh               #   一键部署（含开机自启）
│   ├── undeploy.sh             #   一键卸载
│   └── pack.sh                 #   打包分发
├── prisma/
│   ├── schema.prisma           # 数据模型定义
│   └── migrations/             # 数据库迁移记录
├── src/
│   ├── app/                    # Next.js App Router
│   │   ├── layout.tsx          #   根布局（AiChatProvider）
│   │   ├── page.tsx            #   首页（笔记列表）
│   │   ├── note/[id]/page.tsx  #   笔记编辑页
│   │   └── api/                #   API 路由
│   │       ├── notes/          #     笔记 CRUD
│   │       ├── categories/     #     分类 CRUD
│   │       ├── links/          #     双链查询
│   │       ├── search/         #     全文搜索
│   │       ├── ai/             #     AI 对话 + 知识库操作
│   │       └── sync/           #     云同步
│   ├── components/             # UI 组件
│   │   ├── layout/             #   Sidebar, Header
│   │   ├── editor/             #   MarkdownEditor
│   │   ├── note/               #   NoteList, BackLinks
│   │   └── ai/                 #   AiPanel
│   ├── lib/                    # 业务逻辑
│   │   ├── db.ts               #   Prisma 客户端
│   │   ├── ai.ts               #   多模型 AI 接口
│   │   ├── ai-context.tsx      #   AI 面板全局状态
│   │   ├── links.ts            #   双链解析
│   │   ├── sync.ts             #   WebDAV 增量同步
│   │   └── sync-trigger.ts     #   变更触发同步
│   └── types/index.ts          # 类型定义
├── .env                        # 环境配置
└── package.json
```

## 3. 数据模型

### 3.1 ER 关系图

```
┌──────────────┐       ┌──────────────┐
│   Category   │       │     Note     │
├──────────────┤       ├──────────────┤
│ id (PK)      │       │ id (PK)      │
│ name         │  1:N  │ title        │
│ icon         │◄──────│ content      │
│ order        │       │ tags (JSON)  │
│ parentId (FK)│──┐    │ categoryId   │
│ createdAt    │  │    │ createdAt    │
│ updatedAt    │  │    │ updatedAt    │
└──────────────┘  │    └──────┬───────┘
       ▲          │           │
       └──────────┘           │ M:N (via NoteLink)
       自引用(父子分类)        │
                     ┌────────┴───────┐
                     │    NoteLink    │
                     ├────────────────┤
                     │ id (PK)        │
                     │ sourceNoteId   │
                     │ targetNoteId   │
                     │ context        │
                     │ createdAt      │
                     ├────────────────┤
                     │ UNIQUE(source, │
                     │   target)      │
                     └────────────────┘
```

### 3.2 模型说明

**Category（分类）**
- 自引用树形结构，通过 `parentId` 支持无限层级嵌套
- `order` 字段控制同级排序
- 删除分类不级联删除笔记，笔记变为"无分类"

**Note（笔记）**
- `content` 存储原始 Markdown 文本
- `tags` 以 JSON 字符串存储（SQLite 无原生数组类型）
- 与 Category 为可选的多对一关系

**NoteLink（双链）**
- 记录笔记间的有向引用关系
- `(sourceNoteId, targetNoteId)` 联合唯一约束
- `context` 保存引用处前后 30 字符的上下文
- 级联删除：笔记删除时自动清理相关链接

## 4. API 设计

### 4.1 接口总览

| 方法 | 端点 | 功能 | 请求体 |
|------|------|------|--------|
| GET | `/api/notes` | 笔记列表 | query: `q`, `categoryId`, `tag` |
| POST | `/api/notes` | 创建笔记 | `{title, content?, tags?, categoryId?}` |
| GET | `/api/notes/:id` | 笔记详情（含双链） | — |
| PUT | `/api/notes/:id` | 修改笔记 | 部分字段即可 |
| DELETE | `/api/notes/:id` | 删除笔记 | — |
| GET | `/api/search?q=` | 全文搜索 | query: `q` |
| GET | `/api/categories` | 分类树 | — |
| POST | `/api/categories` | 创建分类 | `{name, icon?, parentId?}` |
| PUT | `/api/categories/:id` | 修改分类 | 部分字段即可 |
| DELETE | `/api/categories/:id` | 删除分类 | — |
| GET | `/api/links?noteId=` | 双链查询 | query: `noteId` |
| POST | `/api/ai` | AI 对话/操作 | `{message?, noteId?, action?}` |
| GET | `/api/sync` | 同步状态 | — |
| POST | `/api/sync` | 执行同步 | `{direction: "both"/"upload"/"download"}` |

### 4.2 双链自动维护

```
用户保存笔记 → parseWikiLinks() 提取 [[...]] → 查询目标笔记
    → deleteMany(旧链接) → 去重 → createMany(新链接)
```

双链在以下时机触发解析：
- POST `/api/notes`（创建）
- PUT `/api/notes/:id`（修改 content 时）
- POST `/api/ai`（AI 创建/修改笔记时）

### 4.3 AI 操作协议

AI 通过在回复中嵌入 action 块来执行知识库操作：

````
普通回复文字...

```action
{"type":"create_note","title":"标题","content":"内容","tags":["标签"]}
```
````

支持的 action type：

| type | 参数 | 说明 |
|------|------|------|
| `create_note` | title, content, tags, categoryId | 创建笔记 |
| `update_note` | id, title?, content?, tags? | 修改笔记 |
| `delete_note` | id | 删除笔记 |
| `read_note` | id | 查看笔记详情 |
| `search` | query | 搜索笔记 |
| `create_category` | name, icon | 创建分类 |
| `delete_category` | id | 删除分类 |

服务端解析 action 块 → 执行操作 → 将执行结果追加到回复中返回前端。

## 5. 前端架构

### 5.1 页面结构

```
layout.tsx (AiChatProvider 全局状态)
├── page.tsx (首页)
│   ├── Sidebar       左侧分类树
│   ├── Header        搜索栏 + 同步按钮
│   ├── NoteList      笔记卡片网格
│   └── AiPanel       AI 助手面板
│
└── note/[id]/page.tsx (编辑页)
    ├── 标题输入框
    ├── 标签管理
    ├── MarkdownEditor  Markdown 编辑器
    ├── BackLinks       反向链接面板
    └── AiPanel         AI 助手面板
```

### 5.2 状态管理

| 状态 | 管理方式 | 说明 |
|------|----------|------|
| AI 聊天记录、输入框、面板宽度 | React Context (`AiChatProvider`) | 跨页面持久化 |
| 笔记列表、分类列表 | 页面级 `useState` + `fetch` | 页面内响应式 |
| 编辑器内容 | 组件级 `useState` + 自动保存 | 防抖 1 秒后 PUT |
| 同步状态 | Header 组件内 `useState` + 定时器 | 30 秒轮询 |

### 5.3 Markdown 编辑器

核心组件 `MarkdownEditor.tsx`，基于 textarea 实现：

**格式化工具栏**
- 三种操作类型：`wrap`（包裹选中文字）、`prefix`（行首添加）、`insert`（插入文本）
- 智能 toggle：点击已格式化的文字会取消格式
- 标题互斥：切换标题级别时自动替换已有前缀

**双链弹窗**
- 监听输入 `[[` 触发 → 调用 `/api/search` 搜索 → 展示候选列表 → 选择后插入 `[[标题]]`

**预览渲染**
- 自定义正则实现 Markdown → HTML 转换
- 双链渲染为带 `href` 的链接（通过 `noteMap` prop 查询 ID）
- 预览区链接点击通过 `router.push` 实现客户端导航

**快捷键**

| 快捷键 | 功能 |
|--------|------|
| Ctrl+B | 粗体 |
| Ctrl+I | 斜体 |
| Ctrl+K | 插入链接 |
| Ctrl+D | 删除线 |
| Tab | 缩进 |

### 5.4 AI 面板

- 常驻页面右侧，通过 `AiChatProvider` 全局 Context 跨页面保持聊天记录
- 左边缘拖拽调整宽度（240px ~ 800px），4 档预设快速切换
- 重置按钮清空对话
- AI 执行知识库操作后，通过 `onDataChange` 回调刷新页面数据

## 6. 同步机制

### 6.1 同步策略

```
本地变更 ──→ 实时上传（笔记增删改触发 sync-trigger.ts）
云端变更 ──→ 轮询检测（前端 Header 每 30 秒调用 /api/sync）
手动同步 ──→ 双向增量（点击同步按钮）
```

### 6.2 增量同步流程

**上传（本地 → 云端）**

```
1. 获取本地所有笔记
2. 对每篇笔记：
   a. 读取云端对应文件的 frontmatter 中的 updatedAt
   b. 本地 updatedAt > 云端 updatedAt → 上传覆盖
   c. 否则跳过
```

**下载（云端 → 本地）**

```
1. 扫描云端 /KnowledgeBase/ 下所有 .md 文件
2. 对每个文件：
   a. 解析 frontmatter 中的 id 和 updatedAt
   b. 用 id 或 title 匹配本地笔记
   c. 无匹配 → 新建本地笔记
   d. 云端 updatedAt > 本地 → 更新本地内容
   e. 否则跳过
```

### 6.3 文件格式

云端存储为 Markdown 文件，带 frontmatter 元数据：

```markdown
---
id: cmoax792p0000xnkq8aaosrbt
title: 笔记标题
updatedAt: 2026-04-23T03:26:53.617Z
---

正文 Markdown 内容...
```

存储路径：`/KnowledgeBase/[分类名]/笔记标题.md`，无分类的放根目录。

### 6.4 实时同步触发

`sync-trigger.ts` 提供三个函数，被各 API route 在增删改后异步调用（不阻塞响应）：

| 函数 | 触发时机 |
|------|----------|
| `syncNoteToCloud(noteId)` | 创建、修改笔记后 |
| `deleteNoteFromCloud(title)` | 删除笔记后 |
| `pullChangesFromCloud()` | 定时同步时 |

## 7. AI 集成

### 7.1 多模型架构

```
chatWithAi(messages, systemPrompt)
    │
    ├── provider === "claude"  → callClaude()     [Anthropic API 格式]
    │
    └── provider === "kimi"    → callOpenAICompatible()  [OpenAI 兼容格式]
        provider === "openai"  ↗
```

Kimi Coding API 需要特殊的 `User-Agent: claude-code/1.0` header。

### 7.2 AI 知识库操作流程

```
用户消息 → 构建 system prompt（注入知识库概览 + 当前笔记上下文）
         → 调用 AI 模型
         → 解析回复中的 ```action 块
         → 逐个执行操作（CRUD）
         → 清理回复文本 + 追加执行结果
         → 返回前端
         → 若有操作执行，触发 onDataChange 刷新
```

System prompt 中注入的信息：
- 知识库所有笔记列表（ID、标题、标签），最多 50 条
- 分类列表
- 当前编辑笔记的完整内容（如有 noteId）
- 可用操作的 JSON 格式说明

## 8. 部署架构

### 8.1 部署方式

| 方式 | 命令 | 进程管理 | 自动恢复 |
|------|------|----------|----------|
| 前台启动 | `npm run dev` | 手动 | 否 |
| 后台启动 | `scripts/deploy.sh` | nohup + PID 文件 | 否 |
| 服务化 | `scripts/deploy.sh --autostart` | systemd | 崩溃 5s 自动重启 + 开机自启 |

### 8.2 deploy.sh 流程

```
检查 Node.js（缺失则自动安装）
  → 检查 npm、curl、fuser
  → npm install
  → prisma generate + migrate
  → 端口检查（冲突则尝试释放）
  → 启动服务（systemd 或 nohup）
  → 健康检查（轮询 /api/notes，最多 20 秒）
  → 输出访问地址
```

### 8.3 undeploy.sh 流程

```
停止服务（systemd → PID 文件 → 端口查杀，三级兜底）
  → 移除 systemd 服务文件 + daemon-reload
  → 根据参数清理数据（--clean / --all）
```

### 8.4 打包分发

`scripts/pack.sh` 生成约 112K 的 tar.gz 压缩包，排除：
- `node_modules/` — deploy.sh 自动安装
- `.next/` — 启动时自动构建
- `dev.db` — deploy.sh 自动初始化
- `src/generated/` — prisma generate 自动生成

## 9. 安全考虑

| 方面 | 当前状态 | 说明 |
|------|----------|------|
| API 认证 | 无 | 设计为个人/局域网使用，无鉴权 |
| .env 敏感信息 | .gitignore 排除 | API Key、WebDAV 密码不入库 |
| SQL 注入 | Prisma ORM 参数化查询 | 安全 |
| XSS | 编辑器预览使用 dangerouslySetInnerHTML | Markdown 渲染做了基础转义 |
| CSRF | 无防护 | 同上，限局域网使用 |

如需公网暴露，建议：加反向代理（Nginx）+ Basic Auth 或 API Key 中间件。

## 10. 后续扩展方向

- **全文索引** — 引入 SQLite FTS5 提升搜索性能
- **图片管理** — 本地图片上传 + 云端同步
- **笔记模板** — 预设 Markdown 模板快速创建
- **知识图谱** — 可视化双链关系网络
- **多用户** — 加入认证和权限系统
- **导入导出** — 支持 Obsidian/Notion 格式互转
- **版本历史** — 笔记内容变更记录和回滚
