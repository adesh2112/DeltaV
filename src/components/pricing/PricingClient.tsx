"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  CreditCard,
  Globe,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { DeltaVLogo } from "@/components/DeltaVLogo";
import { ThemeToggle } from "@/components/ThemeProvider";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import type { FxRateResult } from "@/lib/fx";
import type { PlanDefinition } from "@/lib/pricing";
import { cn } from "@/lib/utils";

declare global {
  interface Window {
    Razorpay?: new (options: {
      key: string;
      amount: number;
      currency: string;
      name: string;
      description: string;
      order_id: string;
      handler: (response: {
        razorpay_order_id: string;
        razorpay_payment_id: string;
        razorpay_signature: string;
      }) => void;
      modal?: { ondismiss?: () => void };
      theme?: { color?: string };
    }) => {
      open: () => void;
      on: (event: string, cb: (res: { error?: { description?: string } }) => void) => void;
    };
  }
}

function loadRazorpaySdk(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function PricingClient({
  initialPlans,
  paymentConfigured,
  razorpayTestMode = false,
  paymentProvider,
  initialFx,
  suggestedCurrency = "INR",
  isAuthenticated,
}: {
  initialPlans: PlanDefinition[];
  paymentConfigured: boolean;
  razorpayTestMode?: boolean;
  paymentProvider: string;
  initialFx: FxRateResult;
  suggestedCurrency?: "INR" | "USD";
  isAuthenticated: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [plans, setPlans] = useState<PlanDefinition[]>(initialPlans);
  const [fx, setFx] = useState<FxRateResult>(initialFx);
  const [currency, setCurrency] = useState<"INR" | "USD">(suggestedCurrency);
  const [checkingOut, setCheckingOut] = useState<string | null>(null);
  const [checkoutResult, setCheckoutResult] = useState<{
    kind: "success" | "error";
    title: string;
    detail: string;
  } | null>(null);
  const [allowance, setAllowance] = useState<{
    plan: string;
    planLabel: string;
    isOwnerOrLifetime: boolean;
    editsRemaining: number;
    editsLimit: number;
    dailyExportsLimit: number;
    dailyExportsRemaining: number;
    resetTimeLabel: string;
    isPaid: boolean;
  } | null>(null);

  async function refreshPricing() {
    try {
      const r = await fetch("/api/pricing");
      const d = await r.json();
      if (Array.isArray(d.plans)) setPlans(d.plans);
      if (d.fx) setFx(d.fx);
      if (d.allowance) setAllowance(d.allowance);
    } catch {
      // ignore transient error
    }
  }

  useEffect(() => {
    const t = setTimeout(() => {
      void refreshPricing();
    }, 0);
    return () => clearTimeout(t);
  }, []);

  async function handleSubscribe(
    planId: "CREATOR_MONTHLY" | "CREATOR_SIX_MONTH" | "CREATOR_YEARLY"
  ) {
    if (!isAuthenticated) {
      router.push("/register");
      return;
    }

    setCheckoutResult(null);
    setCheckingOut(planId);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: planId, currency }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCheckoutResult({
          kind: "error",
          title: "Unable to initialize checkout",
          detail: data.error || "Unable to start checkout.",
        });
        toast({
          title: "Checkout unavailable",
          description: data.error || "Unable to start checkout",
          type: "error",
        });
        return;
      }

      const loaded = await loadRazorpaySdk();
      if (!loaded || !window.Razorpay) {
        setCheckoutResult({
          kind: "error",
          title: "Razorpay Checkout SDK could not load",
          detail:
            "Please disable ad/script blockers for checkout.razorpay.com and try again.",
        });
        return;
      }

      const desc =
        currency === "USD"
          ? `${data.planLabel} (${data.periodMonths}-month access pass • $${data.displayAmount.toFixed(
              2
            )} USD from ₹${data.baseInrAmount} INR)`
          : `${data.planLabel} (${data.periodMonths}-month access pass • ₹${data.baseInrAmount} INR)`;

      const rzp = new window.Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency,
        name: "DeltaV by AIM",
        description: desc,
        order_id: data.orderId,
        theme: { color: "#E8913C" },
        modal: {
          ondismiss: () => {
            setCheckingOut(null);
          },
        },
        handler: async (rzpRes) => {
          try {
            const verifyRes = await fetch("/api/billing/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(rzpRes),
            });
            const vData = await verifyRes.json();
            if (!verifyRes.ok) {
              setCheckoutResult({
                kind: "error",
                title: "Payment Verification Failed",
                detail: vData.error || "Subscription was not activated.",
              });
              toast({
                title: "Verification failed",
                description: vData.error,
                type: "error",
              });
              return;
            }
            setCheckoutResult({
              kind: "success",
              title: `${vData.plan} Activated`,
              detail: `Payment verified (${vData.chargedCurrency} ${vData.chargedAmount}, base INR ₹${vData.baseInrAmount}). Valid until ${new Date(
                vData.subscriptionEndsAt
              ).toLocaleDateString()}.`,
            });
            toast({ title: "Subscription activated!", type: "success" });
            await refreshPricing();
          } catch {
            setCheckoutResult({
              kind: "error",
              title: "Verification network error",
              detail:
                "Please check Billing History in Settings; webhook reconciliation will confirm captured payments.",
            });
          } finally {
            setCheckingOut(null);
          }
        },
      });

      rzp.on("payment.failed", (evt) => {
        setCheckingOut(null);
        setCheckoutResult({
          kind: "error",
          title: "Payment Failed",
          detail:
            evt.error?.description ||
            "Your payment did not complete. No subscription access was charged or activated.",
        });
      });

      rzp.open();
    } catch {
      setCheckingOut(null);
      toast({ title: "Network error starting checkout", type: "error" });
    }
  }

  return (
    <div className="min-h-screen bg-[var(--dv-bg)] text-[var(--dv-text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--dv-border)] bg-[var(--dv-header)] backdrop-blur-[14px]">
        <div className="mx-auto flex h-[58px] max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href={isAuthenticated ? "/dashboard" : "/"}>
              <Button variant="ghost" size="sm">
                <ArrowLeft className="h-4 w-4" />
                {isAuthenticated ? "Dashboard" : "Home"}
              </Button>
            </Link>
            <DeltaVLogo size="sm" />
          </div>
          <div className="flex items-center gap-2.5">
            {isAuthenticated && (
              <Link href="/settings">
                <Button variant="outline" size="sm">
                  Billing History
                </Button>
              </Link>
            )}
            <ThemeToggle />
            {!isAuthenticated && (
              <Link href="/login">
                <Button size="sm">Sign In</Button>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-12 space-y-10">
        <div className="text-center max-w-3xl mx-auto space-y-4">
          <div className="inline-flex items-center gap-2 border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] px-3.5 py-1 text-[10.5px] uppercase tracking-[0.14em] text-[var(--dv-amber)]">
            <Sparkles className="h-3 w-3" />
            Official Base INR &amp; Live USD Pricing
          </div>

          <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-[-0.03em]">
            Start Free. Scale Worldwide.
          </h1>
          <p className="text-sm sm:text-base text-[var(--dv-text-soft)]">
            Free accounts receive 2 successful 480p/720p exports daily. Fixed-period
            Creator passes (₹399 Monthly, ₹1,999 / 6 Months, ₹3,499 Yearly)
            unlock 1080p HD, 2K &amp; 4K MP4/MOV exports, premium templates, and
            full multilingual translation.
          </p>

          {allowance && (
            <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] px-4 py-2 text-xs">
              <span>
                Current Plan:{" "}
                <strong className="text-[var(--dv-amber)]">
                  {allowance.planLabel}
                </strong>
              </span>
              <span>•</span>
              {allowance.isOwnerOrLifetime ? (
                <span className="font-semibold text-emerald-500">
                  Permanent Owner • Unlimited Exports &amp; 4K Unlocked
                </span>
              ) : allowance.isPaid ? (
                <span>
                  Remaining Edits:{" "}
                  <strong>
                    {allowance.editsRemaining} / {allowance.editsLimit}
                  </strong>
                </span>
              ) : (
                <span>
                  Daily Exports:{" "}
                  <strong>
                    {allowance.dailyExportsRemaining} / {allowance.dailyExportsLimit} today
                  </strong>{" "}
                  (resets {allowance.resetTimeLabel})
                </span>
              )}
            </div>
          )}

          {/* Currency Selector & Live FX Disclosure */}
          <div className="pt-2 flex flex-col items-center gap-2">
            <div className="inline-flex items-center border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] p-1">
              <button
                onClick={() => setCurrency("INR")}
                className={cn(
                  "px-4 py-1.5 text-[11px] uppercase tracking-[0.12em] font-semibold transition-all cursor-pointer",
                  currency === "INR"
                    ? "bg-[var(--dv-text)] text-[var(--dv-bg)]"
                    : "text-[var(--dv-muted)] hover:text-[var(--dv-text)]"
                )}
              >
                INR (₹ Base)
              </button>
              <button
                onClick={() => setCurrency("USD")}
                className={cn(
                  "px-4 py-1.5 text-[11px] uppercase tracking-[0.12em] font-semibold transition-all cursor-pointer",
                  currency === "USD"
                    ? "bg-[var(--dv-text)] text-[var(--dv-bg)]"
                    : "text-[var(--dv-muted)] hover:text-[var(--dv-text)]"
                )}
              >
                USD ($ International)
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-[var(--dv-text-soft)]">
              <Globe className="h-3.5 w-3.5 text-[var(--dv-amber)]" />
              {fx.available && fx.usdToInrRate ? (
                <span>
                  Live rate: 1 USD ≈ ₹{fx.usdToInrRate.toFixed(2)} INR • Source:{" "}
                  {fx.source}
                  {fx.fetchedAtIso
                    ? ` (Updated ${new Date(fx.fetchedAtIso).toISOString().slice(11, 16)} UTC)`
                    : ""}
                </span>
              ) : (
                <span className="text-amber-500">
                  Live USD exchange rate temporarily unavailable; INR billing remains active.
                </span>
              )}
              <button
                onClick={() => refreshPricing()}
                className="inline-flex items-center gap-1 text-[var(--dv-amber)] hover:underline cursor-pointer"
              >
                <RefreshCw className="h-3 w-3" /> Refresh
              </button>
            </div>
            {currency === "USD" && (
              <p className="text-[11px] text-[var(--dv-muted)] max-w-xl">
                USD prices are dynamically converted from official INR base prices
                (₹399, ₹1,999, ₹3,499). Quote locks for 10 minutes at checkout.
                International payments convert and settle to our Indian bank account
                in INR via Razorpay.
              </p>
            )}
          </div>
        </div>

        {razorpayTestMode && (
          <div className="mx-auto max-w-3xl rounded-xl border border-[var(--dv-teal)] bg-[var(--dv-surface)] px-4 py-2.5 text-center text-xs text-[var(--dv-text-soft)]">
            Razorpay <strong>Test Mode</strong> active (`rzp_test_*`). Fixed-period passes do not auto-renew unless Razorpay Subscriptions are configured.
          </div>
        )}

        {checkoutResult && (
          <div
            className={cn(
              "mx-auto max-w-2xl rounded-xl border p-4 flex items-start gap-3 text-xs",
              checkoutResult.kind === "success"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
            )}
          >
            {checkoutResult.kind === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="font-semibold">{checkoutResult.title}</p>
              <p className="mt-0.5 opacity-90">{checkoutResult.detail}</p>
            </div>
          </div>
        )}

        {!paymentConfigured && (
          <div className="mx-auto max-w-2xl rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 flex items-start gap-3 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                Payment Gateway Configuration Incomplete
              </p>
              <p className="mt-0.5 opacity-90">
                Add `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and
                `RAZORPAY_WEBHOOK_SECRET` in environment variables or Owner
                Console before accepting payments.
              </p>
            </div>
          </div>
        )}

        {/* Pricing Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {plans.map((plan, idx) => {
            const isPopular = plan.id === "CREATOR_SIX_MONTH";
            const usdAvailable = plan.priceUsd !== null;
            const showUsd = currency === "USD" && plan.priceInr > 0 && usdAvailable;
            const priceDisplay =
              plan.priceInr === 0
                ? currency === "USD"
                  ? "$0"
                  : "₹0"
                : showUsd
                ? `$${plan.priceUsd!.toFixed(2)}`
                : `₹${plan.priceInr.toLocaleString("en-IN")}`;

            return (
              <motion.div
                key={plan.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: idx * 0.05 }}
                className={cn(
                  "border p-6 flex flex-col justify-between bg-[var(--dv-surface)]",
                  isPopular
                    ? "border-[var(--dv-amber)]"
                    : "border-[var(--dv-border-strong)]"
                )}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-bold">{plan.name}</h2>
                    {isPopular && (
                      <span className="rounded-full bg-[var(--dv-amber)]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[var(--dv-amber)] border border-[var(--dv-amber)]/35">
                        Best Value
                      </span>
                    )}
                  </div>

                  <div className="mt-4 flex items-baseline gap-1.5">
                    <span className="text-3xl font-extrabold">
                      {priceDisplay}
                    </span>
                    <span className="text-xs text-[var(--dv-muted)]">
                      {plan.intervalLabel}
                    </span>
                  </div>
                  {plan.priceInr > 0 && (
                    <p className="mt-1 text-[11px] font-mono text-[var(--dv-text-soft)]">
                      Base INR: ₹{plan.priceInr.toLocaleString("en-IN")} •{" "}
                      {plan.billingCycleDescription}
                    </p>
                  )}
                  <p className="mt-2 text-xs text-[var(--dv-muted)]">
                    {plan.tagline}
                  </p>

                  <div className="mt-4 rounded-lg border border-[var(--dv-border)] bg-[var(--dv-bg)] px-3 py-2 text-xs font-medium">
                    {plan.editsPeriodLabel} • Max{" "}
                    {plan.maxResolution.toUpperCase()}
                  </div>

                  <ul className="mt-5 space-y-2.5">
                    {plan.features.map((feat) => (
                      <li
                        key={feat}
                        className="flex items-start gap-2 text-xs text-[var(--dv-text-soft)]"
                      >
                        <Check className="h-4 w-4 text-[var(--dv-amber)] mt-0.5 shrink-0" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6">
                  {plan.id === "FREE" ? (
                    <Link
                      href={isAuthenticated ? "/dashboard" : "/register"}
                      className="block"
                    >
                      <Button variant="secondary" className="w-full">
                        {isAuthenticated ? "Go to Studio" : "Start Free"}
                      </Button>
                    </Link>
                  ) : allowance?.isOwnerOrLifetime ? (
                    <Button variant="secondary" className="w-full" disabled>
                      <ShieldCheck className="h-4 w-4 text-emerald-500" />
                      Included in Owner Lifetime Access
                    </Button>
                  ) : (
                    <Button
                      variant={isPopular ? "primary" : "outline"}
                      className="w-full"
                      disabled={
                        checkingOut === plan.id ||
                        (currency === "USD" && !usdAvailable)
                      }
                      onClick={() =>
                        handleSubscribe(
                          plan.id as
                            | "CREATOR_MONTHLY"
                            | "CREATOR_SIX_MONTH"
                            | "CREATOR_YEARLY"
                        )
                      }
                    >
                      {checkingOut === plan.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CreditCard className="h-4 w-4" />
                      )}
                      {currency === "USD" && !usdAvailable
                        ? "USD Rate Unavailable"
                        : paymentConfigured
                        ? `Pay ${priceDisplay}`
                        : `Configure ${paymentProvider}`}
                    </Button>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Comparison Table */}
        <section className="rounded-2xl border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] overflow-hidden">
          <div className="border-b border-[var(--dv-border)] px-6 py-4 flex items-center justify-between">
            <h2 className="text-base font-bold">Official DeltaV Plans Comparison</h2>
            <span className="flex items-center gap-1.5 text-xs text-[var(--dv-muted)]">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              Server-enforced entitlements &amp; HMAC payment verification
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[var(--dv-border)] bg-[var(--dv-bg)] text-[var(--dv-muted)]">
                  <th className="px-5 py-3 font-medium">Feature</th>
                  <th className="px-5 py-3 font-medium">Free</th>
                  <th className="px-5 py-3 font-medium">Monthly (₹399)</th>
                  <th className="px-5 py-3 font-medium">6 Months (₹1,999)</th>
                  <th className="px-5 py-3 font-medium">Yearly (₹3,499)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--dv-border)]">
                <tr>
                  <td className="px-5 py-3.5 font-medium">Access Period</td>
                  <td className="px-5 py-3.5">Daily reset</td>
                  <td className="px-5 py-3.5">1 Month</td>
                  <td className="px-5 py-3.5">6 Months</td>
                  <td className="px-5 py-3.5">12 Months</td>
                </tr>
                <tr>
                  <td className="px-5 py-3.5 font-medium">Max Resolution</td>
                  <td className="px-5 py-3.5">480p / 720p</td>
                  <td className="px-5 py-3.5">1080p / 2K / 4K</td>
                  <td className="px-5 py-3.5">1080p / 2K / 4K</td>
                  <td className="px-5 py-3.5">1080p / 2K / 4K</td>
                </tr>
                <tr>
                  <td className="px-5 py-3.5 font-medium">Formats</td>
                  <td className="px-5 py-3.5">MP4, MOV, SRT, VTT</td>
                  <td className="px-5 py-3.5">MP4, MOV, H.264/H.265</td>
                  <td className="px-5 py-3.5">MP4, MOV, H.264/H.265</td>
                  <td className="px-5 py-3.5">MP4, MOV, H.264/H.265</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
