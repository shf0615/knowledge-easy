import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { parseWikiLinks } from "@/lib/links";
import { syncNoteToCloud, deleteNoteFromCloud, renameNoteOnCloud } from "@/lib/sync-trigger";

// GET /api/notes/[id]
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const note = await prisma.note.findUnique({
    where: { id },
    include: {
      category: true,
      outLinks: { include: { targetNote: { select: { id: true, title: true } } } },
      inLinks: { include: { sourceNote: { select: { id: true, title: true } } } },
    },
  });
  if (!note) return NextResponse.json({ error: "未找到" }, { status: 404 });
  return NextResponse.json({ ...note, tags: note.tags ? JSON.parse(note.tags) : [] });
}

// PUT /api/notes/[id]
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json();

  // 先获取旧数据（用于检测标题变更）
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oldNote = await prisma.note.findUnique({ where: { id }, include: { category: true } }) as any;

  const data: Record<string, unknown> = {};
  if (body.title !== undefined) data.title = body.title;
  if (body.content !== undefined) data.content = body.content;
  if (body.tags !== undefined) data.tags = JSON.stringify(body.tags);
  if (body.categoryId !== undefined) data.categoryId = body.categoryId || null;

  const note = await prisma.note.update({ where: { id }, data });

  // 同步双链
  if (body.content !== undefined) {
    await syncNoteLinks(id, body.content);
  }

  // 同步到云端：如果标题改了，先删旧文件再上传新的
  if (oldNote && body.title !== undefined && body.title !== oldNote.title) {
    renameNoteOnCloud(id, oldNote.title, oldNote.category?.name).catch(() => {});
  } else {
    syncNoteToCloud(id).catch(() => {});
  }

  return NextResponse.json({ ...note, tags: note.tags ? JSON.parse(note.tags) : [] });
}

// DELETE /api/notes/[id]
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  // 先获取笔记信息用于云端删除
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const note = await prisma.note.findUnique({ where: { id }, include: { category: true } }) as any;
  await prisma.note.delete({ where: { id } });

  // 删除云端文件
  if (note) {
    deleteNoteFromCloud(note.title, note.category?.name).catch(() => {});
  }

  return NextResponse.json({ success: true });
}

async function syncNoteLinks(noteId: string, content: string) {
  const parsed = parseWikiLinks(content);
  await prisma.noteLink.deleteMany({ where: { sourceNoteId: noteId } });
  if (parsed.length === 0) return;

  const titles = parsed.map((l) => l.title);
  const targets = await prisma.note.findMany({
    where: { title: { in: titles } },
    select: { id: true, title: true },
  });
  const titleToId = new Map(targets.map((t: { title: string; id: string }) => [t.title, t.id] as const));

  const links = parsed
    .filter((l) => titleToId.has(l.title))
    .map((l) => ({
      sourceNoteId: noteId,
      targetNoteId: titleToId.get(l.title)!,
      context: content.substring(Math.max(0, l.start - 30), Math.min(content.length, l.end + 30)),
    }));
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
