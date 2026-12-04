"use client";

import React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-sm text-xs font-medium tracking-[0.04em] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E8913C] disabled:pointer-events-none disabled:opacity-40 cursor-pointer active:translate-y-[0.5px]",
  {
    variants: {
      variant: {
        primary:
          "bg-[#EDE7DC] text-[#0A0C0E] hover:bg-white border border-transparent [.light_&]:bg-[#101317] [.light_&]:text-[#EDE7DC] [.light_&]:hover:bg-[#1d2228]",
        secondary:
          "bg-[var(--dv-surface-2)] text-[var(--dv-text)] hover:bg-[var(--dv-hover)] border border-[var(--dv-border-strong)]",
        outline:
          "bg-transparent text-[var(--dv-text)] border border-[var(--dv-border-strong)] hover:border-[#E8913C]/70 hover:bg-[var(--dv-hover)]",
        ghost:
          "bg-transparent text-[var(--dv-text-soft)] hover:text-[var(--dv-text)] hover:bg-[var(--dv-hover)]",
        danger:
          "bg-red-500/12 text-red-400 border border-red-500/30 hover:bg-red-500/20",
      },
      size: {
        xs: "h-7 px-2.5 text-[11px]",
        sm: "h-8 px-3.5 text-xs",
        md: "h-9 px-4 text-xs",
        lg: "h-11 px-6 text-xs uppercase tracking-[0.12em] font-semibold",
        icon: "h-8 w-8 p-0",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
  VariantProps<typeof buttonVariants> { }

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";
