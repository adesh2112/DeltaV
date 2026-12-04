import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { convertInrToUsd, getInrToUsdRate } from "@/lib/fx";
import { getPlatformConfig } from "@/lib/pricing";
import { computePlanDetails, getRazorpayCredentials } from "@/lib/razorpay";

const checkoutSchema = z.object({
  plan: z.enum(["CREATOR_MONTHLY", "CREATOR_SIX_MONTH", "CREATOR_YEARLY"]),
  currency: z.enum(["INR", "USD"]).default("INR"),
  refreshQuote: z.boolean().optional(),
});

const QUOTE_LOCK_MINUTES = 10;

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }

  const parsed = checkoutSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid subscription plan or currency selection." },
      { status: 400 }
    );
  }

  const { plan, currency, refreshQuote } = parsed.data;
  const cfg = await getPlatformConfig();
  const baseDetails = computePlanDetails(plan, "INR", cfg);
  const baseInrAmount = baseDetails.amount;

  let chargedAmount = baseInrAmount;
  let chargedSubunits = Math.round(baseInrAmount * 100);
  let exchangeRate: number | null = null;
  let rateTimestamp: Date | null = null;
  let rateSource = "base-inr";

  if (currency === "USD") {
    const fx = await getInrToUsdRate(Boolean(refreshQuote));
    if (!fx.available || !fx.inrToUsdRate) {
      return NextResponse.json(
        {
          code: "FX_UNAVAILABLE",
          error:
            fx.error ||
            "Live USD/INR exchange rate is temporarily unavailable. Switch to INR or retry shortly.",
        },
        { status: 503 }
      );
    }
    exchangeRate = fx.inrToUsdRate;
    rateTimestamp = fx.fetchedAtIso ? new Date(fx.fetchedAtIso) : new Date();
    rateSource = fx.source;
    chargedAmount = convertInrToUsd(baseInrAmount, fx.inrToUsdRate);
    chargedSubunits = Math.round(chargedAmount * 100);
  }

  const creds = await getRazorpayCredentials();
  if (!creds.keyId || !creds.keySecret) {
    return NextResponse.json(
      {
        code: "PAYMENT_NOT_CONFIGURED",
        error:
          "Razorpay credentials are not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server environment variables or Owner Console.",
      },
      { status: 503 }
    );
  }

  const receipt = `dv_${user.id.slice(-8)}_${Date.now()}`;
  const quoteExpiresAt = new Date(Date.now() + QUOTE_LOCK_MINUTES * 60 * 1000);
  const authHeader = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString(
    "base64"
  );

  const orderRes = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Basic ${authHeader}`,
    },
    body: JSON.stringify({
      amount: chargedSubunits,
      currency,
      receipt,
      notes: {
        userId: user.id,
        plan,
        baseInrAmount: String(baseInrAmount),
        chargedCurrency: currency,
        chargedAmount: String(chargedAmount),
        exchangeRate: exchangeRate ? String(exchangeRate) : "1",
        billingModel: "fixed-access-pass",
      },
    }),
  });

  if (!orderRes.ok) {
    const txt = await orderRes.text().catch(() => "");
    const lower = txt.toLowerCase();
    if (
      currency === "USD" &&
      (lower.includes("currency") || lower.includes("international"))
    ) {
      return NextResponse.json(
        {
          code: "INTERNATIONAL_PAYMENTS_NOT_ENABLED",
          error:
            "USD international payments are not yet activated on this Razorpay merchant account. Enable International Payments in Razorpay Dashboard (KYC required), or pay in INR.",
        },
        { status: 422 }
      );
    }
    return NextResponse.json(
      { error: `Razorpay order creation failed: ${txt.slice(0, 200)}` },
      { status: 502 }
    );
  }

  const order = (await orderRes.json()) as { id: string };
  const tx = await prisma.subscriptionTransaction.create({
    data: {
      userId: user.id,
      plan,
      currency,
      amount: chargedAmount,
      baseInrAmount,
      chargedCurrency: currency,
      chargedAmount,
      exchangeRate,
      rateTimestamp,
      quoteExpiresAt,
      receipt,
      provider: "razorpay",
      providerOrderId: order.id,
      status: "PENDING",
    },
  });

  return NextResponse.json({
    provider: "razorpay",
    testMode: creds.isTestMode,
    keyId: creds.keyId,
    orderId: order.id,
    transactionId: tx.id,
    receipt,
    plan,
    planLabel: baseDetails.label,
    periodMonths: baseDetails.periodMonths,
    billingType: "one_time_access_pass",
    currency,
    amount: chargedSubunits,
    displayAmount: chargedAmount,
    baseInrAmount,
    exchangeRate,
    rateSource,
    rateTimestamp: rateTimestamp?.toISOString() ?? null,
    quoteExpiresAt: quoteExpiresAt.toISOString(),
  });
}
