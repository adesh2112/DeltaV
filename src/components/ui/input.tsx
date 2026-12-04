"use client";

import React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => {
  return (
    <input
      ref={ref}
      className={cn(
        "flex h-9 w-full rounded-sm border border-[var(--dv-border-strong)] bg-[var(--dv-input-bg)] px-3 py-1.5 text-sm text-[var(--dv-text)] placeholder:text-[var(--dv-muted)] transition-colors focus:border-[#E8913C]/70 focus:outline-none focus:ring-1 focus:ring-[#E8913C]/30 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
});
Input.displayName = "Input";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => {
  return (
    <textarea
      ref={ref}
      className={cn(
        "flex min-h-[76px] w-full rounded-sm border border-[var(--dv-border-strong)] bg-[var(--dv-input-bg)] px-3 py-2 text-sm text-[var(--dv-text)] placeholder:text-[var(--dv-muted)] transition-colors focus:border-[#E8913C]/70 focus:outline-none focus:ring-1 focus:ring-[#E8913C]/30 disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
});
Textarea.displayName = "Textarea";
