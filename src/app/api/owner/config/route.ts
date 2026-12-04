import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, getIpHash } from "@/lib/auth";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { verifyTotpCode } from "@/lib/mfa";
import { getPlatformConfig } from "@/lib/pricing";
import { hasPermission, writeAuditLog } from "@/lib/rbac";

const configSchema = z.object({
  confirmTotpCode: z.string().optional(),
  monthlyPriceInr: z.number().int().min(1).max(100000).optional(),
  sixMonthPriceInr: z.number().int().min(1).max(250000).optional(),
  yearlyPriceInr: z.number().int().min(1).max(500000).optional(),
  monthlyPriceUsd: z.number().min(1).max(5000).optional(),
  sixMonthPriceUsd: z.number().min(1).max(10000).optional(),
  yearlyPriceUsd: z.number().min(1).max(10000).optional(),
  freeEditsLimit: z.number().int().min(0).max(20).optional(),
  monthlyEditsLimit: z.number().int().min(1).max(1000).optional(),
  sixMonthEditsLimit: z.number().int().min(1).max(3000).optional(),
  yearlyEditsLimit: z.number().int().min(1).max(5000).optional(),
  paymentProvider: z.enum(["razorpay", "stripe"]).optional(),
  paymentKeyId: z.string().max(200).optional(),
  paymentSecret: z.string().max(300).optional(),
  paymentWebhookSecret: z.string().max(300).optional(),
  systemSttBaseUrl: z.string().max(300).optional(),
  systemSttModel: z.string().max(100).optional(),
  systemSttKey: z.string().max(300).optional(),
  systemLlmBaseUrl: z.string().max(300).optional(),
  systemLlmModel: z.string().max(100).optional(),
  systemLlmKey: z.string().max(300).optional(),
  maintenanceMode: z.boolean().optional(),
  registrationsEnabled: z.boolean().optional(),
  freeTrialEnabled: z.boolean().optional(),
  maxUploadMb: z.number().int().min(50).max(10240).optional(),
});

export async function PATCH(req: Request) {
  const actor = await getCurrentUser();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (actor.role === "OWNER" && !actor.sessionMfaVerified) {
    return NextResponse.json({ error: "Owner MFA required" }, { status: 403 });
  }

  const parsed = configSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid configuration" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const touchesPricing =
    d.monthlyPriceInr !== undefined ||
    d.sixMonthPriceInr !== undefined ||
    d.yearlyPriceInr !== undefined ||
    d.monthlyPriceUsd !== undefined ||
    d.sixMonthPriceUsd !== undefined ||
    d.yearlyPriceUsd !== undefined ||
    d.freeEditsLimit !== undefined ||
    d.monthlyEditsLimit !== undefined ||
    d.sixMonthEditsLimit !== undefined ||
    d.yearlyEditsLimit !== undefined;

  const touchesOwnerExclusive =
    d.paymentProvider !== undefined ||
    d.paymentKeyId !== undefined ||
    d.paymentSecret !== undefined ||
    d.paymentWebhookSecret !== undefined ||
    d.systemSttBaseUrl !== undefined ||
    d.systemSttModel !== undefined ||
    d.systemSttKey !== undefined ||
    d.systemLlmBaseUrl !== undefined ||
    d.systemLlmModel !== undefined ||
    d.systemLlmKey !== undefined ||
    d.maintenanceMode !== undefined ||
    d.registrationsEnabled !== undefined ||
    d.freeTrialEnabled !== undefined ||
    d.maxUploadMb !== undefined;

  if (touchesOwnerExclusive && actor.role !== "OWNER") {
    return NextResponse.json(
      { error: "Only the verified platform OWNER may modify infrastructure, payment, or AI settings." },
      { status: 403 }
    );
  }

  if (touchesPricing && !hasPermission(actor, "MANAGE_PRICING")) {
    return NextResponse.json(
      { error: "Only the OWNER or authorized financial admins may change pricing." },
      { status: 403 }
    );
  }

  // Sensitive-action MFA confirmation for OWNER when modifying pricing, payments, or AI keys
  if (actor.role === "OWNER" && (touchesPricing || d.paymentSecret || d.systemSttKey || d.systemLlmKey)) {
    const ownerFull = await prisma.user.findUnique({
      where: { id: actor.id },
      select: { mfaSecretEncrypted: true },
    });
    const secret = ownerFull?.mfaSecretEncrypted
      ? decryptSecret(ownerFull.mfaSecretEncrypted)
      : null;
    if (!d.confirmTotpCode || !secret || !verifyTotpCode(secret, d.confirmTotpCode)) {
      return NextResponse.json(
        { error: "Enter your current 6-digit MFA code to confirm this sensitive change." },
        { status: 403 }
      );
    }
  }

  const prev = await getPlatformConfig();
  const updateData: Record<string, unknown> = {};

  if (d.monthlyPriceInr !== undefined) updateData.monthlyPriceInr = d.monthlyPriceInr;
  if (d.sixMonthPriceInr !== undefined) updateData.sixMonthPriceInr = d.sixMonthPriceInr;
  if (d.yearlyPriceInr !== undefined) updateData.yearlyPriceInr = d.yearlyPriceInr;
  if (d.monthlyPriceUsd !== undefined) updateData.monthlyPriceUsd = d.monthlyPriceUsd;
  if (d.sixMonthPriceUsd !== undefined) updateData.sixMonthPriceUsd = d.sixMonthPriceUsd;
  if (d.yearlyPriceUsd !== undefined) updateData.yearlyPriceUsd = d.yearlyPriceUsd;
  if (d.freeEditsLimit !== undefined) updateData.freeEditsLimit = d.freeEditsLimit;
  if (d.monthlyEditsLimit !== undefined) updateData.monthlyEditsLimit = d.monthlyEditsLimit;
  if (d.sixMonthEditsLimit !== undefined) updateData.sixMonthEditsLimit = d.sixMonthEditsLimit;
  if (d.yearlyEditsLimit !== undefined) updateData.yearlyEditsLimit = d.yearlyEditsLimit;
  if (d.paymentProvider !== undefined) updateData.paymentProvider = d.paymentProvider;
  if (d.paymentKeyId !== undefined) updateData.paymentKeyId = d.paymentKeyId || null;
  if (d.paymentSecret?.trim()) updateData.paymentSecretEnc = encryptSecret(d.paymentSecret.trim());
  if (d.paymentWebhookSecret?.trim()) updateData.paymentWebhookEnc = encryptSecret(d.paymentWebhookSecret.trim());
  if (d.systemSttBaseUrl !== undefined) updateData.systemSttBaseUrl = d.systemSttBaseUrl || null;
  if (d.systemSttModel !== undefined) updateData.systemSttModel = d.systemSttModel || null;
  if (d.systemSttKey?.trim()) updateData.systemSttKeyEnc = encryptSecret(d.systemSttKey.trim());
  if (d.systemLlmBaseUrl !== undefined) updateData.systemLlmBaseUrl = d.systemLlmBaseUrl || null;
  if (d.systemLlmModel !== undefined) updateData.systemLlmModel = d.systemLlmModel || null;
  if (d.systemLlmKey?.trim()) updateData.systemLlmKeyEnc = encryptSecret(d.systemLlmKey.trim());
  if (d.maintenanceMode !== undefined) updateData.maintenanceMode = d.maintenanceMode;
  if (d.registrationsEnabled !== undefined) updateData.registrationsEnabled = d.registrationsEnabled;
  if (d.freeTrialEnabled !== undefined) updateData.freeTrialEnabled = d.freeTrialEnabled;
  if (d.maxUploadMb !== undefined) updateData.maxUploadMb = d.maxUploadMb;

  await prisma.platformConfig.update({
    where: { id: "singleton" },
    data: updateData,
  });

  await writeAuditLog({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: "PLATFORM_CONFIG_UPDATED",
    targetType: "PLATFORM_CONFIG",
    targetId: "singleton",
    previousValue: {
      monthlyPriceInr: prev.monthlyPriceInr,
      yearlyPriceInr: prev.yearlyPriceInr,
      monthlyPriceUsd: prev.monthlyPriceUsd,
      yearlyPriceUsd: prev.yearlyPriceUsd,
      maintenanceMode: prev.maintenanceMode,
    },
    newValue: {
      ...updateData,
      paymentSecretEnc: updateData.paymentSecretEnc ? "[REDACTED]" : undefined,
      systemSttKeyEnc: updateData.systemSttKeyEnc ? "[REDACTED]" : undefined,
      systemLlmKeyEnc: updateData.systemLlmKeyEnc ? "[REDACTED]" : undefined,
    },
    ipHash: getIpHash(req),
  });

  return NextResponse.json({ ok: true });
}

