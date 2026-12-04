"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, Lock, Mail } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export default function LoginPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [requiresMfa, setRequiresMfa] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.deviceToken) {
          localStorage.setItem("deltav_device_token", d.deviceToken);
        }
        if (d.user) router.replace("/dashboard");
        setGoogleEnabled(Boolean(d.integrations?.googleOAuth));
      })
      .catch(() => undefined);
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const deviceToken = localStorage.getItem("deltav_device_token") || "";
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(deviceToken ? { "X-DeltaV-Device": deviceToken } : {}),
        },
        body: JSON.stringify({
          email,
          password,
          ...(requiresMfa ? { totpCode } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign in failed");
        return;
      }
      if (data.requiresMfa) {
        setRequiresMfa(true);
        toast({
          title: "MFA verification required",
          description: "Enter your 6-digit authenticator code.",
          type: "info",
        });
        return;
      }
      if (data.deviceToken) {
        localStorage.setItem("deltav_device_token", data.deviceToken);
      }
      toast({ title: "Welcome back to DeltaV by AIM", type: "success" });
      router.push(data.user?.role === "OWNER" ? "/owner" : "/dashboard");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Sign in to DeltaV by AIM"
      subtitle="Continue editing your projects and multilingual captions."
      footer={
        <>
          New to DeltaV by AIM?{" "}
          <Link
            href="/register"
            className="font-semibold text-violet-400 hover:text-violet-300"
          >
            Create a free account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[var(--dv-text-soft)] mb-1.5">
            Email address
          </label>
          <div className="relative">
            <Mail className="absolute left-3 top-2.5 h-4 w-4 text-[var(--dv-muted)]" />
            <Input
              type="email"
              required
              disabled={requiresMfa}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="creator@deltav.studio"
              className="pl-9"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-medium text-[var(--dv-text-soft)]">
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs text-violet-400 hover:text-violet-300"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="absolute left-3 top-2.5 h-4 w-4 text-[var(--dv-muted)]" />
            <Input
              type="password"
              required
              disabled={requiresMfa}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="pl-9"
            />
          </div>
        </div>

        {requiresMfa && (
          <div className="rounded-xl border border-violet-500/35 bg-violet-500/10 p-3.5 space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-violet-300">
              <KeyRound className="h-3.5 w-3.5" />
              Authenticator Code (6 digits)
            </label>
            <Input
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              placeholder="000000"
              maxLength={8}
              autoFocus
              required
              className="font-mono tracking-widest text-center"
            />
          </div>
        )}

        <Button type="submit" disabled={loading} className="w-full h-10">
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {requiresMfa ? "Verify MFA & Sign In" : "Sign In"}
        </Button>

        {!requiresMfa && (
          <>
            <div className="relative py-2">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-[var(--dv-border)]" />
              </div>
              <div className="relative flex justify-center text-[11px] uppercase">
                <span className="bg-[var(--dv-surface)] px-2 text-[var(--dv-muted)]">
                  Or
                </span>
              </div>
            </div>

            {googleEnabled ? (
              <a href="/api/auth/google" className="block">
                <Button type="button" variant="outline" className="w-full h-10">
                  Continue with Google
                </Button>
              </a>
            ) : (
              <Button
                type="button"
                variant="outline"
                disabled
                title="Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env to enable Google Sign-In"
                className="w-full h-10 opacity-60"
              >
                Continue with Google (Configure OAuth in .env)
              </Button>
            )}
          </>
        )}
      </form>
    </AuthShell>
  );
}
