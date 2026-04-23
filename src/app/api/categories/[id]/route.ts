import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { renameCategoryOnCloud, deleteCategoryFromCloud } from "@/lib/sync-trigger";

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = await req.json();

  // 获取旧名称
  const oldCat = await prisma.category.findUnique({ where: { id } });

  const data: Record<string, unknown> = {};
  if (body.name !== undefined) data.name = body.name;
  if (body.icon !== undefined) data.icon = body.icon;
  if (body.parentId !== undefined) data.parentId = body.parentId || null;
  if (body.order !== undefined) data.order = body.order;

  const category = await prisma.category.update({ where: { id }, data });

  // 分类重命名 → 云端目录重命名
  if (oldCat && body.name !== undefined && body.name !== oldCat.name) {
    renameCategoryOnCloud(oldCat.name, body.name).catch(() => {});
  }

  return NextResponse.json(category);
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // 获取分类名用于云端删除
  const cat = await prisma.category.findUnique({ where: { id } });

  // 将子分类移到根级别
  await prisma.category.updateMany({ where: { parentId: id }, data: { parentId: null } });
  // 将笔记的分类置空
  await prisma.note.updateMany({ where: { categoryId: id }, data: { categoryId: null } });
  await prisma.category.delete({ where: { id } });

  // 云端：移动文件到根目录并删除分类目录
  if (cat) {
    deleteCategoryFromCloud(cat.name).catch(() => {});
  }

  return NextResponse.json({ success: true });
}
