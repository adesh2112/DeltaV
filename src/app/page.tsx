import { headers } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { detectSuggestedCurrencyFromHeaders } from "@/lib/fx";
import { getPricingPlans } from "@/lib/pricing";
import { LandingPageClient } from "@/components/landing/LandingPageClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [user, pricing, reqHeaders] = await Promise.all([
    getCurrentUser(),
    getPricingPlans(),
    headers(),
  ]);

  return (
    <LandingPageClient
      isAuthenticated={Boolean(user)}
      plans={pricing.plans}
      fx={pricing.fx}
      suggestedCurrency={detectSuggestedCurrencyFromHeaders(reqHeaders)}
    />
  );
}
