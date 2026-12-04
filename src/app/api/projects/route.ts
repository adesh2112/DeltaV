import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { createDefaultTimelineData } from "@/lib/presets";

const createProjectSchema = z.object({
  title: z.string().min(1).max(120).default("Untitled Project"),
  description: z.string().max(400).optional(),
  folderId: z.string().optional().nullable(),
  aspectRatio: z.enum(["16:9", "9:16", "1:1", "4:5"]).default("16:9"),
});

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const search = url.searchParams.get("q")?.trim() || "";
  const status = url.searchParams.get("status") || "ALL";
  const folderId = url.searchParams.get("folderId") || "ALL";

  const where: Record<string, unknown> = { userId: user.id };
  if (status && status !== "ALL") where.status = status;
  if (folderId && folderId !== "ALL") {
    where.folderId = folderId === "UNFILED" ? null : folderId;
  }
  if (search) {
    where.title = { contains: search };
  }

  const [projects, folders, recentExports] = await Promise.all([
    prisma.project.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      include: {
        folder: true,
        mediaAssets: {
          take: 1,
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            originalName: true,
            sizeBytes: true,
            durationSec: true,
            width: true,
            height: true,
            fps: true,
            hasAudio: true,
            thumbnailKey: true,
          },
        },
        subtitleTracks: {
          select: {
            id: true,
            languageCode: true,
            languageLabel: true,
            _count: { select: { segments: true } },
          },
        },
        exportJobs: {
          take: 3,
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            format: true,
            resolution: true,
            status: true,
            createdAt: true,
          },
        },
      },
    }),
    prisma.folder.findMany({
      where: { userId: user.id },
      orderBy: { name: "asc" },
      include: { _count: { select: { projects: true } } },
    }),
    prisma.exportJob.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 10,
      include: {
        project: { select: { id: true, title: true } },
      },
    }),
  ]);

  return NextResponse.json({
    projects: projects.map((p) => ({
      ...p,
      mediaAssets: p.mediaAssets.map((m) => ({
        ...m,
        sizeBytes: Number(m.sizeBytes),
      })),
    })),
    folders,
    recentExports: recentExports.map((e) => ({
      ...e,
      outputSizeBytes: e.outputSizeBytes ? Number(e.outputSizeBytes) : null,
    })),
    storage: {
      usedBytes: Number(user.storageUsedBytes),
      limitBytes: Number(user.storageLimitBytes),
    },
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = createProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid project data" },
        { status: 400 }
      );
    }

    const project = await prisma.project.create({
      data: {
        userId: user.id,
        title: parsed.data.title,
        description: parsed.data.description,
        folderId: parsed.data.folderId || null,
        aspectRatio: parsed.data.aspectRatio,
        timelineData: JSON.stringify(createDefaultTimelineData()),
      },
    });

    return NextResponse.json({ project }, { status: 201 });
  } catch (err) {
    console.error("Create project error:", err);
    return NextResponse.json(
      { error: "Failed to create project" },
      { status: 500 }
    );
  }
}

