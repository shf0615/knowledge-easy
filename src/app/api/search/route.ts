import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

// GET /api/search?q=keyword — 全文搜索
export async function GET(req: NextRequest) {
  const q = new URL(req.url).searchParams.get("q") || "";
  if (!q) return NextResponse.json([]);

  const notes = await prisma.note.findMany({
    where: {
      OR: [
        { title: { contains: q } },
        { content: { contains: q } },
        { tags: { contains: q } },
      ],
    },
    select: {
      id: true,
      title: true,
      content: true,
      updatedAt: true,
    },
    orderBy: { updatedAt: "desc" },
    take: 20,
  });

  // 返回带高亮上下文的结果
  return NextResponse.json(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    notes.map((n: any) => {
      const idx = n.content.toLowerCase().indexOf(q.toLowerCase());
      const snippet =
        idx >= 0
          ? n.content.substring(Math.max(0, idx - 50), idx + q.length + 50)
          : n.content.substring(0, 100);
      return { id: n.id, title: n.title, snippet, updatedAt: n.updatedAt };
    })
  );
}
