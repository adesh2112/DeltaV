import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getPlatformConfig } from "@/lib/pricing";
import { hasPermission } from "@/lib/rbac";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "VIEW_ADMIN_PANEL")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (user.role === "OWNER" && !user.sessionMfaVerified) {
    return NextResponse.json(
      { error: "Owner MFA verification required." },
      { status: 403 }
    );
  }

  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [
    totalUsers,
    newRegistrations,
    activeSessionsCount,
    freeUsers,
    paidMonthly,
    paidYearly,
    cancellations,
    totalMedia,
    totalTranscripts,
    completedTranscripts,
    totalExports,
    failedExports,
    failedTranscripts,
    storageAgg,
    paidTransactions,
    users,
    transactions,
    auditLogs,
    backups,
    cfg,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
    prisma.userSession.count({
      where: { revokedAt: null, lastActiveAt: { gte: sevenDaysAgo } },
    }),
    prisma.user.count({ where: { plan: "FREE" } }),
    prisma.user.count({
      where: { plan: "CREATOR_MONTHLY", subscriptionStatus: "ACTIVE" },
    }),
    prisma.user.count({
      where: { plan: "CREATOR_YEARLY", subscriptionStatus: "ACTIVE" },
    }),
    prisma.user.count({ where: { subscriptionStatus: "CANCELLED" } }),
    prisma.mediaAsset.count({ where: { kind: "VIDEO" } }),
    prisma.transcript.count(),
    prisma.transcript.count({ where: { status: "COMPLETED" } }),
    prisma.exportJob.count(),
    prisma.exportJob.count({ where: { status: "FAILED" } }),
    prisma.transcript.count({ where: { status: "FAILED" } }),
    prisma.user.aggregate({ _sum: { storageUsedBytes: true } }),
    prisma.subscriptionTransaction.findMany({
      where: { status: "PAID" },
      select: { amount: true, currency: true, plan: true, createdAt: true },
    }),
    prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        plan: true,
        subscriptionStatus: true,
        editsLimit: true,
        editsUsed: true,
        freeEditsUsed: true,
        isSuspended: true,
        mfaEnabled: true,
        storageUsedBytes: true,
        createdAt: true,
      },
    }),
    hasPermission(user, "MANAGE_PRICING") || user.role === "OWNER"
      ? prisma.subscriptionTransaction.findMany({
          orderBy: { createdAt: "desc" },
          take: 50,
          include: {
            user: { select: { email: true, name: true } },
          },
        })
      : Promise.resolve([]),
    hasPermission(user, "VIEW_AUDIT_LOGS")
      ? prisma.auditLog.findMany({
          orderBy: { createdAt: "desc" },
          take: 60,
        })
      : Promise.resolve([]),
    hasPermission(user, "MANAGE_BACKUPS")
      ? prisma.databaseBackup.findMany({
          orderBy: { createdAt: "desc" },
          take: 25,
        })
      : Promise.resolve([]),
    getPlatformConfig(),
  ]);

  const monthlyRevenueInr = paidTransactions
    .filter((t) => t.currency === "INR" && t.createdAt >= thirtyDaysAgo)
    .reduce((acc, t) => acc + t.amount, 0);
  const annualRevenueInr = paidTransactions
    .filter((t) => t.currency === "INR")
    .reduce((acc, t) => acc + t.amount, 0);

  return NextResponse.json({
    actorRole: user.role,
    stats: {
      totalUsers,
      activeUsers: activeSessionsCount,
      newRegistrations,
      freeUsers,
      paidSubscribers: paidMonthly + paidYearly,
      paidMonthly,
      paidYearly,
      cancellations,
      monthlyRevenueInr,
      annualRevenueInr,
      videosUploaded: totalMedia,
      aiTranscriptionsTotal: totalTranscripts,
      aiTranscriptionsCompleted: completedTranscripts,
      exportsTotal: totalExports,
      failedJobs: failedExports + failedTranscripts,
      storageUsedBytes: Number(storageAgg._sum.storageUsedBytes || BigInt(0)),
      systemHealth: {
        database: "healthy",
        ffmpeg: "ready",
        storage: "online",
      },
    },
    users: users.map((u) => ({
      ...u,
      storageUsedBytes: Number(u.storageUsedBytes),
    })),
    transactions,
    auditLogs,
    backups: backups.map((b) => ({
      ...b,
      sizeBytes: Number(b.sizeBytes),
    })),
    // Never return raw secrets; only OWNER sees gateway key IDs and masked status
    config: {
      monthlyPriceInr: cfg.monthlyPriceInr,
      sixMonthPriceInr: cfg.sixMonthPriceInr,
      yearlyPriceInr: cfg.yearlyPriceInr,
      monthlyPriceUsd: cfg.monthlyPriceUsd,
      sixMonthPriceUsd: cfg.sixMonthPriceUsd,
      yearlyPriceUsd: cfg.yearlyPriceUsd,
      freeEditsLimit: cfg.freeEditsLimit,
      monthlyEditsLimit: cfg.monthlyEditsLimit,
      sixMonthEditsLimit: cfg.sixMonthEditsLimit,
      yearlyEditsLimit: cfg.yearlyEditsLimit,
      maintenanceMode: cfg.maintenanceMode,
      registrationsEnabled: cfg.registrationsEnabled,
      freeTrialEnabled: cfg.freeTrialEnabled,
      maxUploadMb: cfg.maxUploadMb,
      ...(user.role === "OWNER"
        ? {
            paymentProvider: cfg.paymentProvider,
            paymentKeyId: cfg.paymentKeyId || "",
            paymentSecretConfigured: Boolean(cfg.paymentSecretEnc),
            systemSttBaseUrl: cfg.systemSttBaseUrl || "https://api.openai.com/v1",
            systemSttModel: cfg.systemSttModel || "whisper-1",
            systemSttConfigured: Boolean(cfg.systemSttKeyEnc),
            systemLlmBaseUrl: cfg.systemLlmBaseUrl || "https://api.openai.com/v1",
            systemLlmModel: cfg.systemLlmModel || "gpt-4o-mini",
            systemLlmConfigured: Boolean(cfg.systemLlmKeyEnc),
          }
        : {}),
    },
  });
}

