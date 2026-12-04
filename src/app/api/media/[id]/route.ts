import fs from "fs";
import fsp from "fs/promises";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ensureLocalFileAvailable, getLocalStoragePath } from "@/lib/storage";

export async function GET(
  req: Request,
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
    const filePath = await ensureLocalFileAvailable(asset.storageKey);
    const stat = await fsp.stat(filePath);
    const fileSize = stat.size;
    const rangeHeader = req.headers.get("range");

    if (rangeHeader) {
      const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
      const start = match ? parseInt(match[1], 10) : 0;
      const end =
        match && match[2]
          ? Math.min(parseInt(match[2], 10), fileSize - 1)
          : Math.min(start + 1024 * 1024 * 2 - 1, fileSize - 1);

      const chunkSize = end - start + 1;
      const stream = fs.createReadStream(filePath, { start, end });
      const webStream = new ReadableStream({
        start(controller) {
          stream.on("data", (chunk) => controller.enqueue(chunk));
          stream.on("end", () => controller.close());
          stream.on("error", (err) => controller.error(err));
        },
        cancel() {
          stream.destroy();
        },
      });

      return new Response(webStream, {
        status: 206,
        headers: {
          "Content-Range": `bytes ${start}-${end}/${fileSize}`,
          "Accept-Ranges": "bytes",
          "Content-Length": String(chunkSize),
          "Content-Type": asset.mimeType || "video/mp4",
          "Cache-Control": "private, max-age=3600",
        },
      });
    }

    const stream = fs.createReadStream(filePath);
    const webStream = new ReadableStream({
      start(controller) {
        stream.on("data", (chunk) => controller.enqueue(chunk));
        stream.on("end", () => controller.close());
        stream.on("error", (err) => controller.error(err));
      },
      cancel() {
        stream.destroy();
      },
    });

    return new Response(webStream, {
      status: 200,
      headers: {
        "Content-Length": String(fileSize),
        "Accept-Ranges": "bytes",
        "Content-Type": asset.mimeType || "video/mp4",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    console.error("Media stream error:", err);
    return NextResponse.json({ error: "Media file unavailable" }, { status: 404 });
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
  const asset = await prisma.mediaAsset.findFirst({
    where: { id, userId: user.id },
  });

  if (!asset) {
    return NextResponse.json({ error: "Media not found" }, { status: 404 });
  }

  const filePath = getLocalStoragePath(asset.storageKey);
  await fsp.unlink(filePath).catch(() => undefined);

  await prisma.mediaAsset.delete({ where: { id: asset.id } });
  if (asset.sizeBytes > 0) {
    await prisma.user
      .update({
        where: { id: user.id },
        data: {
          storageUsedBytes: {
            decrement: asset.sizeBytes,
          },
        },
      })
      .catch(() => undefined);
  }

  return NextResponse.json({ deleted: true, id: asset.id });
}

