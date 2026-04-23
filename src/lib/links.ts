// 双链解析工具：解析 [[笔记标题]] 语法

export interface ParsedLink {
  title: string;
  start: number;
  end: number;
}

/** 从 Markdown 内容中提取所有 [[...]] 链接 */
export function parseWikiLinks(content: string): ParsedLink[] {
  const regex = /\[\[([^\]]+)\]\]/g;
  const links: ParsedLink[] = [];
  let match;
  while ((match = regex.exec(content)) !== null) {
    links.push({
      title: match[1],
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return links;
}

/** 将 [[笔记标题]] 转换为可点击的 HTML 链接 */
export function renderWikiLinks(
  content: string,
  noteMap: Map<string, string> // title -> id
): string {
  return content.replace(/\[\[([^\]]+)\]\]/g, (_, title) => {
    const id = noteMap.get(title);
    if (id) {
      return `[${title}](/note/${id})`;
    }
    return `[[${title}]]`;
  });
}
