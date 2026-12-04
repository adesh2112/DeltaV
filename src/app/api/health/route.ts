import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isS3StorageConfigured, isSupabaseStorageConfigured } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  let dbOk = false;
  let dbError: string | undefined;

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch (err) {
    dbError = err instanceof Error ? err.message : "Database unreachable";
  }

  const storageBackend = isS3StorageConfigured()
    ? "s3"
    : isSupabaseStorageConfigured()
    ? "supabase"
    : "local";

  const healthy = dbOk;
  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      service: "DeltaV by AIM",
      timestamp: new Date().toISOString(),
      latencyMs: Date.now() - startedAt,
      database: dbOk ? "connected" : "error",
      ...(dbError ? { dbError } : {}),
      storageBackend,
    },
    { status: healthy ? 200 : 503 }
  );
}
