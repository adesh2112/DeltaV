import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  activateSubscriptionForTransaction,
  fetchRazorpayPayment,
  getRazorpayCredentials,
  verifyRazorpayPaymentSignature,
} from "@/lib/razorpay";

const verifySchema = z.object({
  razorpay_order_id: z.string(),
  razorpay_payment_id: z.string(),
  razorpay_signature: z.string(),
});

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = verifySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payment verification payload" },
      { status: 400 }
    );
  }

  const creds = await getRazorpayCredentials();
  if (!creds.keySecret || !creds.keyId) {
    return NextResponse.json(
      { error: "Razorpay gateway credentials are not configured." },
      { status: 503 }
    );
  }

  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
    parsed.data;

  const sigValid = verifyRazorpayPaymentSignature({
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature,
    secret: creds.keySecret,
  });

  if (!sigValid) {
    return NextResponse.json(
      { error: "Invalid Razorpay signature. Subscription not activated." },
      { status: 400 }
    );
  }

  const tx = await prisma.subscriptionTransaction.findFirst({
    where: { providerOrderId: razorpay_order_id, userId: user.id },
  });

  if (!tx) {
    return NextResponse.json(
      { error: "Transaction record not found." },
      { status: 404 }
    );
  }

  // Verify actual payment status directly from Razorpay API
  const paymentCheck = await fetchRazorpayPayment(creds, razorpay_payment_id);
  if (!paymentCheck.ok) {
    return NextResponse.json(
      { error: paymentCheck.error || "Unable to verify payment status with Razorpay." },
      { status: 502 }
    );
  }

  if (paymentCheck.order_id && paymentCheck.order_id !== razorpay_order_id) {
    return NextResponse.json(
      { error: "Razorpay payment order mismatch. Subscription not activated." },
      { status: 400 }
    );
  }

  const expectedSubunits = Math.round((tx.chargedAmount || tx.amount) * 100);
  if (
    paymentCheck.amount !== undefined &&
    Math.abs(paymentCheck.amount - expectedSubunits) > 1
  ) {
    return NextResponse.json(
      { error: "Charged amount mismatch. Subscription not activated." },
      { status: 400 }
    );
  }

  if (
    paymentCheck.status === "failed" ||
    paymentCheck.status === "refunded"
  ) {
    await prisma.subscriptionTransaction.update({
      where: { id: tx.id },
      data: {
        status: "FAILED",
        providerPaymentId: razorpay_payment_id,
        failureReason: `Razorpay payment status: ${paymentCheck.status}`,
      },
    });
    return NextResponse.json(
      { error: "Payment was not captured. Subscription was not activated." },
      { status: 400 }
    );
  }

  if (
    paymentCheck.status !== "captured" &&
    paymentCheck.status !== "authorized"
  ) {
    return NextResponse.json(
      {
        error: `Payment is in "${paymentCheck.status}" state and not yet captured.`,
      },
      { status: 409 }
    );
  }

  const activated = await activateSubscriptionForTransaction({
    transactionId: tx.id,
    paymentId: razorpay_payment_id,
  });

  if (!activated) {
    return NextResponse.json({ error: "Activation failed." }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    plan: activated.user.plan,
    editsLimit: activated.user.editsLimit,
    subscriptionEndsAt: activated.user.subscriptionEndsAt,
    baseInrAmount: tx.baseInrAmount || activated.details.amount,
    chargedCurrency: tx.chargedCurrency,
    chargedAmount: tx.chargedAmount,
    exchangeRate: tx.exchangeRate,
    settlementStatus: tx.settlementStatus || "PENDING_SETTLEMENT",
  });
}
