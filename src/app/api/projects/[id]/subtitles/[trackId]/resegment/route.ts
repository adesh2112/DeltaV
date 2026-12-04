import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  collectTimedWordsFromSegments,
  segmentTranscriptWords,
} from "@/lib/ai/segmentation";

const resegmentSchema = z.object({
  mode: z.enum(["sentence", "phrase", "word", "custom"]),
  maxCharsPerCue: z.number().int().min(16).max(120).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string; trackId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, trackId } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id, userId: user.id },
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const track = await prisma.subtitleTrack.findFirst({
    where: { id: trackId, projectId: project.id },
    include: { segments: { orderBy: { index: "asc" } } },
  });
  if (!track || track.segments.length === 0) {
    return NextResponse.json(
      { error: "Subtitle track has no segments to re-segment." },
      { status: 400 }
    );
  }

  const parsed = resegmentSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid segmentation mode." },
      { status: 400 }
    );
  }

  if (parsed.data.mode === "custom") {
    return NextResponse.json({
      segments: track.segments.map((s) => ({
        id: s.id,
        index: s.index,
        startTime: s.startTime,
        endTime: s.endTime,
        text: s.text,
        speaker: s.speaker,
        words: s.wordsJson ? JSON.parse(s.wordsJson) : undefined,
      })),
    });
  }

  const words = collectTimedWordsFromSegments(
    track.segments.map((s) => ({
      startTime: s.startTime,
      endTime: s.endTime,
      text: s.text,
      speaker: s.speaker,
      words: s.wordsJson ? JSON.parse(s.wordsJson) : undefined,
    }))
  );

  const resegmented = segmentTranscriptWords({
    words,
    mode: parsed.data.mode,
    maxCharsPerCue: parsed.data.maxCharsPerCue,
  });

  await prisma.$transaction(async (tx) => {
    await tx.subtitleSegment.deleteMany({ where: { trackId: track.id } });
    if (resegmented.length > 0) {
      await tx.subtitleSegment.createMany({
        data: resegmented.map((seg, idx) => ({
          trackId: track.id,
          index: idx,
          startTime: seg.startTime,
          endTime: seg.endTime,
          text: seg.text,
          speaker: seg.speaker || null,
          wordsJson: seg.words ? JSON.stringify(seg.words) : null,
        })),
      });
    }
  });

  const saved = await prisma.subtitleSegment.findMany({
    where: { trackId: track.id },
    orderBy: { index: "asc" },
  });

  return NextResponse.json({
    ok: true,
    mode: parsed.data.mode,
    segments: saved.map((s) => ({
      id: s.id,
      index: s.index,
      startTime: s.startTime,
      endTime: s.endTime,
      text: s.text,
      speaker: s.speaker,
      words: s.wordsJson ? JSON.parse(s.wordsJson) : undefined,
    })),
  });
}
