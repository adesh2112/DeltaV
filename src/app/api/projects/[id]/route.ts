import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { DEFAULT_SUBTITLE_STYLE } from "@/lib/presets";
import { deleteFromStorage } from "@/lib/storage";

const patchProjectSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  description: z.string().max(400).optional().nullable(),
  folderId: z.string().optional().nullable(),
  status: z.enum(["DRAFT", "PROCESSING", "READY", "EXPORTED"]).optional(),
  aspectRatio: z.enum(["16:9", "9:16", "1:1", "4:5"]).optional(),
  activeLanguage: z.string().max(20).optional(),
  subtitlePresetId: z.string().max(80).optional(),
  timelineData: z.unknown().optional(),
  aiMetadata: z.unknown().optional(),
});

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
    include: {
      folder: true,
      mediaAssets: {
        orderBy: { createdAt: "asc" },
      },
      transcripts: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      subtitleTracks: {
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
        include: {
          segments: {
            orderBy: { index: "asc" },
          },
        },
      },
      exportJobs: {
        orderBy: { createdAt: "desc" },
        take: 10,
      },
    },
  });

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  await prisma.project
    .update({
      where: { id: project.id },
      data: { lastOpenedAt: new Date() },
    })
    .catch(() => undefined);

  const [brandKits, customTemplates] = await Promise.all([
    prisma.brandKit.findMany({
      where: { userId: user.id },
      orderBy: { isDefault: "desc" },
    }),
    prisma.subtitleTemplate.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return NextResponse.json({
    project: {
      ...project,
      timelineData: JSON.parse(project.timelineData || "{}"),
      aiMetadata: JSON.parse(project.aiMetadata || "{}"),
      mediaAssets: project.mediaAssets.map((m) => ({
        ...m,
        sizeBytes: Number(m.sizeBytes),
        waveform: m.waveformJson ? JSON.parse(m.waveformJson) : [],
      })),
      subtitleTracks: project.subtitleTracks.map((t) => ({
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
      })),
      exportJobs: project.exportJobs.map((e) => ({
        ...e,
        outputSizeBytes: e.outputSizeBytes ? Number(e.outputSizeBytes) : null,
      })),
    },
    brandKits: brandKits.map((b) => ({
      ...b,
      subtitleStyle: b.subtitleStyleJson
        ? JSON.parse(b.subtitleStyleJson)
        : DEFAULT_SUBTITLE_STYLE,
    })),
    customTemplates: customTemplates.map((ct) => ({
      id: ct.id,
      name: ct.name,
      category: ct.category,
      previewText: ct.previewText,
      description: "Saved custom preset",
      style: {
        ...DEFAULT_SUBTITLE_STYLE,
        ...JSON.parse(ct.styleJson),
      },
    })),
  });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = await prisma.project.findFirst({
    where: { id, userId: user.id },
  });
  if (!existing) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const parsed = patchProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid update payload" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const data: Record<string, unknown> = {};
    if (d.title !== undefined) data.title = d.title;
    if (d.description !== undefined) data.description = d.description;
    if (d.folderId !== undefined) data.folderId = d.folderId;
    if (d.status !== undefined) data.status = d.status;
    if (d.aspectRatio !== undefined) data.aspectRatio = d.aspectRatio;
    if (d.activeLanguage !== undefined) data.activeLanguage = d.activeLanguage;
    if (d.subtitlePresetId !== undefined)
      data.subtitlePresetId = d.subtitlePresetId;
    if (d.timelineData !== undefined)
      data.timelineData = JSON.stringify(d.timelineData);
    if (d.aiMetadata !== undefined)
      data.aiMetadata = JSON.stringify(d.aiMetadata);

    const updated = await prisma.project.update({
      where: { id },
      data,
    });

    return NextResponse.json({
      ok: true,
      updatedAt: updated.updatedAt,
    });
  } catch (err) {
    console.error("Patch project error:", err);
    return NextResponse.json(
      { error: "Failed to save project" },
      { status: 500 }
    );
  }
}

export async function DELETE(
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
    include: {
      mediaAssets: true,
      exportJobs: true,
    },
  });

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  let freedBytes = BigInt(0);
  for (const asset of project.mediaAssets) {
    freedBytes += asset.sizeBytes;
    await deleteFromStorage(asset.storageKey);
    await deleteFromStorage(asset.thumbnailKey);
    await deleteFromStorage(asset.audioKey);
  }
  for (const job of project.exportJobs) {
    await deleteFromStorage(job.outputStorageKey);
  }

  await prisma.$transaction([
    prisma.project.delete({ where: { id } }),
    prisma.user.update({
      where: { id: user.id },
      data: {
        storageUsedBytes:
          user.storageUsedBytes > freedBytes
            ? user.storageUsedBytes - freedBytes
            : BigInt(0),
      },
    }),
  ]);

  return NextResponse.json({ ok: true });
}

