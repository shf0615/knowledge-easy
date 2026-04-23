// WebDAV 增量云同步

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

// ========== 工具函数 ==========

/** 为 Markdown 文件添加 frontmatter (保存 id 和 updatedAt 用于同步) */
function toMarkdownFile(note: NoteForSync): string {
  return `---\nid: ${note.id}\ntitle: ${note.title}\nupdatedAt: ${note.updatedAt.toISOString()}\n---\n\n${note.content}`;
}

/** 从 Markdown 文件解析 frontmatter */
function parseFrontmatter(raw: string): { id?: string; title?: string; updatedAt?: string; content: string } {
  const match = raw.match(/^---\n([\s\S]*?)\n---\n\n?([\s\S]*)$/);
  if (!match) return { content: raw };
  const meta: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const idx = line.indexOf(": ");
    if (idx > 0) meta[line.substring(0, idx).trim()] = line.substring(idx + 2).trim();
  }
  return { id: meta.id, title: meta.title, updatedAt: meta.updatedAt, content: match[2] };
}

/** 获取远程文件列表及其修改时间 */
async function getRemoteFiles(dav: WebDAVClient, dirPath: string = REMOTE_ROOT): Promise<Map<string, { path: string; lastmod: Date; basename: string }>> {
  const files = new Map<string, { path: string; lastmod: Date; basename: string }>();

  async function scan(dir: string) {
    try {
      const items = await dav.getDirectoryContents(dir) as FileStat[];
      for (const item of items) {
        if (item.type === "directory") {
          await scan(item.filename);
        } else if (item.basename.endsWith(".md")) {
          files.set(item.filename, {
            path: item.filename,
            lastmod: new Date(item.lastmod),
            basename: item.basename,
          });
        }
      }
    } catch {
      // 目录不存在等
    }
  }

  await scan(dirPath);
  return files;
}

/** 确保远程目录存在 */
async function ensureDir(dav: WebDAVClient, dir: string) {
  try {
    const exists = await dav.exists(dir);
    if (!exists) await dav.createDirectory(dir, { recursive: true });
  } catch {
    // ignore
  }
}

// ========== 增量上传：只上传本地有变更的 ==========

export async function incrementalUpload(
  notes: NoteForSync[],
  lastSyncTime?: Date
): Promise<SyncResult> {
  const dav = getWebDAVClient();
  if (!dav) throw new Error("WebDAV 未配置");

  const result: SyncResult = { uploaded: 0, downloaded: 0, skipped: 0, deleted: 0, errors: [], details: [] };
  await ensureDir(dav, REMOTE_ROOT);

  // 获取远程文件列表
  const remoteFiles = await getRemoteFiles(dav);

  for (const note of notes) {
    try {
      const dir = note.categoryPath ? `${REMOTE_ROOT}/${note.categoryPath}` : REMOTE_ROOT;
      const filePath = `${dir}/${note.title}.md`;
      const remote = remoteFiles.get(filePath);

      // 如果有 lastSyncTime，只上传在此之后更新的笔记
      if (lastSyncTime && note.updatedAt <= lastSyncTime && remote) {
        result.skipped++;
        continue;
      }

      // 如果远程文件存在，比较时间戳决定是否需要上传
      if (remote) {
        // 读取远程文件中的 updatedAt
        const rawContent = await dav.getFileContents(filePath, { format: "text" }) as string;
        const parsed = parseFrontmatter(rawContent);
        if (parsed.updatedAt) {
          const remoteUpdatedAt = new Date(parsed.updatedAt);
          if (note.updatedAt <= remoteUpdatedAt) {
            result.skipped++;
            continue;
          }
        }
      }

      await ensureDir(dav, dir);
      await dav.putFileContents(filePath, toMarkdownFile(note), { overwrite: true });
      result.uploaded++;
      result.details.push(`上传: ${note.title}`);
    } catch (e) {
      result.errors.push(`上传失败: ${note.title} - ${e}`);
    }
  }

  return result;
}

// ========== 检测云端变更并下载 ==========

export async function detectAndDownloadChanges(
  localNotes: { id: string; title: string; updatedAt: Date }[]
): Promise<{ notes: { id?: string; title: string; content: string; isNew: boolean }[]; result: SyncResult }> {
  const dav = getWebDAVClient();
  if (!dav) throw new Error("WebDAV 未配置");

  const result: SyncResult = { uploaded: 0, downloaded: 0, skipped: 0, deleted: 0, errors: [], details: [] };
  const changedNotes: { id?: string; title: string; content: string; isNew: boolean }[] = [];

  const remoteFiles = await getRemoteFiles(dav);
  // 本地笔记 title->info 映射
  const localByTitle = new Map(localNotes.map((n) => [n.title, n]));
  // 本地笔记 id->info 映射
  const localById = new Map(localNotes.map((n) => [n.id, n]));

  for (const [filePath, remoteMeta] of remoteFiles) {
    try {
      const rawContent = await dav.getFileContents(filePath, { format: "text" }) as string;
      const parsed = parseFrontmatter(rawContent);
      const title = parsed.title || remoteMeta.basename.replace(/\.md$/, "");

      // 先用 id 匹配，再用 title 匹配
      const localNote = (parsed.id && localById.get(parsed.id)) || localByTitle.get(title);

      if (!localNote) {
        // 云端新文件，本地不存在 → 下载
        changedNotes.push({ title, content: parsed.content, isNew: true });
        result.downloaded++;
        result.details.push(`新下载: ${title}`);
      } else {
        // 比较时间：云端更新时间 > 本地 → 下载
        const remoteTime = parsed.updatedAt ? new Date(parsed.updatedAt) : remoteMeta.lastmod;
        if (remoteTime > localNote.updatedAt) {
          changedNotes.push({ id: localNote.id, title, content: parsed.content, isNew: false });
          result.downloaded++;
          result.details.push(`更新下载: ${title}`);
        } else {
          result.skipped++;
        }
      }
    } catch (e) {
      result.errors.push(`下载检查失败: ${filePath} - ${e}`);
    }
  }

  return { notes: changedNotes, result };
}

// ========== 双向增量同步 ==========

export async function bidirectionalSync(
  localNotes: NoteForSync[],
  lastSyncTime?: Date
): Promise<{ upload: SyncResult; download: SyncResult; downloadedNotes: { id?: string; title: string; content: string; isNew: boolean }[] }> {
  // 1. 上传本地变更
  const upload = await incrementalUpload(localNotes, lastSyncTime);

  // 2. 检测并下载云端变更
  const localSummary = localNotes.map((n) => ({ id: n.id, title: n.title, updatedAt: n.updatedAt }));
  const { notes: downloadedNotes, result: download } = await detectAndDownloadChanges(localSummary);

  return { upload, download, downloadedNotes };
}
