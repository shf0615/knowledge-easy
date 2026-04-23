import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { incrementalUpload, detectAndDownloadChanges, bidirectionalSync, NoteForSync } from "@/lib/sync";

// 记录上次同步时间（内存中，重启后重置）
let lastSyncTime: Date | null = null;

// POST /api/sync — 增量云同步
export async function POST(req: NextRequest) {
  const body = await req.json();
  const { direction = "both" } = body; // "upload" | "download" | "both"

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

    const results: Record<string, unknown> = {};

    if (direction === "upload") {
      const upload = await incrementalUpload(notesForSync, lastSyncTime || undefined);
      results.upload = upload;
    } else if (direction === "download") {
      const localSummary = notesForSync.map((n) => ({ id: n.id, title: n.title, updatedAt: n.updatedAt }));
      const { notes: downloaded, result } = await detectAndDownloadChanges(localSummary);
      // 写入本地数据库
      for (const d of downloaded) {
        if (d.isNew) {
          await prisma.note.create({ data: { title: d.title, content: d.content } });
        } else if (d.id) {
          await prisma.note.update({ where: { id: d.id }, data: { content: d.content } });
        }
      }
      results.download = result;
    } else {
      // 双向同步
      const { upload, download, downloadedNotes } = await bidirectionalSync(notesForSync, lastSyncTime || undefined);
      // 写入下载的变更
      for (const d of downloadedNotes) {
        if (d.isNew) {
          await prisma.note.create({ data: { title: d.title, content: d.content } });
        } else if (d.id) {
          await prisma.note.update({ where: { id: d.id }, data: { content: d.content } });
        }
      }
      results.upload = upload;
      results.download = download;
    }

    lastSyncTime = new Date();
    results.lastSyncTime = lastSyncTime.toISOString();

    return NextResponse.json({ success: true, results });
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
    configured: !!(process.env.WEBDAV_URL && process.env.WEBDAV_USERNAME && process.env.WEBDAV_PASSWORD),
  });
}
