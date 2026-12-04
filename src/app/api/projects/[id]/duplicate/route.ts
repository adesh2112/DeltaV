import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const source = await prisma.project.findFirst({
    where: { id, userId: user.id },
    include: {
      mediaAssets: true,
      subtitleTracks: {
        include: { segments: { orderBy: { index: "asc" } } },
      },
    },
  });

  if (!source) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const duplicated = await prisma.$transaction(async (tx) => {
    const copy = await tx.project.create({
      data: {
        userId: user.id,
        folderId: source.folderId,
        title: `${source.title} (Copy)`,
        description: source.description,
        status: source.status === "EXPORTED" ? "READY" : source.status,
        aspectRatio: source.aspectRatio,
        durationSec: source.durationSec,
        width: source.width,
        height: source.height,
        fps: source.fps,
        thumbnailUrl: source.thumbnailUrl,
        activeLanguage: source.activeLanguage,
        subtitlePresetId: source.subtitlePresetId,
        timelineData: source.timelineData,
        aiMetadata: source.aiMetadata,
      },
    });

    const assetMap = new Map<string, string>();
    for (const m of source.mediaAssets) {
      const clonedAsset = await tx.mediaAsset.create({
        data: {
          userId: user.id,
          projectId: copy.id,
          kind: m.kind,
          filename: m.filename,
          originalName: m.originalName,
          mimeType: m.mimeType,
          sizeBytes: m.sizeBytes,
          storageKey: m.storageKey,
          durationSec: m.durationSec,
          width: m.width,
          height: m.height,
          fps: m.fps,
          hasAudio: m.hasAudio,
          codec: m.codec,
          thumbnailKey: m.thumbnailKey,
          audioKey: m.audioKey,
          waveformJson: m.waveformJson,
        },
      });
      assetMap.set(m.id, clonedAsset.id);
    }

    // Remap videoClip/audioClip mediaAssetId references inside copied timelineData
    try {
      const tl = JSON.parse(copy.timelineData || "{}");
      if (Array.isArray(tl.videoClips)) {
        tl.videoClips = tl.videoClips.map((c: Record<string, unknown>) => ({
          ...c,
          mediaAssetId: assetMap.get(String(c.mediaAssetId)) || c.mediaAssetId,
        }));
      }
      if (Array.isArray(tl.audioClips)) {
        tl.audioClips = tl.audioClips.map((a: Record<string, unknown>) => ({
          ...a,
          mediaAssetId: a.mediaAssetId
            ? assetMap.get(String(a.mediaAssetId)) || a.mediaAssetId
            : a.mediaAssetId,
        }));
      }
      await tx.project.update({
        where: { id: copy.id },
        data: { timelineData: JSON.stringify(tl) },
      });
    } catch {
      // ignore invalid JSON
    }

    for (const tr of source.subtitleTracks) {
      await tx.subtitleTrack.create({
        data: {
          projectId: copy.id,
          languageCode: tr.languageCode,
          languageLabel: tr.languageLabel,
          isOriginal: tr.isOriginal,
          isDefault: tr.isDefault,
          styleJson: tr.styleJson,
          segments: {
            create: tr.segments.map((s) => ({
              index: s.index,
              startTime: s.startTime,
              endTime: s.endTime,
              text: s.text,
              wordsJson: s.wordsJson,
              speaker: s.speaker,
              confidence: s.confidence,
            })),
          },
        },
      });
    }

    return copy;
  });

  return NextResponse.json({ project: duplicated }, { status: 201 });
}
