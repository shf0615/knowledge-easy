"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { useAiChat } from "@/lib/ai-context";

interface AiPanelProps {
  noteId?: string;
  onDataChange?: () => void;
}

interface Message {
  role: "user" | "assistant";
  content: string;
}

const WIDTH_PRESETS = [280, 360, 480, 640];
const WIDTH_LABELS = ["窄", "中", "宽", "超宽"];

export default function AiPanel({ noteId, onDataChange }: AiPanelProps) {
  const { messages, setMessages, width, setWidth, input, setInput } = useAiChat();
  const [loading, setLoading] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // 拖拽调整宽度
  const startResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
    const startX = e.clientX;
    const startWidth = width;

    const onMouseMove = (ev: MouseEvent) => {
      const delta = startX - ev.clientX;
      setWidth(Math.max(240, Math.min(800, startWidth + delta)));
    };
    const onMouseUp = () => {
      setIsResizing(false);
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
  }, [width]);

  // 禁止拖拽时选中文字
  useEffect(() => {
    if (isResizing) {
      document.body.style.userSelect = "none";
      document.body.style.cursor = "col-resize";
    } else {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
    }
  }, [isResizing]);

  const resetChat = () => {
    setMessages([]);
    setInput("");
  };

  const sendMessage = async () => {
    if (!input.trim() || loading) return;
    const userMsg: Message = { role: "user", content: input };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: input, noteId }),
      });
      const data = await res.json();
      if (data.actions && data.actions.length > 0) {
        onDataChange?.();
      }
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: data.reply || data.error || "无响应" },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "请求失败，请检查 AI 配置" },
      ]);
    }
    setLoading(false);
    setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
  };

  const quickAction = async (action: string) => {
    if (!noteId) return;
    setLoading(true);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, noteId }),
      });
      const data = await res.json();
      const text =
        data.reply || (data.tags && `建议标签: ${data.tags.join(", ")}`) ||
        (data.suggestions && `建议链接: ${data.suggestions.join(", ")}`) ||
        "完成";
      setMessages((prev) => [...prev, { role: "assistant", content: text }]);
    } catch {
      setMessages((prev) => [...prev, { role: "assistant", content: "操作失败" }]);
    }
    setLoading(false);
  };

  return (
    <aside
      ref={panelRef}
      className="border-l border-gray-200 bg-white flex flex-col h-full shrink-0 relative"
      style={{ width }}
    >
      {/* 左侧拖拽手柄 */}
      <div
        onMouseDown={startResize}
        className="absolute left-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-purple-300 active:bg-purple-400 transition-colors z-10"
        title="拖拽调整宽度"
      />

      {/* 头部 */}
      <div className="p-3 border-b border-gray-200 flex items-center gap-2">
        <h2 className="font-semibold text-sm text-gray-700 flex-1">AI 助手</h2>

        {/* 宽度预设按钮 */}
        <div className="flex bg-gray-100 rounded p-0.5">
          {WIDTH_PRESETS.map((w, i) => (
            <button
              key={w}
              onClick={() => setWidth(w)}
              className={`px-1.5 py-0.5 text-[10px] rounded transition-colors ${
                width === w ? "bg-white text-purple-600 shadow-sm" : "text-gray-400 hover:text-gray-600"
              }`}
              title={`${WIDTH_LABELS[i]} (${w}px)`}
            >
              {WIDTH_LABELS[i]}
            </button>
          ))}
        </div>

        {/* 重置对话 */}
        <button
          onClick={resetChat}
          className="text-xs px-2 py-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
          title="重置对话"
        >
          重置
        </button>
      </div>

      {/* 快捷操作（笔记编辑页） */}
      {noteId && (
        <div className="p-2 border-b border-gray-100 flex gap-1 flex-wrap">
          <button onClick={() => quickAction("summarize")} className="text-xs px-2 py-1 bg-purple-50 text-purple-600 rounded hover:bg-purple-100">
            总结
          </button>
          <button onClick={() => quickAction("suggest-tags")} className="text-xs px-2 py-1 bg-green-50 text-green-600 rounded hover:bg-green-100">
            建议标签
          </button>
          <button onClick={() => quickAction("suggest-links")} className="text-xs px-2 py-1 bg-blue-50 text-blue-600 rounded hover:bg-blue-100">
            建议链接
          </button>
        </div>
      )}

      {/* 消息区域 */}
      <div className="flex-1 overflow-auto p-3 space-y-3">
        {messages.length === 0 && (
          <div className="text-center mt-10 space-y-3">
            <p className="text-2xl">{">"}_</p>
            <p className="text-sm text-gray-400">
              向 AI 助手提问
            </p>
            <div className="text-xs text-gray-300 space-y-1">
              <p>试试说:</p>
              <p className="text-gray-400">&quot;帮我创建一篇关于 Python 的笔记&quot;</p>
              <p className="text-gray-400">&quot;知识库里有哪些笔记？&quot;</p>
              <p className="text-gray-400">&quot;总结一下 AI学习笔记&quot;</p>
            </div>
          </div>
        )}
        {messages.map((msg, i) => (
          <div
            key={i}
            className={`text-sm p-2.5 rounded-lg whitespace-pre-wrap ${
              msg.role === "user"
                ? "bg-blue-50 text-blue-800 ml-4"
                : "bg-gray-50 text-gray-700 mr-4"
            }`}
          >
            {msg.content}
          </div>
        ))}
        {loading && (
          <div className="text-sm text-gray-400 animate-pulse">思考中...</div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* 输入区域 */}
      <div className="p-3 border-t border-gray-200">
        <div className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && sendMessage()}
            placeholder="输入消息..."
            className="flex-1 px-3 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-400"
          />
          <button
            onClick={sendMessage}
            disabled={loading}
            className="px-3 py-1.5 text-sm bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50"
          >
            发送
          </button>
        </div>
        {messages.length > 0 && (
          <p className="text-[10px] text-gray-300 mt-1.5 text-center">
            {messages.filter(m => m.role === "user").length} 条对话
          </p>
        )}
      </div>
    </aside>
  );
}
