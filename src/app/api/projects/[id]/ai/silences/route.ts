import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { detectSilences } from "@/lib/ffmpeg";
import { ensureLocalFileAvailable } from "@/lib/storage";

const silenceSchema = z.object({
  noiseDb: z.number().min(-60).max(-10).default(-30),
  minDurationSec: z.number().min(0.2).max(5).default(0.6),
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
      { error: "Upload a video before running silence detection." },
      { status: 400 }
    );
  }

  const parsed = silenceSchema.safeParse(await req.json().catch(() => ({})));
  const { noiseDb, minDurationSec } = parsed.success
    ? parsed.data
    : { noiseDb: -30, minDurationSec: 0.6 };

  try {
    const videoPath = await ensureLocalFileAvailable(
      project.mediaAssets[0].storageKey
    );
    const silences = await detectSilences(videoPath, noiseDb, minDurationSec);

    const aiMeta = JSON.parse(project.aiMetadata || "{}");
    aiMeta.silences = silences;
    await prisma.project.update({
      where: { id: project.id },
      data: { aiMetadata: JSON.stringify(aiMeta) },
    });

    return NextResponse.json({ silences });
  } catch (err) {
    console.error("Silence detection error:", err);
    return NextResponse.json(
      { error: "Silence detection failed on this media file." },
      { status: 500 }
    );
  }
}

