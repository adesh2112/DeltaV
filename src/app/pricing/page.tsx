import { headers } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { detectSuggestedCurrencyFromHeaders } from "@/lib/fx";
import { getPricingPlans } from "@/lib/pricing";
import { PricingClient } from "@/components/pricing/PricingClient";

export const dynamic = "force-dynamic";

export default async function PricingPage() {
  const [pricing, user, reqHeaders] = await Promise.all([
    getPricingPlans(),
    getCurrentUser(),
    headers(),
  ]);

  return (
    <PricingClient
      initialPlans={pricing.plans}
      paymentConfigured={pricing.paymentConfigured}
      razorpayTestMode={pricing.razorpayTestMode}
      paymentProvider={pricing.paymentProvider}
      initialFx={pricing.fx}
      suggestedCurrency={detectSuggestedCurrencyFromHeaders(reqHeaders)}
      isAuthenticated={Boolean(user)}
    />
  );
}
