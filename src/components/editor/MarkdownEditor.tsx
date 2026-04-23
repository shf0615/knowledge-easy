"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  onWikiLink?: (title: string) => void;
  noteMap?: Map<string, string>; // title -> id, 用于双链跳转
}

// 工具栏按钮定义
interface ToolbarItem {
  label: string;
  icon: string;
  action: "wrap" | "prefix" | "insert";
  before?: string;
  after?: string;
  prefix?: string;
  insert?: string;
  title: string;
}

const toolbarItems: (ToolbarItem | "divider")[] = [
  { label: "H1", icon: "H1", action: "prefix", prefix: "# ", title: "一级标题" },
  { label: "H2", icon: "H2", action: "prefix", prefix: "## ", title: "二级标题" },
  { label: "H3", icon: "H3", action: "prefix", prefix: "### ", title: "三级标题" },
  "divider",
  { label: "B", icon: "B", action: "wrap", before: "**", after: "**", title: "粗体 (Ctrl+B)" },
  { label: "I", icon: "I", action: "wrap", before: "*", after: "*", title: "斜体 (Ctrl+I)" },
  { label: "S", icon: "S", action: "wrap", before: "~~", after: "~~", title: "删除线" },
  { label: "Code", icon: "`", action: "wrap", before: "`", after: "`", title: "行内代码" },
  "divider",
  { label: "UL", icon: "- ", action: "prefix", prefix: "- ", title: "无序列表" },
  { label: "OL", icon: "1.", action: "prefix", prefix: "1. ", title: "有序列表" },
  { label: "Task", icon: "[]", action: "prefix", prefix: "- [ ] ", title: "任务列表" },
  { label: "Quote", icon: ">", action: "prefix", prefix: "> ", title: "引用" },
  "divider",
  { label: "Code Block", icon: "{ }", action: "insert", insert: "\n```\n代码\n```\n", title: "代码块" },
  { label: "Table", icon: "T", action: "insert", insert: "\n| 列1 | 列2 | 列3 |\n|------|------|------|\n| 内容 | 内容 | 内容 |\n", title: "表格" },
  { label: "Link", icon: "Lk", action: "insert", insert: "[链接文字](https://)", title: "链接" },
  { label: "Image", icon: "Img", action: "insert", insert: "![图片描述](https://)", title: "图片" },
  { label: "HR", icon: "--", action: "insert", insert: "\n---\n", title: "分隔线" },
  "divider",
  { label: "WikiLink", icon: "[[]]", action: "insert", insert: "[[]]", title: "双链笔记" },
];

export default function MarkdownEditor({ value, onChange, onWikiLink, noteMap }: MarkdownEditorProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"edit" | "preview" | "split">("split");
  const [showLinkPopup, setShowLinkPopup] = useState(false);
  const [linkSearch, setLinkSearch] = useState("");
  const [linkResults, setLinkResults] = useState<{ id: string; title: string }[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // 对 textarea 执行格式化操作
  const applyTool = useCallback(
    (tool: ToolbarItem) => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();

      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const selected = value.substring(start, end);
      const before = value.substring(0, start);
      const after = value.substring(end);

      let newVal = value;
      let cursorPos = start;

      if (tool.action === "wrap") {
        const b = tool.before || "";
        const a = tool.after || "";
        if (selected) {
          // 如果已选中文字，检查是否已有该格式（toggle）
          if (selected.startsWith(b) && selected.endsWith(a)) {
            newVal = before + selected.slice(b.length, -a.length) + after;
            cursorPos = start + selected.length - b.length - a.length;
          } else {
            newVal = before + b + selected + a + after;
            cursorPos = start + b.length + selected.length + a.length;
          }
        } else {
          const placeholder = "文本";
          newVal = before + b + placeholder + a + after;
          // 选中占位符
          cursorPos = start + b.length;
          setTimeout(() => {
            ta.setSelectionRange(cursorPos, cursorPos + placeholder.length);
          }, 0);
        }
      } else if (tool.action === "prefix") {
        const prefix = tool.prefix || "";
        // 找到当前行的开头
        const lineStart = before.lastIndexOf("\n") + 1;
        const lineBefore = value.substring(0, lineStart);
        const lineContent = value.substring(lineStart, end);
        const lineAfter = value.substring(end);

        if (selected) {
          // 对选中的每一行添加前缀
          const lines = selected.split("\n");
          const allHavePrefix = lines.every((l) => l.startsWith(prefix));
          const newLines = allHavePrefix
            ? lines.map((l) => l.slice(prefix.length))
            : lines.map((l) => prefix + l);
          newVal = before + newLines.join("\n") + after;
          cursorPos = start + newLines.join("\n").length;
        } else {
          // 检查当前行是否已有该前缀
          if (lineContent.startsWith(prefix)) {
            newVal = lineBefore + lineContent.slice(prefix.length) + lineAfter;
            cursorPos = start - prefix.length;
          } else {
            // 如果当前行已有其他标题前缀，先移除
            const cleaned = lineContent.replace(/^#{1,6}\s+/, "").replace(/^[-*]\s(\[.\]\s)?/, "").replace(/^\d+\.\s/, "").replace(/^>\s/, "");
            newVal = lineBefore + prefix + cleaned + lineAfter;
            cursorPos = lineStart + prefix.length + cleaned.length;
          }
        }
      } else if (tool.action === "insert") {
        const text = tool.insert || "";
        newVal = before + text + after;
        cursorPos = start + text.length;
      }

      onChange(newVal);
      setTimeout(() => {
        ta.focus();
        if (tool.action !== "wrap" || value.substring(start, end)) {
          ta.setSelectionRange(cursorPos, cursorPos);
        }
      }, 0);
    },
    [value, onChange]
  );

  // 键盘快捷键
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      const ctrl = e.ctrlKey || e.metaKey;

      if (ctrl && e.key === "b") {
        e.preventDefault();
        applyTool({ label: "B", icon: "B", action: "wrap", before: "**", after: "**", title: "" });
      } else if (ctrl && e.key === "i") {
        e.preventDefault();
        applyTool({ label: "I", icon: "I", action: "wrap", before: "*", after: "*", title: "" });
      } else if (ctrl && e.key === "k") {
        e.preventDefault();
        applyTool({ label: "Link", icon: "Lk", action: "insert", insert: "[链接文字](https://)", title: "" });
      } else if (ctrl && e.key === "d") {
        e.preventDefault();
        applyTool({ label: "S", icon: "S", action: "wrap", before: "~~", after: "~~", title: "" });
      } else if (e.key === "Tab") {
        e.preventDefault();
        const ta = textareaRef.current;
        if (!ta) return;
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        const newVal = value.substring(0, start) + "  " + value.substring(end);
        onChange(newVal);
        setTimeout(() => ta.setSelectionRange(start + 2, start + 2), 0);
      }
    },
    [applyTool, value, onChange]
  );

  // 检测 [[ 输入触发链接搜索
  const handleInput = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const val = e.target.value;
      onChange(val);

      const pos = e.target.selectionStart;
      const before = val.substring(0, pos);
      const match = before.match(/\[\[([^\]]*?)$/);
      if (match) {
        setLinkSearch(match[1]);
        setShowLinkPopup(true);
      } else {
        setShowLinkPopup(false);
      }
    },
    [onChange]
  );

  // 搜索笔记用于双链
  useEffect(() => {
    if (!showLinkPopup || !linkSearch) {
      setLinkResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      const res = await fetch(`/api/search?q=${encodeURIComponent(linkSearch)}`);
      const data = await res.json();
      setLinkResults(data.slice(0, 5));
    }, 200);
    return () => clearTimeout(timer);
  }, [linkSearch, showLinkPopup]);

  // 插入双链
  const insertLink = (title: string) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const pos = ta.selectionStart;
    const before = value.substring(0, pos);
    const after = value.substring(pos);
    const linkStart = before.lastIndexOf("[[");
    const newVal = before.substring(0, linkStart) + `[[${title}]]` + after;
    onChange(newVal);
    setShowLinkPopup(false);
    onWikiLink?.(title);
  };

  // Markdown -> HTML
  const renderMarkdown = (md: string) => {
    let html = md
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

    // 代码块（先处理，避免内部被其他规则匹配）
    html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) =>
      `<pre class="bg-gray-900 text-green-300 p-3 rounded-lg my-2 overflow-x-auto text-sm"><code>${code.trim()}</code></pre>`
    );

    html = html
      // headers
      .replace(/^#### (.+)$/gm, '<h4 class="text-base font-semibold mt-3 mb-1 text-gray-700">$1</h4>')
      .replace(/^### (.+)$/gm, '<h3 class="text-lg font-semibold mt-4 mb-2 text-gray-800">$1</h3>')
      .replace(/^## (.+)$/gm, '<h2 class="text-xl font-bold mt-4 mb-2 text-gray-800 border-b border-gray-200 pb-1">$1</h2>')
      .replace(/^# (.+)$/gm, '<h1 class="text-2xl font-bold mt-4 mb-2 text-gray-900">$1</h1>')
      // 分隔线
      .replace(/^---$/gm, '<hr class="my-4 border-gray-300">')
      // 任务列表
      .replace(/^- \[x\] (.+)$/gm, '<div class="flex items-center gap-2 ml-4 my-0.5"><input type="checkbox" checked disabled class="accent-blue-600"><span class="line-through text-gray-400">$1</span></div>')
      .replace(/^- \[ \] (.+)$/gm, '<div class="flex items-center gap-2 ml-4 my-0.5"><input type="checkbox" disabled><span>$1</span></div>')
      // 表格
      .replace(/^\|(.+)\|$/gm, (match) => {
        if (match.match(/^\|[\s-:|]+\|$/)) return "<!--table-sep-->";
        const cells = match.split("|").filter(Boolean).map((c) => c.trim());
        return "<tr>" + cells.map((c) => `<td class="border border-gray-200 px-3 py-1.5 text-sm">${c}</td>`).join("") + "</tr>";
      })
      // bold, italic, strikethrough
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.+?)\*/g, "<em>$1</em>")
      .replace(/~~(.+?)~~/g, '<del class="text-gray-400">$1</del>')
      // inline code
      .replace(/`([^`]+)`/g, '<code class="bg-gray-100 text-pink-600 px-1.5 py-0.5 rounded text-sm font-mono">$1</code>')
      // wiki links
      .replace(/\[\[([^\]]+)\]\]/g, (_, title) => {
        const noteId = noteMap?.get(title);
        const href = noteId ? `/note/${noteId}` : "#";
        return `<a href="${href}" class="text-blue-600 bg-blue-50 px-1 rounded underline decoration-dotted cursor-pointer hover:bg-blue-100" data-wiki="${title}">${title}</a>`;
      })
      // links
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" class="text-blue-600 underline" target="_blank" rel="noopener">$1</a>')
      // images
      .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" class="max-w-full rounded-lg my-2">')
      // blockquote
      .replace(/^&gt; (.+)$/gm, '<blockquote class="border-l-4 border-blue-300 bg-blue-50 pl-4 py-1 my-2 text-gray-600 italic">$1</blockquote>')
      // unordered list
      .replace(/^- (.+)$/gm, '<li class="ml-6 list-disc my-0.5">$1</li>')
      // ordered list
      .replace(/^\d+\. (.+)$/gm, '<li class="ml-6 list-decimal my-0.5">$1</li>')
      // paragraphs
      .replace(/\n\n/g, '</p><p class="my-2">')
      .replace(/\n/g, "<br>");

    // 清理表格分隔符，包裹 table 标签
    html = html.replace(/<!--table-sep-->/g, "");
    html = html.replace(/(<tr>[\s\S]*?<\/tr>)/g, (match) => {
      if (match.includes("<table")) return match;
      return `<table class="border-collapse w-full my-3">${match}</table>`;
    });

    return `<div class="leading-relaxed"><p class="my-2">${html}</p></div>`;
  };

  return (
    <div className="flex flex-col h-full border border-gray-200 rounded-lg overflow-hidden bg-white">
      {/* Toolbar */}
      <div className="flex items-center gap-0.5 px-2 py-1.5 border-b border-gray-200 bg-gray-50 flex-wrap">
        {toolbarItems.map((item, i) => {
          if (item === "divider") {
            return <div key={`d-${i}`} className="w-px h-5 bg-gray-300 mx-1" />;
          }
          return (
            <button
              key={item.label}
              onClick={() => applyTool(item)}
              title={item.title}
              className="px-1.5 py-1 text-xs font-mono text-gray-600 hover:bg-gray-200 hover:text-gray-900 rounded transition-colors min-w-[28px] text-center"
            >
              {item.icon}
            </button>
          );
        })}

        <div className="flex-1" />

        {/* 视图切换 */}
        <div className="flex bg-gray-200 rounded p-0.5">
          {(["edit", "split", "preview"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`px-2 py-0.5 text-xs rounded transition-colors ${
                mode === m ? "bg-white text-gray-800 shadow-sm" : "text-gray-500 hover:text-gray-700"
              }`}
            >
              {m === "edit" ? "编辑" : m === "preview" ? "预览" : "分栏"}
            </button>
          ))}
        </div>
      </div>

      {/* Editor area */}
      <div className="flex-1 flex min-h-0 relative">
        {(mode === "edit" || mode === "split") && (
          <div className={`${mode === "split" ? "w-1/2 border-r border-gray-200" : "w-full"} relative`}>
            <textarea
              ref={textareaRef}
              value={value}
              onChange={handleInput}
              onKeyDown={handleKeyDown}
              className="w-full h-full p-4 text-sm font-mono resize-none focus:outline-none bg-white leading-relaxed"
              placeholder={"开始输入 Markdown 内容...\n\n快捷键: Ctrl+B 粗体, Ctrl+I 斜体, Ctrl+K 链接\n输入 [[ 可以链接到其他笔记"}
              spellCheck={false}
            />
            {/* Wiki link popup */}
            {showLinkPopup && linkResults.length > 0 && (
              <div className="absolute bottom-20 left-4 bg-white border border-gray-200 rounded-lg shadow-lg z-10 w-64">
                <div className="p-2 text-xs text-gray-500 border-b">链接笔记</div>
                {linkResults.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => insertLink(r.title)}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-blue-50 text-gray-700"
                  >
                    {r.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {(mode === "preview" || mode === "split") && (
          <div
            className={`${mode === "split" ? "w-1/2" : "w-full"} p-4 overflow-auto`}
            dangerouslySetInnerHTML={{ __html: renderMarkdown(value) }}
            onClick={(e) => {
              // 拦截内部链接，使用客户端导航
              const target = (e.target as HTMLElement).closest("a");
              if (!target) return;
              const href = target.getAttribute("href");
              if (href && href.startsWith("/note/")) {
                e.preventDefault();
                router.push(href);
              }
            }}
          />
        )}
      </div>

      {/* 状态栏 */}
      <div className="flex items-center justify-between px-3 py-1 border-t border-gray-200 bg-gray-50 text-xs text-gray-400">
        <span>Markdown | 支持 [[双链]]</span>
        <span>{value.length} 字符 / {value.split("\n").length} 行</span>
      </div>
    </div>
  );
}
