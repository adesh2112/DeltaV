import fs from "fs";
import fsp from "fs/promises";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ensureLocalFileAvailable } from "@/lib/storage";

export async function GET(
  _req: Request,
  context: { params: Promise<{ jobId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { jobId } = await context.params;
  const job = await prisma.exportJob.findFirst({
    where: { id: jobId, userId: user.id },
    include: { project: { select: { title: true } } },
  });

  if (!job || !job.outputStorageKey || job.status !== "COMPLETED") {
    return NextResponse.json(
      { error: "Export file not ready yet." },
      { status: 404 }
    );
  }

  try {
    const filePath = await ensureLocalFileAvailable(job.outputStorageKey);
    const stat = await fsp.stat(filePath);
    const safeTitle = job.project.title.replace(/[^a-zA-Z0-9_-]+/g, "_");
    const ext = job.format.toLowerCase();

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
        "Content-Length": String(stat.size),
        "Content-Type":
          ext === "mp4"
            ? "video/mp4"
            : ext === "mov"
            ? "video/quicktime"
            : ext === "vtt"
            ? "text/vtt; charset=utf-8"
            : "application/x-subrip; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeTitle}_${job.resolution}.${ext}"`,
      },
    });
  } catch {
    return NextResponse.json({ error: "Export file missing" }, { status: 404 });
  }
}

