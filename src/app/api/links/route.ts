import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

// GET /api/links?noteId=xxx — 获取笔记的双链
export async function GET(req: NextRequest) {
  const noteId = new URL(req.url).searchParams.get("noteId");
  if (!noteId) return NextResponse.json({ error: "需要 noteId" }, { status: 400 });

  const [outLinks, inLinks] = await Promise.all([
    prisma.noteLink.findMany({
      where: { sourceNoteId: noteId },
      include: { targetNote: { select: { id: true, title: true } } },
    }),
    prisma.noteLink.findMany({
      where: { targetNoteId: noteId },
      include: { sourceNote: { select: { id: true, title: true } } },
    }),
  ]);

  return NextResponse.json({ outLinks, inLinks });
}
