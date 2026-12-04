"use client";

import React, { useEffect, useState } from "react";
import { Pause, Play, Volume2 } from "lucide-react";
import { SUBTITLE_TEMPLATES } from "@/lib/presets";
import { cn } from "@/lib/utils";

const SAMPLE_CAPTIONS: Record<
  string,
  {
    label: string;
    badge: string;
    lines: Array<{ text: string; highlight: string }>;
  }
> = {
  en: {
    label: "English",
    badge: "EN",
    lines: [
      { text: "Every sentence stays intact.", highlight: "Never a wall of text." },
      { text: "Cut silences and export cleanly", highlight: "in your aspect ratio." },
    ],
  },
  hi: {
    label: "हिन्दी",
    badge: "HI",
    lines: [
      { text: "अब हर वाक्य साफ़ सबटाइटल्स में।", highlight: "सटीक टाइमिंग के साथ।" },
      { text: "ऑडियो निकालें और तुरंत", highlight: "एक्सपोर्ट करें।" },
    ],
  },
  "hi-en": {
    label: "Hinglish",
    badge: "HINGLISH",
    lines: [
      { text: "Raw footage upload karo aur", highlight: "sentence captions pao." },
      { text: "Reels aur Shorts ready,", highlight: "bina kisi jhanjhat ke." },
    ],
  },
  mr: {
    label: "मराठी",
    badge: "MR",
    lines: [
      { text: "प्रत्येक वाक्य अचूक मराठीत।", highlight: "वेळेच्या अचूक सिंकसह." },
      { text: "सहज एडिट करा आणि", highlight: "एक्सपोर्ट करा." },
    ],
  },
};

const PREVIEW_TEMPLATE_IDS = [
  "viral-creator",
  "minimal-white",
  "podcast-pro",
  "marathi-creator",
  "cinematic",
];

export function InteractivePreview() {
  const [lang, setLang] = useState<string>("en");
  const [templateId, setTemplateId] = useState<string>("minimal-white");
  const [playing, setPlaying] = useState<boolean>(true);
  const [tick, setTick] = useState<number>(0);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setTick((t) => (t + 1) % 100);
    }, 95);
    return () => clearInterval(id);
  }, [playing]);

  const activeData = SAMPLE_CAPTIONS[lang] || SAMPLE_CAPTIONS.en;
  const activeLine = tick < 50 ? activeData.lines[0] : activeData.lines[1];
  const activeTemplate =
    SUBTITLE_TEMPLATES.find((t) => t.id === templateId) || SUBTITLE_TEMPLATES[0];

  return (
    <div className="border border-[rgba(237,231,220,0.16)] bg-[#101317]">
      {/* Studio Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(237,231,220,0.13)] px-4 py-3 bg-[#0A0C0E]">
        <div className="flex items-center gap-3">
          <span className="h-2 w-2 rounded-full bg-[#E8913C]" />
          <span className="text-[11px] uppercase tracking-[0.14em] text-[#9EA5A8]">
            Studio Preview — Sentence Segmentation &amp; Styling
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {Object.entries(SAMPLE_CAPTIONS).map(([code, info]) => (
            <button
              key={code}
              type="button"
              onClick={() => setLang(code)}
              className={cn(
                "px-2.5 py-1 text-[10.5px] uppercase tracking-[0.12em] border transition-colors cursor-pointer",
                lang === code
                  ? "border-[#E8913C] bg-[#EDE7DC] text-[#0A0C0E] font-semibold"
                  : "border-[rgba(237,231,220,0.13)] text-[#9EA5A8] hover:text-[#EDE7DC]"
              )}
            >
              {info.badge}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        {/* Video Frame */}
        <div className="lg:col-span-8 relative aspect-video bg-[#0A0C0E] border-b lg:border-b-0 lg:border-r border-[rgba(237,231,220,0.13)] overflow-hidden flex items-center justify-center">
          <img
            src="/images/portal-studio.png"
            alt="DeltaV editing monitor frame"
            className="h-full w-full object-cover opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0A0C0E] via-transparent to-[#0A0C0E]/50" />

          {/* Live Caption Cue */}
          <div className="absolute inset-x-6 bottom-14 flex justify-center">
            <div
              style={{
                fontFamily: activeTemplate.style.fontFamily,
                color: activeTemplate.style.textColor,
                backgroundColor: activeTemplate.style.showBackgroundBox
                  ? `rgba(10,12,14,${activeTemplate.style.backgroundOpacity})`
                  : "transparent",
                borderRadius: activeTemplate.style.borderRadius,
                padding: `${activeTemplate.style.paddingY}px ${activeTemplate.style.paddingX}px`,
              }}
              className="max-w-lg text-center border border-[rgba(237,231,220,0.13)]"
            >
              <p className="text-base sm:text-xl font-bold leading-snug">
                {activeLine.text}{" "}
                <span style={{ color: activeTemplate.style.highlightColor }}>
                  {activeLine.highlight}
                </span>
              </p>
            </div>
          </div>

          {/* Transport Bar */}
          <div className="absolute inset-x-0 bottom-0 h-10 bg-[#0A0C0E]/90 border-t border-[rgba(237,231,220,0.13)] px-4 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? "Pause preview" : "Play preview"}
              className="text-[#EDE7DC] hover:text-[#E8913C] transition-colors cursor-pointer"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>
            <div className="flex-1 h-1 bg-[rgba(237,231,220,0.13)] overflow-hidden">
              <div
                className="h-full bg-[#E8913C] transition-all duration-100"
                style={{ width: `${tick}%` }}
              />
            </div>
            <div className="flex items-center gap-2 font-mono text-[10.5px] text-[#9EA5A8]">
              <Volume2 className="h-3 w-3 text-[#2E6B72]" />
              <span>00:0{Math.floor(tick / 10)}.{tick % 10} / 00:10.0</span>
            </div>
          </div>
        </div>

        {/* Captions Controls Drawer Preview */}
        <div className="lg:col-span-4 p-5 space-y-5 bg-[#101317]">
          <div>
            <p className="dv-eyebrow text-[#E8913C]">Captions Inspector</p>
            <p className="mt-1.5 text-xs text-[#9EA5A8]">
              Templates, fonts, positioning, and sentence segmentation live inside one dedicated Captions hub.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-[10.5px] uppercase tracking-[0.14em] text-[#6C7378]">
              Caption Template
            </p>
            <div className="space-y-1.5">
              {PREVIEW_TEMPLATE_IDS.map((id) => {
                const tpl = SUBTITLE_TEMPLATES.find((t) => t.id === id);
                if (!tpl) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTemplateId(id)}
                    className={cn(
                      "w-full px-3 py-2 text-left text-xs border flex items-center justify-between transition-colors cursor-pointer",
                      templateId === id
                        ? "border-[#E8913C] bg-[#0A0C0E] text-[#EDE7DC]"
                        : "border-[rgba(237,231,220,0.13)] text-[#9EA5A8] hover:text-[#EDE7DC]"
                    )}
                  >
                    <span>{tpl.name}</span>
                    <span className="text-[10px] uppercase tracking-[0.12em] text-[#6C7378]">
                      {tpl.category}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-[rgba(237,231,220,0.13)] text-[11px] text-[#9EA5A8] space-y-1">
            <div className="flex justify-between">
              <span className="uppercase tracking-[0.12em] text-[#6C7378]">Mode</span>
              <span className="text-[#EDE7DC]">Sentence-Based</span>
            </div>
            <div className="flex justify-between">
              <span className="uppercase tracking-[0.12em] text-[#6C7378]">Export</span>
              <span className="text-[#EDE7DC]">Burned MP4 • SRT • VTT</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
