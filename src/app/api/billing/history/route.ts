import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [dbUser, transactions] = await Promise.all([
    prisma.user.findUnique({
      where: { id: user.id },
      select: {
        plan: true,
        subscriptionStatus: true,
        subscriptionStartsAt: true,
        subscriptionEndsAt: true,
        editsLimit: true,
        editsUsed: true,
        role: true,
        lifetimeAccess: true,
      },
    }),
    prisma.subscriptionTransaction.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);

  return NextResponse.json({
    subscription: dbUser,
    transactions: transactions.map((t) => ({
      id: t.id,
      plan: t.plan,
      currency: t.currency,
      amount: t.amount,
      baseInrAmount: t.baseInrAmount || t.amount,
      chargedCurrency: t.chargedCurrency || t.currency,
      chargedAmount: t.chargedAmount || t.amount,
      exchangeRate: t.exchangeRate,
      convertedInrAmount: t.convertedInrAmount,
      feeInr: t.feeInr,
      taxInr: t.taxInr,
      netSettlementInr: t.netSettlementInr,
      settlementId: t.settlementId,
      settlementStatus: t.settlementStatus,
      provider: t.provider,
      providerOrderId: t.providerOrderId,
      providerPaymentId: t.providerPaymentId,
      receipt: t.receipt,
      failureReason: t.failureReason,
      status: t.status,
      createdAt: t.createdAt.toISOString(),
    })),
  });
}
