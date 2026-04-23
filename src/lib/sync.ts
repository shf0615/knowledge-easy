// WebDAV 增量云同步
//
// 同步策略：
// 1. 上传：本地 updatedAt > 云端 updatedAt → 上传覆盖
// 2. 下载：云端 updatedAt > 本地 updatedAt → 下载覆盖
// 3. 云端删除同步：云端没有但本地有且 lastSyncTime 之后未修改 → 标记为云端已删
// 4. 笔记改分类：检测路径变化，删旧路径写新路径
// 5. 冲突：两端都改了 → 保留较新的，记录冲突信息

import { createClient, WebDAVClient, FileStat } from "webdav";

let client: WebDAVClient | null = null;

export function getWebDAVClient(): WebDAVClient | null {
  if (client) return client;
  const url = process.env.WEBDAV_URL || "https://dav.jianguoyun.com/dav/";
  const username = process.env.WEBDAV_USERNAME || "304920508@qq.com";
  const password = process.env.WEBDAV_PASSWORD || "abm3c4m4w97k2vqr";
  client = createClient(url, { username, password });
  return client;
}

export interface SyncResult {
  uploaded: number;
  downloaded: number;
  skipped: number;
  deleted: number;
  conflicts: number;
  errors: string[];
  details: string[];
}

export interface NoteForSync {
  id: string;
  title: string;
  content: string;
  updatedAt: Date;
  categoryPath?: string;
}

const REMOTE_ROOT = "/KnowledgeBase";

function emptySyncResult(): SyncResult {
  return { uploaded: 0, downloaded: 0, skipped: 0, deleted: 0, conflicts: 0, errors: [], details: [] };
}

// ========== 工具函数 ==========

export function toMarkdownFile(note: { id: string; title: string; content: string; updatedAt: Date }): string {
  return `---\nid: ${note.id}\ntitle: ${note.title}\nupdatedAt: ${note.updatedAt.toISOString()}\n---\n\n${note.content}`;
}

export function parseFrontmatter(raw: string): { id?: string; title?: string; updatedAt?: string; content: string } {
  const match = raw.match(/^---\n([\s\S]*?)\n---\n\n?([\s\S]*)$/);
  if (!match) return { content: raw };
  const meta: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const idx = line.indexOf(": ");
    if (idx > 0) meta[line.substring(0, idx).trim()] = line.substring(idx + 2).trim();
  }
  return { id: meta.id, title: meta.title, updatedAt: meta.updatedAt, content: match[2] };
}

interface RemoteFileInfo {
  path: string;
  lastmod: Date;
  basename: string;
  dir: string; // 所在目录相对于 REMOTE_ROOT 的路径
}

async function getRemoteFiles(dav: WebDAVClient): Promise<Map<string, RemoteFileInfo>> {
  const files = new Map<string, RemoteFileInfo>();

  async function scan(dir: string) {
    try {
      const items = await dav.getDirectoryContents(dir) as FileStat[];
      for (const item of items) {
        if (item.type === "directory") {
          await scan(item.filename);
        } else if (item.basename.endsWith(".md")) {
          const relDir = dir === REMOTE_ROOT ? "" : dir.replace(REMOTE_ROOT + "/", "");
          files.set(item.filename, {
            path: item.filename,
            lastmod: new Date(item.lastmod),
            basename: item.basename,
            dir: relDir,
          });
        }
      }
    } catch {
      // 目录不存在
    }
  }

  await scan(REMOTE_ROOT);
  return files;
}

async function ensureDir(dav: WebDAVClient, dir: string) {
  try {
    const exists = await dav.exists(dir);
    if (!exists) await dav.createDirectory(dir, { recursive: true });
  } catch { /* ignore */ }
}

// ========== 完整双向同步 ==========

export async function fullSync(
  localNotes: NoteForSync[],
  lastSyncTime?: Date
): Promise<{
  result: SyncResult;
  downloadedNotes: { id?: string; title: string; content: string; isNew: boolean }[];
  deletedLocalIds: string[];
}> {
  const dav = getWebDAVClient();
  if (!dav) throw new Error("WebDAV 未配置");

  const result = emptySyncResult();
  const downloadedNotes: { id?: string; title: string; content: string; isNew: boolean }[] = [];
  const deletedLocalIds: string[] = [];

  await ensureDir(dav, REMOTE_ROOT);

  // 获取云端所有文件
  const remoteFiles = await getRemoteFiles(dav);

  // 构建本地映射
  const localById = new Map(localNotes.map((n) => [n.id, n]));
  const localByTitle = new Map(localNotes.map((n) => [n.title, n]));

  // 记录云端已匹配的本地笔记 ID，用于后续检测云端删除
  const matchedLocalIds = new Set<string>();
  // 记录云端已处理的路径，用于后续清理
  const processedRemotePaths = new Set<string>();

  // ---- 阶段 1：遍历云端文件，决定下载或跳过 ----
  for (const [filePath, remoteMeta] of remoteFiles) {
    processedRemotePaths.add(filePath);

    try {
      const rawContent = await dav.getFileContents(filePath, { format: "text" }) as string;
      const parsed = parseFrontmatter(rawContent);
      const title = parsed.title || remoteMeta.basename.replace(/\.md$/, "");
      const remoteTime = parsed.updatedAt ? new Date(parsed.updatedAt) : remoteMeta.lastmod;

      // 匹配本地笔记
      const localNote = (parsed.id && localById.get(parsed.id)) || localByTitle.get(title);

      if (!localNote) {
        // 云端有，本地没有 → 新文件，下载
        downloadedNotes.push({ title, content: parsed.content, isNew: true });
        result.downloaded++;
        result.details.push(`新下载: ${title}`);
      } else {
        matchedLocalIds.add(localNote.id);

        if (remoteTime > localNote.updatedAt) {
          // 云端更新 → 下载
          downloadedNotes.push({ id: localNote.id, title, content: parsed.content, isNew: false });
          result.downloaded++;
          result.details.push(`云端更新下载: ${title}`);
        } else if (localNote.updatedAt > remoteTime) {
          // 本地更新 → 上传
          const dir = localNote.categoryPath ? `${REMOTE_ROOT}/${localNote.categoryPath}` : REMOTE_ROOT;
          const newFilePath = `${dir}/${localNote.title}.md`;

          // 如果路径变了（改名或换分类），先删旧文件
          if (newFilePath !== filePath) {
            try { await dav.deleteFile(filePath); } catch { /* ignore */ }
            result.details.push(`路径变更: ${filePath} → ${newFilePath}`);
          }

          await ensureDir(dav, dir);
          await dav.putFileContents(newFilePath, toMarkdownFile({
            id: localNote.id,
            title: localNote.title,
            content: localNote.content,
            updatedAt: localNote.updatedAt,
          }), { overwrite: true });
          result.uploaded++;
          result.details.push(`本地更新上传: ${localNote.title}`);
        } else {
          // 时间相同 → 跳过
          result.skipped++;
        }
      }
    } catch (e) {
      result.errors.push(`处理云端文件失败: ${filePath} - ${e}`);
    }
  }

  // ---- 阶段 2：遍历本地笔记，上传云端没有的 ----
  for (const note of localNotes) {
    if (matchedLocalIds.has(note.id)) continue; // 已在阶段 1 处理过

    const dir = note.categoryPath ? `${REMOTE_ROOT}/${note.categoryPath}` : REMOTE_ROOT;
    const filePath = `${dir}/${note.title}.md`;

    if (processedRemotePaths.has(filePath)) continue; // 路径已处理

    // 本地有，云端没有
    if (lastSyncTime && note.updatedAt < lastSyncTime) {
      // 上次同步前就存在，但云端没了 → 云端被删除，本地也应删除
      deletedLocalIds.push(note.id);
      result.deleted++;
      result.details.push(`云端已删，同步删除本地: ${note.title}`);
    } else {
      // 新创建的或同步后修改的 → 上传
      try {
        await ensureDir(dav, dir);
        await dav.putFileContents(filePath, toMarkdownFile({
          id: note.id,
          title: note.title,
          content: note.content,
          updatedAt: note.updatedAt,
        }), { overwrite: true });
        result.uploaded++;
        result.details.push(`新上传: ${note.title}`);
      } catch (e) {
        result.errors.push(`上传失败: ${note.title} - ${e}`);
      }
    }
  }

  return { result, downloadedNotes, deletedLocalIds };
}
