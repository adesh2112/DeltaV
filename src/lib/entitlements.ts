import crypto from "crypto";
import { cookies } from "next/headers";
import { prisma } from "./db";
import {
  getPlatformConfig,
  isOwnerOrLifetime,
  isPaidSubscriptionActive,
} from "./pricing";

export const DEVICE_COOKIE = "deltav_device";

function getSigningSecret(): string {
  return (
    process.env.AUTH_SECRET || "deltav-aim-dev-secret-change-in-production"
  );
}

function signDeviceId(deviceId: string): string {
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(deviceId)
    .digest("hex")
    .slice(0, 24);
  return `${deviceId}.${sig}`;
}

export function verifySignedDeviceToken(
  signed: string | undefined | null
): string | null {
  if (!signed || !signed.includes(".")) return null;
  const [id, sig] = signed.split(".");
  if (!id || !sig || id.length < 16) return null;
  const expected = crypto
    .createHmac("sha256", getSigningSecret())
    .update(id)
    .digest("hex")
    .slice(0, 24);
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  return id;
}

export function hashDeviceIdentifier(deviceId: string): string {
  return crypto
    .createHash("sha256")
    .update(`${deviceId}|${getSigningSecret()}`)
    .digest("hex");
}

export function computeSoftClusterHash(req?: Request): string | null {
  if (!req) return null;
  const ua = req.headers.get("user-agent") || "";
  const lang = req.headers.get("accept-language") || "";
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local";
  if (!ua) return null;
  return crypto
    .createHash("sha256")
    .update(`${ua.slice(0, 120)}|${lang.slice(0, 32)}|${ip}`)
    .digest("hex")
    .slice(0, 32);
}

export async function resolveOrCreateDeviceHash(req?: Request): Promise<{
  deviceHash: string;
  signedToken: string;
  isNew: boolean;
}> {
  const cookieStore = await cookies();
  const cookieToken = cookieStore.get(DEVICE_COOKIE)?.value;
  const headerToken = req?.headers.get("x-deltav-device") || null;

  const verifiedId =
    verifySignedDeviceToken(cookieToken) || verifySignedDeviceToken(headerToken);

  if (verifiedId) {
    return {
      deviceHash: hashDeviceIdentifier(verifiedId),
      signedToken: signDeviceId(verifiedId),
      isNew: false,
    };
  }

  const newId = crypto.randomUUID();
  const signedToken = signDeviceId(newId);
  return {
    deviceHash: hashDeviceIdentifier(newId),
    signedToken,
    isNew: true,
  };
}

export async function attachDeviceCookie(signedToken: string) {
  const cookieStore = await cookies();
  cookieStore.set(DEVICE_COOKIE, signedToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365 * 2,
  });
}

export interface DailyQuotaWindow {
  todayKey: string;
  timezone: string;
  timezoneShort: string;
  resetAtIso: string;
  resetTimeLabel: string;
}

export function getDailyQuotaWindow(
  timezone = "Asia/Kolkata",
  nowDate = new Date()
): DailyQuotaWindow {
  const safeTz = timezone || "Asia/Kolkata";
  const dateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(nowDate);

  const year = dateParts.find((p) => p.type === "year")?.value || "2026";
  const month = dateParts.find((p) => p.type === "month")?.value || "01";
  const day = dateParts.find((p) => p.type === "day")?.value || "01";
  const todayKey = `${year}-${month}-${day}`;

  const tzPart =
    new Intl.DateTimeFormat("en-US", {
      timeZone: safeTz,
      timeZoneName: "short",
    })
      .formatToParts(nowDate)
      .find((p) => p.type === "timeZoneName")?.value || safeTz;

  // Compute exact UTC timestamp of the next midnight in safeTz by scanning forward in 15-min steps
  let probeMs = nowDate.getTime() + 60 * 1000;
  for (let i = 0; i < 100; i++) {
    const k = new Intl.DateTimeFormat("en-CA", {
      timeZone: safeTz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(probeMs));
    if (k !== todayKey) {
      // Refine down to minute precision
      let lo = probeMs - 15 * 60 * 1000;
      let hi = probeMs;
      while (hi - lo > 60 * 1000) {
        const mid = Math.floor((lo + hi) / 2);
        const mk = new Intl.DateTimeFormat("en-CA", {
          timeZone: safeTz,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(mid));
        if (mk === todayKey) lo = mid;
        else hi = mid;
      }
      probeMs = hi;
      break;
    }
    probeMs += 15 * 60 * 1000;
  }

  const resetDate = new Date(probeMs);
  const resetTimeLabel = `12:00 AM ${tzPart} (${safeTz})`;

  return {
    todayKey,
    timezone: safeTz,
    timezoneShort: tzPart,
    resetAtIso: resetDate.toISOString(),
    resetTimeLabel,
  };
}

export interface AllowanceSummary {
  plan: string;
  planLabel: string;
  subscriptionStatus: string;
  isOwnerOrLifetime: boolean;
  isPaid: boolean;
  editsLimit: number;
  editsUsed: number;
  editsRemaining: number;
  dailyExportsLimit: number;
  dailyExportsUsed: number;
  dailyExportsRemaining: number;
  activeExportCount: number;
  maxResolution: "720p" | "1080p" | "4k";
  timezone: string;
  timezoneShort: string;
  resetAtIso: string;
  resetTimeLabel: string;
  canUploadAndEdit: boolean;
  canExportVideo: boolean;
  showUpgradePrompt: boolean;
  ownerVerificationPending: boolean;
}

export async function getUserAllowanceSummary(
  userId: string,
  deviceHash: string
): Promise<AllowanceSummary> {
  const [user, cfg, device] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    getPlatformConfig(),
    prisma.deviceEntitlement.findUnique({ where: { deviceHash } }),
  ]);

  const tz = cfg.quotaTimezone || process.env.APP_TIMEZONE || "Asia/Kolkata";
  const windowInfo = getDailyQuotaWindow(tz);
  const dailyLimit = cfg.dailyFreeExportsLimit || 2;

  if (!user) {
    return {
      plan: "FREE",
      planLabel: "Free Plan",
      subscriptionStatus: "INACTIVE",
      isOwnerOrLifetime: false,
      isPaid: false,
      editsLimit: dailyLimit,
      editsUsed: dailyLimit,
      editsRemaining: 0,
      dailyExportsLimit: dailyLimit,
      dailyExportsUsed: dailyLimit,
      dailyExportsRemaining: 0,
      activeExportCount: 0,
      maxResolution: "720p",
      timezone: windowInfo.timezone,
      timezoneShort: windowInfo.timezoneShort,
      resetAtIso: windowInfo.resetAtIso,
      resetTimeLabel: windowInfo.resetTimeLabel,
      canUploadAndEdit: false,
      canExportVideo: false,
      showUpgradePrompt: true,
      ownerVerificationPending: false,
    };
  }

  const expectedOwnerEmail = (
    process.env.OWNER_EMAIL ||
    cfg.ownerEmail ||
    "admakasare1234@gmail.com"
  )
    .trim()
    .toLowerCase();

  const ownerVerificationPending =
    !cfg.ownerLocked &&
    user.email.toLowerCase() === expectedOwnerEmail &&
    user.role !== "OWNER";

  // 1. Permanent Owner / Lifetime Access — NO limits, NO upgrade prompts
  if (isOwnerOrLifetime(user)) {
    return {
      plan: "LIFETIME_OWNER",
      planLabel: "Owner • Lifetime Access",
      subscriptionStatus: "ACTIVE",
      isOwnerOrLifetime: true,
      isPaid: true,
      editsLimit: 999999,
      editsUsed: user.editsUsed,
      editsRemaining: 999999,
      dailyExportsLimit: 999999,
      dailyExportsUsed: 0,
      dailyExportsRemaining: 999999,
      activeExportCount: user.activeExportCount,
      maxResolution: "4k",
      timezone: windowInfo.timezone,
      timezoneShort: windowInfo.timezoneShort,
      resetAtIso: windowInfo.resetAtIso,
      resetTimeLabel: windowInfo.resetTimeLabel,
      canUploadAndEdit: true,
      canExportVideo: true,
      showUpgradePrompt: false,
      ownerVerificationPending: false,
    };
  }

  // 2. Active Paid Creator Subscription
  if (isPaidSubscriptionActive(user)) {
    const limit =
      user.editsLimit > 0
        ? user.editsLimit
        : user.plan === "CREATOR_YEARLY"
        ? cfg.yearlyEditsLimit
        : user.plan === "CREATOR_SIX_MONTH"
        ? cfg.sixMonthEditsLimit
        : cfg.monthlyEditsLimit;
    const remaining = Math.max(0, limit - user.editsUsed);

    return {
      plan: user.plan,
      planLabel:
        user.plan === "CREATOR_YEARLY"
          ? "Yearly"
          : user.plan === "CREATOR_SIX_MONTH"
          ? "6 Months"
          : "Monthly",
      subscriptionStatus: user.subscriptionStatus,
      isOwnerOrLifetime: false,
      isPaid: true,
      editsLimit: limit,
      editsUsed: user.editsUsed,
      editsRemaining: remaining,
      dailyExportsLimit: limit,
      dailyExportsUsed: user.editsUsed,
      dailyExportsRemaining: remaining,
      activeExportCount: user.activeExportCount,
      maxResolution: "4k",
      timezone: windowInfo.timezone,
      timezoneShort: windowInfo.timezoneShort,
      resetAtIso: windowInfo.resetAtIso,
      resetTimeLabel: windowInfo.resetTimeLabel,
      canUploadAndEdit: true,
      canExportVideo: remaining > 0,
      showUpgradePrompt: remaining <= 0,
      ownerVerificationPending,
    };
  }

  // 3. Free Plan — 2 successful video exports per day (resets daily at configured timezone midnight)
  const userDailyUsed =
    user.dailyQuotaDate === windowInfo.todayKey ? user.dailyExportsUsed : 0;
  const deviceDailyUsed =
    device && device.dailyQuotaDate === windowInfo.todayKey
      ? device.freeEditsUsed
      : 0;
  const effectiveDailyUsed = Math.max(userDailyUsed, deviceDailyUsed);
  const dailyRemaining = Math.max(0, dailyLimit - effectiveDailyUsed);

  return {
    plan: "FREE",
    planLabel: "Free Plan",
    subscriptionStatus: "INACTIVE",
    isOwnerOrLifetime: false,
    isPaid: false,
    editsLimit: dailyLimit,
    editsUsed: effectiveDailyUsed,
    editsRemaining: dailyRemaining,
    dailyExportsLimit: dailyLimit,
    dailyExportsUsed: effectiveDailyUsed,
    dailyExportsRemaining: dailyRemaining,
    activeExportCount: user.activeExportCount,
    maxResolution: "720p",
    timezone: windowInfo.timezone,
    timezoneShort: windowInfo.timezoneShort,
    resetAtIso: windowInfo.resetAtIso,
    resetTimeLabel: windowInfo.resetTimeLabel,
    canUploadAndEdit: true, // Free users can always edit and preview!
    canExportVideo: dailyRemaining > 0,
    showUpgradePrompt: dailyRemaining <= 0 && !ownerVerificationPending,
    ownerVerificationPending,
  };
}

export async function reserveExportSlot(params: {
  userId: string;
  deviceHash: string;
  requestedResolution: "480p" | "720p" | "1080p" | "2k" | "4k";
}): Promise<{
  allowed: boolean;
  code?: string;
  error?: string;
  resetTimeLabel?: string;
  todayKey?: string;
}> {
  const cfg = await getPlatformConfig();
  const tz = cfg.quotaTimezone || process.env.APP_TIMEZONE || "Asia/Kolkata";
  const windowInfo = getDailyQuotaWindow(tz);
  const dailyLimit = cfg.dailyFreeExportsLimit || 2;

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: params.userId } });
    if (!user) {
      return { allowed: false, code: "UNAUTHORIZED", error: "Unauthorized" };
    }
    if (user.isSuspended) {
      return {
        allowed: false,
        code: "ACCOUNT_SUSPENDED",
        error: "This account is suspended.",
      };
    }

    // 1. Owner / Lifetime Access: unlimited exports at any resolution
    if (isOwnerOrLifetime(user)) {
      return { allowed: true, todayKey: windowInfo.todayKey };
    }

    // 2. Active Paid Subscription
    if (isPaidSubscriptionActive(user)) {
      const limit =
        user.editsLimit > 0
          ? user.editsLimit
          : user.plan === "CREATOR_YEARLY"
          ? cfg.yearlyEditsLimit
          : user.plan === "CREATOR_SIX_MONTH"
          ? cfg.sixMonthEditsLimit
          : cfg.monthlyEditsLimit;

      const updatedRows = await tx.$executeRaw`
        UPDATE User
        SET activeExportCount = activeExportCount + 1
        WHERE id = ${user.id}
          AND (editsUsed + activeExportCount) < ${limit}
      `;

      if (updatedRows === 0) {
        return {
          allowed: false,
          code: "PLAN_LIMIT_REACHED",
          error: `You have reached your ${limit} video export limit for your current Creator plan.`,
        };
      }
      return { allowed: true, todayKey: windowInfo.todayKey };
    }

    // 3. Free Plan: 720p max (480p/720p) + 2 successful exports per day
    if (params.requestedResolution !== "720p" && params.requestedResolution !== "480p") {
      return {
        allowed: false,
        code: "UPGRADE_REQUIRED",
        error:
          "1080p HD, 2K, and 4K exports require Monthly (₹399), 6 Months (₹1,999), or Yearly (₹3,499). Free accounts support up to 720p.",
      };
    }

    // Reset daily counter atomically if the configured-timezone day has rolled over
    if (user.dailyQuotaDate !== windowInfo.todayKey) {
      await tx.user.update({
        where: { id: user.id },
        data: {
          dailyQuotaDate: windowInfo.todayKey,
          dailyExportsUsed: 0,
        },
      });
    }

    // Reset or create browser session abuse-prevention record for todayKey
    const existingDevice = await tx.deviceEntitlement.findUnique({
      where: { deviceHash: params.deviceHash },
    });
    if (!existingDevice) {
      await tx.deviceEntitlement.create({
        data: {
          deviceHash: params.deviceHash,
          dailyQuotaDate: windowInfo.todayKey,
          freeEditsLimit: dailyLimit,
          freeEditsUsed: 0,
          claimedByUserId: user.id,
        },
      });
    } else if (existingDevice.dailyQuotaDate !== windowInfo.todayKey) {
      await tx.deviceEntitlement.update({
        where: { deviceHash: params.deviceHash },
        data: {
          dailyQuotaDate: windowInfo.todayKey,
          freeEditsUsed: 0,
        },
      });
    } else if (existingDevice.freeEditsUsed >= dailyLimit) {
      return {
        allowed: false,
        code: "DAILY_EXPORT_LIMIT_REACHED",
        resetTimeLabel: windowInfo.resetTimeLabel,
        error: `Daily limit of ${dailyLimit} successful free exports reached. Resets at ${windowInfo.resetTimeLabel}. Upgrade to Monthly (₹399/mo), 6 Months (₹1,999), or Yearly (₹3,499/yr) for HD/4K and higher limits.`,
      };
    }

    // Single-statement atomic reservation prevents simultaneous requests double-consuming allowance
    const reservedCount = await tx.$executeRaw`
      UPDATE User
      SET activeExportCount = activeExportCount + 1
      WHERE id = ${user.id}
        AND dailyQuotaDate = ${windowInfo.todayKey}
        AND (dailyExportsUsed + activeExportCount) < ${dailyLimit}
    `;

    if (reservedCount === 0) {
      return {
        allowed: false,
        code: "DAILY_EXPORT_LIMIT_REACHED",
        resetTimeLabel: windowInfo.resetTimeLabel,
        error: `You have used both of your ${dailyLimit} free video exports for today. Quota resets at ${windowInfo.resetTimeLabel}. Upgrade to Monthly (₹399/mo), 6 Months (₹1,999), or Yearly (₹3,499/yr) to export immediately.`,
      };
    }

    return {
      allowed: true,
      todayKey: windowInfo.todayKey,
      resetTimeLabel: windowInfo.resetTimeLabel,
    };
  });
}

export async function completeExportSlot(params: {
  userId: string;
  deviceHash: string;
  exportJobId: string;
  projectId: string;
  outputKey: string;
  outputSizeBytes: bigint;
  durationSec: number;
  todayKey: string;
}) {
  await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: params.userId } });
    if (!user) return;

    await tx.exportJob.update({
      where: { id: params.exportJobId },
      data: {
        status: "COMPLETED",
        progress: 100,
        stageLabel: "Ready for download",
        outputStorageKey: params.outputKey,
        outputSizeBytes: params.outputSizeBytes,
        durationSec: params.durationSec,
        completedAt: new Date(),
      },
    });

    await tx.project.update({
      where: { id: params.projectId },
      data: { status: "EXPORTED" },
    });

    if (isOwnerOrLifetime(user)) {
      return;
    }

    await tx.$executeRaw`
      UPDATE User
      SET
        editsUsed = editsUsed + 1,
        dailyExportsUsed = CASE WHEN dailyQuotaDate = ${params.todayKey} THEN dailyExportsUsed + 1 ELSE 1 END,
        dailyQuotaDate = ${params.todayKey},
        activeExportCount = CASE WHEN activeExportCount > 0 THEN activeExportCount - 1 ELSE 0 END
      WHERE id = ${user.id}
    `;

    if (!isPaidSubscriptionActive(user)) {
      await tx.deviceEntitlement.updateMany({
        where: { deviceHash: params.deviceHash },
        data: {
          dailyQuotaDate: params.todayKey,
          freeEditsUsed: { increment: 1 },
        },
      });
    }
  });
}

export async function releaseExportSlot(params: {
  userId: string;
  exportJobId: string;
  status: "FAILED" | "CANCELLED";
  stageLabel: string;
  errorMessage?: string | null;
}) {
  await prisma.$transaction(async (tx) => {
    const job = await tx.exportJob.findUnique({
      where: { id: params.exportJobId },
    });
    if (!job || job.status === "COMPLETED" || job.status === "FAILED" || job.status === "CANCELLED") {
      return;
    }

    await tx.exportJob.update({
      where: { id: params.exportJobId },
      data: {
        status: params.status,
        stageLabel: params.stageLabel,
        errorMessage: params.errorMessage ?? null,
      },
    });

    const user = await tx.user.findUnique({ where: { id: params.userId } });
    if (user && !isOwnerOrLifetime(user)) {
      await tx.$executeRaw`
        UPDATE User
        SET activeExportCount = CASE WHEN activeExportCount > 0 THEN activeExportCount - 1 ELSE 0 END
        WHERE id = ${params.userId}
      `;
    }
  });
}
