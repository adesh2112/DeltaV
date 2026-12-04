import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { DEFAULT_SUBTITLE_STYLE, SUBTITLE_TEMPLATES } from "@/lib/presets";

const templateSchema = z.object({
  name: z.string().min(1).max(60).trim(),
  category: z.string().max(40).default("Custom"),
  previewText: z.string().max(120).default("Your custom preset"),
  style: z.record(z.string(), z.unknown()),
});

export async function GET() {
  const user = await getCurrentUser();
  const custom = user
    ? await prisma.subtitleTemplate.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
      })
    : [];

  return NextResponse.json({
    builtIn: SUBTITLE_TEMPLATES,
    custom: custom.map((c) => ({
      id: c.id,
      name: c.name,
      category: c.category,
      previewText: c.previewText,
      description: "Saved custom preset",
      style: {
        ...DEFAULT_SUBTITLE_STYLE,
        ...JSON.parse(c.styleJson),
      },
    })),
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = templateSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid template" }, { status: 400 });
  }

  const created = await prisma.subtitleTemplate.create({
    data: {
      userId: user.id,
      name: parsed.data.name,
      category: parsed.data.category,
      previewText: parsed.data.previewText,
      styleJson: JSON.stringify(parsed.data.style),
    },
  });

  return NextResponse.json(
    {
      template: {
        id: created.id,
        name: created.name,
        category: created.category,
        previewText: created.previewText,
        description: "Saved custom preset",
        style: {
          ...DEFAULT_SUBTITLE_STYLE,
          ...JSON.parse(created.styleJson),
        },
      },
    },
    { status: 201 }
  );
}

