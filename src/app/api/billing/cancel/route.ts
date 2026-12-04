import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function POST() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (user.plan === "FREE" || user.role === "OWNER" || user.lifetimeAccess) {
    return NextResponse.json(
      { error: "No active recurring subscription to cancel." },
      { status: 400 }
    );
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { subscriptionStatus: "CANCELLED" },
    select: {
      plan: true,
      subscriptionStatus: true,
      subscriptionEndsAt: true,
    },
  });

  return NextResponse.json({
    ok: true,
    subscription: updated,
    message:
      "Subscription renewal cancelled. Your current access remains inactive upon expiry.",
  });
}
