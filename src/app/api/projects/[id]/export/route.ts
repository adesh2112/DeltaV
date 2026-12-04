import crypto from "crypto";
import fsp from "fs/promises";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  attachDeviceCookie,
  completeExportSlot,
  releaseExportSlot,
  reserveExportSlot,
  resolveOrCreateDeviceHash,
} from "@/lib/entitlements";
import {
  registerExportProcess,
  unregisterExportProcess,
} from "@/lib/exportJobs";
import { renderExportVideo } from "@/lib/ffmpeg";
import { DEFAULT_SUBTITLE_STYLE, type ExportResolution } from "@/lib/presets";
import { getPricingPlans } from "@/lib/pricing";
import {
  ensureLocalFileAvailable,
  getLocalStoragePath,
  saveBufferToStorage,
} from "@/lib/storage";
import {
  SubtitleSegmentDTO,
  SubtitleStyle,
  TimelineData,
} from "@/lib/types";
import { segmentsToSRT, segmentsToVTT } from "@/lib/utils";

const exportSchema = z.object({
  format: z.enum(["MP4", "MOV", "SRT", "VTT"]).default("MP4"),
  resolution: z.enum(["480p", "720p", "1080p", "2k", "4k"]).default("720p"),
  aspectRatio: z.enum(["16:9", "9:16", "1:1", "4:5"]).default("16:9"),
  fps: z.number().min(24).max(60).default(30),
  quality: z.enum(["draft", "standard", "high", "ultra"]).default("high"),
  codec: z.enum(["h264", "h265"]).default("h264"),
  subtitleTrackId: z.string().optional().nullable(),
  burnSubtitles: z.boolean().default(true),
  embedSubtitles: z.boolean().default(false),
  includeWatermark: z.boolean().default(false),
});

async function runExportRenderJob(params: {
  jobId: string;
  userId: string;
  deviceHash: string;
  todayKey: string;
  projectId: string;
  sourceStorageKey: string;
  format: "MP4" | "MOV";
  codec: "h264" | "h265";
  embedSubtitles: boolean;
  resolution: ExportResolution;
  aspectRatio: string;
  fps: number;
  quality: string;
  durationSec: number;
  hasSourceAudio?: boolean;
  timeline: TimelineData;
  segments: SubtitleSegmentDTO[];
  style: SubtitleStyle;
  burnSubtitles: boolean;
  includeWatermark: boolean;
}) {
  try {
    await prisma.exportJob.update({
      where: { id: params.jobId },
      data: {
        status: "RENDERING",
        progress: 5,
        stageLabel: "Preparing video pipeline",
      },
    });

    const sourceVideoPath = await ensureLocalFileAvailable(
      params.sourceStorageKey
    );
    const ext = params.format === "MOV" ? "mov" : "mp4";
    const outputKey = `exports/${params.userId}/${params.jobId}.${ext}`;
    const outputPath = getLocalStoragePath(outputKey);

    // Resolve any uploaded background audio assets on the timeline
    const resolvedAudioClips = await Promise.all(
      (params.timeline.audioClips || []).map(async (ac) => {
        if (!ac.mediaAssetId) return ac;
        const asset = await prisma.mediaAsset.findFirst({
          where: { id: ac.mediaAssetId, userId: params.userId },
          select: { storageKey: true },
        });
        if (!asset) return ac;
        const resolvedPath = await ensureLocalFileAvailable(
          asset.storageKey
        ).catch(() => undefined);
        return { ...ac, resolvedPath };
      })
    );

    // Resolve any uploaded sticker / image / GIF / PiP video overlay assets
    const resolvedOverlays = await Promise.all(
      (params.timeline.textOverlays || []).map(async (ov) => {
        const assetIdFromUrl =
          ov.stickerImageUrl?.match(/\/api\/media\/([^/?]+)/)?.[1] || null;
        const assetId = ov.stickerAssetId || assetIdFromUrl;
        if (!assetId) return ov;
        const asset = await prisma.mediaAsset.findFirst({
          where: { id: assetId, userId: params.userId },
          select: { storageKey: true },
        });
        if (!asset) return ov;
        const resolvedMediaPath = await ensureLocalFileAvailable(
          asset.storageKey
        ).catch(() => undefined);
        return { ...ov, resolvedMediaPath };
      })
    );

    let lastReported = 5;
    await renderExportVideo({
      sourceVideoPath,
      outputPath,
      format: params.format,
      codec: params.codec,
      embedSubtitles: params.embedSubtitles,
      resolution: params.resolution,
      aspectRatio: params.aspectRatio,
      fps: params.fps,
      quality: params.quality,
      durationSec: params.durationSec,
      hasSourceAudio: params.hasSourceAudio,
      videoClips: params.timeline.videoClips || [],
      audioClips: resolvedAudioClips,
      segments: params.segments,
      style: params.style,
      burnSubtitles: params.burnSubtitles,
      textOverlays: resolvedOverlays,
      effects: params.timeline.effects || [],
      transitions: params.timeline.transitions || [],
      colorAdjustments: params.timeline.colorAdjustments,
      audioEnhancement: params.timeline.audioEnhancement,
      reframe: params.timeline.reframe,
      includeWatermark: params.includeWatermark,
      onProcessSpawn: (proc) => registerExportProcess(params.jobId, proc),
      onProgress: (pct) => {
        if (pct >= lastReported + 8 || pct === 100) {
          lastReported = pct;
          void prisma.exportJob
            .updateMany({
              where: { id: params.jobId, status: "RENDERING" },
              data: {
                progress: pct,
                stageLabel:
                  pct < 95
                    ? "Encoding video & burning captions"
                    : `Finalizing ${params.format}`,
              },
            })
            .catch(() => undefined);
        }
      },
    });

    unregisterExportProcess(params.jobId);

    // Verify job was not cancelled right before completion
    const latest = await prisma.exportJob.findUnique({
      where: { id: params.jobId },
      select: { status: true },
    });
    if (!latest || latest.status === "CANCELLED") {
      await fsp.unlink(outputPath).catch(() => undefined);
      return;
    }

    const stat = await fsp.stat(outputPath);

    await completeExportSlot({
      userId: params.userId,
      deviceHash: params.deviceHash,
      exportJobId: params.jobId,
      projectId: params.projectId,
      outputKey,
      outputSizeBytes: BigInt(stat.size),
      durationSec: params.durationSec,
      todayKey: params.todayKey,
    });
  } catch (err) {
    unregisterExportProcess(params.jobId);
    const latest = await prisma.exportJob.findUnique({
      where: { id: params.jobId },
      select: { status: true },
    });
    if (latest?.status === "CANCELLED") {
      return;
    }
    console.error("Export render error:", err);
    await releaseExportSlot({
      userId: params.userId,
      exportJobId: params.jobId,
      status: "FAILED",
      stageLabel: "Render failed",
      errorMessage:
        err instanceof Error ? err.message : "Failed to render export",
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

  const deviceInfo = await resolveOrCreateDeviceHash(req);
  if (deviceInfo.isNew) {
    await attachDeviceCookie(deviceInfo.signedToken);
  }

  const { id } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id, userId: user.id },
    include: {
      mediaAssets: {
        where: { kind: "VIDEO" },
        orderBy: { createdAt: "asc" },
        take: 1,
      },
      subtitleTracks: {
        include: { segments: { orderBy: { index: "asc" } } },
      },
    },
  });

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const parsed = exportSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid export configuration" },
      { status: 400 }
    );
  }

  const opts = parsed.data;
  const selectedTrack = opts.subtitleTrackId
    ? project.subtitleTracks.find((t) => t.id === opts.subtitleTrackId)
    : project.subtitleTracks.find((t) => t.isDefault) ||
      project.subtitleTracks[0];

  const segments: SubtitleSegmentDTO[] = (selectedTrack?.segments || []).map(
    (s) => ({
      id: s.id,
      index: s.index,
      startTime: s.startTime,
      endTime: s.endTime,
      text: s.text,
    })
  );

  // Subtitle file exports (.SRT / .VTT) do not consume video export allowance
  if (opts.format === "SRT" || opts.format === "VTT") {
    if (segments.length === 0) {
      return NextResponse.json(
        { error: "No subtitles found to export." },
        { status: 400 }
      );
    }
    const content =
      opts.format === "VTT" ? segmentsToVTT(segments) : segmentsToSRT(segments);
    const key = `exports/${user.id}/${crypto.randomUUID()}.${opts.format.toLowerCase()}`;
    const buf = Buffer.from(content, "utf8");
    await saveBufferToStorage(key, buf, "text/plain; charset=utf-8");

    const job = await prisma.exportJob.create({
      data: {
        userId: user.id,
        projectId: project.id,
        format: opts.format,
        resolution: opts.resolution,
        aspectRatio: opts.aspectRatio,
        fps: opts.fps,
        quality: opts.quality,
        subtitleTrackId: selectedTrack?.id || null,
        burnSubtitles: false,
        includeWatermark: false,
        status: "COMPLETED",
        progress: 100,
        stageLabel: "Completed",
        outputStorageKey: key,
        outputSizeBytes: BigInt(buf.byteLength),
        durationSec: project.durationSec,
        completedAt: new Date(),
      },
    });

    return NextResponse.json({
      job: {
        ...job,
        outputSizeBytes: Number(job.outputSizeBytes),
      },
    });
  }

  const primaryVideo = project.mediaAssets[0];
  if (!primaryVideo) {
    return NextResponse.json(
      { error: "Upload a video before exporting MP4." },
      { status: 400 }
    );
  }

  // Server-side quota + resolution reservation (atomic concurrency guard)
  const reservation = await reserveExportSlot({
    userId: user.id,
    deviceHash: deviceInfo.deviceHash,
    requestedResolution: opts.resolution,
  });

  if (!reservation.allowed) {
    const pricing = await getPricingPlans();
    const status = reservation.code === "UPGRADE_REQUIRED" ? 403 : 402;
    return NextResponse.json(
      {
        code: reservation.code,
        error: reservation.error,
        resetTimeLabel: reservation.resetTimeLabel,
        upgradeUrl: "/pricing",
        plans: pricing.plans,
      },
      { status }
    );
  }

  const style: SubtitleStyle = {
    ...DEFAULT_SUBTITLE_STYLE,
    ...(selectedTrack?.styleJson ? JSON.parse(selectedTrack.styleJson) : {}),
  };

  const timeline = JSON.parse(project.timelineData || "{}") as TimelineData;

  const videoFormat = opts.format === "MOV" ? "MOV" : "MP4";
  const job = await prisma.exportJob.create({
    data: {
      userId: user.id,
      projectId: project.id,
      format: videoFormat,
      resolution: opts.resolution,
      aspectRatio: opts.aspectRatio,
      fps: opts.fps,
      quality: opts.quality,
      subtitleTrackId: selectedTrack?.id || null,
      burnSubtitles: opts.burnSubtitles,
      includeWatermark: opts.includeWatermark,
      status: "QUEUED",
      progress: 2,
      stageLabel: "Queued for rendering",
      durationSec: project.durationSec,
    },
  });

  void runExportRenderJob({
    jobId: job.id,
    userId: user.id,
    deviceHash: deviceInfo.deviceHash,
    todayKey: reservation.todayKey || "",
    projectId: project.id,
    sourceStorageKey: primaryVideo.storageKey,
    format: videoFormat,
    codec: opts.codec,
    embedSubtitles: opts.embedSubtitles,
    resolution: opts.resolution,
    aspectRatio: opts.aspectRatio,
    fps: opts.fps,
    quality: opts.quality,
    durationSec: primaryVideo.durationSec || project.durationSec,
    hasSourceAudio: primaryVideo.hasAudio,
    timeline,
    segments,
    style,
    burnSubtitles: opts.burnSubtitles,
    includeWatermark: opts.includeWatermark,
  });

  return NextResponse.json(
    {
      job: {
        ...job,
        outputSizeBytes: null,
      },
    },
    { status: 202 }
  );
}
