"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Lock, Mail, User } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export default function RegisterPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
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

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (trimmedName.length < 2) {
      setError("Full name must be at least 2 characters.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    setLoading(true);
    try {
      const deviceToken = localStorage.getItem("deltav_device_token") || "";
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(deviceToken ? { "X-DeltaV-Device": deviceToken } : {}),
        },
        body: JSON.stringify({
          name: trimmedName,
          email: trimmedEmail,
          password,
        }),
      });

      let data: { error?: string; deviceToken?: string } = {};
      try {
        data = await res.json();
      } catch {
        data = {};
      }

      if (!res.ok) {
        setError(
          data.error ||
            `Registration failed (HTTP ${res.status}). Please try again.`
        );
        return;
      }

      if (data.deviceToken) {
        localStorage.setItem("deltav_device_token", data.deviceToken);
      }
      toast({
        title: "Account created!",
        description: "Welcome to DeltaV by AIM.",
        type: "success",
      });
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Network error while creating account. Please check your connection.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title="Create your DeltaV account"
      subtitle="Start editing videos with multilingual AI subtitles in minutes."
      footer={
        <>
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-semibold text-violet-400 hover:text-violet-300"
          >
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400"
          >
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[var(--dv-text-soft)] mb-1.5">
            Full name
          </label>
          <div className="relative">
            <User className="absolute left-3 top-2.5 h-4 w-4 text-[var(--dv-muted)]" />
            <Input
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError("");
              }}
              placeholder="Aarav Kulkarni"
              className="pl-9"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--dv-text-soft)] mb-1.5">
            Email address
          </label>
          <div className="relative">
            <Mail className="absolute left-3 top-2.5 h-4 w-4 text-[var(--dv-muted)]" />
            <Input
              type="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError("");
              }}
              placeholder="aarav@deltav.studio"
              className="pl-9"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--dv-text-soft)] mb-1.5">
            Password
          </label>
          <div className="relative">
            <Lock className="absolute left-3 top-2.5 h-4 w-4 text-[var(--dv-muted)]" />
            <Input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError("");
              }}
              placeholder="At least 6 characters"
              className="pl-9"
            />
          </div>
        </div>

        <Button type="submit" disabled={loading} className="w-full h-10">
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          Create Free Account
        </Button>

        {googleEnabled && (
          <a href="/api/auth/google" className="block">
            <Button type="button" variant="outline" className="w-full h-10">
              Sign up with Google
            </Button>
          </a>
        )}
      </form>
    </AuthShell>
  );
}
