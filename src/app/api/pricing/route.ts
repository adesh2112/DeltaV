import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import {
  getUserAllowanceSummary,
  resolveOrCreateDeviceHash,
} from "@/lib/entitlements";
import { detectSuggestedCurrencyFromHeaders } from "@/lib/fx";
import { getPricingPlans } from "@/lib/pricing";

export async function GET(req: Request) {
  const [pricing, user, deviceInfo] = await Promise.all([
    getPricingPlans(),
    getCurrentUser(),
    resolveOrCreateDeviceHash(req),
  ]);

  const allowance = user
    ? await getUserAllowanceSummary(user.id, deviceInfo.deviceHash)
    : null;

  return NextResponse.json({
    ...pricing,
    suggestedCurrency: detectSuggestedCurrencyFromHeaders(req.headers),
    allowance,
  });
}

