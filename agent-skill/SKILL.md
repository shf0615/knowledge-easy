---
name: knowledge-base
description: "通过 REST API 管理知识库：笔记、分类、双链和搜索。"
origin: project
---

# 知识库管理

API 地址：`http://localhost:3210/api`

## When to Activate

- 创建、查看、修改、删除笔记或分类
- 搜索知识库内容
- 建立或查询双链关系

## API 概览

| 操作 | 方法 | 端点 |
|------|------|------|
| 笔记列表 | GET | `/notes` 或 `/notes?categoryId=xx&q=xx` |
| 笔记详情 | GET | `/notes/<id>` （含双链信息） |
| 创建笔记 | POST | `/notes` |
| 修改笔记 | PUT | `/notes/<id>` |
| 删除笔记 | DELETE | `/notes/<id>` |
| 搜索 | GET | `/search?q=关键词` |
| 分类列表 | GET | `/categories` |
| 创建分类 | POST | `/categories` |
| 修改分类 | PUT | `/categories/<id>` |
| 删除分类 | DELETE | `/categories/<id>` |
| 双链查询 | GET | `/links?noteId=<id>` |

## 笔记操作

### 创建

```bash
curl -s -X POST http://localhost:3210/api/notes \
  -H "Content-Type: application/json" \
  -d '{"title":"标题","content":"Markdown 内容","tags":["标签"],"categoryId":"分类ID或null"}'
```

- `title` 必填，其余可选
- `content` 支持 Markdown 和 `[[笔记标题]]` 双链语法
- 创建后自动同步云端

### 修改

```bash
curl -s -X PUT http://localhost:3210/api/notes/<id> \
  -H "Content-Type: application/json" \
  -d '{"title":"新标题","content":"新内容"}'
```

只传需要修改的字段。

### 删除

```bash
curl -s -X DELETE http://localhost:3210/api/notes/<id>
```

## 分类操作

### 创建

```bash
curl -s -X POST http://localhost:3210/api/categories \
  -H "Content-Type: application/json" \
  -d '{"name":"分类名","icon":"📁","parentId":"父分类ID或null"}'
```

支持多级嵌套，`parentId` 指定父分类。删除分类不删笔记。

## 双链

- 在内容中写 `[[目标笔记标题]]`，保存时自动建立链接
- `GET /notes/<id>` 返回 `outLinks`（链出）和 `inLinks`（链入）
- `GET /links?noteId=<id>` 单独查询双链关系

## 故障排查

| 问题 | 解决 |
|------|------|
| 404 | 先 GET 列表确认 ID 存在 |
| 400 | 创建笔记必须包含 `title` |
| 双链未生效 | `[[]]` 内标题须与目标笔记完全一致 |
| 搜索无结果 | 用更短的关键词，搜索为包含匹配 |
