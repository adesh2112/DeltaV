"use client";

import React from "react";
import { cn } from "@/lib/utils";

export function DeltaVLogo({
  size = "md",
  showTagline = false,
  compact = false,
  className,
}: {
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const iconSize =
    size === "sm" ? "h-7 w-7" : size === "lg" ? "h-10 w-10" : "h-8 w-8";
  const textSize =
    size === "sm" ? "text-sm" : size === "lg" ? "text-xl" : "text-base";

  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <div
        className={cn(
          "relative flex shrink-0 items-center justify-center rounded-sm border border-[var(--dv-border-strong)] bg-[var(--dv-bg-alt)]",
          iconSize
        )}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-[58%] w-[58%] text-[#EDE7DC] dark:text-[#EDE7DC] [.light_&]:text-[#101317]"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="square"
          strokeLinejoin="miter"
        >
          <path d="M12 3.5L3.5 19.5h17L12 3.5z" />
          <path d="M9.5 15.5l2.5-4.5 2.5 4.5" stroke="#E8913C" />
        </svg>
      </div>
      <div className="flex flex-col leading-none">
        <span className="flex items-baseline gap-1.5">
          <span
            className={cn(
              "font-display font-bold tracking-[-0.03em] text-[var(--dv-text)] inline-flex items-baseline",
              textSize
            )}
          >
            DeltaV
            <span
              className="ml-0.5 inline-block h-1.5 w-1.5 rounded-full bg-[#E8913C]"
              aria-hidden="true"
            />
          </span>
          {!compact && (
            <span className="text-[10.5px] font-medium uppercase tracking-[0.14em] text-[var(--dv-muted)]">
              by <span className="text-[var(--dv-text-soft)]">AIM</span>
            </span>
          )}
        </span>
        {showTagline && (
          <span className="mt-1 text-[10.5px] uppercase tracking-[0.13em] text-[var(--dv-muted)]">
            Create More. Edit Less.
          </span>
        )}
      </div>
    </div>
  );
}
