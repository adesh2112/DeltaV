import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  activateSubscriptionForTransaction,
  getRazorpayCredentials,
  verifyRazorpayWebhookSignature,
} from "@/lib/razorpay";

interface RazorpayWebhookPayload {
  event: string;
  payload?: {
    payment?: {
      entity?: {
        id: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        fee?: number;
        tax?: number;
        error_description?: string;
        notes?: {
          baseInrAmount?: string;
        };
      };
    };
    order?: {
      entity?: {
        id: string;
      };
    };
    settlement?: {
      entity?: {
        id: string;
        amount?: number;
        fees?: number;
        tax?: number;
        status?: string;
      };
    };
    subscription?: {
      entity?: {
        id: string;
        status?: string;
      };
    };
  };
}

export async function POST(req: Request) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-razorpay-signature") || "";
  const creds = await getRazorpayCredentials();

  if (!creds.webhookSecret) {
    return NextResponse.json(
      { error: "RAZORPAY_WEBHOOK_SECRET not configured." },
      { status: 503 }
    );
  }

  if (
    !verifyRazorpayWebhookSignature({
      rawBody,
      signature,
      webhookSecret: creds.webhookSecret,
    })
  ) {
    return NextResponse.json(
      { error: "Invalid webhook signature." },
      { status: 400 }
    );
  }

  let body: RazorpayWebhookPayload;
  try {
    body = JSON.parse(rawBody) as RazorpayWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const payloadHash = crypto.createHash("sha256").update(rawBody).digest("hex");
  const eventId =
    req.headers.get("x-razorpay-event-id") ||
    `${body.event}:${payloadHash.slice(0, 24)}`;

  const existing = await prisma.webhookEvent.findUnique({
    where: { eventId },
  });
  if (existing) {
    return NextResponse.json({ ok: true, duplicate: true });
  }

  await prisma.webhookEvent.create({
    data: {
      provider: "razorpay",
      eventId,
      eventType: body.event,
      payloadHash,
    },
  });

  const payment = body.payload?.payment?.entity;
  const orderId = payment?.order_id || body.payload?.order?.entity?.id;

  if (body.event === "payment.captured" || body.event === "order.paid") {
    if (orderId) {
      const tx = await prisma.subscriptionTransaction.findFirst({
        where: { providerOrderId: orderId },
      });
      if (tx) {
        await activateSubscriptionForTransaction({
          transactionId: tx.id,
          paymentId: payment?.id ?? null,
        });

        // Record fee, tax & INR settlement conversion details if reported by Razorpay
        if (payment) {
          const feeInr =
            typeof payment.fee === "number" ? payment.fee / 100 : null;
          const taxInr =
            typeof payment.tax === "number" ? payment.tax / 100 : null;
          const grossInr =
            payment.currency === "INR" && typeof payment.amount === "number"
              ? payment.amount / 100
              : tx.baseInrAmount > 0
              ? tx.baseInrAmount
              : null;
          const netSettlementInr =
            grossInr !== null && feeInr !== null
              ? Math.max(0, Math.round((grossInr - feeInr) * 100) / 100)
              : null;

          await prisma.subscriptionTransaction.update({
            where: { id: tx.id },
            data: {
              feeInr,
              taxInr,
              convertedInrAmount: grossInr,
              netSettlementInr,
              settlementStatus:
                payment.currency === "USD" ? "INR_CONVERSION_PENDING" : "CAPTURED",
            },
          });
        }
      }
    }
  } else if (body.event === "payment.failed") {
    if (orderId) {
      await prisma.subscriptionTransaction.updateMany({
        where: { providerOrderId: orderId, status: { not: "PAID" } },
        data: {
          status: "FAILED",
          providerPaymentId: payment?.id ?? null,
          failureReason:
            payment?.error_description || "Payment failed at Razorpay gateway",
        },
      });
    }
  } else if (body.event === "refund.processed" && payment?.id) {
    const tx = await prisma.subscriptionTransaction.findFirst({
      where: { providerPaymentId: payment.id },
    });
    if (tx) {
      await prisma.$transaction([
        prisma.subscriptionTransaction.update({
          where: { id: tx.id },
          data: { status: "REFUNDED", settlementStatus: "REFUNDED" },
        }),
        prisma.user.update({
          where: { id: tx.userId },
          data: { subscriptionStatus: "CANCELLED" },
        }),
      ]);
    }
  } else if (
    body.event === "settlement.processed" &&
    body.payload?.settlement?.entity
  ) {
    const stl = body.payload.settlement.entity;
    await prisma.subscriptionTransaction.updateMany({
      where: {
        status: "PAID",
        settlementStatus: { in: ["CAPTURED", "INR_CONVERSION_PENDING", "PENDING_SETTLEMENT"] },
      },
      data: {
        settlementId: stl.id,
        settlementStatus: (stl.status || "PROCESSED").toUpperCase(),
      },
    });
  } else if (
    (body.event === "subscription.cancelled" ||
      body.event === "subscription.halted") &&
    body.payload?.subscription?.entity?.id
  ) {
    const subId = body.payload.subscription.entity.id;
    const tx = await prisma.subscriptionTransaction.findFirst({
      where: { providerSubscriptionId: subId },
      orderBy: { createdAt: "desc" },
    });
    if (tx) {
      await prisma.user.update({
        where: { id: tx.userId },
        data: {
          subscriptionStatus:
            body.event === "subscription.halted" ? "PAST_DUE" : "CANCELLED",
        },
      });
    }
  }

  return NextResponse.json({ ok: true, event: body.event });
}
