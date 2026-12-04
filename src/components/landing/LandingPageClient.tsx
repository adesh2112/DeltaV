"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowRight, ChevronDown } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeProvider";
import { InstallAppButton } from "@/components/pwa/PwaInstallManager";
import { PortalHero } from "./PortalHero";
import { InteractivePreview } from "./InteractivePreview";
import { ProjectDeck } from "./ProjectDeck";
import type { FxRateResult } from "@/lib/fx";
import type { PlanDefinition } from "@/lib/pricing";
import { cn } from "@/lib/utils";

const CAPABILITIES = [
  {
    num: "01",
    title: "Multitrack Timeline",
    detail:
      "Video, audio, captions, text, effects, and transitions on a frame-accurate canvas with snap, split, trim, duplicate, and undo/redo.",
    tag: "Workspace",
  },
  {
    num: "02",
    title: "Sentence-Based Captions",
    detail:
      "Grammatical sentence segmentation across English, Hindi, Hinglish, and Marathi with word-level alignment, full font studio, and SRT/VTT export.",
    tag: "Captions Hub",
  },
  {
    num: "03",
    title: "FFmpeg Render Pipeline",
    detail:
      "Consistent video export honoring clip crop, rotation, speed, reverse, audio fades, color adjustments, burned-in ASS subtitles, and embedded streams.",
    tag: "Export",
  },
  {
    num: "04",
    title: "Audio & Silence Control",
    detail:
      "Waveform visualization, multi-track background music mixing with fade-in/out, noise reduction, voice clarity, and silence detection.",
    tag: "Audio",
  },
  {
    num: "05",
    title: "Color & Visual FX",
    detail:
      "Exposure, brightness, contrast, saturation, temperature, filters, zoom/vignette/blur/glitch effects, and live Remotion playback preview.",
    tag: "Color & FX",
  },
  {
    num: "06",
    title: "AI Provider Flexibility",
    detail:
      "Google Gemini API primary transcription, optional AssemblyAI backup, local faster-whisper fallback, plus encrypted server-side BYOK keys.",
    tag: "Architecture",
  },
];

const WORKFLOW_STEPS = [
  {
    num: "I",
    title: "Import Footage",
    desc: "Chunked MP4, MOV, and WebM upload with FFprobe metadata extraction, thumbnail generation, and audio waveform peaks.",
  },
  {
    num: "II",
    title: "Generate Sentence Captions",
    desc: "Transcribe English, Hindi, Marathi, or Hinglish into sentence-bounded subtitle cues—preserving original spoken script.",
  },
  {
    num: "III",
    title: "Cut, Style & Grade",
    desc: "Trim silences, layer overlays and audio fades, apply subtitle templates inside Captions, and tune color adjustments.",
  },
  {
    num: "IV",
    title: "Export Master Files",
    desc: "Render 720p, 1080p, or 4K MP4 with burned-in captions or download standalone .SRT and .VTT subtitle tracks.",
  },
];

const FAQS = [
  {
    q: "What is included in the DeltaV by AIM Free Plan?",
    a: "Free accounts receive 2 successful 720p MP4 exports per day (resetting daily in your configured timezone), unlimited timeline editing, live preview, AI subtitles, and SRT/VTT downloads. Failed or cancelled renders never use your daily allowance.",
  },
  {
    q: "How do the Creator plans scale?",
    a: "Choose Monthly (₹399/month), 6 Months (₹1,999 every 6 months), or Yearly (₹3,499/year). All paid plans unlock 1080p HD, 2K, and 4K renders, all caption templates, and multilingual translation. International customers automatically see live converted USD equivalents.",
  },
  {
    q: "How does sentence-based subtitle segmentation work?",
    a: "Rather than dumping paragraph-length chunks or breaking sentences mid-clause by fixed word count, DeltaV inspects punctuation, pauses, and word timestamps to keep complete sentences readable across 1–2 lines, with one-click switching between Sentence, Phrase, Word-by-Word, and Custom modes.",
  },
];

export function LandingPageClient({
  isAuthenticated,
  plans = [],
  fx,
  suggestedCurrency = "INR",
}: {
  isAuthenticated: boolean;
  plans?: PlanDefinition[];
  fx?: FxRateResult;
  suggestedCurrency?: "INR" | "USD";
}) {
  const [currency, setCurrency] = useState<"INR" | "USD">(suggestedCurrency);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const statementRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress: statementProgress } = useScroll({
    target: statementRef,
    offset: ["start end", "end start"],
  });
  const circleY = useTransform(statementProgress, [0, 1], [60, -60]);
  const numeralX = useTransform(statementProgress, [0, 1], [-24, 24]);

  return (
    <div className="min-h-screen bg-[var(--dv-bg)] text-[var(--dv-text)]">
      {/* Fixed 58px Translucent Top Navigation */}
      <header className="fixed top-0 inset-x-0 z-50 h-[58px] bg-[var(--dv-header)] backdrop-blur-[14px] border-b border-[var(--dv-border)]">
        <div className="mx-auto flex h-full max-w-[1380px] items-center justify-between px-5 sm:px-8">
          <Link href="/" className="flex items-baseline gap-2">
            <span className="font-display text-lg font-extrabold tracking-[-0.03em] text-[var(--dv-text)] inline-flex items-baseline">
              DeltaV
              <span className="ml-0.5 h-1.5 w-1.5 rounded-full bg-[var(--dv-amber)]" />
            </span>
            <span className="hidden sm:inline text-[10px] uppercase tracking-[0.14em] text-[var(--dv-muted)]">
              by AIM
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-[11px] uppercase tracking-[0.14em] text-[var(--dv-text-soft)]">
            <a href="#product" className="hover:text-[var(--dv-text)] transition-colors">
              Product
            </a>
            <a href="#features" className="hover:text-[var(--dv-text)] transition-colors">
              Features
            </a>
            <Link href="/pricing" className="hover:text-[var(--dv-text)] transition-colors">
              Pricing
            </Link>
            <a href="#about-aim" className="hover:text-[var(--dv-text)] transition-colors">
              About AIM
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <InstallAppButton variant="ghost" size="xs" className="hidden sm:inline-flex" />
            <ThemeToggle />
            {isAuthenticated ? (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-2 bg-[var(--dv-text)] text-[var(--dv-bg)] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.13em] hover:opacity-90 transition-colors"
              >
                Studio <ArrowRight className="h-3 w-3" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="text-[11px] uppercase tracking-[0.14em] text-[var(--dv-text-soft)] hover:text-[var(--dv-text)] px-2 py-1 transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-2 bg-[var(--dv-text)] text-[var(--dv-bg)] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.13em] hover:opacity-90 transition-colors"
                >
                  Get Started <ArrowRight className="h-3 w-3" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Scroll-Driven Portal Hero */}
      <PortalHero isAuthenticated={isAuthenticated} />

      {/* Full-Height Statement Section */}
      <section
        ref={statementRef}
        className="relative min-h-[88vh] bg-[var(--dv-bg-alt)] border-b border-[var(--dv-border)] flex items-center overflow-hidden py-24"
      >
        <div className="mx-auto max-w-[1380px] w-full px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-8 space-y-6 relative z-10">
            <p className="dv-eyebrow text-[var(--dv-text-soft)]">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--dv-teal)] mr-2 align-middle" />
              Editorial Precision For Modern Creators
            </p>
            <h2 className="font-display text-4xl sm:text-6xl font-bold tracking-[-0.03em] leading-[1.03] text-[var(--dv-text)]">
              Raw timeline footage, transformed into{" "}
              <span className="text-[var(--dv-amber)]">sentence-accurate</span>{" "}
              multilingual stories.
            </h2>
            <p className="max-w-xl text-sm sm:text-base text-[var(--dv-text-soft)] leading-relaxed">
              Built for creators working across English, Hindi, Hinglish, and
              Marathi who expect desktop-grade timeline control without bloated
              cloud templates.
            </p>
          </div>

          <div className="lg:col-span-4 relative flex items-center justify-center">
            <motion.span
              style={{ x: numeralX }}
              aria-hidden="true"
              className="font-display text-[11rem] sm:text-[14rem] font-extrabold leading-none select-none text-transparent [-webkit-text-stroke:1px_var(--dv-border-strong)]"
            >
              01
            </motion.span>
            <motion.div
              style={{ y: circleY }}
              className="absolute h-44 w-44 sm:h-52 sm:w-52 rounded-full overflow-hidden border border-[var(--dv-border-strong)] shadow-2xl"
            >
              <img
                src="/images/portal-studio.png"
                alt="DeltaV color bay detail"
                className="h-full w-full object-cover scale-125"
              />
            </motion.div>
          </div>
        </div>
      </section>

      {/* Product Introduction */}
      <section
        id="product"
        className="py-24 border-b border-[var(--dv-border)] bg-[var(--dv-bg)]"
      >
        <div className="mx-auto max-w-[1380px] px-5 sm:px-8 space-y-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <p className="dv-eyebrow text-[var(--dv-amber)]">The Workspace</p>
              <h2 className="mt-3 font-display text-3xl sm:text-5xl font-bold tracking-[-0.03em]">
                One studio from ingest to master MP4.
              </h2>
            </div>
            <p className="max-w-md text-xs sm:text-sm text-[var(--dv-text-soft)] leading-relaxed">
              Preview the Captions hub below: every subtitle template, font
              family, animation, and sentence segmentation mode stays together.
            </p>
          </div>

          <InteractivePreview />
        </div>
      </section>

      {/* Interactive Physical Project Deck */}
      <section className="py-24 border-b border-[var(--dv-border)] bg-[var(--dv-bg-alt)] overflow-hidden">
        <div className="mx-auto max-w-[1380px] px-5 sm:px-8">
          <ProjectDeck isAuthenticated={isAuthenticated} />
        </div>
      </section>

      {/* Editing Capabilities */}
      <section
        id="features"
        className="py-24 border-b border-[var(--dv-border)] bg-[var(--dv-bg)]"
      >
        <div className="mx-auto max-w-[1380px] px-5 sm:px-8 space-y-12">
          <div className="max-w-2xl">
            <p className="dv-eyebrow text-[var(--dv-teal)]">Capabilities</p>
            <h2 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-[-0.03em]">
              Genuine editing tools backed by Remotion and FFmpeg.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 border-t border-l border-[var(--dv-border)]">
            {CAPABILITIES.map((cap) => (
              <div
                key={cap.num}
                className="border-r border-b border-[var(--dv-border)] p-7 space-y-4 bg-[var(--dv-bg)] hover:bg-[var(--dv-surface)] transition-colors"
              >
                <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-[var(--dv-muted)]">
                  <span>{cap.tag}</span>
                  <span className="font-mono text-[var(--dv-amber)]">{cap.num}</span>
                </div>
                <h3 className="font-display text-xl font-bold tracking-[-0.02em] text-[var(--dv-text)]">
                  {cap.title}
                </h3>
                <p className="text-xs sm:text-sm text-[var(--dv-text-soft)] leading-relaxed">
                  {cap.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* AI Subtitle Technology & Creator Workflows */}
      <section
        id="subtitles"
        className="py-24 border-b border-[var(--dv-border)] bg-[var(--dv-bg-alt)]"
      >
        <div className="mx-auto max-w-[1380px] px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5 space-y-5">
            <p className="dv-eyebrow text-[var(--dv-amber)]">Workflow</p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-[-0.03em]">
              Four disciplined steps from raw footage to release.
            </h2>
            <p className="text-sm text-[var(--dv-text-soft)] leading-relaxed">
              Every step writes persistent project state to the server so edits,
              tracks, and captions reload cleanly across sessions.
            </p>
          </div>

          <div className="lg:col-span-7 divide-y divide-[var(--dv-border)] border-y border-[var(--dv-border)]">
            {WORKFLOW_STEPS.map((st) => (
              <div
                key={st.num}
                className="py-5 grid grid-cols-12 gap-4 items-baseline"
              >
                <span className="col-span-2 sm:col-span-1 font-mono text-xs text-[var(--dv-amber)]">
                  {st.num}
                </span>
                <h3 className="col-span-10 sm:col-span-4 font-display text-base font-bold text-[var(--dv-text)]">
                  {st.title}
                </h3>
                <p className="col-span-12 sm:col-span-7 text-xs sm:text-sm text-[var(--dv-text-soft)] leading-relaxed">
                  {st.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing Summary */}
      <section className="py-24 border-b border-[var(--dv-border)] bg-[var(--dv-bg)]">
        <div className="mx-auto max-w-[1380px] px-5 sm:px-8 space-y-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="dv-eyebrow text-[var(--dv-teal)]">Plans</p>
              <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-[-0.03em]">
                Transparent export allowances.
              </h2>
              <p className="text-xs text-[var(--dv-text-soft)]">
                Official INR base pricing with live USD conversion for international creators.
                {fx?.available && fx.usdToInrRate
                  ? ` Live FX: 1 USD ≈ ₹${fx.usdToInrRate.toFixed(2)} (${fx.source}).`
                  : ""}
              </p>
            </div>
            <div className="flex items-center gap-4">
              <div className="inline-flex border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] p-0.5 text-[11px]">
                {(["INR", "USD"] as const).map((cur) => (
                  <button
                    key={cur}
                    onClick={() => setCurrency(cur)}
                    className={cn(
                      "px-3 py-1 font-semibold uppercase tracking-[0.12em] cursor-pointer transition-colors",
                      currency === cur
                        ? "bg-[var(--dv-text)] text-[var(--dv-bg)]"
                        : "text-[var(--dv-text-soft)] hover:text-[var(--dv-text)]"
                    )}
                  >
                    {cur === "INR" ? "INR (₹)" : "USD ($)"}
                  </button>
                ))}
              </div>
              <Link
                href="/pricing"
                className="text-xs uppercase tracking-[0.14em] text-[var(--dv-amber)] hover:underline"
              >
                Compare Full Plans →
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 border border-[var(--dv-border)] divide-y md:divide-y-0 md:divide-x divide-[var(--dv-border)]">
            {(plans.length > 0
              ? plans
              : [
                  {
                    id: "FREE",
                    name: "Starter Free",
                    priceInr: 0,
                    priceUsd: 0,
                    intervalLabel: "2 exports / day",
                    tagline:
                      "2 successful 720p exports daily, unlimited timeline editing, sentence captions, and SRT/VTT.",
                  },
                  {
                    id: "CREATOR_MONTHLY",
                    name: "Monthly",
                    priceInr: 399,
                    priceUsd: null,
                    intervalLabel: "Every month",
                    tagline:
                      "1080p HD, 2K & 4K renders, all caption templates, and multilingual translation.",
                  },
                  {
                    id: "CREATOR_SIX_MONTH",
                    name: "6 Months",
                    priceInr: 1999,
                    priceUsd: null,
                    intervalLabel: "Every 6 months",
                    tagline:
                      "180 video exports over 6 months with full 4K pipeline and Brand Kits.",
                  },
                  {
                    id: "CREATOR_YEARLY",
                    name: "Yearly",
                    priceInr: 3499,
                    priceUsd: null,
                    intervalLabel: "Every year",
                    tagline:
                      "Full 4K creative suite, 400 annual exports, and priority FFmpeg rendering.",
                  },
                ]
            ).map((tier) => {
              const showUsd = currency === "USD" && tier.priceInr > 0;
              const mainPrice =
                tier.priceInr === 0
                  ? currency === "USD"
                    ? "$0"
                    : "₹0"
                  : showUsd
                  ? tier.priceUsd !== null
                    ? `$${tier.priceUsd.toFixed(2)}`
                    : `₹${tier.priceInr.toLocaleString("en-IN")}`
                  : `₹${tier.priceInr.toLocaleString("en-IN")}`;
              const highlight = tier.id === "CREATOR_SIX_MONTH";
              return (
                <div
                  key={tier.id}
                  className="p-7 bg-[var(--dv-surface)] flex flex-col justify-between space-y-6"
                >
                  <div className="space-y-3">
                    <p className="dv-eyebrow flex items-center gap-2">
                      {highlight && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--dv-amber)]" />
                      )}
                      {tier.name}
                    </p>
                    <div className="space-y-0.5">
                      <div className="flex items-baseline gap-2">
                        <span className="font-display text-3xl sm:text-4xl font-extrabold text-[var(--dv-text)]">
                          {mainPrice}
                        </span>
                        <span className="text-xs text-[var(--dv-muted)]">
                          {tier.intervalLabel}
                        </span>
                      </div>
                      {showUsd && (
                        <p className="text-[11px] font-mono text-[var(--dv-text-soft)]">
                          {tier.priceUsd !== null
                            ? `Base INR ₹${tier.priceInr.toLocaleString("en-IN")} • Live FX`
                            : "Live USD rate unavailable; INR active"}
                        </p>
                      )}
                    </div>
                    <p className="text-xs text-[var(--dv-text-soft)] leading-relaxed">
                      {tier.tagline}
                    </p>
                  </div>
                  <Link
                    href="/pricing"
                    className="inline-flex items-center justify-between border border-[var(--dv-border-strong)] px-4 py-2.5 text-[11px] uppercase tracking-[0.13em] text-[var(--dv-text)] hover:border-[var(--dv-amber)] transition-colors"
                  >
                    {tier.priceInr === 0 ? "Start Free" : "Choose Plan"}{" "}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* About AIM + FAQ */}
      <section
        id="about-aim"
        className="py-24 border-b border-[var(--dv-border)] bg-[var(--dv-bg-alt)]"
      >
        <div className="mx-auto max-w-[1380px] px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5 space-y-4">
            <p className="dv-eyebrow text-[var(--dv-amber)]">About AIM</p>
            <h2 className="font-display text-3xl font-bold tracking-[-0.03em]">
              Crafted by AIM for focused creative software.
            </h2>
            <p className="text-sm text-[var(--dv-text-soft)] leading-relaxed">
              AIM builds focused media tools without clutter or fabricated
              shortcuts. DeltaV is AIM&apos;s flagship video editing workspace,
              combining browser-based timeline responsiveness with deterministic
              server rendering.
            </p>
          </div>

          <div className="lg:col-span-7 space-y-2">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={item.q}
                  className="border border-[var(--dv-border)] bg-[var(--dv-surface)]"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between px-5 py-4 text-left text-xs sm:text-sm font-medium text-[var(--dv-text)] hover:bg-[var(--dv-hover)] cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 text-[var(--dv-text-soft)] transition-transform shrink-0 ml-4",
                        isOpen && "rotate-180 text-[var(--dv-amber)]"
                      )}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 pt-3 text-xs sm:text-sm text-[var(--dv-text-soft)] leading-relaxed border-t border-[var(--dv-border)]">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final Call to Action */}
      <section className="py-24 border-b border-[var(--dv-border)] bg-[var(--dv-bg)] text-center">
        <div className="mx-auto max-w-2xl px-5 space-y-6">
          <p className="dv-eyebrow text-[var(--dv-amber)]">Create More. Edit Less.</p>
          <h2 className="font-display text-4xl sm:text-5xl font-bold tracking-[-0.03em]">
            Open your studio timeline.
          </h2>
          <div className="pt-2 flex flex-wrap justify-center gap-4">
            <Link
              href={isAuthenticated ? "/dashboard" : "/register"}
              className="inline-flex items-center gap-2 bg-[var(--dv-text)] text-[var(--dv-bg)] px-7 py-3.5 text-xs font-semibold uppercase tracking-[0.14em] hover:opacity-90 transition-colors"
            >
              {isAuthenticated ? "Enter Dashboard" : "Get Started Free"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Editorial Footer */}
      <footer className="py-10 bg-[var(--dv-bg)]">
        <div className="mx-auto max-w-[1380px] px-5 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] uppercase tracking-[0.14em] text-[var(--dv-muted)]">
          <div className="flex items-baseline gap-2 text-[var(--dv-text)]">
            <span className="font-display font-bold text-sm">
              DeltaV<span className="text-[var(--dv-amber)]">.</span>
            </span>
            <span className="text-[var(--dv-muted)]">by AIM</span>
          </div>
          <div className="flex items-center gap-6">
            <Link href="/pricing" className="hover:text-[var(--dv-text)]">
              Pricing
            </Link>
            <Link href="/login" className="hover:text-[var(--dv-text)]">
              Sign In
            </Link>
            <span>© {new Date().getFullYear()} AIM</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
