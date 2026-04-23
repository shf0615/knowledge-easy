"use client";

import Link from "next/link";

interface Note {
  id: string;
  title: string;
  content: string;
  tags: string[];
  updatedAt: string;
  category?: { id: string; name: string } | null;
}

interface NoteListProps {
  notes: Note[];
  onDelete: (id: string) => void;
}

export default function NoteList({ notes, onDelete }: NoteListProps) {
  if (notes.length === 0) {
    return (
      <div className="text-center py-20 text-gray-400">
        <p className="text-4xl mb-4">{">"}_</p>
        <p>还没有笔记，点击「新建笔记」开始吧</p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
      {notes.map((note) => (
        <div
          key={note.id}
          className="bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md transition-shadow group"
        >
          <Link href={`/note/${note.id}`} className="block">
            <h3 className="font-semibold text-gray-800 mb-2 truncate">
              {note.title}
            </h3>
            <p className="text-sm text-gray-500 line-clamp-3 mb-3">
              {note.content.replace(/[#*`\[\]]/g, "").substring(0, 150) || "空笔记"}
            </p>
          </Link>
          <div className="flex items-center justify-between">
            <div className="flex gap-1 flex-wrap">
              {note.category && (
                <span className="text-xs px-2 py-0.5 bg-blue-50 text-blue-600 rounded">
                  {note.category.name}
                </span>
              )}
              {note.tags?.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  className="text-xs px-2 py-0.5 bg-gray-100 text-gray-500 rounded"
                >
                  {tag}
                </span>
              ))}
            </div>
            <button
              onClick={() => {
                if (confirm("确定删除？")) onDelete(note.id);
              }}
              className="opacity-0 group-hover:opacity-100 text-xs text-red-400 hover:text-red-600 transition-opacity"
            >
              删除
            </button>
          </div>
          <p className="text-xs text-gray-400 mt-2">
            {new Date(note.updatedAt).toLocaleDateString("zh-CN")}
          </p>
        </div>
      ))}
    </div>
  );
}
