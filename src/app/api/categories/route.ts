import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

// GET /api/categories — 获取分类树
export async function GET() {
  const categories = await prisma.category.findMany({
    orderBy: { order: "asc" },
    include: { _count: { select: { notes: true } } },
  });

  // 构建树
  const map = new Map<string, Record<string, unknown>>();
  const roots: Record<string, unknown>[] = [];
  for (const c of categories) {
    map.set(c.id, { ...c, children: [], noteCount: c._count.notes });
  }
  for (const c of categories) {
    const node = map.get(c.id)!;
    if (c.parentId && map.has(c.parentId)) {
      (map.get(c.parentId)!.children as Record<string, unknown>[]).push(node);
    } else {
      roots.push(node);
    }
  }

  return NextResponse.json(roots);
}

// POST /api/categories — 创建分类
export async function POST(req: NextRequest) {
  const body = await req.json();
  const { name, icon = "📁", parentId, order = 0 } = body;
  if (!name) return NextResponse.json({ error: "名称不能为空" }, { status: 400 });

  const category = await prisma.category.create({
    data: { name, icon, parentId: parentId || null, order },
  });
  return NextResponse.json(category, { status: 201 });
}
