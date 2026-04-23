import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { fullSync, NoteForSync } from "@/lib/sync";

// 记录上次同步时间（内存中，重启后重置）
let lastSyncTime: Date | null = null;

// POST /api/sync — 双向增量同步
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  // direction 参数保留兼容，但统一走 fullSync
  const _direction = body.direction || "both";

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const allNotes = await prisma.note.findMany({ include: { category: true } });
    const notesForSync: NoteForSync[] = allNotes.map((n: any) => ({
      id: n.id,
      title: n.title,
      content: n.content,
      updatedAt: new Date(n.updatedAt),
      categoryPath: n.category?.name,
    }));

    const { result, downloadedNotes, deletedLocalIds } = await fullSync(
      notesForSync,
      lastSyncTime || undefined
    );

    // 写入下载的变更
    for (const d of downloadedNotes) {
      if (d.isNew) {
        await prisma.note.create({ data: { title: d.title, content: d.content } });
      } else if (d.id) {
        await prisma.note.update({ where: { id: d.id }, data: { content: d.content } });
      }
    }

    // 删除本地被云端删除的笔记
    for (const id of deletedLocalIds) {
      await prisma.noteLink.deleteMany({ where: { OR: [{ sourceNoteId: id }, { targetNoteId: id }] } });
      await prisma.note.delete({ where: { id } }).catch(() => {});
    }

    lastSyncTime = new Date();

    return NextResponse.json({
      success: true,
      results: {
        ...result,
        lastSyncTime: lastSyncTime.toISOString(),
      },
    });
  } catch (e) {
    return NextResponse.json(
      { error: `同步失败: ${e instanceof Error ? e.message : e}` },
      { status: 500 }
    );
  }
}

// GET /api/sync — 获取同步状态
export async function GET() {
  return NextResponse.json({
    lastSyncTime: lastSyncTime?.toISOString() || null,
    configured: true,
  });
}
