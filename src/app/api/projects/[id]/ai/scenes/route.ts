import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { detectScenes } from "@/lib/ffmpeg";
import { ensureLocalFileAvailable } from "@/lib/storage";

const sceneSchema = z.object({
  threshold: z.number().min(0.1).max(0.8).default(0.32),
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
      mediaAssets: {
        where: { kind: "VIDEO" },
        orderBy: { createdAt: "asc" },
        take: 1,
      },
    },
  });

  if (!project || !project.mediaAssets[0]) {
    return NextResponse.json(
      { error: "Upload a video before running scene detection." },
      { status: 400 }
    );
  }

  const parsed = sceneSchema.safeParse(await req.json().catch(() => ({})));
  const threshold = parsed.success ? parsed.data.threshold : 0.32;

  try {
    const videoPath = await ensureLocalFileAvailable(
      project.mediaAssets[0].storageKey
    );
    const scenes = await detectScenes(videoPath, threshold);
    return NextResponse.json({ scenes });
  } catch (err) {
    console.error("Scene detection error:", err);
    return NextResponse.json(
      { error: "Scene detection failed on this media file." },
      { status: 500 }
    );
  }
}
