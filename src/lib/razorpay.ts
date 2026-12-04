import crypto from "crypto";
import { decryptSecret } from "./crypto";
import { prisma } from "./db";
import { getPlatformConfig } from "./pricing";

export type PaidPlanId =
  | "CREATOR_MONTHLY"
  | "CREATOR_SIX_MONTH"
  | "CREATOR_YEARLY";

export interface RazorpayCredentials {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  isTestMode: boolean;
}

export async function getRazorpayCredentials(): Promise<RazorpayCredentials> {
  const cfg = await getPlatformConfig();
  const keyId = cfg.paymentKeyId || process.env.RAZORPAY_KEY_ID || "";
  const keySecret =
    (cfg.paymentSecretEnc ? decryptSecret(cfg.paymentSecretEnc) : null) ||
    process.env.RAZORPAY_KEY_SECRET ||
    "";
  const webhookSecret =
    (cfg.paymentWebhookEnc ? decryptSecret(cfg.paymentWebhookEnc) : null) ||
    process.env.RAZORPAY_WEBHOOK_SECRET ||
    "";

  return {
    keyId: keyId.trim(),
    keySecret: keySecret.trim(),
    webhookSecret: webhookSecret.trim(),
    isTestMode: keyId.trim().startsWith("rzp_test_"),
  };
}

export function computePlanDetails(
  plan: PaidPlanId,
  currency: "INR" | "USD",
  cfg: {
    monthlyPriceInr: number;
    sixMonthPriceInr: number;
    yearlyPriceInr: number;
    monthlyPriceUsd: number;
    sixMonthPriceUsd: number;
    yearlyPriceUsd: number;
    monthlyEditsLimit: number;
    sixMonthEditsLimit: number;
    yearlyEditsLimit: number;
  },
  fromDate = new Date()
) {
  const endsAt = new Date(fromDate);
  let amount = cfg.monthlyPriceInr;
  let editsLimit = cfg.monthlyEditsLimit;
  let label = "Monthly";
  let periodMonths = 1;

  if (plan === "CREATOR_SIX_MONTH") {
    endsAt.setMonth(endsAt.getMonth() + 6);
    amount = currency === "INR" ? cfg.sixMonthPriceInr : cfg.sixMonthPriceUsd;
    editsLimit = cfg.sixMonthEditsLimit;
    label = "6 Months";
    periodMonths = 6;
  } else if (plan === "CREATOR_YEARLY") {
    endsAt.setFullYear(endsAt.getFullYear() + 1);
    amount = currency === "INR" ? cfg.yearlyPriceInr : cfg.yearlyPriceUsd;
    editsLimit = cfg.yearlyEditsLimit;
    label = "Yearly";
    periodMonths = 12;
  } else {
    endsAt.setMonth(endsAt.getMonth() + 1);
    amount = currency === "INR" ? cfg.monthlyPriceInr : cfg.monthlyPriceUsd;
    editsLimit = cfg.monthlyEditsLimit;
    label = "Monthly";
    periodMonths = 1;
  }

  return { amount, amountSubunits: Math.round(amount * 100), editsLimit, endsAt, label, periodMonths };
}

export function verifyRazorpayPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  secret: string;
}): boolean {
  const expected = crypto
    .createHmac("sha256", params.secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest("hex");

  if (params.signature.length !== expected.length) return false;
  return crypto.timingSafeEqual(
    Buffer.from(params.signature, "utf8"),
    Buffer.from(expected, "utf8")
  );
}

export function verifyRazorpayWebhookSignature(params: {
  rawBody: string;
  signature: string;
  webhookSecret: string;
}): boolean {
  if (!params.webhookSecret || !params.signature) return false;
  const expected = crypto
    .createHmac("sha256", params.webhookSecret)
    .update(params.rawBody)
    .digest("hex");

  if (params.signature.length !== expected.length) return false;
  return crypto.timingSafeEqual(
    Buffer.from(params.signature, "utf8"),
    Buffer.from(expected, "utf8")
  );
}

export async function fetchRazorpayPayment(
  creds: { keyId: string; keySecret: string },
  paymentId: string
): Promise<{
  ok: boolean;
  status?: string;
  order_id?: string;
  amount?: number;
  currency?: string;
  error?: string;
}> {
  const authHeader = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString(
    "base64"
  );
  const res = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
    {
      headers: { Authorization: `Basic ${authHeader}` },
    }
  );
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    return {
      ok: false,
      error: `Razorpay payment check failed (${res.status}): ${txt.slice(0, 120)}`,
    };
  }
  const data = (await res.json()) as {
    status: string;
    order_id?: string;
    amount?: number;
    currency?: string;
  };
  return {
    ok: true,
    status: data.status,
    order_id: data.order_id,
    amount: data.amount,
    currency: data.currency,
  };
}

export async function activateSubscriptionForTransaction(params: {
  transactionId: string;
  paymentId?: string | null;
  providerSubscriptionId?: string | null;
}) {
  const cfg = await getPlatformConfig();
  return prisma.$transaction(async (tx) => {
    const record = await tx.subscriptionTransaction.findUnique({
      where: { id: params.transactionId },
    });
    if (!record) return null;

    const now = new Date();
    const details = computePlanDetails(
      record.plan as PaidPlanId,
      (record.currency as "INR" | "USD") || "INR",
      cfg,
      now
    );

    if (record.status !== "PAID") {
      await tx.subscriptionTransaction.update({
        where: { id: record.id },
        data: {
          status: "PAID",
          providerPaymentId: params.paymentId ?? record.providerPaymentId,
          providerSubscriptionId:
            params.providerSubscriptionId ?? record.providerSubscriptionId,
          failureReason: null,
        },
      });
    }

    const user = await tx.user.update({
      where: { id: record.userId },
      data: {
        plan: record.plan,
        subscriptionStatus: "ACTIVE",
        subscriptionStartsAt: now,
        subscriptionEndsAt: details.endsAt,
        editsLimit: details.editsLimit,
        editsUsed: 0,
      },
      select: {
        id: true,
        plan: true,
        subscriptionStatus: true,
        subscriptionEndsAt: true,
        editsLimit: true,
      },
    });

    return { user, details };
  });
}
