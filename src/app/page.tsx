"use client";

import { useEffect, useState, useCallback } from "react";
import Sidebar from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";
import NoteList from "@/components/note/NoteList";
import AiPanel from "@/components/ai/AiPanel";

interface Note {
  id: string;
  title: string;
  content: string;
  tags: string[];
  categoryId: string | null;
  updatedAt: string;
  category?: { id: string; name: string } | null;
}

interface Category {
  id: string;
  name: string;
  icon: string;
  parentId: string | null;
  children: Category[];
  noteCount: number;
}

export default function HomePage() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const fetchNotes = useCallback(async () => {
    const params = new URLSearchParams();
    if (searchQuery) params.set("q", searchQuery);
    if (selectedCategoryId) params.set("categoryId", selectedCategoryId);
    const res = await fetch(`/api/notes?${params}`);
    setNotes(await res.json());
  }, [searchQuery, selectedCategoryId]);

  const fetchCategories = useCallback(async () => {
    const res = await fetch("/api/categories");
    setCategories(await res.json());
  }, []);

  useEffect(() => {
    fetchNotes();
    fetchCategories();
  }, [fetchNotes, fetchCategories]);

  const refreshAll = useCallback(() => {
    fetchNotes();
    fetchCategories();
  }, [fetchNotes, fetchCategories]);

  const handleCreateNote = async () => {
    const res = await fetch("/api/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "无标题笔记",
        content: "",
        categoryId: selectedCategoryId,
      }),
    });
    const note = await res.json();
    window.location.href = `/note/${note.id}`;
  };

  const handleDeleteNote = async (id: string) => {
    await fetch(`/api/notes/${id}`, { method: "DELETE" });
    fetchNotes();
  };

  return (
    <div className="h-full flex">
      <Sidebar
        categories={categories}
        selectedCategoryId={selectedCategoryId}
        onSelectCategory={setSelectedCategoryId}
        onCategoriesChange={fetchCategories}
      />
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          searchQuery={searchQuery}
          onSearch={setSearchQuery}
          onCreateNote={handleCreateNote}
          onToggleAi={() => {}}
          showAiPanel={true}
          onDataChange={refreshAll}
        />
        <main className="flex-1 overflow-auto p-6">
          <NoteList
            notes={notes}
            onDelete={handleDeleteNote}
          />
        </main>
      </div>
      <AiPanel onDataChange={refreshAll} />
    </div>
  );
}
