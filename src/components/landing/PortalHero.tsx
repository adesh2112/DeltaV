"use client";

import React, { useRef } from "react";
import Link from "next/link";
import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowRight } from "lucide-react";

export function PortalHero({ isAuthenticated }: { isAuthenticated: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"],
  });

  // Left and right opaque portal doors parting strictly by scroll position (reversible)
  const leftDoorX = useTransform(scrollYProgress, [0, 0.78], ["0%", "-100%"]);
  const rightDoorX = useTransform(scrollYProgress, [0, 0.78], ["0%", "100%"]);

  // Underlying cinema image settling from slight overscaling into 1:1 with subtle duotone grade
  const imageScale = useTransform(scrollYProgress, [0, 0.9], [1.18, 1]);
  const duotoneOpacity = useTransform(scrollYProgress, [0.15, 0.85], [0.12, 0.52]);

  // Split wordmark ("Del" / "taV") expanding slightly and moving opposite horizontally
  const wordScale = useTransform(scrollYProgress, [0, 0.7], [0.92, 1.18]);
  const leftWordX = useTransform(scrollYProgress, [0, 0.85], ["0px", "-46px"]);
  const rightWordX = useTransform(scrollYProgress, [0, 0.85], ["0px", "46px"]);
  const letterTracking = useTransform(scrollYProgress, [0, 0.75], ["0.08em", "-0.04em"]);

  // Twin accent dots drifting toward opposite corners
  const amberDotX = useTransform(scrollYProgress, [0, 0.9], ["0vw", "-38vw"]);
  const amberDotY = useTransform(scrollYProgress, [0, 0.9], ["0vh", "-36vh"]);
  const tealDotX = useTransform(scrollYProgress, [0, 0.9], ["0vw", "38vw"]);
  const tealDotY = useTransform(scrollYProgress, [0, 0.9], ["0vh", "36vh"]);

  const ctaOpacity = useTransform(scrollYProgress, [0.45, 0.85], [0, 1]);
  const scrollHintOpacity = useTransform(scrollYProgress, [0, 0.2], [1, 0]);

  return (
    <section
      ref={containerRef}
      aria-label="DeltaV by AIM Portal"
      className="relative h-[220vh] bg-[#0A0C0E] border-b border-[rgba(237,231,220,0.13)] overflow-x-clip"
    >
      <div className="sticky top-0 h-screen w-full overflow-hidden flex items-center justify-center">
        {/* Background studio image revealed behind portal doors */}
        <motion.div
          style={{ scale: imageScale }}
          className="absolute inset-0 will-change-transform"
        >
          <img
            src="/images/portal-studio.png"
            alt="DeltaV cinema color grading and editing suite"
            className="h-full w-full object-cover object-center opacity-75"
          />
          <div className="absolute inset-0 bg-[#0A0C0E]/45" />
          <motion.div
            style={{ opacity: duotoneOpacity }}
            className="absolute inset-0 bg-gradient-to-tr from-[#2E6B72]/55 via-transparent to-[#E8913C]/35 mix-blend-color"
          />
        </motion.div>

        {/* Two opaque doors initially meeting cleanly in the middle */}
        <motion.div
          style={{ x: leftDoorX }}
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-1/2 bg-[#0A0C0E] border-r border-[rgba(237,231,220,0.13)] z-10 will-change-transform"
        />
        <motion.div
          style={{ x: rightDoorX }}
          aria-hidden="true"
          className="absolute inset-y-0 right-0 w-1/2 bg-[#0A0C0E] border-l border-[rgba(237,231,220,0.13)] z-10 will-change-transform"
        />

        {/* Opposite-corner accent dots */}
        <motion.span
          style={{ x: amberDotX, y: amberDotY }}
          aria-hidden="true"
          className="pointer-events-none absolute z-20 h-2.5 w-2.5 rounded-full bg-[#E8913C]"
        />
        <motion.span
          style={{ x: tealDotX, y: tealDotY }}
          aria-hidden="true"
          className="pointer-events-none absolute z-20 h-2.5 w-2.5 rounded-full bg-[#2E6B72]"
        />

        {/* Center editorial wordmark lockup */}
        <div className="relative z-20 flex flex-col items-center text-center px-6">
          <p className="dv-eyebrow mb-5 tracking-[0.15em] text-[#9EA5A8]">
            AIM STUDIO INSTRUMENT • EDITION 01
          </p>

          <motion.h1
            style={{ scale: wordScale, letterSpacing: letterTracking }}
            className="font-display font-extrabold text-[clamp(3.1rem,9vw,7.5rem)] leading-[0.94] text-[#EDE7DC] flex items-baseline justify-center select-none will-change-transform"
          >
            <motion.span style={{ x: leftWordX }} className="inline-block">
              Del
            </motion.span>
            <motion.span style={{ x: rightWordX }} className="inline-block">
              taV
              <span className="ml-1 inline-block h-2.5 w-2.5 rounded-full bg-[#E8913C]" />
            </motion.span>
          </motion.h1>

          <p className="mt-4 text-xs uppercase tracking-[0.15em] text-[#9EA5A8]">
            by <span className="text-[#EDE7DC]">AIM</span> — Create More. Edit Less.
          </p>

          <motion.div
            style={{ opacity: ctaOpacity }}
            className="mt-9 flex flex-wrap items-center justify-center gap-4"
          >
            <Link
              href={isAuthenticated ? "/dashboard" : "/register"}
              className="inline-flex items-center gap-2.5 bg-[#EDE7DC] text-[#0A0C0E] px-6 py-3 text-xs font-semibold uppercase tracking-[0.13em] hover:bg-white transition-colors"
            >
              {isAuthenticated ? "Open Workspace" : "Get Started"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <a
              href="#product"
              className="inline-flex items-center gap-2 border border-[rgba(237,231,220,0.28)] bg-[#0A0C0E]/75 backdrop-blur px-6 py-3 text-xs font-medium uppercase tracking-[0.13em] text-[#EDE7DC] hover:border-[#E8913C] transition-colors"
            >
              Explore Studio
            </a>
          </motion.div>
        </div>

        {/* Scroll cue at frame bottom */}
        <motion.div
          style={{ opacity: scrollHintOpacity }}
          className="absolute bottom-8 z-20 flex flex-col items-center gap-2 text-[10.5px] uppercase tracking-[0.15em] text-[#9EA5A8]"
        >
          <span>Scroll to Open Portal</span>
          <span className="h-6 w-px bg-[#E8913C]" />
        </motion.div>
      </div>
    </section>
  );
}
