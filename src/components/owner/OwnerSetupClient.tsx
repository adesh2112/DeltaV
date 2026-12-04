"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  KeyRound,
  Loader2,
  LogIn,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export function OwnerSetupClient() {
  const router = useRouter();
  const { toast } = useToast();

  const [step, setStep] = useState<"verify" | "mfa" | "done">("verify");
  const [bootstrapToken, setBootstrapToken] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [intendedOwnerEmail, setIntendedOwnerEmail] = useState<string>(
    "admakasare1234@gmail.com"
  );
  const [accountExists, setAccountExists] = useState<boolean>(false);
  const [metaLoaded, setMetaLoaded] = useState(false);

  const [totpSecret, setTotpSecret] = useState("");
  const [otpAuthUri, setOtpAuthUri] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/owner/init")
      .then((r) => r.json())
      .then((d) => {
        if (d.intendedOwnerEmail) {
          setIntendedOwnerEmail(d.intendedOwnerEmail);
          setEmail(d.intendedOwnerEmail);
        }
        setSignedInEmail(d.signedInEmail || null);
        if (d.signedInName) setName(d.signedInName);
        setAccountExists(Boolean(d.accountExists));
      })
      .catch(() => undefined)
      .finally(() => setMetaLoaded(true));
  }, []);

  const isSignedInAsIntendedOwner =
    Boolean(signedInEmail) &&
    signedInEmail?.toLowerCase() === intendedOwnerEmail.toLowerCase();

  async function handlePrepare(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/owner/init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          step: "prepare",
          bootstrapToken,
          email: isSignedInAsIntendedOwner ? signedInEmail : email,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Invalid bootstrap token");
        return;
      }
      setTotpSecret(data.secret);
      setOtpAuthUri(data.otpAuthUri);
      setStep("mfa");
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const payload: Record<string, string> = {
        step: "confirm",
        bootstrapToken,
        totpSecret,
        totpCode,
      };
      if (!isSignedInAsIntendedOwner) {
        payload.name = name;
        payload.email = email;
        payload.password = password;
      } else if (signedInEmail) {
        payload.email = signedInEmail;
      }

      const res = await fetch("/api/owner/init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Verification failed");
        return;
      }
      setRecoveryCodes(data.recoveryCodes || []);
      setStep("done");
      toast({
        title: "DeltaV by AIM Owner established",
        description: "Save your MFA recovery codes offline.",
        type: "success",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="DeltaV by AIM Owner Verification"
      subtitle="Cryptographic ownership setup. Requires verified account authentication, server bootstrap token, and mandatory TOTP MFA."
    >
      {error && (
        <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-400">
          {error}
        </div>
      )}

      {!metaLoaded ? (
        <div className="py-10 flex items-center justify-center text-xs text-[var(--dv-muted)] gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          Checking verification state...
        </div>
      ) : step === "verify" && accountExists && !isSignedInAsIntendedOwner ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-300 space-y-2">
            <p className="font-semibold flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              Sign in Required Before Owner Claim
            </p>
            <p className="leading-relaxed opacity-90">
              An account for <strong>{intendedOwnerEmail}</strong> already
              exists. To verify ownership securely without bypassing
              authentication, please sign in as{" "}
              <strong>{intendedOwnerEmail}</strong> first, then return here to
              bind TOTP MFA and lock permanent Owner &amp; lifetime access.
            </p>
          </div>
          <Link href="/login" className="block">
            <Button className="w-full">
              <LogIn className="h-4 w-4" />
              Sign in as {intendedOwnerEmail}
            </Button>
          </Link>
        </div>
      ) : step === "verify" ? (
        <form onSubmit={handlePrepare} className="space-y-3.5">
          {isSignedInAsIntendedOwner ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
              Authenticated as designated owner{" "}
              <strong>{signedInEmail}</strong>. Enter the server bootstrap token
              from <code>OWNER_BOOTSTRAP_TOKEN</code> or{" "}
              <code>.owner-bootstrap-token</code> to bind TOTP MFA and activate
              permanent Owner lifetime access.
            </div>
          ) : (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300 flex gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Paste the one-time token from{" "}
                <code>OWNER_BOOTSTRAP_TOKEN</code> or{" "}
                <code>.owner-bootstrap-token</code> on your server.
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1">
              One-Time Bootstrap Token
            </label>
            <Input
              type="password"
              required
              value={bootstrapToken}
              onChange={(e) => setBootstrapToken(e.target.value)}
              placeholder="Paste bootstrap token"
            />
          </div>

          {!isSignedInAsIntendedOwner && (
            <>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Owner Name
                </label>
                <Input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Founder Name"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Owner Email
                </label>
                <Input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={intendedOwnerEmail}
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Owner Password (min 8 chars)
                </label>
                <Input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Strong unique password"
                />
              </div>
            </>
          )}

          <Button type="submit" disabled={loading} className="w-full">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Continue to Mandatory MFA Setup
          </Button>
        </form>
      ) : null}

      {step === "mfa" && (
        <form onSubmit={handleConfirm} className="space-y-4">
          <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-3.5 space-y-2 text-xs">
            <p className="font-semibold flex items-center gap-1.5 text-violet-300">
              <KeyRound className="h-3.5 w-3.5" />
              Add this TOTP Key to your Authenticator App
            </p>
            <p className="font-mono text-sm font-bold tracking-wider break-all select-all bg-black/30 p-2 rounded">
              {totpSecret}
            </p>
            <p className="text-[10px] text-[var(--dv-muted)] break-all">
              URI: {otpAuthUri}
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">
              Enter 6-Digit Authenticator Code
            </label>
            <Input
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              maxLength={6}
              required
              placeholder="000000"
              className="font-mono text-center tracking-widest"
            />
          </div>

          <Button type="submit" disabled={loading} className="w-full">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Verify MFA &amp; Lock Ownership
          </Button>
        </form>
      )}

      {step === "done" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 flex items-center gap-2 text-xs text-emerald-300">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>
              Ownership &amp; lifetime access permanently enabled. Store these
              one-time recovery codes in a safe offline location:
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 font-mono text-xs bg-[var(--dv-bg)] p-3 rounded-xl border border-[var(--dv-border)]">
            {recoveryCodes.map((c) => (
              <div key={c} className="select-all">
                {c}
              </div>
            ))}
          </div>
          <Button className="w-full" onClick={() => router.push("/owner")}>
            Open Owner Master Control Panel →
          </Button>
        </div>
      )}
    </AuthShell>
  );
}

