import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { DEFAULT_SUBTITLE_STYLE } from "@/lib/presets";

const brandKitSchema = z.object({
  name: z.string().min(1).max(60),
  primaryColor: z.string().max(20).default("#7c3aed"),
  secondaryColor: z.string().max(20).default("#3b82f6"),
  accentColor: z.string().max(20).default("#f59e0b"),
  fontFamily: z.string().max(60).default("Inter"),
  introText: z.string().max(120).optional().nullable(),
  outroText: z.string().max(120).optional().nullable(),
  subtitleStyle: z.record(z.string(), z.unknown()).optional(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const brandKits = await prisma.brandKit.findMany({
    where: { userId: user.id },
    orderBy: { isDefault: "desc" },
  });

  return NextResponse.json({
    brandKits: brandKits.map((b) => ({
      ...b,
      subtitleStyle: b.subtitleStyleJson
        ? { ...DEFAULT_SUBTITLE_STYLE, ...JSON.parse(b.subtitleStyleJson) }
        : DEFAULT_SUBTITLE_STYLE,
    })),
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = brandKitSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid brand kit" }, { status: 400 });
  }

  const d = parsed.data;
  const created = await prisma.brandKit.create({
    data: {
      userId: user.id,
      name: d.name,
      primaryColor: d.primaryColor,
      secondaryColor: d.secondaryColor,
      accentColor: d.accentColor,
      fontFamily: d.fontFamily,
      introText: d.introText || null,
      outroText: d.outroText || null,
      subtitleStyleJson: JSON.stringify(d.subtitleStyle || DEFAULT_SUBTITLE_STYLE),
    },
  });

  return NextResponse.json({ brandKit: created }, { status: 201 });
}

