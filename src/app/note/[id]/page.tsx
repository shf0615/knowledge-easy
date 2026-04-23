"use client";

import { useEffect, useState, useCallback, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import MarkdownEditor from "@/components/editor/MarkdownEditor";
import BackLinks from "@/components/note/BackLinks";
import AiPanel from "@/components/ai/AiPanel";

interface NoteDetail {
  id: string;
  title: string;
  content: string;
  tags: string[];
  categoryId: string | null;
  category: { id: string; name: string } | null;
  outLinks: { id: string; targetNote: { id: string; title: string } }[];
  inLinks: { id: string; sourceNote: { id: string; title: string }; context: string }[];
}

interface Category {
  id: string;
  name: string;
  children?: Category[];
}

export default function NoteEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [note, setNote] = useState<NoteDetail | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [saving, setSaving] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [noteMap, setNoteMap] = useState<Map<string, string>>(new Map());

  const fetchNote = useCallback(async () => {
    const res = await fetch(`/api/notes/${id}`);
    if (!res.ok) { router.push("/"); return; }
    const data = await res.json();
    setNote(data);
    setTitle(data.title);
    setContent(data.content);
    setTags(data.tags || []);
    setCategoryId(data.categoryId);
  }, [id, router]);

  useEffect(() => {
    fetchNote();
    fetch("/api/categories").then((r) => r.json()).then(flattenCategories);
    // 获取所有笔记的 title->id 映射，用于双链跳转
    fetch("/api/notes").then((r) => r.json()).then((notes: { id: string; title: string }[]) => {
      setNoteMap(new Map(notes.map((n) => [n.title, n.id])));
    });
  }, [fetchNote]);

  const flattenCategories = (tree: Category[], result: Category[] = []) => {
    for (const c of tree) {
      result.push(c);
      if (c.children) flattenCategories(c.children, result);
    }
    setCategories(result);
  };

  // Auto-save with debounce
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(async () => {
      setSaving(true);
      await fetch(`/api/notes/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, content, tags, categoryId }),
      });
      setSaving(false);
    }, 1000);
    return () => clearTimeout(timer);
  }, [title, content, tags, categoryId, id, note]);

  const addTag = () => {
    const t = tagInput.trim();
    if (t && !tags.includes(t)) {
      setTags([...tags, t]);
    }
    setTagInput("");
  };

  if (!note) {
    return (
      <div className="h-full flex items-center justify-center text-gray-400">
        加载中...
      </div>
    );
  }

  return (
    <div className="h-full flex">
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <div className="h-14 border-b border-gray-200 bg-white flex items-center px-4 gap-3 shrink-0">
          <button
            onClick={() => router.push("/")}
            className="text-gray-400 hover:text-gray-600 text-sm"
          >
            &lt; 返回
          </button>
          <div className="flex-1" />
          <span className="text-xs text-gray-400">
            {saving ? "保存中..." : "已自动保存"}
          </span>
          <select
            value={categoryId || ""}
            onChange={(e) => setCategoryId(e.target.value || null)}
            className="text-sm border border-gray-300 rounded px-2 py-1"
          >
            <option value="">无分类</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>

        {/* Title */}
        <div className="px-6 pt-4">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full text-2xl font-bold text-gray-800 focus:outline-none bg-transparent"
            placeholder="笔记标题"
          />
          {/* Tags */}
          <div className="flex items-center gap-1 mt-2 flex-wrap">
            {tags.map((tag) => (
              <span
                key={tag}
                className="text-xs px-2 py-0.5 bg-blue-50 text-blue-600 rounded cursor-pointer hover:bg-red-50 hover:text-red-600"
                onClick={() => setTags(tags.filter((t) => t !== tag))}
              >
                {tag} x
              </span>
            ))}
            <input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addTag()}
              onBlur={addTag}
              placeholder="+ 标签"
              className="text-xs px-2 py-0.5 w-20 focus:outline-none focus:w-32 transition-all bg-transparent"
            />
          </div>
        </div>

        {/* Editor */}
        <div className="flex-1 min-h-0 px-2 py-2">
          <MarkdownEditor value={content} onChange={setContent} noteMap={noteMap} />
        </div>

        {/* Back links */}
        <div className="px-6 pb-4">
          <BackLinks inLinks={note.inLinks} />
          {note.outLinks.length > 0 && (
            <div className="mt-3">
              <span className="text-xs text-gray-500">
                链接到:{" "}
                {note.outLinks.map((l, i) => (
                  <span key={l.id}>
                    {i > 0 && ", "}
                    <Link href={`/note/${l.targetNote.id}`} className="text-blue-600 hover:underline">
                      {l.targetNote.title}
                    </Link>
                  </span>
                ))}
              </span>
            </div>
          )}
        </div>
      </div>

      <AiPanel noteId={id} onDataChange={fetchNote} />
    </div>
  );
}
