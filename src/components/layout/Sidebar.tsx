"use client";

import { useState } from "react";

interface Category {
  id: string;
  name: string;
  icon: string;
  parentId: string | null;
  children: Category[];
  noteCount: number;
}

interface SidebarProps {
  categories: Category[];
  selectedCategoryId: string | null;
  onSelectCategory: (id: string | null) => void;
  onCategoriesChange: () => void;
}

export default function Sidebar({
  categories,
  selectedCategoryId,
  onSelectCategory,
  onCategoriesChange,
}: SidebarProps) {
  const [newCatName, setNewCatName] = useState("");
  const [showAdd, setShowAdd] = useState(false);

  const handleAddCategory = async () => {
    if (!newCatName.trim()) return;
    await fetch("/api/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newCatName.trim(), parentId: selectedCategoryId }),
    });
    setNewCatName("");
    setShowAdd(false);
    onCategoriesChange();
  };

  const handleDeleteCategory = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("确定删除此分类？笔记不会被删除。")) return;
    await fetch(`/api/categories/${id}`, { method: "DELETE" });
    if (selectedCategoryId === id) onSelectCategory(null);
    onCategoriesChange();
  };

  const renderTree = (items: Category[], depth = 0) =>
    items.map((cat) => (
      <div key={cat.id}>
        <button
          onClick={() => onSelectCategory(selectedCategoryId === cat.id ? null : cat.id)}
          className={`w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg transition-colors group ${
            selectedCategoryId === cat.id
              ? "bg-blue-100 text-blue-700"
              : "hover:bg-gray-100 text-gray-700"
          }`}
          style={{ paddingLeft: `${12 + depth * 16}px` }}
        >
          <span>{cat.icon}</span>
          <span className="flex-1 text-left truncate">{cat.name}</span>
          <span className="text-xs text-gray-400">{cat.noteCount}</span>
          <span
            onClick={(e) => handleDeleteCategory(cat.id, e)}
            className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500 cursor-pointer"
          >
            x
          </span>
        </button>
        {cat.children?.length > 0 && renderTree(cat.children, depth + 1)}
      </div>
    ));

  return (
    <aside className="w-64 border-r border-gray-200 bg-white flex flex-col h-full shrink-0">
      <div className="p-4 border-b border-gray-200">
        <h1 className="text-lg font-bold text-gray-800">
          <span className="mr-2">{">"}_</span>知识库
        </h1>
      </div>

      <div className="p-3">
        <button
          onClick={() => onSelectCategory(null)}
          className={`w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg transition-colors ${
            selectedCategoryId === null ? "bg-blue-100 text-blue-700" : "hover:bg-gray-100 text-gray-700"
          }`}
        >
          <span>{">"}_</span>
          <span>全部笔记</span>
        </button>
      </div>

      <div className="flex-1 overflow-auto px-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">分类</span>
          <button
            onClick={() => setShowAdd(!showAdd)}
            className="text-blue-500 hover:text-blue-700 text-lg leading-none"
          >
            +
          </button>
        </div>

        {showAdd && (
          <div className="flex gap-1 mb-2">
            <input
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleAddCategory()}
              placeholder="分类名称"
              className="flex-1 px-2 py-1 text-sm border rounded focus:outline-none focus:ring-1 focus:ring-blue-400"
              autoFocus
            />
            <button
              onClick={handleAddCategory}
              className="px-2 py-1 text-xs bg-blue-500 text-white rounded hover:bg-blue-600"
            >
              添加
            </button>
          </div>
        )}

        {renderTree(categories)}
      </div>

      <div className="p-3 border-t border-gray-200">
        <p className="text-xs text-gray-400 text-center">
          {categories.reduce((sum, c) => sum + (c.noteCount || 0), 0)} 篇笔记
        </p>
      </div>
    </aside>
  );
}
