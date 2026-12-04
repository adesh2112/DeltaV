"use client";

import React, { useRef, useState } from "react";
import {
  Copy,
  Layers,
  Loader2,
  Palette,
  Play,
  Plus,
  Search,
  Sparkles,
  Star,
  Type,
  Upload,
  Volume2,
  Wand2,
} from "lucide-react";
import { FONT_LIBRARY, TEXT_STYLES, TEXT_TEMPLATES } from "@/lib/presets";
import { TextOverlay } from "@/lib/types";
import { BrandKitDTO } from "./types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider, Switch } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

const TEXT_CUSTOM_STORAGE_KEY = "deltav_custom_text_presets";
const FAV_FONTS_KEY = "deltav_fav_fonts";
const RECENT_FONTS_KEY = "deltav_recent_fonts";
const CUSTOM_FONTS_META_KEY = "deltav_custom_fonts";

function readStorage<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function TextStudioPanel({
  projectId,
  currentTime,
  durationSec,
  onAddTextOverlay,
  selectedText = null,
  onUpdateTextOverlay,
  textOverlays = [],
  brandKits = [],
  onOpenCaptionsHub,
}: {
  projectId: string;
  currentTime: number;
  durationSec: number;
  onAddTextOverlay: (ov: TextOverlay) => void;
  selectedText?: TextOverlay | null;
  onUpdateTextOverlay?: (id: string, patch: Partial<TextOverlay>) => void;
  textOverlays?: TextOverlay[];
  brandKits?: BrandKitDTO[];
  onOpenCaptionsHub?: () => void;
}) {
  const { toast } = useToast();
  const fontUploadRef = useRef<HTMLInputElement>(null);

  const [section, setSection] = useState<
    "add" | "templates" | "fonts" | "styles" | "animations" | "ai" | "brand"
  >("add");

  const [textValue, setTextValue] = useState("Create More. Edit Less.");
  const [textKind, setTextKind] = useState<
    "title" | "callout" | "label" | "lower-third"
  >("callout");
  const [fontFamily, setFontFamily] = useState("Sora");
  const [fontWeight, setFontWeight] = useState(700);
  const [gradient, setGradient] = useState(false);

  const [fontSearch, setFontSearch] = useState("");
  const [fontCategory, setFontCategory] = useState<
    "All" | "Sans" | "Display" | "Serif" | "Handwriting" | "Devanagari" | "Monospace"
  >("All");
  const [customPreviewText, setCustomPreviewText] = useState(
    "DeltaV Studio • नमस्ते • मराठी"
  );
  const [favoriteFonts, setFavoriteFonts] = useState<string[]>(() =>
    readStorage<string[]>(FAV_FONTS_KEY, [])
  );
  const [recentFonts, setRecentFonts] = useState<string[]>(() =>
    readStorage<string[]>(RECENT_FONTS_KEY, [])
  );
  const [uploadedFonts, setUploadedFonts] = useState<string[]>(() =>
    readStorage<string[]>(CUSTOM_FONTS_META_KEY, [])
  );

  const [templateCategory, setTemplateCategory] = useState("All");
  const [templateCustomText, setTemplateCustomText] = useState("");
  const [customPresets, setCustomPresets] = useState<
    Array<{
      id: string;
      name: string;
      overlay: Omit<TextOverlay, "id" | "startTime" | "endTime">;
    }>
  >(() => readStorage(TEXT_CUSTOM_STORAGE_KEY, []));
  const [customPresetName, setCustomPresetName] = useState("");
  const [copiedFormatting, setCopiedFormatting] =
    useState<Partial<TextOverlay> | null>(null);

  // AI Text & TTS state
  const [aiInput, setAiInput] = useState("5 editing tricks every creator needs");
  const [aiTone, setAiTone] = useState("cinematic");
  const [aiLoading, setAiLoading] = useState<string | null>(null);
  const [aiSuggestions, setAiSuggestions] = useState<string[]>([]);
  const [ttsLang, setTtsLang] = useState("en-US");
  const [ttsRate, setTtsRate] = useState(1);

  function selectFont(id: string) {
    setFontFamily(id);
    if (selectedText && onUpdateTextOverlay) {
      onUpdateTextOverlay(selectedText.id, { fontFamily: id });
    }
    setRecentFonts((prev) => {
      const next = [id, ...prev.filter((f) => f !== id)].slice(0, 6);
      try {
        window.localStorage.setItem(RECENT_FONTS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  function toggleFavFont(id: string) {
    setFavoriteFonts((prev) => {
      const next = prev.includes(id)
        ? prev.filter((x) => x !== id)
        : [...prev, id];
      try {
        window.localStorage.setItem(FAV_FONTS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  async function handleCustomFontFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const familyName = file.name.replace(/\.[^/.]+$/, "").slice(0, 32);
    try {
      const buf = await file.arrayBuffer();
      const face = new FontFace(familyName, buf);
      await face.load();
      document.fonts.add(face);
      const next = [familyName, ...uploadedFonts.filter((n) => n !== familyName)];
      setUploadedFonts(next);
      selectFont(familyName);
      try {
        window.localStorage.setItem(CUSTOM_FONTS_META_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      toast({
        title: `Loaded custom font "${familyName}"`,
        description: "Ensure you hold redistribution rights for exported media.",
        type: "success",
      });
    } catch {
      toast({
        title: "Unsupported font file",
        description: "Use a valid .woff2, .ttf, or .otf font file.",
        type: "error",
      });
    } finally {
      e.target.value = "";
    }
  }

  function addOverlay(override?: Partial<TextOverlay>) {
    onAddTextOverlay({
      id: `txt-${Date.now()}`,
      text: textValue || "Default Text",
      startTime: Math.round(currentTime * 100) / 100,
      endTime:
        Math.round(
          Math.min(Math.max(durationSec, 5), currentTime + 3.5) * 100
        ) / 100,
      xPercent: textKind === "lower-third" ? 28 : 50,
      yPercent: textKind === "lower-third" ? 80 : textKind === "title" ? 22 : 32,
      fontFamily,
      fontSize:
        textKind === "title" ? 42 : textKind === "lower-third" ? 24 : 28,
      fontWeight,
      color: "#EDE7DC",
      backgroundColor:
        textKind === "callout"
          ? "#E8913C"
          : textKind === "lower-third"
          ? "#101317"
          : "#0A0C0E",
      backgroundOpacity: textKind === "title" ? 0 : 0.86,
      gradient,
      animation: "pop",
      inAnimation: "pop-up",
      outAnimation: "fade-out",
      loopAnimation: "none",
      animDurationSec: 0.45,
      animDelaySec: 0,
      animSpeed: 1,
      animIntensity: 0.7,
      kind: textKind,
      paddingX: 18,
      paddingY: 8,
      ...override,
    });
    toast({ title: "Text layer added on video preview", type: "success" });
  }

  async function runAiTextAction(
    action: "generate" | "titles" | "captions" | "rewrite" | "shorten" | "expand" | "tone"
  ) {
    setAiLoading(action);
    try {
      const res = await fetch(`/api/projects/${projectId}/ai/text`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          inputText: selectedText?.text || aiInput,
          tone: aiTone,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: data.error || "AI text unavailable",
          description: data.instructions,
          type: "error",
        });
        return;
      }
      setAiSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
    } catch {
      toast({ title: "AI text request failed", type: "error" });
    } finally {
      setAiLoading(null);
    }
  }

  function handleSpeechPreview() {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      toast({
        title: "Speech synthesis not supported in this browser",
        type: "error",
      });
      return;
    }
    const phrase = selectedText?.text || textValue || aiInput;
    if (!phrase.trim()) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(phrase);
    utter.lang = ttsLang;
    utter.rate = ttsRate;
    const voices = window.speechSynthesis.getVoices();
    const match = voices.find((v) =>
      v.lang.toLowerCase().startsWith(ttsLang.split("-")[0].toLowerCase())
    );
    if (match) utter.voice = match;
    window.speechSynthesis.speak(utter);
  }

  function handleSaveCustomPreset() {
    const source = selectedText;
    const name = customPresetName.trim();
    if (!name) return;
    const overlayPayload: Omit<TextOverlay, "id" | "startTime" | "endTime"> = source
      ? {
          text: source.text,
          xPercent: source.xPercent,
          yPercent: source.yPercent,
          fontFamily: source.fontFamily,
          fontSize: source.fontSize,
          fontWeight: source.fontWeight,
          italic: source.italic,
          underline: source.underline,
          strikethrough: source.strikethrough,
          letterSpacing: source.letterSpacing,
          lineHeight: source.lineHeight,
          color: source.color,
          backgroundColor: source.backgroundColor,
          backgroundOpacity: source.backgroundOpacity,
          strokeColor: source.strokeColor,
          strokeWidth: source.strokeWidth,
          shadowBlur: source.shadowBlur,
          glowColor: source.glowColor,
          glowBlur: source.glowBlur,
          gradient: source.gradient,
          animation: source.animation,
          inAnimation: source.inAnimation,
          outAnimation: source.outAnimation,
          loopAnimation: source.loopAnimation,
          kind: source.kind,
        }
      : {
          text: textValue,
          xPercent: 50,
          yPercent: 32,
          fontFamily,
          fontSize: 30,
          fontWeight,
          color: "#EDE7DC",
          backgroundColor: "#101317",
          backgroundOpacity: 0.85,
          gradient,
          animation: "pop",
          kind: textKind,
        };
    const next = [{ id: `ct-${Date.now()}`, name, overlay: overlayPayload }, ...customPresets];
    setCustomPresets(next);
    setCustomPresetName("");
    try {
      window.localStorage.setItem(TEXT_CUSTOM_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    toast({ title: `Saved custom text preset "${name}"`, type: "success" });
  }

  const templateCategories = [
    "All",
    ...Array.from(new Set(TEXT_TEMPLATES.map((t) => t.category))),
  ];

  const allFonts = [
    ...uploadedFonts.map((uf) => ({
      id: uf,
      label: `${uf} (Uploaded)`,
      category: "Sans" as const,
      weights: [400, 700],
      sample: undefined,
      license: "OFL-1.1" as const,
    })),
    ...FONT_LIBRARY,
  ];

  const selectedFontMeta = allFonts.find((f) => f.id === fontFamily);

  return (
    <div className="space-y-3 text-[var(--dv-text)]">
      <div className="flex items-center justify-between">
        <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--dv-muted)] flex items-center gap-1.5">
          <Type className="h-3.5 w-3.5 text-[var(--dv-amber)]" />
          Text Workspace ({textOverlays.length} layers)
        </h2>
      </div>

      {/* 7-Section CapCut-Style Navigation */}
      <div className="grid grid-cols-4 gap-1 rounded-lg border border-[var(--dv-border)] bg-[var(--dv-bg)] p-1 text-[10px]">
        {(
          [
            { id: "add", label: "Add Text" },
            { id: "templates", label: "Templates" },
            { id: "fonts", label: `Fonts` },
            { id: "styles", label: "Styles" },
            { id: "animations", label: "Animate" },
            { id: "ai", label: "AI Text" },
            { id: "brand", label: "Brand Kit" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setSection(tab.id)}
            className={cn(
              "rounded py-1.5 px-1 font-semibold cursor-pointer transition-colors truncate",
              section === tab.id
                ? "bg-[var(--dv-amber)]/15 text-[var(--dv-text)] border border-[var(--dv-amber)]/50"
                : "text-[var(--dv-muted)] hover:text-[var(--dv-text)]"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 1. ADD TEXT */}
      {section === "add" && (
        <div className="space-y-3">
          <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-2.5">
            <Input
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              placeholder="Type English, हिंदी, or मराठी text..."
            />
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: "title", label: "Default Heading" },
                  { id: "callout", label: "Creator Callout" },
                  { id: "label", label: "Location / Label" },
                  { id: "lower-third", label: "Lower Third" },
                ] as const
              ).map((k) => (
                <button
                  key={k.id}
                  onClick={() => setTextKind(k.id)}
                  className={cn(
                    "rounded-lg border py-1.5 text-[11px] cursor-pointer transition-colors",
                    textKind === k.id
                      ? "border-[var(--dv-amber)] bg-[var(--dv-amber)]/15 text-[var(--dv-text)]"
                      : "border-[var(--dv-border)] text-[var(--dv-muted)]"
                  )}
                >
                  {k.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between text-xs">
              <span>Editorial Gradient</span>
              <Switch checked={gradient} onCheckedChange={setGradient} />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Button size="sm" onClick={() => addOverlay()}>
                <Plus className="h-3.5 w-3.5" /> Add Text
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  addOverlay({
                    text: "Handwritten Note",
                    fontFamily: "Dancing Script",
                    fontSize: 40,
                    fontWeight: 700,
                    backgroundOpacity: 0,
                    kind: "title",
                    shadowBlur: 10,
                  })
                }
              >
                Handwriting
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                size="xs"
                variant="outline"
                onClick={() =>
                  addOverlay({
                    text: "GLOW EFFECT",
                    fontFamily: "Syne",
                    fontSize: 36,
                    fontWeight: 800,
                    backgroundOpacity: 0,
                    glowColor: "#E8913C",
                    glowBlur: 18,
                    kind: "title",
                  })
                }
              >
                <Sparkles className="h-3 w-3" /> Text Effects
              </Button>
              {onOpenCaptionsHub && (
                <Button size="xs" variant="outline" onClick={onOpenCaptionsHub}>
                  Auto Captions →
                </Button>
              )}
            </div>
          </div>

          {selectedText && onUpdateTextOverlay && (
            <div className="rounded-xl border border-[var(--dv-amber)]/40 bg-[var(--dv-bg)] p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--dv-amber)]">
                  Layer Actions
                </span>
                <div className="flex gap-1">
                  <button
                    onClick={() => {
                      const {
                        fontFamily: ff,
                        fontSize,
                        fontWeight: fw,
                        color,
                        backgroundColor,
                        backgroundOpacity,
                        strokeColor,
                        strokeWidth,
                        shadowBlur,
                        glowColor,
                        glowBlur,
                      } = selectedText;
                      setCopiedFormatting({
                        fontFamily: ff,
                        fontSize,
                        fontWeight: fw,
                        color,
                        backgroundColor,
                        backgroundOpacity,
                        strokeColor,
                        strokeWidth,
                        shadowBlur,
                        glowColor,
                        glowBlur,
                      });
                      toast({ title: "Copied text formatting", type: "info" });
                    }}
                    className="rounded border border-[var(--dv-border)] px-1.5 py-0.5 text-[10px] hover:border-[var(--dv-amber)] cursor-pointer"
                  >
                    <Copy className="h-3 w-3 inline mr-0.5" /> Copy Style
                  </button>
                  {copiedFormatting && (
                    <button
                      onClick={() => {
                        onUpdateTextOverlay(selectedText.id, copiedFormatting);
                        toast({ title: "Pasted text formatting", type: "success" });
                      }}
                      className="rounded border border-[var(--dv-amber)] px-1.5 py-0.5 text-[10px] text-[var(--dv-amber)] cursor-pointer"
                    >
                      Paste Style
                    </button>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--dv-muted)] flex items-center gap-1">
                  <Layers className="h-3 w-3" /> Layer Group
                </span>
                <button
                  onClick={() =>
                    onUpdateTextOverlay(selectedText.id, {
                      groupId: selectedText.groupId ? undefined : "group-1",
                    })
                  }
                  className="rounded border border-[var(--dv-border)] px-2 py-0.5 text-[10px] hover:border-[var(--dv-amber)] cursor-pointer"
                >
                  {selectedText.groupId ? "Ungroup" : "Group Layer"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. TEMPLATES (19 Categories + Customize before applying) */}
      {section === "templates" && (
        <div className="space-y-2.5">
          <Input
            value={templateCustomText}
            onChange={(e) => setTemplateCustomText(e.target.value)}
            placeholder="Customize template text before applying..."
            className="h-8 text-xs"
          />
          <select
            value={templateCategory}
            onChange={(e) => setTemplateCategory(e.target.value)}
            className="w-full h-8 rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] px-2 text-xs text-[var(--dv-text)]"
          >
            {templateCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === "All" ? `All Categories (${TEXT_TEMPLATES.length})` : cat}
              </option>
            ))}
          </select>
          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {TEXT_TEMPLATES.filter(
              (tpl) =>
                templateCategory === "All" || tpl.category === templateCategory
            ).map((tpl) => (
              <button
                key={tpl.id}
                onClick={() =>
                  addOverlay({
                    text: templateCustomText.trim() || tpl.text,
                    xPercent: tpl.kind === "lower-third" ? 28 : 50,
                    yPercent: tpl.kind === "lower-third" ? 80 : 30,
                    fontFamily: tpl.fontFamily,
                    fontSize: tpl.fontSize,
                    fontWeight: tpl.fontWeight,
                    italic: tpl.italic,
                    underline: tpl.underline,
                    letterSpacing: tpl.letterSpacing,
                    lineHeight: tpl.lineHeight,
                    color: tpl.color,
                    backgroundColor: tpl.backgroundColor,
                    backgroundOpacity: tpl.backgroundOpacity,
                    strokeColor: tpl.strokeColor,
                    strokeWidth: tpl.strokeWidth,
                    shadowBlur: tpl.shadowBlur,
                    glowColor: tpl.glowColor,
                    glowBlur: tpl.glowBlur,
                    gradient: tpl.gradient,
                    animation: tpl.animation,
                    kind: tpl.kind,
                  })
                }
                className="w-full rounded-lg border border-[var(--dv-border)] bg-[var(--dv-bg)] p-2.5 text-left hover:border-[var(--dv-amber)] cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between text-[10px] text-[var(--dv-muted)]">
                  <span>
                    {tpl.category} • {tpl.name}
                  </span>
                  <span className="font-mono">{tpl.fontFamily}</span>
                </div>
                <div className="rounded bg-[#0A0C0E] px-2.5 py-2 text-center">
                  <span
                    style={{
                      fontFamily: `"${tpl.fontFamily}", sans-serif`,
                      color: tpl.color,
                      fontWeight: tpl.fontWeight,
                      fontStyle: tpl.italic ? "italic" : "normal",
                    }}
                    className="text-xs block truncate"
                  >
                    {templateCustomText.trim() || tpl.text}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 3. FONTS (26 Open-License Fonts + Custom Local Font Loader) */}
      {section === "fonts" && (
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[var(--dv-muted)] absolute left-2.5 top-2.5" />
            <Input
              value={fontSearch}
              onChange={(e) => setFontSearch(e.target.value)}
              placeholder={`Search ${allFonts.length} fonts...`}
              className="h-8 pl-8 text-xs"
            />
          </div>
          <Input
            value={customPreviewText}
            onChange={(e) => setCustomPreviewText(e.target.value)}
            placeholder="Custom live preview sample..."
            className="h-8 text-xs"
          />
          <div className="flex flex-wrap gap-1">
            {(
              [
                "All",
                "Sans",
                "Display",
                "Serif",
                "Handwriting",
                "Devanagari",
                "Monospace",
              ] as const
            ).map((cat) => (
              <button
                key={cat}
                onClick={() => setFontCategory(cat)}
                className={cn(
                  "px-2 py-0.5 rounded border text-[10px] cursor-pointer",
                  fontCategory === cat
                    ? "border-[var(--dv-amber)] bg-[var(--dv-amber)]/15 text-[var(--dv-text)]"
                    : "border-[var(--dv-border)] text-[var(--dv-muted)]"
                )}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <select
              value={fontWeight}
              onChange={(e) => {
                const w = Number(e.target.value);
                setFontWeight(w);
                if (selectedText && onUpdateTextOverlay) {
                  onUpdateTextOverlay(selectedText.id, { fontWeight: w });
                }
              }}
              className="h-7 rounded border border-[var(--dv-border)] bg-[var(--dv-surface)] px-2 text-[11px]"
            >
              {(selectedFontMeta?.weights || [400, 600, 700]).map((w) => (
                <option key={w} value={w}>
                  Weight {w}
                </option>
              ))}
            </select>
            <input
              ref={fontUploadRef}
              type="file"
              accept=".woff2,.ttf,.otf"
              className="hidden"
              onChange={handleCustomFontFile}
            />
            <Button
              size="xs"
              variant="outline"
              onClick={() => fontUploadRef.current?.click()}
            >
              <Upload className="h-3 w-3" /> Load Custom Font
            </Button>
          </div>

          {recentFonts.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 text-[10px] text-[var(--dv-muted)]">
              <span>Recent:</span>
              {recentFonts.map((rf) => (
                <button
                  key={rf}
                  onClick={() => selectFont(rf)}
                  className="rounded border border-[var(--dv-border)] px-1.5 py-0.5 hover:border-[var(--dv-amber)] text-[var(--dv-text)] cursor-pointer"
                >
                  {rf}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-1">
            {allFonts
              .filter((f) => {
                if (fontCategory !== "All" && f.category !== fontCategory) return false;
                if (
                  fontSearch.trim() &&
                  !f.label.toLowerCase().includes(fontSearch.trim().toLowerCase())
                ) {
                  return false;
                }
                return true;
              })
              .sort((a, b) => {
                const fa = favoriteFonts.includes(a.id) ? 0 : 1;
                const fb = favoriteFonts.includes(b.id) ? 0 : 1;
                return fa - fb;
              })
              .map((font) => {
                const isFav = favoriteFonts.includes(font.id);
                const isSel = fontFamily === font.id;
                return (
                  <div
                    key={font.id}
                    className={cn(
                      "rounded-lg border p-2 flex items-center justify-between gap-2 bg-[var(--dv-bg)]",
                      isSel
                        ? "border-[var(--dv-amber)]"
                        : "border-[var(--dv-border)]"
                    )}
                  >
                    <button
                      onClick={() => selectFont(font.id)}
                      className="flex-1 text-left cursor-pointer min-w-0"
                    >
                      <div className="flex items-center justify-between text-[10px] text-[var(--dv-muted)]">
                        <span>
                          {font.label} • {font.category}
                        </span>
                        <span className="font-mono text-[9px]">{font.license}</span>
                      </div>
                      <p
                        style={{ fontFamily: `"${font.id}", sans-serif` }}
                        className="text-sm font-semibold truncate text-[var(--dv-text)] mt-0.5"
                      >
                        {font.sample && font.category === "Devanagari"
                          ? font.sample
                          : customPreviewText || "DeltaV by AIM"}
                      </p>
                    </button>
                    <button
                      onClick={() => toggleFavFont(font.id)}
                      className="text-[var(--dv-muted)] hover:text-[var(--dv-amber)] cursor-pointer shrink-0"
                      title="Favorite font"
                    >
                      <Star
                        className={cn(
                          "h-3.5 w-3.5",
                          isFav && "fill-[var(--dv-amber)] text-[var(--dv-amber)]"
                        )}
                      />
                    </button>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* 4. STYLES (18 Presets) */}
      {section === "styles" && (
        <div className="grid grid-cols-2 gap-2 max-h-[420px] overflow-y-auto pr-1">
          {TEXT_STYLES.map((st) => (
            <button
              key={st.id}
              onClick={() => {
                if (selectedText && onUpdateTextOverlay) {
                  onUpdateTextOverlay(selectedText.id, {
                    fontFamily: st.fontFamily,
                    fontWeight: st.fontWeight,
                    italic: st.italic,
                    textTransform: st.textTransform,
                    letterSpacing: st.letterSpacing,
                    color: st.color,
                    backgroundColor: st.backgroundColor,
                    backgroundOpacity: st.backgroundOpacity,
                    strokeColor: st.strokeColor,
                    strokeWidth: st.strokeWidth,
                    shadowBlur: st.shadowBlur,
                    shadowDistance: st.shadowDistance,
                    glowColor: st.glowColor,
                    glowBlur: st.glowBlur,
                  });
                  toast({ title: `Applied "${st.name}" style`, type: "success" });
                } else {
                  addOverlay({
                    text: st.name.toUpperCase(),
                    fontFamily: st.fontFamily,
                    fontWeight: st.fontWeight,
                    italic: st.italic,
                    textTransform: st.textTransform,
                    letterSpacing: st.letterSpacing,
                    color: st.color,
                    backgroundColor: st.backgroundColor,
                    backgroundOpacity: st.backgroundOpacity,
                    strokeColor: st.strokeColor,
                    strokeWidth: st.strokeWidth,
                    shadowBlur: st.shadowBlur,
                    shadowDistance: st.shadowDistance,
                    glowColor: st.glowColor,
                    glowBlur: st.glowBlur,
                  });
                }
              }}
              className="rounded-lg border border-[var(--dv-border)] bg-[#0A0C0E] p-2.5 text-center hover:border-[var(--dv-amber)] cursor-pointer"
            >
              <span
                style={{
                  fontFamily: `"${st.fontFamily}", sans-serif`,
                  color: st.color,
                  fontWeight: st.fontWeight,
                  fontStyle: st.italic ? "italic" : "normal",
                  textShadow: st.glowBlur
                    ? `0 0 ${st.glowBlur}px ${st.glowColor || "#E8913C"}`
                    : undefined,
                }}
                className="text-xs block truncate"
              >
                {st.name}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* 5. ANIMATIONS (In / Out / Loop + Controls) */}
      {section === "animations" && (
        <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-3 text-xs">
          {!selectedText || !onUpdateTextOverlay ? (
            <p className="text-[var(--dv-muted)]">
              Select a text layer on the video preview or timeline to configure In, Out, and Loop animations.
            </p>
          ) : (
            <>
              <div>
                <label className="block text-[10px] text-[var(--dv-muted)] mb-1">
                  In Animation
                </label>
                <select
                  value={selectedText.inAnimation || "pop-up"}
                  onChange={(e) =>
                    onUpdateTextOverlay(selectedText.id, {
                      inAnimation: e.target.value as TextOverlay["inAnimation"],
                    })
                  }
                  className="w-full h-8 rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] px-2 text-xs"
                >
                  <option value="none">None</option>
                  <option value="fade-in">Fade In</option>
                  <option value="slide-in">Slide In</option>
                  <option value="zoom-in">Zoom In</option>
                  <option value="pop-up">Pop Up</option>
                  <option value="bounce">Bounce</option>
                  <option value="typewriter">Typewriter</option>
                  <option value="wipe">Wipe</option>
                  <option value="elastic">Elastic</option>
                  <option value="blur-in">Blur In</option>
                  <option value="reveal">Reveal</option>
                  <option value="letter-reveal">Letter Reveal</option>
                  <option value="word-reveal">Word Reveal</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-[var(--dv-muted)] mb-1">
                  Out Animation
                </label>
                <select
                  value={selectedText.outAnimation || "fade-out"}
                  onChange={(e) =>
                    onUpdateTextOverlay(selectedText.id, {
                      outAnimation: e.target.value as TextOverlay["outAnimation"],
                    })
                  }
                  className="w-full h-8 rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] px-2 text-xs"
                >
                  <option value="none">None</option>
                  <option value="fade-out">Fade Out</option>
                  <option value="slide-out">Slide Out</option>
                  <option value="zoom-out">Zoom Out</option>
                  <option value="disappear">Disappear</option>
                  <option value="wipe-out">Wipe Out</option>
                  <option value="bounce-out">Bounce Out</option>
                  <option value="blur-out">Blur Out</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-[var(--dv-muted)] mb-1">
                  Loop Animation
                </label>
                <select
                  value={selectedText.loopAnimation || "none"}
                  onChange={(e) =>
                    onUpdateTextOverlay(selectedText.id, {
                      loopAnimation: e.target.value as TextOverlay["loopAnimation"],
                    })
                  }
                  className="w-full h-8 rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] px-2 text-xs"
                >
                  <option value="none">None</option>
                  <option value="flicker">Flicker</option>
                  <option value="pulse">Pulse</option>
                  <option value="floating">Floating</option>
                  <option value="bounce">Bounce</option>
                  <option value="shake">Shake</option>
                  <option value="flash">Flash</option>
                  <option value="wave">Wave</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-[var(--dv-muted)] mb-1">
                    Direction
                  </label>
                  <select
                    value={selectedText.animDirection || "up"}
                    onChange={(e) =>
                      onUpdateTextOverlay(selectedText.id, {
                        animDirection: e.target.value as TextOverlay["animDirection"],
                      })
                    }
                    className="w-full h-8 rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] px-2 text-xs"
                  >
                    <option value="up">Up</option>
                    <option value="down">Down</option>
                    <option value="left">Left</option>
                    <option value="right">Right</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                    <span>Duration</span>
                    <span>{(selectedText.animDurationSec ?? 0.45).toFixed(2)}s</span>
                  </div>
                  <Slider
                    value={[selectedText.animDurationSec ?? 0.45]}
                    min={0.15}
                    max={1.5}
                    step={0.05}
                    onValueChange={([v]) =>
                      onUpdateTextOverlay(selectedText.id, { animDurationSec: v })
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                    <span>Delay</span>
                    <span>{(selectedText.animDelaySec ?? 0).toFixed(2)}s</span>
                  </div>
                  <Slider
                    value={[selectedText.animDelaySec ?? 0]}
                    min={0}
                    max={1.5}
                    step={0.05}
                    onValueChange={([v]) =>
                      onUpdateTextOverlay(selectedText.id, { animDelaySec: v })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                    <span>Speed / Intensity</span>
                    <span>{(selectedText.animSpeed ?? 1).toFixed(1)}×</span>
                  </div>
                  <Slider
                    value={[selectedText.animSpeed ?? 1]}
                    min={0.5}
                    max={2.5}
                    step={0.1}
                    onValueChange={([v]) =>
                      onUpdateTextOverlay(selectedText.id, {
                        animSpeed: v,
                        animIntensity: v / 2.5,
                      })
                    }
                  />
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* 6. AI TEXT & SPEECH PREVIEW */}
      {section === "ai" && (
        <div className="space-y-3">
          <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-2.5">
            <span className="text-xs font-semibold flex items-center gap-1.5">
              <Wand2 className="h-3.5 w-3.5 text-[var(--dv-amber)]" />
              AI Copywriting &amp; Rewrite
            </span>
            <Input
              value={selectedText?.text || aiInput}
              onChange={(e) => {
                if (selectedText && onUpdateTextOverlay) {
                  onUpdateTextOverlay(selectedText.id, { text: e.target.value });
                } else {
                  setAiInput(e.target.value);
                }
              }}
              placeholder="Topic or text to rewrite..."
            />
            <select
              value={aiTone}
              onChange={(e) => setAiTone(e.target.value)}
              className="w-full h-8 rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] px-2 text-xs"
            >
              <option value="cinematic">Tone: Cinematic</option>
              <option value="bold">Tone: Bold Creator</option>
              <option value="professional">Tone: Professional</option>
              <option value="motivational">Tone: Motivational</option>
              <option value="playful">Tone: Playful</option>
            </select>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: "generate", label: "Generate Hooks" },
                  { id: "titles", label: "Title Ideas" },
                  { id: "captions", label: "Social Captions" },
                  { id: "rewrite", label: "Rewrite" },
                  { id: "shorten", label: "Shorten" },
                  { id: "expand", label: "Expand" },
                  { id: "tone", label: "Adjust Tone" },
                ] as const
              ).map((act) => (
                <Button
                  key={act.id}
                  size="xs"
                  variant="secondary"
                  disabled={Boolean(aiLoading)}
                  onClick={() => runAiTextAction(act.id)}
                >
                  {aiLoading === act.id && (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  )}
                  {act.label}
                </Button>
              ))}
            </div>
            {aiSuggestions.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-[var(--dv-border)]">
                {aiSuggestions.map((s, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      if (selectedText && onUpdateTextOverlay) {
                        onUpdateTextOverlay(selectedText.id, { text: s });
                      } else {
                        addOverlay({ text: s });
                      }
                    }}
                    className="w-full text-left rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] p-2 text-xs hover:border-[var(--dv-amber)] cursor-pointer"
                  >
                    + {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-2">
            <span className="text-xs font-semibold flex items-center gap-1.5">
              <Volume2 className="h-3.5 w-3.5 text-[var(--dv-amber)]" />
              Text-to-Speech Voice Preview
            </span>
            <p className="text-[10px] text-[var(--dv-muted)]">
              Uses browser Web Speech voices for real-time preview. Exporting TTS audio tracks requires an external cloud TTS API key (not configured).
            </p>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={ttsLang}
                onChange={(e) => setTtsLang(e.target.value)}
                className="h-8 rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] px-2 text-xs"
              >
                <option value="en-US">English (US)</option>
                <option value="en-IN">English (India)</option>
                <option value="hi-IN">Hindi (hi-IN)</option>
                <option value="mr-IN">Marathi (mr-IN)</option>
              </select>
              <select
                value={ttsRate}
                onChange={(e) => setTtsRate(Number(e.target.value))}
                className="h-8 rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] px-2 text-xs"
              >
                <option value={0.85}>0.85× Pace</option>
                <option value={1}>1.0× Normal</option>
                <option value={1.2}>1.2× Brisk</option>
              </select>
            </div>
            <Button
              size="sm"
              variant="secondary"
              className="w-full"
              onClick={handleSpeechPreview}
            >
              <Play className="h-3.5 w-3.5" /> Speak Text Preview
            </Button>
          </div>
        </div>
      )}

      {/* 7. BRAND KIT */}
      {section === "brand" && (
        <div className="space-y-3">
          <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-2.5">
            <span className="text-xs font-semibold block">
              Save Current Text Style Preset
            </span>
            <div className="flex gap-1.5">
              <Input
                value={customPresetName}
                onChange={(e) => setCustomPresetName(e.target.value)}
                placeholder="Brand preset name..."
                className="h-8 text-xs"
              />
              <Button
                size="sm"
                variant="secondary"
                onClick={handleSaveCustomPreset}
              >
                Save
              </Button>
            </div>
            {customPresets.map((cp) => (
              <button
                key={cp.id}
                onClick={() => addOverlay(cp.overlay)}
                className="w-full rounded-lg border border-[var(--dv-amber)]/40 bg-[var(--dv-surface)] p-2 text-left text-xs hover:border-[var(--dv-amber)] cursor-pointer"
              >
                + {cp.name}
              </button>
            ))}
          </div>

          {brandKits.length > 0 && (
            <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-2">
              <span className="text-xs font-semibold flex items-center gap-1.5">
                <Palette className="h-3.5 w-3.5 text-[var(--dv-amber)]" />
                Saved Brand Kits
              </span>
              {brandKits.map((kit) => (
                <button
                  key={kit.id}
                  onClick={() =>
                    addOverlay({
                      text: kit.introText || kit.name,
                      fontFamily: kit.fontFamily,
                      color: "#FFFFFF",
                      backgroundColor: kit.primaryColor,
                      backgroundOpacity: 0.9,
                    })
                  }
                  className="w-full flex items-center justify-between rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] p-2 text-xs hover:border-[var(--dv-amber)] cursor-pointer"
                >
                  <span>{kit.name} ({kit.fontFamily})</span>
                  <span
                    className="h-3.5 w-3.5 rounded-full border border-white/20"
                    style={{ backgroundColor: kit.accentColor }}
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
