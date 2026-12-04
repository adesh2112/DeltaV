import { prisma } from "./db";
import { convertInrToUsd, FxRateResult, getInrToUsdRate } from "./fx";

export type PlanId =
  | "FREE"
  | "CREATOR_MONTHLY"
  | "CREATOR_SIX_MONTH"
  | "CREATOR_YEARLY";

export interface PlanDefinition {
  id: PlanId;
  name: string;
  tagline: string;
  priceInr: number;
  priceUsd: number | null;
  intervalLabel: string;
  billingCycleDescription: string;
  editsAllowance: number;
  editsPeriodLabel: string;
  maxResolution: "720p" | "1080p" | "4k";
  features: string[];
}

export async function getPlatformConfig() {
  return prisma.platformConfig.upsert({
    where: { id: "singleton" },
    update: {},
    create: { id: "singleton" },
  });
}

export async function getPricingPlans(): Promise<{
  plans: PlanDefinition[];
  paymentConfigured: boolean;
  razorpayTestMode: boolean;
  paymentProvider: string;
  quotaTimezone: string;
  dailyFreeExportsLimit: number;
  fx: FxRateResult;
}> {
  const [cfg, fx] = await Promise.all([
    getPlatformConfig(),
    getInrToUsdRate(),
  ]);
  const dailyLimit = cfg.dailyFreeExportsLimit || 2;
  const tz = cfg.quotaTimezone || process.env.APP_TIMEZONE || "Asia/Kolkata";

  const keyId = cfg.paymentKeyId || process.env.RAZORPAY_KEY_ID || "";
  const paymentConfigured = Boolean(
    (keyId && cfg.paymentSecretEnc) ||
      (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) ||
      process.env.STRIPE_SECRET_KEY
  );
  const razorpayTestMode = keyId.trim().startsWith("rzp_test_");

  const usdFor = (inr: number): number | null => {
    if (inr <= 0) return 0;
    if (!fx.available || !fx.inrToUsdRate) return null;
    return convertInrToUsd(inr, fx.inrToUsdRate);
  };

  const plans: PlanDefinition[] = [
    {
      id: "FREE",
      name: "Starter Free",
      tagline: "Edit freely and export 2 videos every day",
      priceInr: 0,
      priceUsd: 0,
      intervalLabel: `${dailyLimit} exports / day`,
      billingCycleDescription: "Free forever",
      editsAllowance: dailyLimit,
      editsPeriodLabel: `${dailyLimit} successful video exports per day (${tz})`,
      maxResolution: "720p",
      features: [
        `${dailyLimit} successful 480p / 720p exports per day`,
        "Unlimited editing, timeline, direct overlays & live preview",
        "Automatic AI subtitles (English, Hindi, Hinglish, Marathi)",
        "Subtitle styling studio & SRT/VTT downloads",
        `Daily export quota resets at midnight (${tz})`,
      ],
    },
    {
      id: "CREATOR_MONTHLY",
      name: "Monthly",
      tagline: "Flexible 1-month pass for consistent YouTubers & Reels creators",
      priceInr: cfg.monthlyPriceInr,
      priceUsd: usdFor(cfg.monthlyPriceInr),
      intervalLabel: "Every month",
      billingCycleDescription: "1-month fixed access period",
      editsAllowance: cfg.monthlyEditsLimit,
      editsPeriodLabel: `${cfg.monthlyEditsLimit} video exports over 1 month`,
      maxResolution: "4k",
      features: [
        `${cfg.monthlyEditsLimit} video exports per month`,
        "1080p HD, 2K & 4K export support (MP4 & MOV)",
        "All subtitle templates, animations & overlay tools",
        "Multilingual AI translation across global scripts",
        "Priority FFmpeg rendering, transitions & effects",
      ],
    },
    {
      id: "CREATOR_SIX_MONTH",
      name: "6 Months",
      tagline: "Save 17% across two full content seasons",
      priceInr: cfg.sixMonthPriceInr,
      priceUsd: usdFor(cfg.sixMonthPriceInr),
      intervalLabel: "Every 6 months",
      billingCycleDescription: "6-month fixed access period",
      editsAllowance: cfg.sixMonthEditsLimit,
      editsPeriodLabel: `${cfg.sixMonthEditsLimit} video exports over 6 months`,
      maxResolution: "4k",
      features: [
        `${cfg.sixMonthEditsLimit} video exports across 6 months`,
        "1080p HD, 2K & 4K export support (MP4 & MOV)",
        "All subtitle templates, Brand Kits & custom presets",
        "Multilingual AI translation (Devanagari & global scripts)",
        "Priority rendering & full creative effects suite",
      ],
    },
    {
      id: "CREATOR_YEARLY",
      name: "Yearly",
      tagline: "Best value annual plan for dedicated creators",
      priceInr: cfg.yearlyPriceInr,
      priceUsd: usdFor(cfg.yearlyPriceInr),
      intervalLabel: "Every year",
      billingCycleDescription: "12-month fixed access period",
      editsAllowance: cfg.yearlyEditsLimit,
      editsPeriodLabel: `${cfg.yearlyEditsLimit} video exports for the entire year`,
      maxResolution: "4k",
      features: [
        `${cfg.yearlyEditsLimit} video exports across 12 months`,
        "1080p HD, 2K & 4K export support (MP4 & MOV)",
        "All premium subtitle templates & Brand Kits",
        "Multilingual AI translation (Devanagari & global scripts)",
        "Priority rendering & full creative effects suite",
      ],
    },
  ];

  return {
    plans,
    paymentConfigured,
    razorpayTestMode,
    paymentProvider: cfg.paymentProvider,
    quotaTimezone: tz,
    dailyFreeExportsLimit: dailyLimit,
    fx,
  };
}

export function isOwnerOrLifetime(user: {
  role?: string | null;
  lifetimeAccess?: boolean | null;
}): boolean {
  return user.role === "OWNER" || Boolean(user.lifetimeAccess);
}

export function isPaidSubscriptionActive(user: {
  role?: string | null;
  lifetimeAccess?: boolean | null;
  plan: string;
  subscriptionStatus: string;
  subscriptionEndsAt: Date | null;
}): boolean {
  if (isOwnerOrLifetime(user)) return true;
  if (user.plan === "FREE") return false;
  if (user.subscriptionStatus !== "ACTIVE") return false;
  if (user.subscriptionEndsAt && user.subscriptionEndsAt < new Date()) {
    return false;
  }
  return true;
}

export function getMaxAllowedResolution(user: {
  role?: string | null;
  lifetimeAccess?: boolean | null;
  plan: string;
  subscriptionStatus: string;
  subscriptionEndsAt: Date | null;
}): "480p" | "720p" | "1080p" | "2k" | "4k" {
  return isPaidSubscriptionActive(user) ? "4k" : "720p";
}

export function isResolutionAllowed(
  user: {
    role?: string | null;
    lifetimeAccess?: boolean | null;
    plan: string;
    subscriptionStatus: string;
    subscriptionEndsAt: Date | null;
  },
  requested: "480p" | "720p" | "1080p" | "2k" | "4k"
): boolean {
  if (isOwnerOrLifetime(user)) return true;
  if (requested === "480p" || requested === "720p") return true;
  return isPaidSubscriptionActive(user);
}
