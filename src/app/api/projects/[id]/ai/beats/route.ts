import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { extractAudioEnergyEnvelope } from "@/lib/ffmpeg";
import { ensureLocalFileAvailable } from "@/lib/storage";

export async function POST(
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
      mediaAssets: {
        where: { kind: { in: ["AUDIO", "VIDEO"] } },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const asset =
    project.mediaAssets.find((a) => a.kind === "AUDIO") ||
    project.mediaAssets.find((a) => a.hasAudio);

  if (!asset) {
    return NextResponse.json(
      { error: "Upload a video or audio track with sound first." },
      { status: 400 }
    );
  }

  const filePath = await ensureLocalFileAvailable(asset.storageKey);
  const frameMs = 40;
  const energies = await extractAudioEnergyEnvelope(
    filePath,
    0,
    Math.min(180, Math.max(2, asset.durationSec || project.durationSec || 15)),
    frameMs
  );

  if (energies.length < 5) {
    return NextResponse.json({ beats: [] });
  }

  const avg = energies.reduce((a, b) => a + b, 0) / energies.length;
  const max = Math.max(...energies);
  const threshold = avg + (max - avg) * 0.42;

  const beats: number[] = [];
  let lastBeat = -0.5;
  for (let i = 1; i < energies.length - 1; i++) {
    const t = Math.round(((i * frameMs) / 1000) * 100) / 100;
    const isLocalPeak =
      energies[i] > threshold &&
      energies[i] >= energies[i - 1] &&
      energies[i] >= energies[i + 1];
    if (isLocalPeak && t - lastBeat >= 0.45) {
      beats.push(t);
      lastBeat = t;
    }
  }

  return NextResponse.json({ beats: beats.slice(0, 60) });
}
