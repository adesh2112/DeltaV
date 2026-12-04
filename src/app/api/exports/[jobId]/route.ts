import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { releaseExportSlot } from "@/lib/entitlements";
import { cancelExportProcess } from "@/lib/exportJobs";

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
  });

  if (!job) {
    return NextResponse.json({ error: "Export job not found" }, { status: 404 });
  }

  return NextResponse.json({
    job: {
      ...job,
      outputSizeBytes: job.outputSizeBytes ? Number(job.outputSizeBytes) : null,
    },
  });
}

export async function DELETE(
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
  });

  if (!job) {
    return NextResponse.json({ error: "Export job not found" }, { status: 404 });
  }

  if (job.status === "QUEUED" || job.status === "RENDERING") {
    cancelExportProcess(jobId);
    await releaseExportSlot({
      userId: user.id,
      exportJobId: jobId,
      status: "CANCELLED",
      stageLabel: "Cancelled by user",
      errorMessage: "Export cancelled. No export allowance consumed.",
    });
  }

  const updated = await prisma.exportJob.findUnique({ where: { id: jobId } });
  return NextResponse.json({
    ok: true,
    job: updated
      ? {
          ...updated,
          outputSizeBytes: updated.outputSizeBytes
            ? Number(updated.outputSizeBytes)
            : null,
        }
      : null,
  });
}
