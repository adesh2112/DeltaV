import { NextResponse } from "next/server";
import { z } from "zod";
import {
  AIProviderError,
  IntegrationNotConfiguredError,
  translateSubtitlesWithAI,
} from "@/lib/ai/providers";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { DEFAULT_SUBTITLE_STYLE, SUPPORTED_LANGUAGES } from "@/lib/presets";

const translateSchema = z.object({
  sourceTrackId: z.string(),
  targetLanguage: z.string().min(2).max(16),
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

  const parsed = translateSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const { sourceTrackId, targetLanguage } = parsed.data;
  const sourceTrack = await prisma.subtitleTrack.findFirst({
    where: { id: sourceTrackId, projectId: project.id },
    include: { segments: { orderBy: { index: "asc" } } },
  });

  if (!sourceTrack || sourceTrack.segments.length === 0) {
    return NextResponse.json(
      { error: "Source subtitle track has no segments to translate." },
      { status: 400 }
    );
  }

  const langObj = SUPPORTED_LANGUAGES.find((l) => l.code === targetLanguage);
  const targetLabel = langObj?.label || targetLanguage.toUpperCase();

  const job = await prisma.translationJob.create({
    data: {
      projectId: project.id,
      sourceTrackId: sourceTrack.id,
      targetLanguage,
      targetLabel,
      status: "TRANSLATING",
      progress: 25,
    },
  });

  try {
    const translated = await translateSubtitlesWithAI({
      userId: user.id,
      segments: sourceTrack.segments.map((s) => ({
        id: s.id,
        index: s.index,
        startTime: s.startTime,
        endTime: s.endTime,
        text: s.text,
      })),
      sourceLanguage: sourceTrack.languageLabel,
      targetLanguage,
      targetLabel,
    });

    const translationMap = new Map(translated.map((t) => [t.index, t.text]));

    // Inherit style, switching to Devanagari font automatically if Hindi or Marathi
    const baseStyle = {
      ...DEFAULT_SUBTITLE_STYLE,
      ...(sourceTrack.styleJson ? JSON.parse(sourceTrack.styleJson) : {}),
    };
    if (targetLanguage === "hi" || targetLanguage === "mr") {
      baseStyle.fontFamily = "Noto Sans Devanagari";
      baseStyle.uppercase = false;
    }

    // Remove previous track for same targetLanguage if exists
    await prisma.subtitleTrack.deleteMany({
      where: {
        projectId: project.id,
        languageCode: targetLanguage,
        isOriginal: false,
      },
    });

    const newTrack = await prisma.subtitleTrack.create({
      data: {
        projectId: project.id,
        transcriptId: sourceTrack.transcriptId,
        languageCode: targetLanguage,
        languageLabel: targetLabel,
        isOriginal: false,
        isDefault: false,
        styleJson: JSON.stringify(baseStyle),
        segments: {
          create: sourceTrack.segments.map((seg) => ({
            index: seg.index,
            startTime: seg.startTime,
            endTime: seg.endTime,
            text: translationMap.get(seg.index) || seg.text,
          })),
        },
      },
      include: {
        segments: { orderBy: { index: "asc" } },
      },
    });

    await prisma.translationJob.update({
      where: { id: job.id },
      data: { status: "COMPLETED", progress: 100 },
    });

    return NextResponse.json({
      track: {
        id: newTrack.id,
        languageCode: newTrack.languageCode,
        languageLabel: newTrack.languageLabel,
        isOriginal: newTrack.isOriginal,
        isDefault: newTrack.isDefault,
        style: baseStyle,
        segments: newTrack.segments,
      },
    });
  } catch (err) {
    if (err instanceof IntegrationNotConfiguredError) {
      await prisma.translationJob.update({
        where: { id: job.id },
        data: {
          status: "REQUIRES_CONFIG",
          errorMessage: err.instructions,
        },
      });
      return NextResponse.json(
        {
          code: err.code,
          error: err.message,
          instructions: err.instructions,
        },
        { status: 422 }
      );
    }

    if (err instanceof AIProviderError) {
      await prisma.translationJob.update({
        where: { id: job.id },
        data: { status: "FAILED", errorMessage: err.message },
      });
      return NextResponse.json(
        { code: err.code, error: err.message },
        { status: err.statusCode }
      );
    }

    const msg = err instanceof Error ? err.message : "Translation failed";
    await prisma.translationJob.update({
      where: { id: job.id },
      data: { status: "FAILED", errorMessage: msg },
    });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

