// 笔记变更后自动触发 WebDAV 同步的工具函数

import { prisma } from "@/lib/db";
import { incrementalUpload, detectAndDownloadChanges, getWebDAVClient, NoteForSync } from "@/lib/sync";

/** 单篇笔记上传到 WebDAV */
export async function syncNoteToCloud(noteId: string) {
  try {
    if (!getWebDAVClient()) return; // 未配置则跳过
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const note = await prisma.note.findUnique({ where: { id: noteId }, include: { category: true } }) as any;
    if (!note) return;
    const noteForSync: NoteForSync = {
      id: note.id,
      title: note.title,
      content: note.content,
      updatedAt: new Date(note.updatedAt),
      categoryPath: note.category?.name,
    };
    await incrementalUpload([noteForSync]);
  } catch (e) {
    console.error("[Sync] 上传失败:", e);
  }
}

/** 删除云端对应的笔记文件 */
export async function deleteNoteFromCloud(noteTitle: string, categoryName?: string) {
  try {
    const dav = getWebDAVClient();
    if (!dav) return;
    const dir = categoryName ? `/KnowledgeBase/${categoryName}` : "/KnowledgeBase";
    const filePath = `${dir}/${noteTitle}.md`;
    const exists = await dav.exists(filePath);
    if (exists) {
      await dav.deleteFile(filePath);
    }
  } catch (e) {
    console.error("[Sync] 删除云端文件失败:", e);
  }
}

/** 从云端拉取变更并写入本地 */
export async function pullChangesFromCloud() {
  try {
    if (!getWebDAVClient()) return { downloaded: 0 };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const allNotes = await prisma.note.findMany({ select: { id: true, title: true, updatedAt: true } }) as any[];
    const localSummary = allNotes.map((n: { id: string; title: string; updatedAt: Date }) => ({
      id: n.id,
      title: n.title,
      updatedAt: new Date(n.updatedAt),
    }));
    const { notes: downloaded, result } = await detectAndDownloadChanges(localSummary);
    for (const d of downloaded) {
      if (d.isNew) {
        await prisma.note.create({ data: { title: d.title, content: d.content } });
      } else if (d.id) {
        await prisma.note.update({ where: { id: d.id }, data: { content: d.content } });
      }
    }
    return result;
  } catch (e) {
    console.error("[Sync] 拉取变更失败:", e);
    return { downloaded: 0 };
  }
}
