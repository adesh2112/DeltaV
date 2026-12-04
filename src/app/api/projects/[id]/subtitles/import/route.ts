import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { DEFAULT_SUBTITLE_STYLE, SUPPORTED_LANGUAGES } from "@/lib/presets";
import { parseSubtitleFile } from "@/lib/utils";

const importSchema = z.object({
  languageCode: z.string().min(2).max(16).default("en"),
  content: z.string().optional(),
  mode: z.enum(["import", "manual"]).default("import"),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id, userId: user.id },
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const body = await req.json();
  const parsed = importSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid subtitle import" }, { status: 400 });
  }

  const { languageCode, content, mode } = parsed.data;
  const lang = SUPPORTED_LANGUAGES.find((l) => l.code === languageCode);
  const languageLabel = lang?.label || languageCode.toUpperCase();

  const parsedSegments =
    mode === "import" && content
      ? parseSubtitleFile(content)
      : [
          {
            startTime: 0,
            endTime: Math.min(3, Math.max(1.5, project.durationSec || 3)),
            text: "Type your first subtitle here...",
          },
        ];

  if (mode === "import" && parsedSegments.length === 0) {
    return NextResponse.json(
      { error: "No valid SRT or VTT subtitle cues found in file." },
      { status: 400 }
    );
  }

  const track = await prisma.subtitleTrack.create({
    data: {
      projectId: project.id,
      languageCode,
      languageLabel,
      isOriginal: true,
      isDefault: true,
      styleJson: JSON.stringify(DEFAULT_SUBTITLE_STYLE),
      segments: {
        create: parsedSegments.map((s, idx) => ({
          index: idx,
          startTime: s.startTime,
          endTime: s.endTime,
          text: s.text,
        })),
      },
    },
    include: {
      segments: { orderBy: { index: "asc" } },
    },
  });

  await prisma.project.update({
    where: { id: project.id },
    data: { activeLanguage: track.languageCode },
  });

  return NextResponse.json(
    {
      track: {
        id: track.id,
        languageCode: track.languageCode,
        languageLabel: track.languageLabel,
        isOriginal: track.isOriginal,
        isDefault: track.isDefault,
        style: DEFAULT_SUBTITLE_STYLE,
        segments: track.segments,
      },
    },
    { status: 201 }
  );
}

