import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { segmentsToSRT, segmentsToVTT } from "@/lib/utils";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string; trackId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, trackId } = await context.params;
  const url = new URL(req.url);
  const format = (url.searchParams.get("format") || "srt").toLowerCase();

  const project = await prisma.project.findFirst({
    where: { id, userId: user.id },
    select: { id: true, title: true },
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const track = await prisma.subtitleTrack.findFirst({
    where: { id: trackId, projectId: project.id },
    include: { segments: { orderBy: { index: "asc" } } },
  });
  if (!track) {
    return NextResponse.json({ error: "Subtitle track not found" }, { status: 404 });
  }

  const dtoSegments = track.segments.map((s) => ({
    id: s.id,
    index: s.index,
    startTime: s.startTime,
    endTime: s.endTime,
    text: s.text,
    speaker: s.speaker,
  }));

  const safeTitle = project.title.replace(/[^a-zA-Z0-9_-]+/g, "_");
  const content =
    format === "vtt" ? segmentsToVTT(dtoSegments) : segmentsToSRT(dtoSegments);
  const ext = format === "vtt" ? "vtt" : "srt";

  return new Response(content, {
    status: 200,
    headers: {
      "Content-Type":
        format === "vtt"
          ? "text/vtt; charset=utf-8"
          : "application/x-subrip; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeTitle}_${track.languageCode}.${ext}"`,
    },
  });
}

