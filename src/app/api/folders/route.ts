import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

const folderSchema = z.object({
  name: z.string().min(1).max(60).trim(),
  color: z.string().max(20).default("#7c3aed"),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const folders = await prisma.folder.findMany({
    where: { userId: user.id },
    orderBy: { name: "asc" },
    include: { _count: { select: { projects: true } } },
  });

  return NextResponse.json({ folders });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = folderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid folder name" },
      { status: 400 }
    );
  }

  const folder = await prisma.folder.create({
    data: {
      userId: user.id,
      name: parsed.data.name,
      color: parsed.data.color,
    },
  });

  return NextResponse.json({ folder }, { status: 201 });
}

