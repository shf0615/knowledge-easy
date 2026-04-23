"use client";

import Link from "next/link";

interface BackLink {
  id: string;
  sourceNote: { id: string; title: string };
  context: string;
}

interface BackLinksProps {
  inLinks: BackLink[];
}

export default function BackLinks({ inLinks }: BackLinksProps) {
  if (inLinks.length === 0) return null;

  return (
    <div className="mt-6 p-4 bg-gray-50 rounded-xl border border-gray-200">
      <h3 className="text-sm font-semibold text-gray-600 mb-3">
        反向链接 ({inLinks.length})
      </h3>
      <div className="space-y-2">
        {inLinks.map((link) => (
          <Link
            key={link.id}
            href={`/note/${link.sourceNote.id}`}
            className="block p-2 rounded-lg hover:bg-white transition-colors"
          >
            <p className="text-sm font-medium text-blue-600">
              {link.sourceNote.title}
            </p>
            {link.context && (
              <p className="text-xs text-gray-400 mt-1 truncate">
                ...{link.context}...
              </p>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
