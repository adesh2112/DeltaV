import fsp from "fs/promises";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ensureLocalFileAvailable } from "@/lib/storage";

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

  if (!asset || !asset.thumbnailKey) {
    return NextResponse.json({ error: "Thumbnail not found" }, { status: 404 });
  }

  try {
    const thumbPath = await ensureLocalFileAvailable(asset.thumbnailKey);
    const buf = await fsp.readFile(thumbPath);
    return new Response(buf, {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch {
    return NextResponse.json({ error: "Thumbnail missing" }, { status: 404 });
  }
}

