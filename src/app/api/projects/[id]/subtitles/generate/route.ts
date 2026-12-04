import { NextResponse } from "next/server";
import { z } from "zod";
import {
  AIProviderError,
  IntegrationNotConfiguredError,
  transcribeAudioWithAI,
} from "@/lib/ai/providers";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { extractAudioForSTT } from "@/lib/ffmpeg";
import { DEFAULT_SUBTITLE_STYLE, SUPPORTED_LANGUAGES } from "@/lib/presets";
import { ensureLocalFileAvailable, getLocalStoragePath } from "@/lib/storage";

import { SegmentationMode } from "@/lib/ai/segmentation";

const generateSchema = z.object({
  languageHint: z.string().default("auto"),
  mediaAssetId: z.string().optional(),
  segmentationMode: z.enum(["sentence", "phrase", "word", "custom"]).default("sentence"),
});

async function runTranscriptionPipeline(params: {
  transcriptId: string;
  projectId: string;
  userId: string;
  assetId: string;
  storageKey: string;
  existingAudioKey: string | null;
  languageHint: string;
  segmentationMode: SegmentationMode;
}) {
  const {
    transcriptId,
    projectId,
    userId,
    assetId,
    storageKey,
    existingAudioKey,
    languageHint,
    segmentationMode,
  } = params;

  try {
    await prisma.transcript.update({
      where: { id: transcriptId },
      data: {
        status: "EXTRACTING_AUDIO",
        progress: 18,
        stageLabel: "Extracting Audio",
      },
    });

    const videoPath = await ensureLocalFileAvailable(storageKey);
    const audioKey = existingAudioKey || `audio/${userId}/${assetId}.mp3`;
    const audioPath = getLocalStoragePath(audioKey);

    if (!existingAudioKey) {
      await extractAudioForSTT(videoPath, audioPath);
      await prisma.mediaAsset.update({
        where: { id: assetId },
        data: { audioKey },
      });
    } else {
      await ensureLocalFileAvailable(audioKey);
    }

    await prisma.transcript.update({
      where: { id: transcriptId },
      data: {
        status: "DETECTING_LANGUAGE",
        progress: 40,
        stageLabel: "Detecting Language",
      },
    });

    await prisma.transcript.update({
      where: { id: transcriptId },
      data: {
        status: "TRANSCRIBING",
        progress: 62,
        stageLabel: "Transcribing Speech",
      },
    });

    const result = await transcribeAudioWithAI({
      userId,
      audioFilePath: audioPath,
      languageHint,
      segmentationMode,
    });

    await prisma.transcript.update({
      where: { id: transcriptId },
      data: {
        status: "SYNCHRONIZING",
        progress: 85,
        stageLabel: "Synchronizing Subtitles",
      },
    });

    const detectedCode =
      languageHint === "hi-en"
        ? "hi-en"
        : result.detectedLanguage?.toLowerCase().slice(0, 5) || "en";

    const langObj = SUPPORTED_LANGUAGES.find(
      (l) =>
        l.code === detectedCode ||
        l.label.toLowerCase() === result.detectedLanguage?.toLowerCase()
    );
    const finalCode = langObj?.code || detectedCode;
    const finalLabel = langObj?.label || result.detectedLanguage || "Original";

    // Mark prior tracks non-default if replacing original
    await prisma.subtitleTrack.updateMany({
      where: { projectId, isOriginal: true },
      data: { isDefault: false },
    });

    const track = await prisma.subtitleTrack.create({
      data: {
        projectId,
        transcriptId,
        languageCode: finalCode,
        languageLabel: finalLabel,
        isOriginal: true,
        isDefault: true,
        styleJson: JSON.stringify(DEFAULT_SUBTITLE_STYLE),
        segments: {
          create: result.segments.map((seg, idx) => ({
            index: idx,
            startTime: seg.startTime,
            endTime: seg.endTime,
            text: seg.text,
            speaker: seg.speaker || null,
            wordsJson: seg.words ? JSON.stringify(seg.words) : null,
          })),
        },
      },
    });

    await prisma.$transaction([
      prisma.transcript.update({
        where: { id: transcriptId },
        data: {
          status: "COMPLETED",
          progress: 100,
          provider: result.provider,
          stageLabel: `Finalizing Captions (${result.alignmentMethod})`,
          detectedLanguage: finalCode,
          fullText: result.fullText,
        },
      }),
      prisma.project.update({
        where: { id: projectId },
        data: {
          activeLanguage: track.languageCode,
          status: "READY",
        },
      }),
    ]);
  } catch (err) {
    if (err instanceof IntegrationNotConfiguredError) {
      await prisma.transcript.update({
        where: { id: transcriptId },
        data: {
          status: "REQUIRES_CONFIG",
          progress: 40,
          stageLabel: "Audio extracted — Transcription API key required",
          errorMessage: `${err.message} ${err.instructions}`,
        },
      });
      return;
    }

    const message =
      err instanceof Error ? err.message : "Transcription failed unexpectedly";
    const stageLabel =
      err instanceof AIProviderError && err.code === "RATE_LIMIT"
        ? "Provider rate limit / free-tier quota reached"
        : err instanceof AIProviderError
        ? "Transcription provider unavailable"
        : "Failed";
    await prisma.transcript.update({
      where: { id: transcriptId },
      data: {
        status: "FAILED",
        stageLabel,
        errorMessage: message,
      },
    });
  }
}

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
      mediaAssets: {
        where: { kind: "VIDEO" },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const parsed = generateSchema.safeParse(body);
  const languageHint = parsed.success ? parsed.data.languageHint : "auto";
  const segmentationMode: SegmentationMode = parsed.success
    ? parsed.data.segmentationMode
    : "sentence";
  const targetAsset = parsed.success && parsed.data.mediaAssetId
    ? project.mediaAssets.find((a) => a.id === parsed.data.mediaAssetId)
    : project.mediaAssets[0];

  if (!targetAsset) {
    return NextResponse.json(
      { error: "Upload a video first before generating subtitles." },
      { status: 400 }
    );
  }

  if (!targetAsset.hasAudio) {
    return NextResponse.json(
      { error: "This video does not appear to contain an audio track." },
      { status: 400 }
    );
  }

  const transcript = await prisma.transcript.create({
    data: {
      projectId: project.id,
      mediaAssetId: targetAsset.id,
      sourceLanguage: languageHint,
      status: "EXTRACTING_AUDIO",
      progress: 10,
      stageLabel: "Extracting Audio",
    },
  });

  // Fire and run asynchronously in background
  void runTranscriptionPipeline({
    transcriptId: transcript.id,
    projectId: project.id,
    userId: user.id,
    assetId: targetAsset.id,
    storageKey: targetAsset.storageKey,
    existingAudioKey: targetAsset.audioKey,
    languageHint,
    segmentationMode,
  });

  return NextResponse.json({ transcript }, { status: 202 });
}

