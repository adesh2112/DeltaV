"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion, PanInfo } from "framer-motion";
import { ArrowLeft, ArrowRight } from "lucide-react";

interface DeckCard {
  index: string;
  tag: string;
  title: string;
  aspect: string;
  language: string;
  description: string;
  accent: string;
  rotation: number;
}

const FEATURED_DECK_CARDS: DeckCard[] = [
  {
    index: "01",
    tag: "Sentence Captions",
    title: "Devanagari & Hinglish Creator Reel",
    aspect: "9:16 Vertical",
    language: "Hindi • Hinglish",
    description:
      "Sentence-bounded multilingual captions generated and synchronized with word-level timestamps and Noto Sans Devanagari typography.",
    accent: "#E8913C",
    rotation: -2.4,
  },
  {
    index: "02",
    tag: "Multitrack Cut",
    title: "YouTube Documentary Timeline",
    aspect: "16:9 Widescreen",
    language: "English",
    description:
      "Multitrack editing with split/trim cuts, silence removal, custom color adjustments, background music fading, and burned-in captions.",
    accent: "#2E6B72",
    rotation: 1.8,
  },
  {
    index: "03",
    tag: "Regional Marathi",
    title: "Podcast Highlight & Reframe",
    aspect: "4:5 Portrait",
    language: "Marathi • English",
    description:
      "Speaker-aware dialogue separation with automatic aspect reframing, lower-thirds overlays, and clean SRT/VTT transcript export.",
    accent: "#E8913C",
    rotation: -1.1,
  },
  {
    index: "04",
    tag: "Studio Render",
    title: "Master FFmpeg 4K Export",
    aspect: "16:9 • 60 FPS",
    language: "Multilingual",
    description:
      "Consistent color grading, audio loudness normalization, speed scaling, and reliable server-rendered MP4 output.",
    accent: "#2E6B72",
    rotation: 2.2,
  },
];

export function ProjectDeck({ isAuthenticated }: { isAuthenticated: boolean }) {
  const [order, setOrder] = useState<DeckCard[]>(FEATURED_DECK_CARDS);

  function cycleNext() {
    setOrder((prev) => {
      const [first, ...rest] = prev;
      return [...rest, first];
    });
  }

  function cyclePrev() {
    setOrder((prev) => {
      const last = prev[prev.length - 1];
      return [last, ...prev.slice(0, -1)];
    });
  }

  function handleDragEnd(_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) {
    if (Math.abs(info.offset.x) > 85 || Math.abs(info.velocity.x) > 450) {
      cycleNext();
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      cycleNext();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      cyclePrev();
    }
  }

  const active = order[0];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
      <div className="lg:col-span-5 space-y-5">
        <p className="dv-eyebrow text-[var(--dv-amber)]">Featured Workflows</p>
        <h3 className="font-display text-3xl sm:text-4xl font-bold tracking-[-0.03em] text-[var(--dv-text)]">
          Physical-style project deck.
        </h3>
        <p className="text-sm text-[var(--dv-text-soft)] leading-relaxed">
          Drag or throw cards aside—or step through using keyboard arrows—to
          inspect how DeltaV organizes real timelines, subtitle presets, and
          render targets.
        </p>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="button"
            onClick={cyclePrev}
            aria-label="Previous project card"
            className="h-10 w-10 border border-[var(--dv-border-strong)] flex items-center justify-center text-[var(--dv-text)] hover:border-[var(--dv-amber)] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={cycleNext}
            aria-label="Next project card"
            className="h-10 w-10 border border-[var(--dv-border-strong)] flex items-center justify-center text-[var(--dv-text)] hover:border-[var(--dv-amber)] transition-colors cursor-pointer"
          >
            <ArrowRight className="h-4 w-4" />
          </button>
          <span className="ml-2 font-mono text-xs text-[var(--dv-muted)]">
            {active.index} / 0{order.length}
          </span>
        </div>
      </div>

      <div
        className="lg:col-span-7 relative h-[350px] sm:h-[370px] flex items-center justify-center select-none"
        tabIndex={0}
        role="region"
        aria-roledescription="interactive card deck"
        aria-label="Featured DeltaV workflows deck"
        onKeyDown={handleKeyDown}
      >
        {order
          .slice()
          .reverse()
          .map((card, revIdx) => {
            const stackIdx = order.length - 1 - revIdx;
            const isTop = stackIdx === 0;
            return (
              <motion.article
                key={card.index}
                drag={isTop ? "x" : false}
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.65}
                onDragEnd={isTop ? handleDragEnd : undefined}
                animate={{
                  scale: 1 - stackIdx * 0.04,
                  y: stackIdx * 12,
                  rotate: isTop ? 0 : card.rotation,
                  opacity: stackIdx > 3 ? 0 : 1 - stackIdx * 0.14,
                  zIndex: order.length - stackIdx,
                }}
                transition={{ type: "spring", stiffness: 260, damping: 24 }}
                whileDrag={{ scale: 1.02, rotate: -3 }}
                className="absolute w-full max-w-[440px] border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] p-6 sm:p-7 shadow-[var(--dv-shadow)] cursor-grab active:cursor-grabbing"
              >
                <div className="flex items-center justify-between border-b border-[var(--dv-border)] pb-3">
                  <span className="flex items-center gap-2 text-[11px] uppercase tracking-[0.14em] text-[var(--dv-text-soft)]">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: card.accent }}
                    />
                    {card.tag}
                  </span>
                  <span className="font-mono text-xs text-[var(--dv-muted)]">
                    {card.index}
                  </span>
                </div>

                <h4 className="mt-5 font-display text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[var(--dv-text)]">
                  {card.title}
                </h4>
                <p className="mt-3 text-xs sm:text-sm text-[var(--dv-text-soft)] leading-relaxed">
                  {card.description}
                </p>

                <div className="mt-6 pt-4 border-t border-[var(--dv-border)] flex items-center justify-between text-[11px] uppercase tracking-[0.12em]">
                  <span className="text-[var(--dv-muted)]">
                    {card.aspect} • {card.language}
                  </span>
                  <Link
                    href={isAuthenticated ? "/dashboard" : "/register"}
                    onClick={(e) => e.stopPropagation()}
                    className="text-[#E8913C] hover:underline"
                  >
                    Try Template →
                  </Link>
                </div>
              </motion.article>
            );
          })}
      </div>
    </div>
  );
}
