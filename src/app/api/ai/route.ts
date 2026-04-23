import { NextRequest, NextResponse } from "next/server";
import { chatWithAi } from "@/lib/ai";
import { prisma } from "@/lib/db";
import { parseWikiLinks } from "@/lib/links";
import { syncNoteToCloud, deleteNoteFromCloud } from "@/lib/sync-trigger";

// POST /api/ai — AI 对话，支持知识库增删改查
export async function POST(req: NextRequest) {
  const body = await req.json();
  const { message, noteId, action } = body;

  // === 快捷 action ===
  if (action === "summarize" && noteId) {
    const note = await prisma.note.findUnique({ where: { id: noteId } });
    if (!note) return NextResponse.json({ error: "笔记不存在" }, { status: 404 });
    const summary = await chatWithAi(
      [{ role: "user", content: `请用中文简洁总结以下内容:\n\n${note.content}` }],
      "你是一个知识库助手，擅长总结和整理知识。"
    );
    return NextResponse.json({ reply: summary });
  }

  if (action === "suggest-tags" && noteId) {
    const note = await prisma.note.findUnique({ where: { id: noteId } });
    if (!note) return NextResponse.json({ error: "笔记不存在" }, { status: 404 });
    const reply = await chatWithAi(
      [{ role: "user", content: `为以下内容建议3-5个标签，只返回JSON数组格式如 ["标签1","标签2"]:\n\n标题: ${note.title}\n\n${note.content}` }],
    );
    try {
      const tags = JSON.parse(reply);
      return NextResponse.json({ tags });
    } catch {
      return NextResponse.json({ tags: [], raw: reply });
    }
  }

  if (action === "suggest-links" && noteId) {
    const note = await prisma.note.findUnique({ where: { id: noteId } });
    if (!note) return NextResponse.json({ error: "笔记不存在" }, { status: 404 });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const allNotes = await prisma.note.findMany({ where: { id: { not: noteId } }, select: { id: true, title: true } });
    const titles = allNotes.map((n: { id: string; title: string }) => n.title).join(", ");
    const reply = await chatWithAi(
      [{ role: "user", content: `当前笔记标题: "${note.title}"\n内容: ${note.content.substring(0, 500)}\n\n知识库中其他笔记标题: ${titles}\n\n请建议应该链接到哪些笔记，返回JSON数组格式如 ["标题1","标题2"]` }],
    );
    try {
      const suggestions = JSON.parse(reply);
      return NextResponse.json({ suggestions });
    } catch {
      return NextResponse.json({ suggestions: [], raw: reply });
    }
  }

  // === 智能对话（支持知识库增删改查） ===
  if (!message) return NextResponse.json({ error: "消息不能为空" }, { status: 400 });

  // 获取知识库概览供 AI 参考
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const allNotes = await prisma.note.findMany({ select: { id: true, title: true, tags: true, updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 50 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const allCategories = await prisma.category.findMany({ select: { id: true, name: true } });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const noteList = allNotes.map((n: any) => `- [${n.id}] ${n.title} (标签: ${n.tags ? JSON.parse(n.tags).join(",") : "无"})`).join("\n");
  const catList = allCategories.map((c: { id: string; name: string }) => `- [${c.id}] ${c.name}`).join("\n");

  let currentNoteContext = "";
  if (noteId) {
    const note = await prisma.note.findUnique({ where: { id: noteId } });
    if (note) currentNoteContext = `\n\n【当前正在编辑的笔记】\nID: ${note.id}\n标题: ${note.title}\n内容:\n${note.content}`;
  }

  const systemPrompt = `你是一个智能知识库助手，你可以对知识库执行增删改查操作。

【知识库中的笔记】(最多显示50条)
${noteList || "(空)"}

【分类列表】
${catList || "(空)"}
${currentNoteContext}

你可以执行以下操作，在回复中用特定的 JSON 指令块来表示。每个指令块用 \`\`\`action 和 \`\`\` 包裹。你可以在一次回复中包含多个指令块。

支持的操作：

1. 创建笔记:
\`\`\`action
{"type":"create_note","title":"笔记标题","content":"Markdown内容","tags":["标签1"],"categoryId":"分类ID或null"}
\`\`\`

2. 修改笔记:
\`\`\`action
{"type":"update_note","id":"笔记ID","title":"新标题","content":"新内容","tags":["新标签"]}
\`\`\`

3. 删除笔记:
\`\`\`action
{"type":"delete_note","id":"笔记ID"}
\`\`\`

4. 查询笔记详情:
\`\`\`action
{"type":"read_note","id":"笔记ID"}
\`\`\`

5. 搜索笔记:
\`\`\`action
{"type":"search","query":"关键词"}
\`\`\`

6. 创建分类:
\`\`\`action
{"type":"create_category","name":"分类名","icon":"emoji图标"}
\`\`\`

7. 删除分类:
\`\`\`action
{"type":"delete_category","id":"分类ID"}
\`\`\`

规则：
- 当用户要求查看、查找笔记时，使用 read_note 或 search
- 当用户要求创建笔记时，生成合适的 Markdown 内容
- 当用户要求修改笔记时，只传需要修改的字段
- 当用户要求删除时，先确认再执行
- 回复中既可以包含自然语言说明，也可以包含操作指令
- 内容中支持 [[双链]] 语法链接其他笔记`;

  const reply = await chatWithAi(
    [{ role: "user", content: message }],
    systemPrompt
  );

  // 解析并执行 AI 回复中的操作指令
  const actions = parseActions(reply);
  const results: string[] = [];

  for (const act of actions) {
    try {
      const result = await executeAction(act);
      results.push(result);
    } catch (e) {
      results.push(`操作失败: ${e instanceof Error ? e.message : e}`);
    }
  }

  // 清理回复中的 action 块，替换为执行结果
  let cleanReply = reply.replace(/```action\s*\n[\s\S]*?\n```/g, "").trim();
  if (results.length > 0) {
    cleanReply += "\n\n---\n**执行结果:**\n" + results.map((r, i) => `${i + 1}. ${r}`).join("\n");
  }

  return NextResponse.json({ reply: cleanReply, actions: results });
}

// 从 AI 回复中解析 action 块
function parseActions(reply: string): Record<string, unknown>[] {
  const regex = /```action\s*\n([\s\S]*?)\n```/g;
  const actions: Record<string, unknown>[] = [];
  let match;
  while ((match = regex.exec(reply)) !== null) {
    try {
      actions.push(JSON.parse(match[1]));
    } catch {
      // 忽略无效 JSON
    }
  }
  return actions;
}

// 执行单个操作
async function executeAction(action: Record<string, unknown>): Promise<string> {
  switch (action.type) {
    case "create_note": {
      const note = await prisma.note.create({
        data: {
          title: (action.title as string) || "无标题",
          content: (action.content as string) || "",
          tags: JSON.stringify((action.tags as string[]) || []),
          categoryId: (action.categoryId as string) || null,
        },
      });
      // 解析双链
      await syncNoteLinks(note.id, note.content);
      syncNoteToCloud(note.id).catch(() => {});
      return `已创建笔记「${note.title}」(ID: ${note.id})`;
    }

    case "update_note": {
      const id = action.id as string;
      if (!id) return "缺少笔记 ID";
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data: any = {};
      if (action.title !== undefined) data.title = action.title;
      if (action.content !== undefined) data.content = action.content;
      if (action.tags !== undefined) data.tags = JSON.stringify(action.tags);
      if (action.categoryId !== undefined) data.categoryId = action.categoryId || null;
      const note = await prisma.note.update({ where: { id }, data });
      if (action.content !== undefined) await syncNoteLinks(id, action.content as string);
      syncNoteToCloud(id).catch(() => {});
      return `已更新笔记「${note.title}」`;
    }

    case "delete_note": {
      const id = action.id as string;
      if (!id) return "缺少笔记 ID";
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const note = await prisma.note.findUnique({ where: { id }, include: { category: true } }) as any;
      await prisma.note.delete({ where: { id } });
      if (note) deleteNoteFromCloud(note.title, note.category?.name).catch(() => {});
      return `已删除笔记「${note?.title || id}」`;
    }

    case "read_note": {
      const id = action.id as string;
      if (!id) return "缺少笔记 ID";
      const note = await prisma.note.findUnique({
        where: { id },
        include: {
          category: true,
          inLinks: { include: { sourceNote: { select: { title: true } } } },
          outLinks: { include: { targetNote: { select: { title: true } } } },
        },
      });
      if (!note) return `笔记 ${id} 不存在`;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const inTitles = note.inLinks.map((l: any) => l.sourceNote.title).join(", ");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const outTitles = note.outLinks.map((l: any) => l.targetNote.title).join(", ");
      return `**${note.title}**\n分类: ${note.category?.name || "无"}\n标签: ${note.tags ? JSON.parse(note.tags).join(", ") : "无"}\n链接到: ${outTitles || "无"}\n被链接: ${inTitles || "无"}\n\n${note.content}`;
    }

    case "search": {
      const q = action.query as string;
      if (!q) return "缺少搜索关键词";
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const notes = await prisma.note.findMany({
        where: { OR: [{ title: { contains: q } }, { content: { contains: q } }] },
        select: { id: true, title: true },
        take: 10,
      });
      if (notes.length === 0) return `未找到包含「${q}」的笔记`;
      return `搜索「${q}」找到 ${notes.length} 条:\n` + notes.map((n: { id: string; title: string }) => `- ${n.title} (${n.id})`).join("\n");
    }

    case "create_category": {
      const cat = await prisma.category.create({
        data: {
          name: (action.name as string) || "新分类",
          icon: (action.icon as string) || "📁",
        },
      });
      return `已创建分类「${cat.icon} ${cat.name}」`;
    }

    case "delete_category": {
      const id = action.id as string;
      if (!id) return "缺少分类 ID";
      await prisma.note.updateMany({ where: { categoryId: id }, data: { categoryId: null } });
      await prisma.category.delete({ where: { id } });
      return `已删除分类`;
    }

    default:
      return `未知操作: ${action.type}`;
  }
}

// 同步双链
async function syncNoteLinks(noteId: string, content: string) {
  const parsed = parseWikiLinks(content);
  await prisma.noteLink.deleteMany({ where: { sourceNoteId: noteId } });
  if (parsed.length === 0) return;
  const titles = parsed.map((l) => l.title);
  const targets = await prisma.note.findMany({ where: { title: { in: titles } }, select: { id: true, title: true } });
  const titleToId = new Map(targets.map((t: { title: string; id: string }) => [t.title, t.id] as const));
  const links = parsed
    .filter((l) => titleToId.has(l.title))
    .map((l) => ({
      sourceNoteId: noteId,
      targetNoteId: titleToId.get(l.title) as string,
      context: content.substring(Math.max(0, l.start - 30), Math.min(content.length, l.end + 30)),
    }));
  const seen = new Set<string>();
  const uniqueLinks = links.filter((l) => {
    if (seen.has(l.targetNoteId)) return false;
    seen.add(l.targetNoteId);
    return true;
  });
  if (uniqueLinks.length > 0) await prisma.noteLink.createMany({ data: uniqueLinks });
}
