import { prisma } from "./db";

export interface FxRateResult {
  available: boolean;
  inrToUsdRate: number | null;
  usdToInrRate: number | null;
  source: string;
  fetchedAtIso: string | null;
  stale: boolean;
  error?: string;
}

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes live FX cache
const MAX_STALE_FALLBACK_MS = 12 * 60 * 60 * 1000; // 12 hours max stale tolerance if provider blips
const PAIR_KEY = "INR_USD";

async function fetchLiveRateFromProviders(): Promise<{
  inrToUsdRate: number;
  source: string;
} | null> {
  // 1. Optional configurable provider URL (e.g. ExchangeRate-API / Open Exchange / Fixer)
  const customUrl = process.env.EXCHANGE_RATE_API_URL?.trim();
  if (customUrl) {
    try {
      const res = await fetch(customUrl, {
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          rates?: { USD?: number; INR?: number };
          conversion_rates?: { USD?: number; INR?: number };
        };
        const rates = data.rates || data.conversion_rates;
        if (rates?.USD && rates.USD > 0 && rates.USD < 1) {
          return { inrToUsdRate: rates.USD, source: "configured-fx-provider" };
        }
        if (rates?.INR && rates.INR > 10) {
          return {
            inrToUsdRate: 1 / rates.INR,
            source: "configured-fx-provider",
          };
        }
      }
    } catch {
      // fall through to public open FX providers
    }
  }

  // 2. Frankfurter (European Central Bank daily reference feed, no key required)
  try {
    const res = await fetch(
      "https://api.frankfurter.app/latest?from=INR&to=USD",
      { cache: "no-store", signal: AbortSignal.timeout(5000) }
    );
    if (res.ok) {
      const data = (await res.json()) as { rates?: { USD?: number } };
      const usd = data.rates?.USD;
      if (usd && Number.isFinite(usd) && usd > 0 && usd < 1) {
        return { inrToUsdRate: usd, source: "frankfurter.app (ECB)" };
      }
    }
  } catch {
    // try backup open provider
  }

  // 3. Open ExchangeRate-API free public endpoint
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/INR", {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const data = (await res.json()) as { rates?: { USD?: number } };
      const usd = data.rates?.USD;
      if (usd && Number.isFinite(usd) && usd > 0 && usd < 1) {
        return { inrToUsdRate: usd, source: "open.er-api.com" };
      }
    }
  } catch {
    // return null so caller handles unavailable FX cleanly
  }

  return null;
}

export async function getInrToUsdRate(forceRefresh = false): Promise<FxRateResult> {
  const cached = await prisma.exchangeRateCache
    .findUnique({ where: { pair: PAIR_KEY } })
    .catch(() => null);

  const now = Date.now();
  if (
    !forceRefresh &&
    cached &&
    now - cached.fetchedAt.getTime() < CACHE_TTL_MS &&
    cached.rate > 0
  ) {
    return {
      available: true,
      inrToUsdRate: cached.rate,
      usdToInrRate: Math.round((1 / cached.rate) * 100) / 100,
      source: cached.source,
      fetchedAtIso: cached.fetchedAt.toISOString(),
      stale: false,
    };
  }

  const live = await fetchLiveRateFromProviders();
  if (live) {
    const saved = await prisma.exchangeRateCache
      .upsert({
        where: { pair: PAIR_KEY },
        update: {
          rate: live.inrToUsdRate,
          source: live.source,
          fetchedAt: new Date(),
        },
        create: {
          pair: PAIR_KEY,
          rate: live.inrToUsdRate,
          source: live.source,
          fetchedAt: new Date(),
        },
      })
      .catch(() => null);

    const fetchedAt = saved?.fetchedAt ?? new Date();
    return {
      available: true,
      inrToUsdRate: live.inrToUsdRate,
      usdToInrRate: Math.round((1 / live.inrToUsdRate) * 100) / 100,
      source: live.source,
      fetchedAtIso: fetchedAt.toISOString(),
      stale: false,
    };
  }

  // Only allow recent cache (< 12h) as temporary degraded fallback; never fabricate fake numbers
  if (cached && now - cached.fetchedAt.getTime() < MAX_STALE_FALLBACK_MS && cached.rate > 0) {
    return {
      available: true,
      inrToUsdRate: cached.rate,
      usdToInrRate: Math.round((1 / cached.rate) * 100) / 100,
      source: `${cached.source} (cached)`,
      fetchedAtIso: cached.fetchedAt.toISOString(),
      stale: true,
    };
  }

  return {
    available: false,
    inrToUsdRate: null,
    usdToInrRate: null,
    source: "unavailable",
    fetchedAtIso: null,
    stale: false,
    error:
      "Live USD/INR exchange rate service is temporarily unavailable. INR checkout remains active.",
  };
}

export function convertInrToUsd(
  baseInr: number,
  inrToUsdRate: number
): number {
  if (baseInr <= 0) return 0;
  // Clean 2-decimal cent conversion preserving faithful live equivalence
  return Math.round(baseInr * inrToUsdRate * 100) / 100;
}

export function detectSuggestedCurrencyFromHeaders(
  headersList: { get(name: string): string | null }
): "INR" | "USD" {
  const country = (
    headersList.get("cf-ipcountry") ||
    headersList.get("x-vercel-ip-country") ||
    headersList.get("x-country-code") ||
    ""
  )
    .trim()
    .toUpperCase();

  if (country === "IN") return "INR";
  if (country && country !== "XX") return "USD";

  const acceptLang = (headersList.get("accept-language") || "").toLowerCase();
  if (
    acceptLang.includes("-in") ||
    acceptLang.includes("hi") ||
    acceptLang.includes("mr")
  ) {
    return "INR";
  }
  return "INR";
}
