"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bell,
  CheckCircle2,
  KeyRound,
  Laptop,
  Loader2,
  Palette,
  Plus,
  ShieldCheck,
  Trash2,
  User,
} from "lucide-react";
import { DeltaVLogo } from "@/components/DeltaVLogo";
import { ThemeToggle } from "@/components/ThemeProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { AVAILABLE_FONTS, SUPPORTED_LANGUAGES } from "@/lib/presets";
import { formatRelativeDate } from "@/lib/utils";

interface BrandKitItem {
  id: string;
  name: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  fontFamily: string;
  introText: string | null;
  outroText: string | null;
}

interface SessionItem {
  id: string;
  deviceLabel: string;
  ipHash: string | null;
  mfaVerified: boolean;
  lastActiveAt: string;
  isCurrent: boolean;
}

interface NotificationItem {
  id: string;
  deviceLabel: string;
  success: boolean;
  reason: string | null;
  createdAt: string;
}

interface BillingTransactionItem {
  id: string;
  plan: string;
  currency: string;
  amount: number;
  baseInrAmount: number;
  chargedCurrency: string;
  chargedAmount: number;
  exchangeRate: number | null;
  convertedInrAmount: number | null;
  feeInr: number | null;
  taxInr: number | null;
  netSettlementInr: number | null;
  settlementStatus: string | null;
  providerPaymentId: string | null;
  providerOrderId: string | null;
  receipt: string | null;
  failureReason: string | null;
  status: string;
  createdAt: string;
}

interface SubscriptionStateItem {
  plan: string;
  subscriptionStatus: string;
  subscriptionEndsAt: string | null;
  editsLimit: number;
  editsUsed: number;
  role: string;
  lifetimeAccess: boolean;
}

export function SettingsClient() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [defaultLanguage, setDefaultLanguage] = useState("en");
  const [exportQuality, setExportQuality] = useState("high");
  const [exportAspectRatio, setExportAspectRatio] = useState("16:9");

  const [sttBaseUrl, setSttBaseUrl] = useState("https://api.openai.com/v1");
  const [sttModel, setSttModel] = useState("whisper-1");
  const [sttApiKey, setSttApiKey] = useState("");
  const [sttConfigured, setSttConfigured] = useState(false);
  const [sttMasked, setSttMasked] = useState("");

  const [llmBaseUrl, setLlmBaseUrl] = useState("https://api.openai.com/v1");
  const [llmModel, setLlmModel] = useState("gpt-4o-mini");
  const [llmApiKey, setLlmApiKey] = useState("");
  const [llmConfigured, setLlmConfigured] = useState(false);
  const [llmMasked, setLlmMasked] = useState("");

  const [brandKits, setBrandKits] = useState<BrandKitItem[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [billingHistory, setBillingHistory] = useState<BillingTransactionItem[]>([]);
  const [subState, setSubState] = useState<SubscriptionStateItem | null>(null);
  const [cancellingSub, setCancellingSub] = useState(false);
  const [allowance, setAllowance] = useState<{
    planLabel: string;
    isOwnerOrLifetime: boolean;
    isPaid: boolean;
    dailyExportsRemaining: number;
    dailyExportsLimit: number;
    resetTimeLabel: string;
    maxResolution: string;
    ownerVerificationPending: boolean;
  } | null>(null);

  const [newKitName, setNewKitName] = useState("");
  const [newKitPrimary, setNewKitPrimary] = useState("#7c3aed");
  const [newKitSecondary] = useState("#3b82f6");
  const [newKitAccent, setNewKitAccent] = useState("#f59e0b");
  const [newKitFont, setNewKitFont] = useState("Inter");

  async function loadAll() {
    try {
      const [meRes, kitRes, sessRes, billRes] = await Promise.all([
        fetch("/api/auth/me"),
        fetch("/api/brand-kits"),
        fetch("/api/auth/sessions"),
        fetch("/api/billing/history"),
      ]);
      const meData = await meRes.json();
      const kitData = await kitRes.json();
      const sessData = await sessRes.json();
      const billData = await billRes.json().catch(() => ({}));

      if (meData.user) {
        setName(meData.user.name || "");
        setEmail(meData.user.email || "");
        const s = meData.user.settings;
        if (s) {
          setDefaultLanguage(s.defaultLanguage || "en");
          setExportQuality(s.exportQuality || "high");
          setExportAspectRatio(s.exportAspectRatio || "16:9");
          setSttBaseUrl(s.sttBaseUrl || "https://api.openai.com/v1");
          setSttModel(s.sttModel || "whisper-1");
          setSttConfigured(Boolean(s.sttKeyConfigured));
          setSttMasked(s.sttKeyMasked || "");
          setLlmBaseUrl(s.llmBaseUrl || "https://api.openai.com/v1");
          setLlmModel(s.llmModel || "gpt-4o-mini");
          setLlmConfigured(Boolean(s.llmKeyConfigured));
          setLlmMasked(s.llmKeyMasked || "");
        }
      }
      if (meData.allowance) setAllowance(meData.allowance);
      if (kitData.brandKits) setBrandKits(kitData.brandKits);
      if (sessData.sessions) setSessions(sessData.sessions);
      if (sessData.notifications) setNotifications(sessData.notifications);
      if (billData.transactions) setBillingHistory(billData.transactions);
      if (billData.subscription) setSubState(billData.subscription);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => {
      void loadAll();
    }, 0);
    return () => clearTimeout(t);
  }, []);

  async function handleCancelSubscription() {
    setCancellingSub(true);
    try {
      const res = await fetch("/api/billing/cancel", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: data.error || "Unable to cancel", type: "error" });
        return;
      }
      toast({ title: "Subscription renewal cancelled", type: "info" });
      await loadAll();
    } finally {
      setCancellingSub(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          defaultLanguage,
          exportQuality,
          exportAspectRatio,
          sttBaseUrl,
          sttModel,
          sttApiKey: sttApiKey || undefined,
          llmBaseUrl,
          llmModel,
          llmApiKey: llmApiKey || undefined,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        toast({ title: d.error || "Failed to save", type: "error" });
        return;
      }
      setSttApiKey("");
      setLlmApiKey("");
      toast({ title: "Settings saved securely", type: "success" });
      void loadAll();
    } finally {
      setSaving(false);
    }
  }

  async function handleClearKey(type: "stt" | "llm") {
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        type === "stt" ? { clearSttKey: true } : { clearLlmKey: true }
      ),
    });
    toast({ title: "API key removed", type: "info" });
    void loadAll();
  }

  async function handleCreateBrandKit(e: React.FormEvent) {
    e.preventDefault();
    if (!newKitName.trim()) return;
    const res = await fetch("/api/brand-kits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newKitName.trim(),
        primaryColor: newKitPrimary,
        secondaryColor: newKitSecondary,
        accentColor: newKitAccent,
        fontFamily: newKitFont,
      }),
    });
    if (res.ok) {
      setNewKitName("");
      toast({ title: "Brand kit created", type: "success" });
      void loadAll();
    }
  }

  async function handleDeleteKit(id: string) {
    await fetch(`/api/brand-kits/${id}`, { method: "DELETE" });
    void loadAll();
  }

  async function revokeSession(sessionId?: string, allOthers = false) {
    const q = allOthers
      ? "allOthers=true"
      : `sessionId=${encodeURIComponent(sessionId || "")}`;
    await fetch(`/api/auth/sessions?${q}`, { method: "DELETE" });
    toast({
      title: allOthers ? "Signed out other devices" : "Session revoked",
      type: "info",
    });
    void loadAll();
  }

  return (
    <div className="min-h-screen bg-[var(--dv-bg)] text-[var(--dv-text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--dv-border)] bg-[var(--dv-header)] backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href="/dashboard">
              <Button variant="ghost" size="sm">
                <ArrowLeft className="h-4 w-4" /> Dashboard
              </Button>
            </Link>
            <DeltaVLogo size="sm" />
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs text-[var(--dv-muted)]">
              Account &amp; AI Settings
            </span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6 py-8 space-y-8">
        {loading ? (
          <div className="h-64 rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] animate-pulse" />
        ) : (
          <>
            {allowance && (
              <section className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--dv-muted)]">
                    DeltaV by AIM Membership
                  </p>
                  <p className="mt-1 text-base font-bold flex items-center gap-2">
                    {allowance.planLabel}
                    {allowance.isOwnerOrLifetime && (
                      <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
                        Lifetime Access
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--dv-muted)]">
                    {allowance.isOwnerOrLifetime
                      ? "Permanent Owner privileges active. Unlimited edits and 720p/1080p/4K exports enabled."
                      : allowance.isPaid
                      ? `Max resolution: ${allowance.maxResolution.toUpperCase()}`
                      : `Daily exports: ${allowance.dailyExportsRemaining} / ${allowance.dailyExportsLimit} remaining today • Resets at ${allowance.resetTimeLabel}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {allowance.isOwnerOrLifetime ? (
                    <Link href="/owner">
                      <Button variant="outline" size="sm">
                        Open Owner Control Panel
                      </Button>
                    </Link>
                  ) : allowance.ownerVerificationPending ? (
                    <Link href="/owner-setup">
                      <Button size="sm">Verify Owner Account (MFA)</Button>
                    </Link>
                  ) : (
                    <Link href="/pricing">
                      <Button variant="outline" size="sm">
                        {allowance.isPaid ? "Manage Plan" : "View Plans"}
                      </Button>
                    </Link>
                  )}
                </div>
              </section>
            )}

            <form onSubmit={handleSaveSettings} className="space-y-6">
              {/* Profile & Defaults */}
              <section className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-6 space-y-5">
                <div className="flex items-center gap-2.5 border-b border-[var(--dv-border)] pb-4">
                  <User className="h-4 w-4 text-[#E8913C]" />
                  <h2 className="text-base font-semibold">
                    Creator Profile &amp; Studio Defaults
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--dv-muted)] mb-1.5">
                      Display Name
                    </label>
                    <Input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--dv-muted)] mb-1.5">
                      Email Address
                    </label>
                    <Input value={email} disabled />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--dv-muted)] mb-1.5">
                      Default Spoken Language
                    </label>
                    <select
                      value={defaultLanguage}
                      onChange={(e) => setDefaultLanguage(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[var(--dv-border-strong)] bg-[var(--dv-input-bg)] px-3 text-sm"
                    >
                      {SUPPORTED_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label} ({l.nativeLabel})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--dv-muted)] mb-1.5">
                      Default Export Quality
                    </label>
                    <select
                      value={exportQuality}
                      onChange={(e) => setExportQuality(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[var(--dv-border-strong)] bg-[var(--dv-input-bg)] px-3 text-sm"
                    >
                      <option value="draft">Draft (Fastest)</option>
                      <option value="standard">Standard</option>
                      <option value="high">High (Recommended)</option>
                      <option value="ultra">Ultra</option>
                    </select>
                  </div>
                </div>
              </section>

              {/* AI Providers */}
              <section className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dv-border)] pb-4">
                  <div className="flex items-center gap-2.5">
                    <KeyRound className="h-4 w-4 text-blue-400" />
                    <div>
                      <h2 className="text-base font-semibold">
                        Personal AI Provider Keys (Optional BYOK)
                      </h2>
                      <p className="text-xs text-[var(--dv-muted)]">
                        Keys are encrypted with AES-256-GCM server-side and never
                        exposed to the browser.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        setSttBaseUrl(
                          "https://generativelanguage.googleapis.com/v1beta/openai"
                        );
                        setSttModel("gemini-2.5-flash");
                        setLlmBaseUrl(
                          "https://generativelanguage.googleapis.com/v1beta/openai"
                        );
                        setLlmModel("gemini-2.5-flash");
                        toast({
                          title: "Gemini OpenAI-compatible defaults filled",
                          description:
                            "Primary Gemini transcription (gemini-3.5-transcribe) uses server GEMINI_API_KEY in .env automatically.",
                          type: "info",
                        });
                      }}
                    >
                      Use Gemini BYOK Defaults
                    </Button>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-400 border border-emerald-500/20">
                      <ShieldCheck className="h-3.5 w-3.5" /> Encrypted Storage
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">
                        Speech-to-Text (Subtitles)
                      </span>
                      {sttConfigured ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" /> {sttMasked}
                        </span>
                      ) : (
                        <span className="text-[11px] text-amber-400">
                          Not configured
                        </span>
                      )}
                    </div>
                    <Input
                      value={sttBaseUrl}
                      onChange={(e) => setSttBaseUrl(e.target.value)}
                      placeholder="https://api.openai.com/v1"
                    />
                    <Input
                      value={sttModel}
                      onChange={(e) => setSttModel(e.target.value)}
                      placeholder="whisper-1"
                    />
                    <div className="flex gap-2">
                      <Input
                        type="password"
                        value={sttApiKey}
                        onChange={(e) => setSttApiKey(e.target.value)}
                        placeholder="sk-... or gsk_..."
                      />
                      {sttConfigured &&
                        sttMasked &&
                        !sttMasked.startsWith("Configured") &&
                        !sttMasked.startsWith("Google") &&
                        !sttMasked.startsWith("AssemblyAI") &&
                        !sttMasked.startsWith("Local") && (
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            onClick={() => handleClearKey("stt")}
                          >
                            Clear
                          </Button>
                        )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">
                        LLM (Translation, Highlights, Chapters)
                      </span>
                      {llmConfigured ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" /> {llmMasked}
                        </span>
                      ) : (
                        <span className="text-[11px] text-amber-400">
                          Not configured
                        </span>
                      )}
                    </div>
                    <Input
                      value={llmBaseUrl}
                      onChange={(e) => setLlmBaseUrl(e.target.value)}
                      placeholder="https://api.openai.com/v1"
                    />
                    <Input
                      value={llmModel}
                      onChange={(e) => setLlmModel(e.target.value)}
                      placeholder="gpt-4o-mini"
                    />
                    <div className="flex gap-2">
                      <Input
                        type="password"
                        value={llmApiKey}
                        onChange={(e) => setLlmApiKey(e.target.value)}
                        placeholder="sk-... or gsk_..."
                      />
                      {llmConfigured &&
                        llmMasked !== "Shared with STT key" &&
                        llmMasked !== "Configured on server" &&
                        llmMasked !== "Configured by platform" &&
                        !llmMasked.startsWith("Google") && (
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            onClick={() => handleClearKey("llm")}
                          >
                            Clear
                          </Button>
                        )}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button type="submit" disabled={saving}>
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    Save Settings
                  </Button>
                </div>
              </section>
            </form>

            {/* Device & Session Management + Login Notifications */}
            <section className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dv-border)] pb-4">
                <div className="flex items-center gap-2.5">
                  <Laptop className="h-4 w-4 text-emerald-400" />
                  <h2 className="text-base font-semibold">
                    Active Sessions &amp; Login Activity
                  </h2>
                </div>
                {sessions.length > 1 && (
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => revokeSession(undefined, true)}
                  >
                    Sign Out Other Devices
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[var(--dv-muted)]">
                    Active Sessions ({sessions.length})
                  </p>
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold">
                          {s.deviceLabel}{" "}
                          {s.isCurrent && (
                            <span className="ml-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-400">
                              Current
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-[var(--dv-muted)]">
                          Active {formatRelativeDate(s.lastActiveAt)}
                          {s.mfaVerified ? " • MFA Verified" : ""}
                        </p>
                      </div>
                      {!s.isCurrent && (
                        <Button
                          variant="danger"
                          size="xs"
                          onClick={() => revokeSession(s.id)}
                        >
                          Revoke
                        </Button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[var(--dv-muted)] flex items-center gap-1.5">
                    <Bell className="h-3.5 w-3.5" /> Recent Login Notifications
                  </p>
                  {notifications.slice(0, 5).map((n) => (
                    <div
                      key={n.id}
                      className="flex items-center justify-between rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3 text-xs"
                    >
                      <div>
                        <p className="font-medium">
                          {n.reason || "Login event"} — {n.deviceLabel}
                        </p>
                        <p className="text-[11px] text-[var(--dv-muted)]">
                          {formatRelativeDate(n.createdAt)}
                        </p>
                      </div>
                      <span
                        className={
                          n.success ? "text-emerald-400" : "text-red-400"
                        }
                      >
                        {n.success ? "OK" : "Failed"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Brand Kits */}
            <section className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-6 space-y-5">
              <div className="flex items-center gap-2.5 border-b border-[var(--dv-border)] pb-4">
                <Palette className="h-4 w-4 text-amber-400" />
                <h2 className="text-base font-semibold">Creator Brand Kits</h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {brandKits.map((kit) => (
                  <div
                    key={kit.id}
                    className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold">{kit.name}</h3>
                        <button
                          onClick={() => handleDeleteKit(kit.id)}
                          className="text-[var(--dv-muted)] hover:text-red-400 cursor-pointer"
                          title="Delete brand kit"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="mt-1 text-xs text-[var(--dv-muted)]">
                        Font: {kit.fontFamily}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {[kit.primaryColor, kit.secondaryColor, kit.accentColor].map(
                        (c, i) => (
                          <div
                            key={i}
                            className="h-6 w-6 rounded-md border border-[var(--dv-border-strong)]"
                            style={{ backgroundColor: c }}
                          />
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <form
                onSubmit={handleCreateBrandKit}
                className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-4 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end"
              >
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                    Brand Kit Name
                  </label>
                  <Input
                    value={newKitName}
                    onChange={(e) => setNewKitName(e.target.value)}
                    placeholder="e.g., Marathi Tech Channel"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                    Font
                  </label>
                  <select
                    value={newKitFont}
                    onChange={(e) => setNewKitFont(e.target.value)}
                    className="h-9 w-full rounded-lg border border-[var(--dv-border-strong)] bg-[var(--dv-input-bg)] px-2 text-xs"
                  >
                    {AVAILABLE_FONTS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.id}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex gap-2">
                  <div>
                    <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                      Primary
                    </label>
                    <input
                      type="color"
                      value={newKitPrimary}
                      onChange={(e) => setNewKitPrimary(e.target.value)}
                      className="h-9 w-12 rounded bg-transparent cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                      Accent
                    </label>
                    <input
                      type="color"
                      value={newKitAccent}
                      onChange={(e) => setNewKitAccent(e.target.value)}
                      className="h-9 w-12 rounded bg-transparent cursor-pointer"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2 flex justify-end">
                  <Button
                    type="submit"
                    variant="secondary"
                    className="w-full sm:w-auto"
                  >
                    <Plus className="h-4 w-4" /> Add Brand Kit
                  </Button>
                </div>
              </form>
            </section>

            {/* Subscription & Billing / INR Settlement History */}
            <section className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--dv-border)] pb-4">
                <div>
                  <h2 className="text-base font-semibold">
                    Subscription &amp; Billing History
                  </h2>
                  <p className="text-xs text-[var(--dv-muted)] mt-0.5">
                    {subState && subState.plan !== "FREE" && !subState.lifetimeAccess
                      ? `Plan: ${subState.plan} • Status: ${subState.subscriptionStatus}${
                          subState.subscriptionEndsAt
                            ? ` • Valid until ${new Date(
                                subState.subscriptionEndsAt
                              ).toLocaleDateString()}`
                            : ""
                        }`
                      : "Official INR base plans (₹399/mo, ₹1,999/6 mo, ₹3,499/yr) with Razorpay settlement tracking."}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {subState &&
                    subState.plan !== "FREE" &&
                    subState.subscriptionStatus === "ACTIVE" &&
                    !subState.lifetimeAccess && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={cancellingSub}
                        onClick={handleCancelSubscription}
                      >
                        Cancel Plan
                      </Button>
                    )}
                  <Link href="/pricing">
                    <Button size="sm" variant="secondary">
                      View Plans
                    </Button>
                  </Link>
                </div>
              </div>

              {billingHistory.length === 0 ? (
                <p className="text-xs text-[var(--dv-muted)]">
                  No payment transactions recorded yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--dv-border)] text-[var(--dv-muted)]">
                        <th className="py-2 pr-3 font-medium">Date</th>
                        <th className="py-2 pr-3 font-medium">Plan</th>
                        <th className="py-2 pr-3 font-medium">Charged</th>
                        <th className="py-2 pr-3 font-medium">Base INR / FX</th>
                        <th className="py-2 pr-3 font-medium">Settlement (INR)</th>
                        <th className="py-2 pr-3 font-medium">Status</th>
                        <th className="py-2 font-medium">Transaction ID</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--dv-border)]">
                      {billingHistory.map((tx) => (
                        <tr key={tx.id}>
                          <td className="py-2.5 pr-3 font-mono text-[11px]">
                            {new Date(tx.createdAt).toLocaleDateString()}
                          </td>
                          <td className="py-2.5 pr-3 font-medium">{tx.plan}</td>
                          <td className="py-2.5 pr-3 font-mono">
                            {tx.chargedCurrency} {tx.chargedAmount}
                          </td>
                          <td className="py-2.5 pr-3 text-[11px] text-[var(--dv-text-soft)]">
                            ₹{tx.baseInrAmount} INR
                            {tx.exchangeRate ? ` (FX ${tx.exchangeRate.toFixed(4)})` : ""}
                          </td>
                          <td className="py-2.5 pr-3 text-[11px]">
                            {tx.netSettlementInr !== null ? (
                              <span>
                                Net ₹{tx.netSettlementInr}
                                {tx.feeInr !== null ? ` (Fee ₹${tx.feeInr})` : ""}
                              </span>
                            ) : (
                              <span className="text-[var(--dv-muted)]">
                                {tx.settlementStatus || "—"}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3">
                            <span className="font-semibold">{tx.status}</span>
                            {tx.failureReason && (
                              <p className="text-[10px] text-red-500">
                                {tx.failureReason}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 font-mono text-[10px] text-[var(--dv-muted)]">
                            {tx.providerPaymentId || tx.providerOrderId || tx.id}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
