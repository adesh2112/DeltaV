import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { DEFAULT_SUBTITLE_STYLE } from "@/lib/presets";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id, userId: user.id },
    select: { id: true, activeLanguage: true },
  });

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const transcript = await prisma.transcript.findFirst({
    where: { projectId: id },
    orderBy: { createdAt: "desc" },
  });

  const tracks =
    transcript?.status === "COMPLETED"
      ? await prisma.subtitleTrack.findMany({
          where: { projectId: id },
          orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
          include: {
            segments: { orderBy: { index: "asc" } },
          },
        })
      : null;

  return NextResponse.json({
    transcript,
    subtitleTracks: tracks
      ? tracks.map((t) => ({
          id: t.id,
          languageCode: t.languageCode,
          languageLabel: t.languageLabel,
          isOriginal: t.isOriginal,
          isDefault: t.isDefault,
          style: {
            ...DEFAULT_SUBTITLE_STYLE,
            ...(t.styleJson ? JSON.parse(t.styleJson) : {}),
          },
          segments: t.segments.map((s) => ({
            id: s.id,
            index: s.index,
            startTime: s.startTime,
            endTime: s.endTime,
            text: s.text,
            words: s.wordsJson ? JSON.parse(s.wordsJson) : undefined,
            speaker: s.speaker,
            confidence: s.confidence,
          })),
        }))
      : null,
  });
}

