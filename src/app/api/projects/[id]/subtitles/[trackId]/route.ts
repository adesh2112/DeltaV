import { NextResponse } from "next/server";
import { z } from "zod";
import {
  AIProviderError,
  cleanupSubtitlesWithAI,
  IntegrationNotConfiguredError,
} from "@/lib/ai/providers";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

const patchTrackSchema = z.object({
  style: z.record(z.string(), z.unknown()).optional(),
  segments: z
    .array(
      z.object({
        id: z.string().optional(),
        index: z.number().int().min(0),
        startTime: z.number().min(0),
        endTime: z.number().min(0),
        text: z.string(),
        speaker: z.string().nullable().optional(),
        words: z
          .array(
            z.object({
              word: z.string(),
              start: z.number(),
              end: z.number(),
            })
          )
          .optional(),
      })
    )
    .optional(),
  action: z.enum(["save", "cleanup"]).default("save"),
});

export async function PATCH(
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
  if (!track) {
    return NextResponse.json({ error: "Subtitle track not found" }, { status: 404 });
  }

  const parsed = patchTrackSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid subtitle update" }, { status: 400 });
  }

  if (parsed.data.action === "cleanup") {
    try {
      const cleaned = await cleanupSubtitlesWithAI({
        userId: user.id,
        segments: track.segments.map((s) => ({
          id: s.id,
          index: s.index,
          startTime: s.startTime,
          endTime: s.endTime,
          text: s.text,
        })),
        languageLabel: track.languageLabel,
      });

      const map = new Map(cleaned.map((c) => [c.index, c.text]));
      await prisma.$transaction(
        track.segments.map((s) =>
          prisma.subtitleSegment.update({
            where: { id: s.id },
            data: { text: map.get(s.index) || s.text },
          })
        )
      );

      const refreshed = await prisma.subtitleSegment.findMany({
        where: { trackId: track.id },
        orderBy: { index: "asc" },
      });

      return NextResponse.json({ segments: refreshed });
    } catch (err) {
      if (err instanceof AIProviderError) {
        return NextResponse.json(
          { code: err.code, error: err.message },
          { status: err.statusCode }
        );
      }
      if (err instanceof IntegrationNotConfiguredError) {
        return NextResponse.json(
          {
            code: err.code,
            error: err.message,
            instructions: err.instructions,
          },
          { status: 422 }
        );
      }
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Cleanup failed" },
        { status: 500 }
      );
    }
  }

  if (parsed.data.style) {
    await prisma.subtitleTrack.update({
      where: { id: track.id },
      data: { styleJson: JSON.stringify(parsed.data.style) },
    });
  }

  if (parsed.data.segments) {
    const incoming = parsed.data.segments;
    await prisma.$transaction(async (tx) => {
      await tx.subtitleSegment.deleteMany({ where: { trackId: track.id } });
      if (incoming.length > 0) {
        await tx.subtitleSegment.createMany({
          data: incoming.map((s, idx) => ({
            trackId: track.id,
            index: idx,
            startTime: s.startTime,
            endTime: Math.max(s.startTime + 0.1, s.endTime),
            text: s.text,
            speaker: s.speaker || null,
            wordsJson: s.words ? JSON.stringify(s.words) : null,
          })),
        });
      }
    });
  }

  const updatedSegments = await prisma.subtitleSegment.findMany({
    where: { trackId: track.id },
    orderBy: { index: "asc" },
  });

  return NextResponse.json({
    ok: true,
    segments: updatedSegments.map((s) => ({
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

export async function DELETE(
  _req: Request,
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

  await prisma.subtitleTrack.deleteMany({
    where: { id: trackId, projectId: project.id },
  });
  return NextResponse.json({ ok: true });
}

