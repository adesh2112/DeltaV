"use client";

import React from "react";
import Link from "next/link";
import { DeltaVLogo } from "@/components/DeltaVLogo";
import { ThemeToggle } from "@/components/ThemeProvider";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="relative min-h-screen bg-[var(--dv-bg)] text-[var(--dv-text)] flex flex-col items-center justify-center px-4 py-12">
      <div className="fixed top-4 right-4 z-20">
        <ThemeToggle />
      </div>

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <Link href="/">
            <DeltaVLogo size="lg" showTagline />
          </Link>
        </div>

        <div className="border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] p-6 sm:p-8">
          <div className="mb-6 border-b border-[var(--dv-border)] pb-4">
            <h1 className="font-display text-xl font-bold tracking-[-0.02em]">
              {title}
            </h1>
            <p className="mt-1.5 text-xs text-[var(--dv-text-soft)]">
              {subtitle}
            </p>
          </div>
          {children}
        </div>

        {footer && (
          <div className="mt-6 text-center text-xs text-[var(--dv-muted)]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
