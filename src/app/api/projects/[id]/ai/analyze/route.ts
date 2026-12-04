import { NextResponse } from "next/server";
import { z } from "zod";
import {
  AIProviderError,
  analyzeVideoContentWithAI,
  IntegrationNotConfiguredError,
} from "@/lib/ai/providers";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

const analyzeSchema = z.object({
  task: z.enum(["highlights", "chapters", "titles", "captions", "broll"]),
  trackId: z.string().optional(),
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
    include: {
      subtitleTracks: {
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
        include: { segments: { orderBy: { index: "asc" } } },
      },
    },
  });

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const parsed = analyzeSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid AI task" }, { status: 400 });
  }

  const track = parsed.data.trackId
    ? project.subtitleTracks.find((t) => t.id === parsed.data.trackId)
    : project.subtitleTracks[0];

  if (!track || track.segments.length === 0) {
    return NextResponse.json(
      {
        error:
          "Generate or import subtitles first so the AI has a transcript to analyze.",
      },
      { status: 400 }
    );
  }

  try {
    const result = await analyzeVideoContentWithAI({
      userId: user.id,
      segments: track.segments.map((s) => ({
        id: s.id,
        index: s.index,
        startTime: s.startTime,
        endTime: s.endTime,
        text: s.text,
      })),
      durationSec: project.durationSec || 60,
      task: parsed.data.task,
    });

    const currentMeta = JSON.parse(project.aiMetadata || "{}");
    const updatedMeta = { ...currentMeta, ...result };

    await prisma.project.update({
      where: { id: project.id },
      data: { aiMetadata: JSON.stringify(updatedMeta) },
    });

    return NextResponse.json({ aiMetadata: updatedMeta });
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
      { error: err instanceof Error ? err.message : "AI analysis failed" },
      { status: 500 }
    );
  }
}

