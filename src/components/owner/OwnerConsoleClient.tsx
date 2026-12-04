"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  Cpu,
  CreditCard,
  Database,
  HardDrive,
  History,
  Loader2,
  RotateCcw,
  Save,
  Shield,
  Users,
} from "lucide-react";
import { DeltaVLogo } from "@/components/DeltaVLogo";
import { ThemeToggle } from "@/components/ThemeProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { cn, formatBytes, formatRelativeDate } from "@/lib/utils";

interface OverviewResponse {
  actorRole: string;
  stats: {
    totalUsers: number;
    activeUsers: number;
    newRegistrations: number;
    freeUsers: number;
    paidSubscribers: number;
    paidMonthly: number;
    paidYearly: number;
    cancellations: number;
    monthlyRevenueInr: number;
    annualRevenueInr: number;
    videosUploaded: number;
    aiTranscriptionsTotal: number;
    aiTranscriptionsCompleted: number;
    exportsTotal: number;
    failedJobs: number;
    storageUsedBytes: number;
    systemHealth: { database: string; ffmpeg: string; storage: string };
  };
  users: Array<{
    id: string;
    email: string;
    name: string;
    role: string;
    plan: string;
    subscriptionStatus: string;
    editsLimit: number;
    editsUsed: number;
    isSuspended: boolean;
    mfaEnabled: boolean;
    storageUsedBytes: number;
    createdAt: string;
  }>;
  transactions: Array<{
    id: string;
    plan: string;
    currency: string;
    amount: number;
    provider: string;
    status: string;
    createdAt: string;
    user: { email: string; name: string };
  }>;
  auditLogs: Array<{
    id: string;
    actorEmail: string;
    actorRole: string;
    action: string;
    targetType: string;
    targetId: string | null;
    previousValue: string | null;
    newValue: string | null;
    success: boolean;
    createdAt: string;
  }>;
  backups: Array<{
    id: string;
    filename: string;
    sizeBytes: number;
    sha256: string;
    isProtected: boolean;
    status: string;
    createdAt: string;
  }>;
  config: {
    monthlyPriceInr: number;
    sixMonthPriceInr?: number;
    yearlyPriceInr: number;
    monthlyPriceUsd: number;
    sixMonthPriceUsd?: number;
    yearlyPriceUsd: number;
    freeEditsLimit: number;
    monthlyEditsLimit: number;
    sixMonthEditsLimit?: number;
    yearlyEditsLimit: number;
    maintenanceMode: boolean;
    registrationsEnabled: boolean;
    freeTrialEnabled: boolean;
    maxUploadMb: number;
    paymentProvider?: "razorpay" | "stripe";
    paymentKeyId?: string;
    paymentSecretConfigured?: boolean;
    systemSttBaseUrl?: string;
    systemSttModel?: string;
    systemSttConfigured?: boolean;
    systemLlmBaseUrl?: string;
    systemLlmModel?: string;
    systemLlmConfigured?: boolean;
  };
}

export function OwnerConsoleClient() {
  const { toast } = useToast();
  const [tab, setTab] = useState<
    "overview" | "users" | "finance" | "platform" | "audit" | "backups"
  >("overview");
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [userSearch, setUserSearch] = useState("");
  const [confirmTotpCode, setConfirmTotpCode] = useState("");

  // Editable config fields
  const [monthlyInr, setMonthlyInr] = useState(399);
  const [sixMonthInr, setSixMonthInr] = useState(1999);
  const [yearlyInr, setYearlyInr] = useState(3499);
  const [monthlyUsd, setMonthlyUsd] = useState(9);
  const [yearlyUsd, setYearlyUsd] = useState(79);
  const [freeEdits, setFreeEdits] = useState(2);
  const [monthlyEdits, setMonthlyEdits] = useState(30);
  const [sixMonthEdits, setSixMonthEdits] = useState(180);
  const [yearlyEdits, setYearlyEdits] = useState(400);
  const [paymentProvider, setPaymentProvider] = useState<"razorpay" | "stripe">(
    "razorpay"
  );
  const [paymentKeyId, setPaymentKeyId] = useState("");
  const [paymentSecret, setPaymentSecret] = useState("");
  const [sttBaseUrl, setSttBaseUrl] = useState("");
  const [sttModel, setSttModel] = useState("");
  const [sttKey, setSttKey] = useState("");
  const [llmBaseUrl, setLlmBaseUrl] = useState("");
  const [llmModel, setLlmModel] = useState("");
  const [llmKey, setLlmKey] = useState("");
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [registrationsEnabled, setRegistrationsEnabled] = useState(true);
  const [freeTrialEnabled, setFreeTrialEnabled] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch("/api/owner/overview");
      const json = (await res.json()) as OverviewResponse;
      if (!res.ok) {
        toast({
          title: (json as unknown as { error?: string }).error || "Access denied",
          type: "error",
        });
        return;
      }
      setData(json);
      setMonthlyInr(json.config.monthlyPriceInr);
      if (json.config.sixMonthPriceInr) setSixMonthInr(json.config.sixMonthPriceInr);
      setYearlyInr(json.config.yearlyPriceInr);
      setMonthlyUsd(json.config.monthlyPriceUsd);
      setYearlyUsd(json.config.yearlyPriceUsd);
      setFreeEdits(json.config.freeEditsLimit);
      setMonthlyEdits(json.config.monthlyEditsLimit);
      if (json.config.sixMonthEditsLimit) setSixMonthEdits(json.config.sixMonthEditsLimit);
      setYearlyEdits(json.config.yearlyEditsLimit);
      if (json.config.paymentProvider) setPaymentProvider(json.config.paymentProvider);
      if (json.config.paymentKeyId !== undefined) setPaymentKeyId(json.config.paymentKeyId);
      if (json.config.systemSttBaseUrl) setSttBaseUrl(json.config.systemSttBaseUrl);
      if (json.config.systemSttModel) setSttModel(json.config.systemSttModel);
      if (json.config.systemLlmBaseUrl) setLlmBaseUrl(json.config.systemLlmBaseUrl);
      if (json.config.systemLlmModel) setLlmModel(json.config.systemLlmModel);
      setMaintenanceMode(json.config.maintenanceMode);
      setRegistrationsEnabled(json.config.registrationsEnabled);
      setFreeTrialEnabled(json.config.freeTrialEnabled);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadOverview();
    }, 0);
    return () => clearTimeout(t);
  }, [loadOverview]);

  async function handleSaveConfig(payload: Record<string, unknown>) {
    setSavingConfig(true);
    try {
      const res = await fetch("/api/owner/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          confirmTotpCode: confirmTotpCode || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({ title: json.error || "Update blocked", type: "error" });
        return;
      }
      setPaymentSecret("");
      setSttKey("");
      setLlmKey("");
      toast({ title: "Configuration updated & logged", type: "success" });
      void loadOverview();
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleUserPatch(
    targetUserId: string,
    patch: Record<string, unknown>
  ) {
    const res = await fetch("/api/owner/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetUserId, ...patch }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast({ title: json.error || "Action blocked", type: "error" });
      return;
    }
    toast({ title: "User updated", type: "success" });
    void loadOverview();
  }

  async function handleCreateBackup() {
    const res = await fetch("/api/owner/backups", { method: "POST" });
    const json = await res.json();
    if (!res.ok) {
      toast({ title: json.error || "Backup failed", type: "error" });
      return;
    }
    toast({ title: `Backup created: ${json.backup.filename}`, type: "success" });
    void loadOverview();
  }

  async function handleRestoreBackup(backupId: string) {
    if (!confirmTotpCode) {
      toast({
        title: "Enter your 6-digit MFA code first to restore a database backup.",
        type: "error",
      });
      return;
    }
    const res = await fetch("/api/owner/backups", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ backupId, confirmTotpCode }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast({ title: json.error || "Restore failed", type: "error" });
      return;
    }
    toast({ title: `Restored from ${json.restoredFilename}`, type: "success" });
    void loadOverview();
  }

  if (loading || !data) {
    return (
      <div className="min-h-screen bg-[var(--dv-bg)] flex items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-violet-500" />
      </div>
    );
  }

  const isOwner = data.actorRole === "OWNER";
  const filteredUsers = data.users.filter(
    (u) =>
      !userSearch.trim() ||
      u.email.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.name.toLowerCase().includes(userSearch.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-[var(--dv-bg)] text-[var(--dv-text)]">
      <header className="sticky top-0 z-30 border-b border-[var(--dv-border)] bg-[var(--dv-header)] backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href="/dashboard">
              <Button variant="ghost" size="sm">
                <ArrowLeft className="h-4 w-4" /> Studio
              </Button>
            </Link>
            <DeltaVLogo size="sm" />
            <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-violet-400 border border-violet-500/30">
              <Shield className="h-3 w-3" /> {data.actorRole} MASTER CONTROL
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {isOwner && (
              <Input
                value={confirmTotpCode}
                onChange={(e) => setConfirmTotpCode(e.target.value)}
                maxLength={6}
                placeholder="MFA Code (for sensitive edits)"
                className="h-8 w-44 text-xs font-mono"
              />
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 space-y-6">
        {/* Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-[var(--dv-border)] pb-3">
          {[
            { id: "overview", label: "Overview & Health", icon: Activity },
            { id: "users", label: "Users & RBAC", icon: Users },
            { id: "finance", label: "Pricing & Financials", icon: CreditCard },
            { id: "platform", label: "AI & Platform", icon: Cpu },
            { id: "audit", label: "Audit Logs", icon: History },
            { id: "backups", label: "Backups & Recovery", icon: Database },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold border transition-colors cursor-pointer",
                tab === t.id
                  ? "border-violet-500 bg-violet-500/20"
                  : "border-[var(--dv-border)] bg-[var(--dv-surface)] text-[var(--dv-muted)] hover:text-[var(--dv-text)]"
              )}
            >
              <t.icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          ))}
        </div>

        {tab === "overview" && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                { label: "Total Users", value: data.stats.totalUsers },
                { label: "Active Sessions (7d)", value: data.stats.activeUsers },
                { label: "New Registrations (7d)", value: data.stats.newRegistrations },
                { label: "Free Plan Users", value: data.stats.freeUsers },
                { label: "Paid Subscribers", value: data.stats.paidSubscribers },
                { label: "Monthly Revenue (INR)", value: `₹${data.stats.monthlyRevenueInr}` },
                { label: "Annual Revenue (INR)", value: `₹${data.stats.annualRevenueInr}` },
                { label: "Cancellations", value: data.stats.cancellations },
                { label: "Videos Uploaded", value: data.stats.videosUploaded },
                {
                  label: "AI Transcriptions",
                  value: `${data.stats.aiTranscriptionsCompleted}/${data.stats.aiTranscriptionsTotal}`,
                },
                { label: "Total Exports", value: data.stats.exportsTotal },
                { label: "Failed Processing Jobs", value: data.stats.failedJobs },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-4"
                >
                  <p className="text-[11px] text-[var(--dv-muted)]">{stat.label}</p>
                  <p className="mt-1.5 text-2xl font-bold">{stat.value}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-5 space-y-2">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <HardDrive className="h-4 w-4 text-violet-400" />
                  Storage Consumption
                </h3>
                <p className="text-xl font-bold">
                  {formatBytes(data.stats.storageUsedBytes)}
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-5 space-y-2">
                <h3 className="text-sm font-semibold">System Health</h3>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-emerald-400">
                    Database: {data.stats.systemHealth.database}
                  </span>
                  <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-emerald-400">
                    FFmpeg: {data.stats.systemHealth.ffmpeg}
                  </span>
                  <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-emerald-400">
                    Storage: {data.stats.systemHealth.storage}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "users" && (
          <div className="space-y-4">
            <Input
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search users by name or email..."
              className="max-w-md"
            />
            <div className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--dv-border)] bg-[var(--dv-bg)] text-[var(--dv-muted)]">
                    <th className="p-3.5">User</th>
                    <th className="p-3.5">Role</th>
                    <th className="p-3.5">Plan &amp; Usage</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--dv-border)]">
                  {filteredUsers.map((u) => (
                    <tr key={u.id}>
                      <td className="p-3.5">
                        <p className="font-semibold">{u.name}</p>
                        <p className="text-[11px] text-[var(--dv-muted)]">{u.email}</p>
                      </td>
                      <td className="p-3.5">
                        {u.role === "OWNER" ? (
                          <span className="rounded-full bg-violet-500/20 px-2.5 py-0.5 text-[11px] font-bold text-violet-400 border border-violet-500/40">
                            OWNER (Immutable)
                          </span>
                        ) : (
                          <select
                            value={u.role}
                            disabled={!isOwner}
                            onChange={(e) =>
                              handleUserPatch(u.id, { role: e.target.value })
                            }
                            className="h-8 rounded border border-[var(--dv-border-strong)] bg-[var(--dv-input-bg)] px-2 text-xs"
                          >
                            <option value="USER">USER</option>
                            <option value="SUPPORT">SUPPORT</option>
                            <option value="MODERATOR">MODERATOR</option>
                            <option value="ADMIN">ADMIN</option>
                            <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                          </select>
                        )}
                      </td>
                      <td className="p-3.5">
                        <p>{u.plan}</p>
                        <p className="text-[11px] text-[var(--dv-muted)]">
                          {u.editsUsed} / {u.editsLimit} edits
                        </p>
                      </td>
                      <td className="p-3.5">
                        <span
                          className={
                            u.isSuspended ? "text-red-400" : "text-emerald-400"
                          }
                        >
                          {u.isSuspended ? "Suspended" : "Active"}
                        </span>
                      </td>
                      <td className="p-3.5">
                        {u.role !== "OWNER" && (
                          <Button
                            size="xs"
                            variant={u.isSuspended ? "secondary" : "danger"}
                            onClick={() =>
                              handleUserPatch(u.id, {
                                isSuspended: !u.isSuspended,
                              })
                            }
                          >
                            {u.isSuspended ? "Unsuspend" : "Suspend"}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "finance" && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-5 space-y-4">
              <h3 className="text-sm font-bold">
                Subscription Pricing &amp; Allowances (Requires MFA Code above)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                    Monthly Price (INR ₹)
                  </label>
                  <Input
                    type="number"
                    value={monthlyInr}
                    onChange={(e) => setMonthlyInr(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                    6 Months Price (INR ₹)
                  </label>
                  <Input
                    type="number"
                    value={sixMonthInr}
                    onChange={(e) => setSixMonthInr(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                    Yearly Price (INR ₹)
                  </label>
                  <Input
                    type="number"
                    value={yearlyInr}
                    onChange={(e) => setYearlyInr(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                    Free Trial Edits / Device
                  </label>
                  <Input
                    type="number"
                    value={freeEdits}
                    onChange={(e) => setFreeEdits(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                    Monthly Price (USD $)
                  </label>
                  <Input
                    type="number"
                    value={monthlyUsd}
                    onChange={(e) => setMonthlyUsd(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                    Yearly Price (USD $)
                  </label>
                  <Input
                    type="number"
                    value={yearlyUsd}
                    onChange={(e) => setYearlyUsd(Number(e.target.value))}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                      Monthly Edits
                    </label>
                    <Input
                      type="number"
                      value={monthlyEdits}
                      onChange={(e) => setMonthlyEdits(Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                      Yearly Edits
                    </label>
                    <Input
                      type="number"
                      value={yearlyEdits}
                      onChange={(e) => setYearlyEdits(Number(e.target.value))}
                    />
                  </div>
                </div>
              </div>

              {isOwner && (
                <div className="border-t border-[var(--dv-border)] pt-4 space-y-3">
                  <h4 className="text-xs font-bold">
                    Payment Gateway Ownership (OWNER-Exclusive)
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <select
                      value={paymentProvider}
                      onChange={(e) =>
                        setPaymentProvider(
                          e.target.value as "razorpay" | "stripe"
                        )
                      }
                      className="h-9 rounded-lg border border-[var(--dv-border-strong)] bg-[var(--dv-input-bg)] px-2 text-xs"
                    >
                      <option value="razorpay">Razorpay (INR + Global)</option>
                      <option value="stripe">Stripe</option>
                    </select>
                    <Input
                      value={paymentKeyId}
                      onChange={(e) => setPaymentKeyId(e.target.value)}
                      placeholder="Merchant Key ID / Public Key"
                    />
                    <Input
                      type="password"
                      value={paymentSecret}
                      onChange={(e) => setPaymentSecret(e.target.value)}
                      placeholder={
                        data.config.paymentSecretConfigured
                          ? "Secret configured (leave blank to keep)"
                          : "Merchant Key Secret"
                      }
                    />
                  </div>
                </div>
              )}

              <Button
                disabled={savingConfig}
                onClick={() =>
                  handleSaveConfig({
                    monthlyPriceInr: monthlyInr,
                    sixMonthPriceInr: sixMonthInr,
                    yearlyPriceInr: yearlyInr,
                    monthlyPriceUsd: monthlyUsd,
                    yearlyPriceUsd: yearlyUsd,
                    freeEditsLimit: freeEdits,
                    monthlyEditsLimit: monthlyEdits,
                    sixMonthEditsLimit: sixMonthEdits,
                    yearlyEditsLimit: yearlyEdits,
                    ...(isOwner
                      ? {
                          paymentProvider,
                          paymentKeyId,
                          ...(paymentSecret ? { paymentSecret } : {}),
                        }
                      : {}),
                  })
                }
              >
                <Save className="h-4 w-4" /> Save Financial Settings
              </Button>
            </div>

            {/* Transaction Ledger */}
            <div className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-5 space-y-3">
              <h3 className="text-sm font-bold">Recent Transactions</h3>
              {data.transactions.length === 0 ? (
                <p className="text-xs text-[var(--dv-muted)]">
                  No payment transactions recorded yet.
                </p>
              ) : (
                <div className="space-y-2 text-xs">
                  {data.transactions.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between rounded-lg border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3"
                    >
                      <div>
                        <p className="font-semibold">
                          {t.user.email} — {t.plan}
                        </p>
                        <p className="text-[11px] text-[var(--dv-muted)]">
                          {t.provider} • {formatRelativeDate(t.createdAt)}
                        </p>
                      </div>
                      <span className="font-mono font-bold">
                        {t.currency} {t.amount} ({t.status})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "platform" && (
          <div className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-5 space-y-5">
            <h3 className="text-sm font-bold">
              Platform Feature Policies &amp; System AI Defaults (OWNER-Only)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="flex items-center justify-between rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3 text-xs">
                <span>Maintenance Mode</span>
                <Switch
                  checked={maintenanceMode}
                  onCheckedChange={setMaintenanceMode}
                  disabled={!isOwner}
                />
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3 text-xs">
                <span>Registrations Open</span>
                <Switch
                  checked={registrationsEnabled}
                  onCheckedChange={setRegistrationsEnabled}
                  disabled={!isOwner}
                />
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3 text-xs">
                <span>Device Free Trial</span>
                <Switch
                  checked={freeTrialEnabled}
                  onCheckedChange={setFreeTrialEnabled}
                  disabled={!isOwner}
                />
              </div>
            </div>

            {isOwner && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-4 space-y-2.5">
                  <p className="text-xs font-semibold">
                    System Speech-to-Text Fallback
                  </p>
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
                  <Input
                    type="password"
                    value={sttKey}
                    onChange={(e) => setSttKey(e.target.value)}
                    placeholder={
                      data.config.systemSttConfigured
                        ? "Key encrypted (leave blank to keep)"
                        : "API Key"
                    }
                  />
                </div>
                <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-4 space-y-2.5">
                  <p className="text-xs font-semibold">System LLM Fallback</p>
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
                  <Input
                    type="password"
                    value={llmKey}
                    onChange={(e) => setLlmKey(e.target.value)}
                    placeholder={
                      data.config.systemLlmConfigured
                        ? "Key encrypted (leave blank to keep)"
                        : "API Key"
                    }
                  />
                </div>
              </div>
            )}

            {isOwner && (
              <Button
                disabled={savingConfig}
                onClick={() =>
                  handleSaveConfig({
                    maintenanceMode,
                    registrationsEnabled,
                    freeTrialEnabled,
                    systemSttBaseUrl: sttBaseUrl,
                    systemSttModel: sttModel,
                    ...(sttKey ? { systemSttKey: sttKey } : {}),
                    systemLlmBaseUrl: llmBaseUrl,
                    systemLlmModel: llmModel,
                    ...(llmKey ? { systemLlmKey: llmKey } : {}),
                  })
                }
              >
                <Save className="h-4 w-4" /> Save Platform Controls
              </Button>
            )}
          </div>
        )}

        {tab === "audit" && (
          <div className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-5 space-y-3">
            <h3 className="text-sm font-bold">
              Immutable Administrative Audit Logs
            </h3>
            <div className="space-y-2 text-xs max-h-[540px] overflow-y-auto">
              {data.auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">
                      {log.action} • {log.targetType}
                    </span>
                    <span className="text-[11px] text-[var(--dv-muted)]">
                      {log.actorEmail} ({log.actorRole}) •{" "}
                      {formatRelativeDate(log.createdAt)}
                    </span>
                  </div>
                  {log.newValue && (
                    <p className="font-mono text-[10px] text-[var(--dv-muted)] break-all">
                      {log.newValue}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "backups" && (
          <div className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">
                  Database Backups &amp; Recovery
                </h3>
                <p className="text-xs text-[var(--dv-muted)]">
                  Protected snapshots with SHA-256 verification. Only the OWNER
                  with MFA confirmation may restore backups.
                </p>
              </div>
              <Button size="sm" onClick={handleCreateBackup}>
                <Database className="h-4 w-4" /> Create Backup Now
              </Button>
            </div>

            <div className="space-y-2 text-xs">
              {data.backups.map((b) => (
                <div
                  key={b.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3"
                >
                  <div>
                    <p className="font-semibold font-mono">{b.filename}</p>
                    <p className="text-[11px] text-[var(--dv-muted)]">
                      {formatBytes(b.sizeBytes)} • SHA256:{" "}
                      {b.sha256.slice(0, 14)}... •{" "}
                      {formatRelativeDate(b.createdAt)}
                    </p>
                  </div>
                  {isOwner && (
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => handleRestoreBackup(b.id)}
                    >
                      <RotateCcw className="h-3 w-3" /> Restore (MFA)
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

