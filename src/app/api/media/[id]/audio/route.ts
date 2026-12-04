import fsp from "fs/promises";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { extractAudioForSTT } from "@/lib/ffmpeg";
import { ensureLocalFileAvailable, getLocalStoragePath } from "@/lib/storage";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const asset = await prisma.mediaAsset.findFirst({
    where: { id, userId: user.id },
  });

  if (!asset) {
    return NextResponse.json({ error: "Media not found" }, { status: 404 });
  }

  try {
    let audioKey = asset.audioKey;
    if (!audioKey) {
      const videoPath = await ensureLocalFileAvailable(asset.storageKey);
      audioKey = `audio/${user.id}/${asset.id}.mp3`;
      const outPath = getLocalStoragePath(audioKey);
      await extractAudioForSTT(videoPath, outPath);
      await prisma.mediaAsset.update({
        where: { id: asset.id },
        data: { audioKey },
      });
    }

    const audioPath = await ensureLocalFileAvailable(audioKey);
    const buf = await fsp.readFile(audioPath);

    return new Response(buf, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Disposition": `attachment; filename="${asset.originalName.replace(
          /\.[^.]+$/,
          ""
        )}.mp3"`,
      },
    });
  } catch (err) {
    console.error("Audio extract error:", err);
    return NextResponse.json(
      { error: "Unable to extract audio from this video." },
      { status: 500 }
    );
  }
}

