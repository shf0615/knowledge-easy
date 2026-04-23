"use client";

import { useState, useEffect, useCallback } from "react";

interface HeaderProps {
  searchQuery: string;
  onSearch: (q: string) => void;
  onCreateNote: () => void;
  onToggleAi: () => void;
  showAiPanel: boolean;
  onDataChange?: () => void;
}

export default function Header({
  searchQuery,
  onSearch,
  onCreateNote,
  onToggleAi,
  showAiPanel,
  onDataChange,
}: HeaderProps) {
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [autoSync, setAutoSync] = useState(true);

  const doSync = useCallback(async () => {
    setSyncing(true);
    setSyncStatus(null);
    try {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ direction: "both" }),
      });
      const data = await res.json();
      if (data.success) {
        const up = data.results.upload;
        const down = data.results.download;
        const parts: string[] = [];
        if (up?.uploaded > 0) parts.push(`上传${up.uploaded}篇`);
        if (down?.downloaded > 0) parts.push(`下载${down.downloaded}篇`);
        if (up?.skipped > 0 || down?.skipped > 0) parts.push(`跳过${(up?.skipped || 0) + (down?.skipped || 0)}篇`);
        if (up?.errors?.length > 0 || down?.errors?.length > 0) parts.push(`${(up?.errors?.length || 0) + (down?.errors?.length || 0)}个错误`);
        setSyncStatus(parts.length > 0 ? parts.join(", ") : "已是最新");
        setLastSync(new Date().toLocaleTimeString("zh-CN"));
        // 如果有下载变更，刷新数据
        if (down?.downloaded > 0) onDataChange?.();
      } else {
        setSyncStatus(`失败: ${data.error}`);
      }
    } catch {
      setSyncStatus("同步出错");
    }
    setSyncing(false);
    // 3秒后清除状态提示
    setTimeout(() => setSyncStatus(null), 5000);
  }, [onDataChange]);

  // 自动同步：每30秒轮询一次
  useEffect(() => {
    if (!autoSync) return;
    const timer = setInterval(doSync, 30000);
    return () => clearInterval(timer);
  }, [autoSync, doSync]);

  return (
    <header className="h-14 border-b border-gray-200 bg-white flex items-center px-4 gap-3 shrink-0">
      <div className="flex-1 max-w-md">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="搜索笔记..."
          className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-transparent"
        />
      </div>

      {/* 同步按钮 */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={doSync}
          disabled={syncing}
          className={`px-3 py-1.5 text-sm rounded-lg transition-colors flex items-center gap-1.5 ${
            syncing ? "bg-green-100 text-green-600" : "bg-green-50 text-green-700 hover:bg-green-100"
          }`}
          title={lastSync ? `上次同步: ${lastSync}` : "点击同步"}
        >
          <span className={syncing ? "animate-spin inline-block" : ""}>{syncing ? "~" : "^"}</span>
          {syncing ? "同步中..." : "同步"}
        </button>
        <button
          onClick={() => setAutoSync(!autoSync)}
          className={`px-1.5 py-1.5 text-xs rounded transition-colors ${
            autoSync ? "bg-green-100 text-green-600" : "bg-gray-100 text-gray-400"
          }`}
          title={autoSync ? "自动同步已开启 (30秒)" : "自动同步已关闭"}
        >
          {autoSync ? "自动" : "手动"}
        </button>
      </div>

      {/* 同步状态 */}
      {syncStatus && (
        <span className="text-xs text-gray-500 max-w-[200px] truncate" title={syncStatus}>
          {syncStatus}
        </span>
      )}

      <button
        onClick={onCreateNote}
        className="px-4 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
      >
        + 新建笔记
      </button>
    </header>
  );
}
