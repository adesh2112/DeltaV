import crypto from "crypto";
import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  attachDeviceCookie,
  resolveOrCreateDeviceHash,
} from "@/lib/entitlements";
import {
  extractWaveformPeaks,
  generateThumbnail,
  probeVideo,
} from "@/lib/ffmpeg";
import { createDefaultTimelineData } from "@/lib/presets";
import { getPlatformConfig } from "@/lib/pricing";
import {
  appendChunkToStorage,
  deleteFromStorage,
  getLocalStoragePath,
  saveBufferToStorage,
} from "@/lib/storage";

const ALLOWED_VIDEO_TYPES = new Set([
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-matroska",
  "video/x-m4v",
]);

const ALLOWED_AUDIO_TYPES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/mp4",
  "audio/aac",
  "audio/webm",
  "audio/ogg",
]);

const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
  "image/gif",
]);

function inferAspectRatio(
  width: number,
  height: number
): "16:9" | "9:16" | "1:1" | "4:5" {
  if (!width || !height) return "16:9";
  const ratio = width / height;
  if (ratio < 0.7) return "9:16";
  if (ratio < 0.9) return "4:5";
  if (ratio <= 1.15) return "1:1";
  return "16:9";
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let tempStorageKey: string | null = null;

  try {
    const [cfg, deviceInfo] = await Promise.all([
      getPlatformConfig(),
      resolveOrCreateDeviceHash(req),
    ]);
    if (deviceInfo.isNew) {
      await attachDeviceCookie(deviceInfo.signedToken);
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const kind = (formData.get("kind") as string) || "VIDEO";
    const projectId = (formData.get("projectId") as string) || null;
    const folderId = (formData.get("folderId") as string) || null;
    const projectTitle = (formData.get("title") as string) || "";

    const rawUploadId = (formData.get("uploadId") as string) || "";
    const uploadId = rawUploadId.replace(/[^a-zA-Z0-9_-]/g, "");
    const chunkIndex = Number(formData.get("chunkIndex") ?? 0);
    const totalChunks = Number(formData.get("totalChunks") ?? 1);
    const totalSizeHint = Number(formData.get("totalSize") ?? file.size);
    const originalName =
      (formData.get("fileName") as string) || file.name || "upload.mp4";
    const mimeType =
      (formData.get("mimeType") as string) ||
      file.type ||
      "application/octet-stream";

    const ext = path.extname(originalName).toLowerCase();
    const isVideoExt = [".mp4", ".mov", ".webm", ".mkv", ".m4v"].includes(ext);
    const isAudioExt = [".mp3", ".wav", ".m4a", ".aac", ".ogg"].includes(ext);
    const isImageExt = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"].includes(ext);

    if (kind === "VIDEO" && !ALLOWED_VIDEO_TYPES.has(mimeType) && !isVideoExt) {
      return NextResponse.json(
        { error: "Unsupported video format. Please upload MP4, MOV, or WebM." },
        { status: 400 }
      );
    }
    if (kind === "AUDIO" && !ALLOWED_AUDIO_TYPES.has(mimeType) && !isAudioExt) {
      return NextResponse.json(
        { error: "Unsupported audio format. Please upload MP3, WAV, or M4A." },
        { status: 400 }
      );
    }
    if (
      (kind === "IMAGE" || kind === "LOGO") &&
      !ALLOWED_IMAGE_TYPES.has(mimeType) &&
      !isImageExt
    ) {
      return NextResponse.json(
        { error: "Unsupported image format. Please upload PNG, JPG, or WebP." },
        { status: 400 }
      );
    }

    if (totalSizeHint > cfg.maxUploadMb * 1024 * 1024) {
      return NextResponse.json(
        { error: `File exceeds maximum upload limit of ${cfg.maxUploadMb} MB.` },
        { status: 413 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (
      user.storageUsedBytes + BigInt(buffer.byteLength) >
      user.storageLimitBytes
    ) {
      return NextResponse.json(
        {
          error:
            "Storage limit reached. Delete old exports or projects to free space.",
        },
        { status: 413 }
      );
    }

    const safeExt =
      ext || (kind === "VIDEO" ? ".mp4" : kind === "AUDIO" ? ".mp3" : ".png");
    const storageKey =
      totalChunks > 1 && uploadId
        ? `uploads/${user.id}/chunk-${uploadId}${safeExt}`
        : `uploads/${user.id}/${crypto.randomUUID()}${safeExt}`;
    tempStorageKey = storageKey;

    let localFilePath: string;
    if (totalChunks > 1) {
      if (chunkIndex === 0) {
        localFilePath = await saveBufferToStorage(storageKey, buffer, mimeType);
      } else {
        localFilePath = await appendChunkToStorage(storageKey, buffer);
      }

      if (chunkIndex < totalChunks - 1) {
        return NextResponse.json({
          chunkIndex,
          totalChunks,
          complete: false,
        });
      }
    } else {
      localFilePath = await saveBufferToStorage(storageKey, buffer, mimeType);
    }

    const stat = await fsp.stat(localFilePath);
    const sizeBytes = BigInt(stat.size);

    let durationSec = 0;
    let width: number | null = null;
    let height: number | null = null;
    let fps: number | null = null;
    let hasAudio = kind === "AUDIO";
    let codec: string | null = null;
    let thumbnailKey: string | null = null;
    let waveform: number[] = [];

    if (kind === "VIDEO" || kind === "AUDIO") {
      try {
        const probe = await probeVideo(localFilePath);
        durationSec = probe.durationSec;
        width = kind === "VIDEO" ? probe.width : null;
        height = kind === "VIDEO" ? probe.height : null;
        fps = kind === "VIDEO" ? probe.fps : null;
        hasAudio = probe.hasAudio;
        codec = probe.codec;
      } catch (probeErr) {
        console.error("ffprobe failed:", probeErr);
        await deleteFromStorage(storageKey);
        return NextResponse.json(
          {
            error:
              "Invalid or corrupted media file. Unable to read video/audio streams.",
          },
          { status: 400 }
        );
      }

      if (
        kind === "VIDEO" &&
        (!width || !height || !Number.isFinite(durationSec) || durationSec <= 0)
      ) {
        await deleteFromStorage(storageKey);
        return NextResponse.json(
          {
            error:
              "This file does not contain a valid playable video stream.",
          },
          { status: 400 }
        );
      }

      if (kind === "VIDEO") {
        thumbnailKey = `thumbnails/${user.id}/${crypto.randomUUID()}.jpg`;
        const thumbPath = getLocalStoragePath(thumbnailKey);
        try {
          await generateThumbnail(
            localFilePath,
            thumbPath,
            Math.min(1.5, Math.max(0.1, durationSec * 0.15))
          );
        } catch (thumbErr) {
          console.warn("Thumbnail generation failed:", thumbErr);
          if (!fs.existsSync(thumbPath)) thumbnailKey = null;
        }
      }

      if (hasAudio || kind === "AUDIO") {
        try {
          waveform = await extractWaveformPeaks(localFilePath, 140);
        } catch {
          waveform = [];
        }
      }
    }

    // Uploads and editing are always available; daily quota applies to successful video exports
    const entitlementConsumed = true;

    let targetProjectId = projectId;
    let createdProject = null;

    if (!targetProjectId && kind === "VIDEO") {
      const cleanTitle =
        projectTitle.trim() ||
        originalName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ") ||
        "Untitled Video";
      const aspectRatio = inferAspectRatio(width || 1920, height || 1080);

      createdProject = await prisma.project.create({
        data: {
          userId: user.id,
          folderId: folderId || null,
          title: cleanTitle,
          status: "READY",
          aspectRatio,
          durationSec,
          width: width || 1920,
          height: height || 1080,
          fps: fps || 30,
          activeLanguage: "en",
          entitlementConsumed,
          timelineData: JSON.stringify(createDefaultTimelineData()),
        },
      });
      targetProjectId = createdProject.id;

      // Record first project id on device entitlement if unset
      await prisma.deviceEntitlement.updateMany({
        where: { deviceHash: deviceInfo.deviceHash, firstProjectId: null },
        data: { firstProjectId: createdProject.id },
      });
    }

    const asset = await prisma.mediaAsset.create({
      data: {
        userId: user.id,
        projectId: targetProjectId,
        kind,
        filename: path.basename(storageKey),
        originalName,
        mimeType,
        sizeBytes,
        storageKey,
        durationSec,
        width,
        height,
        fps,
        hasAudio,
        codec,
        thumbnailKey,
        waveformJson: waveform.length > 0 ? JSON.stringify(waveform) : null,
      },
    });

    if (createdProject) {
      const timeline = createDefaultTimelineData(
        asset.id,
        durationSec,
        originalName
      );
      await prisma.project.update({
        where: { id: createdProject.id },
        data: {
          thumbnailUrl: thumbnailKey ? `/api/media/${asset.id}/thumbnail` : null,
          timelineData: JSON.stringify(timeline),
        },
      });
    } else if (targetProjectId && kind === "VIDEO") {
      const proj = await prisma.project.findFirst({
        where: { id: targetProjectId, userId: user.id },
      });
      if (proj && proj.durationSec === 0) {
        const timeline = createDefaultTimelineData(
          asset.id,
          durationSec,
          originalName
        );
        await prisma.project.update({
          where: { id: proj.id },
          data: {
            durationSec,
            width: width || 1920,
            height: height || 1080,
            fps: fps || 30,
            aspectRatio: inferAspectRatio(width || 1920, height || 1080),
            thumbnailUrl: thumbnailKey
              ? `/api/media/${asset.id}/thumbnail`
              : null,
            status: "READY",
            entitlementConsumed: true,
            timelineData: JSON.stringify(timeline),
          },
        });
      }
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        storageUsedBytes: { increment: sizeBytes },
      },
    });

    return NextResponse.json(
      {
        complete: true,
        projectId: targetProjectId,
        asset: {
          ...asset,
          sizeBytes: Number(asset.sizeBytes),
          waveform,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Upload error:", err);
    if (tempStorageKey) {
      await deleteFromStorage(tempStorageKey).catch(() => undefined);
    }
    return NextResponse.json(
      { error: "Video upload failed. Please try again." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const uploadId = (url.searchParams.get("uploadId") || "").replace(
    /[^a-zA-Z0-9_-]/g,
    ""
  );
  const ext = (url.searchParams.get("ext") || ".mp4").replace(
    /[^a-zA-Z0-9.]/g,
    ""
  );

  if (uploadId) {
    await deleteFromStorage(`uploads/${user.id}/chunk-${uploadId}${ext}`);
  }
  return NextResponse.json({ ok: true });
}
