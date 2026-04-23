import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { parseWikiLinks } from "@/lib/links";
import { syncNoteToCloud } from "@/lib/sync-trigger";

// GET /api/notes — 列表 + 搜索
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") || "";
  const categoryId = searchParams.get("categoryId");
  const tag = searchParams.get("tag");

  const where: Record<string, unknown> = {};
  if (q) {
    where.OR = [
      { title: { contains: q } },
      { content: { contains: q } },
    ];
  }
  if (categoryId) where.categoryId = categoryId;
  if (tag) where.tags = { contains: tag };

  const notes = await prisma.note.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    include: { category: true },
  });

  return NextResponse.json(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    notes.map((n: any) => ({ ...n, tags: n.tags ? JSON.parse(n.tags) : [] }))
  );
}

// POST /api/notes — 创建笔记
export async function POST(req: NextRequest) {
  const body = await req.json();
  const { title, content = "", tags = [], categoryId } = body;

  if (!title) {
    return NextResponse.json({ error: "标题不能为空" }, { status: 400 });
  }

  const note = await prisma.note.create({
    data: {
      title,
      content,
      tags: JSON.stringify(tags),
      categoryId: categoryId || null,
    },
  });

  // 自动解析双链
  await syncNoteLinks(note.id, content);

  // 同步到云端（异步，不阻塞响应）
  syncNoteToCloud(note.id).catch(() => {});

  return NextResponse.json({ ...note, tags }, { status: 201 });
}

// 同步笔记中的 [[]] 双链到 NoteLink 表
async function syncNoteLinks(noteId: string, content: string) {
  const parsed = parseWikiLinks(content);
  if (parsed.length === 0) return;

  // 查找所有被引用的笔记
  const titles = parsed.map((l) => l.title);
  const targets = await prisma.note.findMany({
    where: { title: { in: titles } },
    select: { id: true, title: true },
  });

  const titleToId = new Map(targets.map((t: { title: string; id: string }) => [t.title, t.id] as const));

  // 删除旧链接并创建新链接
  await prisma.noteLink.deleteMany({ where: { sourceNoteId: noteId } });

  const links = parsed
    .filter((l) => titleToId.has(l.title))
    .map((l) => ({
      sourceNoteId: noteId,
      targetNoteId: titleToId.get(l.title)!,
      context: content.substring(
        Math.max(0, l.start - 30),
        Math.min(content.length, l.end + 30)
      ),
    }));

  // 按 targetNoteId 去重
  const seen = new Set<string>();
  const uniqueLinks = links.filter((l) => {
    if (seen.has(l.targetNoteId)) return false;
    seen.add(l.targetNoteId);
    return true;
  });

  if (uniqueLinks.length > 0) {
    await prisma.noteLink.createMany({ data: uniqueLinks });
  }
}
