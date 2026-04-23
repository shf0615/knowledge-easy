// 笔记变更后自动触发 WebDAV 同步
// 策略：直接操作单个文件，不做增量比较，保证可靠性

import { prisma } from "@/lib/db";
import { getWebDAVClient, withSyncLock, safeFileName, toMarkdownFile } from "@/lib/sync";

const REMOTE_ROOT = "/KnowledgeBase";


/** 确保远程目录存在 */
async function ensureRemoteDir(dir: string) {
  const dav = getWebDAVClient();
  if (!dav) return;
  try {
    const exists = await dav.exists(dir);
    if (!exists) await dav.createDirectory(dir, { recursive: true });
  } catch (e) {
    console.warn(`[Sync] 确保远程目录失败: ${dir}`, e);
  }
}

/** 单篇笔记直接上传到 WebDAV（不做时间戳比较） */
export async function syncNoteToCloud(noteId: string) {
  return withSyncLock(async () => {
  try {
    const dav = getWebDAVClient();
    if (!dav) return;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const note = await prisma.note.findUnique({ where: { id: noteId }, include: { category: true } }) as any;
    if (!note) return;

    const dir = note.category?.name ? `${REMOTE_ROOT}/${note.category.name}` : REMOTE_ROOT;
    const filePath = `${dir}/${safeFileName(note.title)}.md`;

    await ensureRemoteDir(REMOTE_ROOT);
    await ensureRemoteDir(dir);

    const fileContent = toMarkdownFile({
      id: note.id,
      title: note.title,
      content: note.content,
      updatedAt: new Date(note.updatedAt),
    });

    await dav.putFileContents(filePath, fileContent, { overwrite: true });
    console.log(`[Sync] 已上传: ${note.title}`);
  } catch (e) {
    console.error(`[Sync] 上传失败:`, e);
  }
  });
}

/** 删除云端对应的笔记文件 */
export async function deleteNoteFromCloud(noteTitle: string, categoryName?: string) {
  return withSyncLock(async () => {
  try {
    const dav = getWebDAVClient();
    if (!dav) return;

    const dir = categoryName ? `${REMOTE_ROOT}/${categoryName}` : REMOTE_ROOT;
    const filePath = `${dir}/${safeFileName(noteTitle)}.md`;

    const exists = await dav.exists(filePath);
    if (exists) {
      await dav.deleteFile(filePath);
      console.log(`[Sync] 已删除云端: ${noteTitle}`);
    }
  } catch (e) {
    console.error(`[Sync] 删除云端文件失败:`, e);
  }
  });
}

/** 笔记改名时：删除旧文件，上传新文件 */
export async function renameNoteOnCloud(noteId: string, oldTitle: string, oldCategoryName?: string) {
  return withSyncLock(async () => {
  try {
    // 直接操作，不嵌套锁（内部不再调用带锁的函数）
    const dav = getWebDAVClient();
    if (!dav) return;

    // 删除旧文件
    const oldDir = oldCategoryName ? `${REMOTE_ROOT}/${oldCategoryName}` : REMOTE_ROOT;
    const oldPath = `${oldDir}/${safeFileName(oldTitle)}.md`;
    try {
      const exists = await dav.exists(oldPath);
      if (exists) await dav.deleteFile(oldPath);
    } catch (e) { console.warn(`[Sync] 删除旧文件失败: ${oldPath}`, e); }

    // 上传新文件
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const note = await prisma.note.findUnique({ where: { id: noteId }, include: { category: true } }) as any;
    if (!note) return;
    const dir = note.category?.name ? `${REMOTE_ROOT}/${note.category.name}` : REMOTE_ROOT;
    await ensureRemoteDir(REMOTE_ROOT);
    await ensureRemoteDir(dir);
    await dav.putFileContents(`${dir}/${safeFileName(note.title)}.md`, toMarkdownFile({
      id: note.id, title: note.title, content: note.content, updatedAt: new Date(note.updatedAt),
    }), { overwrite: true });
    console.log(`[Sync] 重命名同步: ${oldTitle} → ${note.title}`);
  } catch (e) {
    console.error(`[Sync] 重命名同步失败:`, e);
  }
  });
}

/** 分类重命名：移动该分类下的所有文件到新目录 */
export async function renameCategoryOnCloud(oldName: string, newName: string) {
  return withSyncLock(async () => {
  try {
    const dav = getWebDAVClient();
    if (!dav) return;

    const oldDir = `${REMOTE_ROOT}/${oldName}`;
    const newDir = `${REMOTE_ROOT}/${newName}`;

    const exists = await dav.exists(oldDir);
    if (exists) {
      await ensureRemoteDir(newDir);
      const items = await dav.getDirectoryContents(oldDir);
      const entries = Array.isArray(items) ? items : [];
      for (const item of entries) {
        const f = item as { type: string; filename: string; basename: string };
        if (f.type === "file") {
          const content = await dav.getFileContents(f.filename, { format: "text" });
          await dav.putFileContents(`${newDir}/${f.basename}`, content, { overwrite: true });
          await dav.deleteFile(f.filename);
        }
      }
      try { await dav.deleteFile(oldDir); } catch (e) { console.warn(`[Sync] 删除旧目录失败: ${oldDir}`, e); }
      console.log(`[Sync] 分类重命名: ${oldName} → ${newName}`);
    }
  } catch (e) {
    console.error(`[Sync] 分类重命名同步失败:`, e);
  }
  });
}

/** 删除云端分类目录 */
export async function deleteCategoryFromCloud(categoryName: string) {
  return withSyncLock(async () => {
  try {
    const dav = getWebDAVClient();
    if (!dav) return;

    const dir = `${REMOTE_ROOT}/${categoryName}`;
    const exists = await dav.exists(dir);
    if (exists) {
      // 先移动文件到根目录，再删除目录
      const items = await dav.getDirectoryContents(dir);
      const entries = Array.isArray(items) ? items : [];
      for (const item of entries) {
        const f = item as { type: string; filename: string; basename: string };
        if (f.type === "file") {
          const content = await dav.getFileContents(f.filename, { format: "text" });
          // 目标路径重名时加后缀
          let targetPath = `${REMOTE_ROOT}/${f.basename}`;
          if (await dav.exists(targetPath)) {
            const name = f.basename.replace(/\.md$/, "");
            targetPath = `${REMOTE_ROOT}/${name}_1.md`;
          }
          await dav.putFileContents(targetPath, content, { overwrite: true });
          await dav.deleteFile(f.filename);
        }
      }
      try { await dav.deleteFile(dir); } catch (e) { console.warn(`[Sync] 删除目录失败: ${dir}`, e); }
      console.log(`[Sync] 已删除云端分类目录: ${categoryName}`);
    }
  } catch (e) {
    console.error(`[Sync] 删除云端分类失败:`, e);
  }
  });
}
