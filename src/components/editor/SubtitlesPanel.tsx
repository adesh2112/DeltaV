"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowRight,
  ChevronDown,
  Download,
  FileText,
  Globe2,
  Loader2,
  Merge,
  Plus,
  Search,
  Sparkles,
  Split,
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";
import {
  AVAILABLE_FONTS,
  DEFAULT_SUBTITLE_STYLE,
  EXTRA_LANGUAGES,
  PRIMARY_LANGUAGES,
  SUBTITLE_TEMPLATES,
  SUPPORTED_LANGUAGES,
} from "@/lib/presets";
import {
  SubtitleAnimation,
  SubtitleSegmentDTO,
  SubtitleStyle,
  SubtitleTemplatePreset,
  SubtitleTrackDTO,
} from "@/lib/types";
import { CustomTemplateDTO } from "./types";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Dialog, DialogContent, Slider, Switch } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { cn, formatTimecode } from "@/lib/utils";

type CaptionsSection = "generate" | "editor" | "templates" | "style" | "export";
type SegMode = "sentence" | "phrase" | "word" | "custom";

const TEMPLATE_CATEGORIES = [
  "All",
  "Minimal",
  "Clean",
  "Cinematic",
  "Bold",
  "Creator",
  "Podcast",
  "Gaming",
  "Karaoke",
  "Highlighted words",
  "Professional",
  "Social media",
  "Bilingual",
  "Custom",
];

const ANIMATIONS: Array<{ id: SubtitleAnimation; label: string }> = [
  { id: "none", label: "None" },
  { id: "fade", label: "Fade" },
  { id: "pop", label: "Pop" },
  { id: "bounce", label: "Bounce" },
  { id: "typewriter", label: "Typewriter" },
  { id: "word-reveal", label: "Word Highlight" },
  { id: "karaoke", label: "Karaoke" },
];

export function SubtitlesPanel({
  projectId,
  tracks,
  activeTrackId,
  onSelectTrack,
  onTracksUpdated,
  onSegmentsChange,
  currentTime,
  onSeek,
  hasVideo,
  initialTranscript,
  subtitleStyle,
  onUpdateSubtitleStyle,
  activePresetId,
  customTemplates,
  onApplyTemplate,
  onSaveCustomTemplate,
  onOpenExportTab,
}: {
  projectId: string;
  tracks: SubtitleTrackDTO[];
  activeTrackId: string | null;
  onSelectTrack: (trackId: string) => void;
  onTracksUpdated: (tracks: SubtitleTrackDTO[], activeCode?: string) => void;
  onSegmentsChange: (trackId: string, segments: SubtitleSegmentDTO[]) => void;
  currentTime: number;
  onSeek: (time: number) => void;
  hasVideo: boolean;
  initialTranscript: {
    status: string;
    progress: number;
    stageLabel: string | null;
    errorMessage: string | null;
  } | null;
  subtitleStyle: SubtitleStyle;
  onUpdateSubtitleStyle: (patch: Partial<SubtitleStyle>) => void;
  activePresetId: string;
  customTemplates: CustomTemplateDTO[];
  onApplyTemplate: (tpl: SubtitleTemplatePreset) => void;
  onSaveCustomTemplate: (name: string) => void;
  onOpenExportTab?: () => void;
}) {
  const { toast } = useToast();
  const srtFileRef = useRef<HTMLInputElement>(null);

  const [section, setSection] = useState<CaptionsSection>(
    tracks.length > 0 ? "editor" : "generate"
  );
  const [sourceLanguage, setSourceLanguage] = useState("auto");
  const [segmentationMode, setSegmentationMode] = useState<SegMode>("sentence");
  const [generating, setGenerating] = useState(false);
  const [resegmenting, setResegmenting] = useState(false);
  const [jobState, setJobState] = useState(initialTranscript);

  const [targetTranslateLang, setTargetTranslateLang] = useState("hi");
  const [translating, setTranslating] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  const [moreLangOpen, setMoreLangOpen] = useState<"source" | "translate" | null>(
    null
  );
  const [langSearch, setLangSearch] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [showFindReplace, setShowFindReplace] = useState(false);

  const [templateCat, setTemplateCat] = useState("All");
  const [customTplName, setCustomTplName] = useState("");

  const activeTrack =
    tracks.find((t) => t.id === activeTrackId) || tracks[0] || null;

  const filteredAllLanguages = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    return SUPPORTED_LANGUAGES.filter(
      (l) =>
        (moreLangOpen === "source" || l.code !== "auto") &&
        (!q ||
          l.label.toLowerCase().includes(q) ||
          l.nativeLabel.toLowerCase().includes(q) ||
          l.code.toLowerCase().includes(q))
    );
  }, [langSearch, moreLangOpen]);

  const allTemplates = useMemo(() => {
    const combined: SubtitleTemplatePreset[] = [
      ...customTemplates.map((c) => ({ ...c, category: "Custom" })),
      ...SUBTITLE_TEMPLATES,
    ];
    if (templateCat === "All") return combined;
    return combined.filter(
      (t) =>
        t.category.toLowerCase() === templateCat.toLowerCase() ||
        (templateCat === "Creator" &&
          (t.category === "Reels & Shorts" || t.category === "Vlog")) ||
        (templateCat === "Social media" &&
          (t.category === "Social Media Ads" || t.category === "Reels & Shorts"))
    );
  }, [customTemplates, templateCat]);

  async function handleGenerateSubtitles() {
    if (!hasVideo) {
      toast({
        title: "Upload a video first",
        description: "Go to Media tab to upload an MP4, MOV, or WebM video.",
        type: "error",
      });
      return;
    }

    setGenerating(true);
    setJobState({
      status: "EXTRACTING_AUDIO",
      progress: 12,
      stageLabel: "Extracting Audio",
      errorMessage: null,
    });

    try {
      const res = await fetch(`/api/projects/${projectId}/subtitles/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          languageHint: sourceLanguage,
          segmentationMode,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setGenerating(false);
        toast({
          title: data.error || "Failed to start transcription",
          type: "error",
        });
        return;
      }

      const poll = async () => {
        const stRes = await fetch(`/api/projects/${projectId}/subtitles/status`);
        const stData = await stRes.json();
        if (stData.transcript) {
          setJobState(stData.transcript);
          if (stData.transcript.status === "COMPLETED") {
            setGenerating(false);
            if (stData.subtitleTracks) {
              onTracksUpdated(
                stData.subtitleTracks,
                stData.transcript.detectedLanguage
              );
            }
            setSection("editor");
            toast({
              title: "Captions Generated",
              description: "Sentence-aligned subtitles added to timeline.",
              type: "success",
            });
            return;
          }
          if (
            stData.transcript.status === "FAILED" ||
            stData.transcript.status === "REQUIRES_CONFIG"
          ) {
            setGenerating(false);
            return;
          }
        }
        setTimeout(poll, 1200);
      };
      setTimeout(poll, 1200);
    } catch {
      setGenerating(false);
      toast({ title: "Network error starting transcription", type: "error" });
    }
  }

  async function handleResegment(mode: SegMode) {
    setSegmentationMode(mode);
    if (!activeTrack || mode === "custom") return;
    setResegmenting(true);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/subtitles/${activeTrack.id}/resegment`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast({ title: data.error || "Re-segmentation failed", type: "error" });
        return;
      }
      onSegmentsChange(activeTrack.id, data.segments);
      toast({
        title: `Switched to ${mode} segmentation`,
        type: "success",
      });
    } finally {
      setResegmenting(false);
    }
  }

  async function handleTranslate() {
    if (!activeTrack) return;
    setTranslating(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/subtitles/translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceTrackId: activeTrack.id,
          targetLanguage: targetTranslateLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: data.error || "Translation failed",
          description: data.instructions,
          type: "error",
        });
        return;
      }
      const nextTracks = [
        ...tracks.filter(
          (t) => !(t.languageCode === data.track.languageCode && !t.isOriginal)
        ),
        data.track,
      ];
      onTracksUpdated(nextTracks, data.track.languageCode);
      onSelectTrack(data.track.id);
      toast({
        title: `Translated to ${data.track.languageLabel}`,
        type: "success",
      });
    } finally {
      setTranslating(false);
    }
  }

  async function handleCleanupAI() {
    if (!activeTrack) return;
    setCleaning(true);
    try {
      const res = await fetch(
        `/api/projects/${projectId}/subtitles/${activeTrack.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "cleanup" }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: data.error || "Cleanup failed",
          description: data.instructions,
          type: "error",
        });
        return;
      }
      onSegmentsChange(activeTrack.id, data.segments);
      toast({ title: "Subtitles formatted & punctuated", type: "success" });
    } finally {
      setCleaning(false);
    }
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    const res = await fetch(`/api/projects/${projectId}/subtitles/import`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        languageCode: sourceLanguage === "auto" ? "en" : sourceLanguage,
        content,
        mode: "import",
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({ title: data.error || "Failed to import file", type: "error" });
      return;
    }
    onTracksUpdated([...tracks, data.track], data.track.languageCode);
    onSelectTrack(data.track.id);
    setSection("editor");
    toast({ title: "Subtitles imported", type: "success" });
  }

  async function handleCreateManualTrack() {
    const res = await fetch(`/api/projects/${projectId}/subtitles/import`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        languageCode: sourceLanguage === "auto" ? "en" : sourceLanguage,
        mode: "manual",
      }),
    });
    const data = await res.json();
    if (res.ok) {
      onTracksUpdated([...tracks, data.track], data.track.languageCode);
      onSelectTrack(data.track.id);
      setSection("editor");
      toast({ title: "Manual subtitle track added", type: "success" });
    }
  }

  function updateSegment(segId: string, patch: Partial<SubtitleSegmentDTO>) {
    if (!activeTrack) return;
    const next = activeTrack.segments.map((s) =>
      s.id === segId ? { ...s, ...patch } : s
    );
    onSegmentsChange(activeTrack.id, next);
  }

  function splitSegment(seg: SubtitleSegmentDTO) {
    if (!activeTrack) return;
    const words = seg.text.trim().split(/\s+/);
    const midWord = Math.max(1, Math.floor(words.length / 2));
    const part1 = words.slice(0, midWord).join(" ");
    const part2 = words.slice(midWord).join(" ") || part1;
    const midTime =
      Math.round(((seg.startTime + seg.endTime) / 2) * 100) / 100;

    const idx = activeTrack.segments.findIndex((s) => s.id === seg.id);
    const next = [...activeTrack.segments];
    next.splice(
      idx,
      1,
      { ...seg, endTime: midTime, text: part1 },
      {
        id: `seg-${Date.now()}`,
        index: idx + 1,
        startTime: midTime,
        endTime: seg.endTime,
        text: part2,
        speaker: seg.speaker,
      }
    );
    onSegmentsChange(
      activeTrack.id,
      next.map((s, i) => ({ ...s, index: i }))
    );
  }

  function mergeWithNext(seg: SubtitleSegmentDTO) {
    if (!activeTrack) return;
    const idx = activeTrack.segments.findIndex((s) => s.id === seg.id);
    if (idx === -1 || idx >= activeTrack.segments.length - 1) return;
    const nextSeg = activeTrack.segments[idx + 1];
    const merged: SubtitleSegmentDTO = {
      ...seg,
      endTime: Math.max(seg.endTime, nextSeg.endTime),
      text: `${seg.text.trim()} ${nextSeg.text.trim()}`.trim(),
    };
    const next = [...activeTrack.segments];
    next.splice(idx, 2, merged);
    onSegmentsChange(
      activeTrack.id,
      next.map((s, i) => ({ ...s, index: i }))
    );
  }

  function deleteSegment(segId: string) {
    if (!activeTrack) return;
    const next = activeTrack.segments
      .filter((s) => s.id !== segId)
      .map((s, i) => ({ ...s, index: i }));
    onSegmentsChange(activeTrack.id, next);
  }

  function addSegmentAtPlayhead() {
    if (!activeTrack) return;
    const newSeg: SubtitleSegmentDTO = {
      id: `seg-${Date.now()}`,
      index: activeTrack.segments.length,
      startTime: Math.round(currentTime * 100) / 100,
      endTime: Math.round((currentTime + 2.5) * 100) / 100,
      text: "New caption sentence.",
    };
    const next = [...activeTrack.segments, newSeg]
      .sort((a, b) => a.startTime - b.startTime)
      .map((s, i) => ({ ...s, index: i }));
    onSegmentsChange(activeTrack.id, next);
  }

  function handleReplaceAll() {
    if (!activeTrack || !findText) return;
    const next = activeTrack.segments.map((s) => ({
      ...s,
      text: s.text.split(findText).join(replaceText),
    }));
    onSegmentsChange(activeTrack.id, next);
    toast({ title: "Replaced matches in transcript", type: "success" });
  }

  const filteredSegments = activeTrack
    ? activeTrack.segments.filter((s) =>
        searchQuery
          ? s.text.toLowerCase().includes(searchQuery.toLowerCase())
          : true
      )
    : [];

  const activeSourceLabel =
    SUPPORTED_LANGUAGES.find((l) => l.code === sourceLanguage)?.label ||
    sourceLanguage;
  const activeTargetLabel =
    SUPPORTED_LANGUAGES.find((l) => l.code === targetTranslateLang)?.label ||
    targetTranslateLang;

  return (
    <div className="space-y-3">
      {/* Captions Hub Sub-navigation (ALL caption tools unified inside Captions) */}
      <div className="grid grid-cols-5 border border-[var(--dv-border)] bg-[var(--dv-bg)] p-0.5">
        {(
          [
            { id: "generate", label: "Auto" },
            { id: "editor", label: "Edit" },
            { id: "templates", label: "Templates" },
            { id: "style", label: "Style" },
            { id: "export", label: "Export" },
          ] as Array<{ id: CaptionsSection; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSection(tab.id)}
            className={cn(
              "py-1.5 text-[10px] uppercase tracking-[0.08em] font-medium transition-colors cursor-pointer",
              section === tab.id
                ? "bg-[#EDE7DC] text-[#0A0C0E] font-semibold"
                : "text-[var(--dv-text-soft)] hover:text-[var(--dv-text)]"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* SECTION A: GENERATE CAPTIONS */}
      {section === "generate" && (
        <div className="space-y-3">
          <div className="border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="dv-eyebrow text-[#E8913C] flex items-center gap-1.5">
                <Sparkles className="h-3 w-3" />
                Generate Captions
              </span>
              <button
                type="button"
                onClick={() => setSourceLanguage("auto")}
                className={cn(
                  "text-[10px] uppercase tracking-[0.1em] px-2 py-0.5 border cursor-pointer",
                  sourceLanguage === "auto"
                    ? "border-[#E8913C] text-[#E8913C]"
                    : "border-[var(--dv-border)] text-[var(--dv-muted)]"
                )}
              >
                Auto Detect
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-[var(--dv-muted)]">
                <span>Spoken Language</span>
                <span className="font-semibold text-[var(--dv-text)]">
                  {activeSourceLabel}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {PRIMARY_LANGUAGES.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => setSourceLanguage(l.code)}
                    className={cn(
                      "border px-2.5 py-1.5 text-xs text-left transition-colors cursor-pointer",
                      sourceLanguage === l.code
                        ? "border-[#E8913C] bg-[var(--dv-surface-2)] text-[var(--dv-text)] font-medium"
                        : "border-[var(--dv-border)] bg-[var(--dv-surface)] text-[var(--dv-text-soft)] hover:text-[var(--dv-text)]"
                    )}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setLangSearch("");
                  setMoreLangOpen("source");
                }}
                className="flex w-full items-center justify-between border border-[var(--dv-border)] bg-[var(--dv-surface)] px-2.5 py-1.5 text-[11px] text-[var(--dv-text-soft)] hover:text-[var(--dv-text)] cursor-pointer"
              >
                <span>More Languages ({EXTRA_LANGUAGES.length}+)</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Segmentation Mode Selector */}
            <div className="space-y-1.5 pt-1 border-t border-[var(--dv-border)]">
              <div className="flex items-center justify-between text-[11px] text-[var(--dv-muted)]">
                <span>Caption Segmentation</span>
                <span className="text-[#2E6B72] font-medium">
                  Sentence default
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: "sentence", label: "Sentence-Based" },
                    { id: "phrase", label: "Phrase-Based" },
                    { id: "word", label: "Word-by-Word" },
                    { id: "custom", label: "Custom / Raw" },
                  ] as Array<{ id: SegMode; label: string }>
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSegmentationMode(m.id)}
                    className={cn(
                      "border px-2 py-1.5 text-[11px] text-left cursor-pointer",
                      segmentationMode === m.id
                        ? "border-[#2E6B72] bg-[var(--dv-surface-2)] text-[var(--dv-text)] font-medium"
                        : "border-[var(--dv-border)] text-[var(--dv-text-soft)]"
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <Button
              onClick={handleGenerateSubtitles}
              disabled={generating || !hasVideo}
              className="w-full"
              size="sm"
            >
              {generating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {generating ? "Transcribing Speech..." : "Generate Captions"}
            </Button>

            {jobState &&
              (generating ||
                jobState.status === "REQUIRES_CONFIG" ||
                jobState.status === "FAILED") && (
                <div className="border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium">
                      {jobState.stageLabel || jobState.status}
                    </span>
                    {generating && (
                      <span className="font-mono text-[var(--dv-muted)]">
                        {jobState.progress}%
                      </span>
                    )}
                  </div>

                  {generating && (
                    <div className="h-1 w-full bg-[var(--dv-border)] overflow-hidden">
                      <div
                        className="h-full bg-[#E8913C] transition-all"
                        style={{ width: `${jobState.progress}%` }}
                      />
                    </div>
                  )}

                  {jobState.status === "REQUIRES_CONFIG" && (
                    <div className="space-y-2 text-[11px] text-[#E8913C]">
                      <div className="flex items-start gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <p>{jobState.errorMessage}</p>
                      </div>
                      <Link
                        href="/settings"
                        className="inline-flex items-center gap-1 font-semibold underline"
                      >
                        Configure API Key in Settings <ArrowRight className="h-3 w-3" />
                      </Link>
                    </div>
                  )}

                  {jobState.status === "FAILED" && (
                    <p className="text-[11px] text-red-400">
                      {jobState.errorMessage}
                    </p>
                  )}
                </div>
              )}

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <input
                ref={srtFileRef}
                type="file"
                accept=".srt,.vtt"
                className="hidden"
                onChange={handleImportFile}
              />
              <Button
                variant="secondary"
                size="xs"
                onClick={() => srtFileRef.current?.click()}
              >
                <Upload className="h-3 w-3" /> Import SRT/VTT
              </Button>
              <Button
                variant="secondary"
                size="xs"
                onClick={handleCreateManualTrack}
              >
                <Plus className="h-3 w-3" /> Manual Track
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* SECTION B: SUBTITLE EDITOR + RE-SEGMENT + TRANSLATE */}
      {section === "editor" && (
        <div className="space-y-3">
          {tracks.length === 0 ? (
            <div className="border border-dashed border-[var(--dv-border-strong)] p-5 text-center space-y-3">
              <p className="text-xs text-[var(--dv-text-soft)]">
                No caption tracks yet. Generate captions or import an SRT/VTT file.
              </p>
              <Button size="sm" onClick={() => setSection("generate")}>
                Open Generate Captions
              </Button>
            </div>
          ) : (
            <>
              {/* Track Switcher + Re-segment without re-transcribing */}
              <div className="border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3 space-y-2.5">
                <div className="flex items-center justify-between text-[11px] text-[var(--dv-muted)]">
                  <span className="flex items-center gap-1.5">
                    <Globe2 className="h-3 w-3 text-[#2E6B72]" />
                    Tracks ({tracks.length})
                  </span>
                  <span className="font-mono">{activeTrack?.segments.length || 0} cues</span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {tracks.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => onSelectTrack(t.id)}
                      className={cn(
                        "px-2.5 py-1 text-[11px] border transition-colors cursor-pointer",
                        activeTrack?.id === t.id
                          ? "border-[#E8913C] bg-[var(--dv-surface-2)] text-[var(--dv-text)] font-medium"
                          : "border-[var(--dv-border)] text-[var(--dv-muted)] hover:text-[var(--dv-text)]"
                      )}
                    >
                      {t.languageLabel} {t.isOriginal ? "• Orig" : ""}
                    </button>
                  ))}
                </div>

                {/* Re-segment mode bar */}
                <div className="pt-2 border-t border-[var(--dv-border)] space-y-1.5">
                  <div className="flex items-center justify-between text-[10.5px] uppercase tracking-[0.1em] text-[var(--dv-muted)]">
                    <span>Re-Segment Mode</span>
                    {resegmenting && <Loader2 className="h-3 w-3 animate-spin" />}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: "sentence", label: "Sentence" },
                        { id: "phrase", label: "Phrase" },
                        { id: "word", label: "Word" },
                      ] as Array<{ id: SegMode; label: string }>
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        disabled={resegmenting}
                        onClick={() => handleResegment(m.id)}
                        className={cn(
                          "border py-1 text-[10.5px] cursor-pointer",
                          segmentationMode === m.id
                            ? "border-[#2E6B72] bg-[var(--dv-surface-2)] text-[var(--dv-text)]"
                            : "border-[var(--dv-border)] text-[var(--dv-muted)]"
                        )}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Translate Track */}
                <div className="pt-2 border-t border-[var(--dv-border)] space-y-1.5">
                  <div className="flex gap-1.5">
                    <select
                      value={targetTranslateLang}
                      onChange={(e) => setTargetTranslateLang(e.target.value)}
                      className="h-8 flex-1 border border-[var(--dv-border-strong)] bg-[var(--dv-input-bg)] px-2 text-xs"
                    >
                      {PRIMARY_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          Translate → {l.label} ({l.nativeLabel})
                        </option>
                      ))}
                      {!PRIMARY_LANGUAGES.some(
                        (p) => p.code === targetTranslateLang
                      ) && (
                        <option value={targetTranslateLang}>
                          Translate → {activeTargetLabel}
                        </option>
                      )}
                    </select>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={translating || !activeTrack}
                      onClick={handleTranslate}
                    >
                      {translating ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        "Translate"
                      )}
                    </Button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setLangSearch("");
                      setMoreLangOpen("translate");
                    }}
                    className="text-[11px] text-[#E8913C] hover:underline cursor-pointer"
                  >
                    More Translation Languages...
                  </button>
                </div>
              </div>

              {/* Editor Controls */}
              {activeTrack && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] uppercase tracking-[0.12em] text-[var(--dv-muted)]">
                      Transcript Cues
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={handleCleanupAI}
                        disabled={cleaning}
                        title="Punctuation & cleanup via AI"
                      >
                        {cleaning ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Wand2 className="h-3 w-3 text-[#E8913C]" />
                        )}
                        Fix
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => setShowFindReplace((v) => !v)}
                      >
                        Find
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={addSegmentAtPlayhead}
                      >
                        <Plus className="h-3 w-3" /> Cue
                      </Button>
                    </div>
                  </div>

                  <div className="relative">
                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--dv-muted)]" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search transcript..."
                      className="h-8 pl-8 text-xs"
                    />
                  </div>

                  {showFindReplace && (
                    <div className="border border-[var(--dv-border-strong)] bg-[var(--dv-bg)] p-2.5 space-y-2">
                      <div className="grid grid-cols-2 gap-1.5">
                        <Input
                          value={findText}
                          onChange={(e) => setFindText(e.target.value)}
                          placeholder="Find..."
                          className="h-7 text-xs"
                        />
                        <Input
                          value={replaceText}
                          onChange={(e) => setReplaceText(e.target.value)}
                          placeholder="Replace..."
                          className="h-7 text-xs"
                        />
                      </div>
                      <Button
                        size="xs"
                        variant="secondary"
                        className="w-full"
                        onClick={handleReplaceAll}
                      >
                        Replace All
                      </Button>
                    </div>
                  )}

                  <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                    {filteredSegments.map((seg) => {
                      const isCurrent =
                        currentTime >= seg.startTime &&
                        currentTime <= seg.endTime;
                      return (
                        <div
                          key={seg.id}
                          onClick={() => onSeek(seg.startTime)}
                          className={cn(
                            "border p-2.5 space-y-2 transition-colors cursor-pointer",
                            isCurrent
                              ? "border-[#E8913C] bg-[var(--dv-surface-2)]"
                              : "border-[var(--dv-border)] bg-[var(--dv-bg)] hover:border-[var(--dv-border-strong)]"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 font-mono text-[10px] text-[var(--dv-muted)] min-w-0">
                              <input
                                type="text"
                                value={seg.speaker || ""}
                                placeholder="Speaker"
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) =>
                                  updateSegment(seg.id, {
                                    speaker: e.target.value || null,
                                  })
                                }
                                className="w-20 bg-[var(--dv-surface)] border border-[var(--dv-border)] px-1.5 py-0.5 text-[9.5px] font-sans text-[#2E6B72] placeholder:text-[var(--dv-muted)]"
                              />
                              <span>{formatTimecode(seg.startTime)}</span>
                              <span>→</span>
                              <span>{formatTimecode(seg.endTime)}</span>
                            </div>

                            <div
                              className="flex items-center gap-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                onClick={() => splitSegment(seg)}
                                className="p-1 text-[var(--dv-muted)] hover:bg-[var(--dv-hover)] cursor-pointer"
                                title="Split cue"
                              >
                                <Split className="h-3 w-3" />
                              </button>
                              <button
                                onClick={() => mergeWithNext(seg)}
                                className="p-1 text-[var(--dv-muted)] hover:bg-[var(--dv-hover)] cursor-pointer"
                                title="Merge with next"
                              >
                                <Merge className="h-3 w-3" />
                              </button>
                              <button
                                onClick={() => deleteSegment(seg.id)}
                                className="p-1 text-[var(--dv-muted)] hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                                title="Delete cue"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>

                          <Textarea
                            value={seg.text}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              updateSegment(seg.id, { text: e.target.value })
                            }
                            className="min-h-[46px] text-xs leading-relaxed"
                          />

                          <div
                            className="grid grid-cols-2 gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Input
                              type="number"
                              step="0.1"
                              min={0}
                              value={seg.startTime}
                              onChange={(e) =>
                                updateSegment(seg.id, {
                                  startTime: Math.max(0, Number(e.target.value)),
                                })
                              }
                              className="h-6 text-[10px] font-mono px-2"
                            />
                            <Input
                              type="number"
                              step="0.1"
                              min={0.1}
                              value={seg.endTime}
                              onChange={(e) =>
                                updateSegment(seg.id, {
                                  endTime: Math.max(
                                    seg.startTime + 0.1,
                                    Number(e.target.value)
                                  ),
                                })
                              }
                              className="h-6 text-[10px] font-mono px-2"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* SECTION C: SUBTITLE TEMPLATES (ALL INSIDE CAPTIONS) */}
      {section === "templates" && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1">
            {TEMPLATE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setTemplateCat(cat)}
                className={cn(
                  "px-2 py-0.5 text-[10px] uppercase tracking-[0.08em] border cursor-pointer",
                  templateCat === cat
                    ? "border-[#E8913C] bg-[#EDE7DC] text-[#0A0C0E] font-semibold"
                    : "border-[var(--dv-border)] text-[var(--dv-text-soft)] hover:text-[var(--dv-text)]"
                )}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {allTemplates.map((tpl) => {
              const isSelected = activePresetId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onApplyTemplate(tpl)}
                  className={cn(
                    "w-full border p-3 text-left transition-colors cursor-pointer",
                    isSelected
                      ? "border-[#E8913C] bg-[var(--dv-surface-2)]"
                      : "border-[var(--dv-border)] bg-[var(--dv-bg)] hover:border-[var(--dv-border-strong)]"
                  )}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold">{tpl.name}</span>
                    <span className="text-[10px] uppercase tracking-[0.1em] text-[var(--dv-muted)]">
                      {tpl.category}
                    </span>
                  </div>
                  <div className="bg-[#0A0C0E] py-2.5 px-3 flex items-center justify-center border border-[var(--dv-border)]">
                    <span
                      style={{
                        fontFamily: tpl.style.fontFamily,
                        color: tpl.style.textColor,
                        fontWeight: tpl.style.fontWeight,
                        fontStyle: tpl.style.italic ? "italic" : "normal",
                      }}
                      className="text-xs text-center"
                    >
                      {tpl.previewText}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3 space-y-2">
            <span className="text-[11px] uppercase tracking-[0.1em] text-[var(--dv-muted)] block">
              Save Current Style as Custom Template
            </span>
            <div className="flex gap-1.5">
              <Input
                value={customTplName}
                onChange={(e) => setCustomTplName(e.target.value)}
                placeholder="Template name..."
                className="h-8 text-xs"
              />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  if (!customTplName.trim()) return;
                  onSaveCustomTemplate(customTplName.trim());
                  setCustomTplName("");
                }}
              >
                Save
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* SECTIONS D & E: SUBTITLE TYPOGRAPHY, POSITION & ANIMATION */}
      {section === "style" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="dv-eyebrow text-[#E8913C]">
              Typography &amp; Animation
            </span>
            <button
              type="button"
              onClick={() => onUpdateSubtitleStyle(DEFAULT_SUBTITLE_STYLE)}
              className="text-[11px] text-[var(--dv-muted)] hover:text-[var(--dv-text)] cursor-pointer"
            >
              Reset
            </button>
          </div>

          <div className="space-y-2.5 border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3">
            <div>
              <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                Font Family
              </label>
              <select
                value={subtitleStyle.fontFamily}
                onChange={(e) =>
                  onUpdateSubtitleStyle({ fontFamily: e.target.value })
                }
                className="h-8 w-full border border-[var(--dv-border-strong)] bg-[var(--dv-input-bg)] px-2 text-xs"
              >
                {AVAILABLE_FONTS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-[var(--dv-muted)]">
                <span>Font Size</span>
                <span className="font-mono">{subtitleStyle.fontSize}px</span>
              </div>
              <Slider
                value={[subtitleStyle.fontSize]}
                min={20}
                max={64}
                step={1}
                onValueChange={([v]) =>
                  onUpdateSubtitleStyle({ fontSize: v })
                }
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-[var(--dv-muted)]">
                <span>Font Weight</span>
                <span className="font-mono">{subtitleStyle.fontWeight}</span>
              </div>
              <Slider
                value={[subtitleStyle.fontWeight]}
                min={400}
                max={900}
                step={100}
                onValueChange={([v]) =>
                  onUpdateSubtitleStyle({ fontWeight: v })
                }
              />
            </div>

            <div className="grid grid-cols-3 gap-1">
              {(["left", "center", "right"] as const).map((align) => (
                <button
                  key={align}
                  type="button"
                  onClick={() => onUpdateSubtitleStyle({ textAlign: align })}
                  className={cn(
                    "border py-1.5 flex items-center justify-center cursor-pointer",
                    subtitleStyle.textAlign === align
                      ? "border-[#E8913C] bg-[var(--dv-surface-2)]"
                      : "border-[var(--dv-border)] text-[var(--dv-muted)]"
                  )}
                >
                  {align === "left" ? (
                    <AlignLeft className="h-3.5 w-3.5" />
                  ) : align === "right" ? (
                    <AlignRight className="h-3.5 w-3.5" />
                  ) : (
                    <AlignCenter className="h-3.5 w-3.5" />
                  )}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1 text-[11px]">
              <button
                type="button"
                onClick={() =>
                  onUpdateSubtitleStyle({ uppercase: !subtitleStyle.uppercase })
                }
                className={cn(
                  "border py-1 cursor-pointer",
                  subtitleStyle.uppercase
                    ? "border-[var(--dv-amber)] text-[var(--dv-text)]"
                    : "border-[var(--dv-border)] text-[var(--dv-muted)]"
                )}
              >
                AA Caps
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSubtitleStyle({ italic: !subtitleStyle.italic })
                }
                className={cn(
                  "border py-1 italic cursor-pointer",
                  subtitleStyle.italic
                    ? "border-[var(--dv-amber)] text-[var(--dv-text)]"
                    : "border-[var(--dv-border)] text-[var(--dv-muted)]"
                )}
              >
                Italic
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSubtitleStyle({ underline: !subtitleStyle.underline })
                }
                className={cn(
                  "border py-1 underline cursor-pointer",
                  subtitleStyle.underline
                    ? "border-[var(--dv-amber)] text-[var(--dv-text)]"
                    : "border-[var(--dv-border)] text-[var(--dv-muted)]"
                )}
              >
                Underline
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center justify-between border border-[var(--dv-border)] px-2 py-1 text-[11px]">
                <span>Text</span>
                <input
                  type="color"
                  value={subtitleStyle.textColor}
                  onChange={(e) =>
                    onUpdateSubtitleStyle({ textColor: e.target.value })
                  }
                  className="h-5 w-7 bg-transparent cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between border border-[var(--dv-border)] px-2 py-1 text-[11px]">
                <span>Accent</span>
                <input
                  type="color"
                  value={subtitleStyle.highlightColor}
                  onChange={(e) =>
                    onUpdateSubtitleStyle({ highlightColor: e.target.value })
                  }
                  className="h-5 w-7 bg-transparent cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between border border-[var(--dv-border)] px-2 py-1 text-[11px]">
                <span>Stroke</span>
                <input
                  type="color"
                  value={subtitleStyle.strokeColor}
                  onChange={(e) =>
                    onUpdateSubtitleStyle({ strokeColor: e.target.value })
                  }
                  className="h-5 w-7 bg-transparent cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between border border-[var(--dv-border)] px-2 py-1 text-[11px]">
                <span>Box Bg</span>
                <input
                  type="color"
                  value={subtitleStyle.backgroundColor}
                  onChange={(e) =>
                    onUpdateSubtitleStyle({ backgroundColor: e.target.value })
                  }
                  className="h-5 w-7 bg-transparent cursor-pointer"
                />
              </label>
            </div>

            <div className="flex items-center justify-between text-xs pt-1">
              <span>Background Pill Box</span>
              <Switch
                checked={subtitleStyle.showBackgroundBox}
                onCheckedChange={(v) =>
                  onUpdateSubtitleStyle({ showBackgroundBox: v })
                }
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-[var(--dv-muted)]">
                <span>Box Opacity</span>
                <span>{Math.round(subtitleStyle.backgroundOpacity * 100)}%</span>
              </div>
              <Slider
                value={[subtitleStyle.backgroundOpacity]}
                min={0}
                max={1}
                step={0.05}
                onValueChange={([v]) =>
                  onUpdateSubtitleStyle({ backgroundOpacity: v })
                }
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-[var(--dv-muted)]">
                <span>Stroke Thickness</span>
                <span>{subtitleStyle.strokeWidth}px</span>
              </div>
              <Slider
                value={[subtitleStyle.strokeWidth]}
                min={0}
                max={6}
                step={0.5}
                onValueChange={([v]) =>
                  onUpdateSubtitleStyle({ strokeWidth: v })
                }
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-[var(--dv-muted)]">
                <span>Vertical Position</span>
                <span>{subtitleStyle.customYPercent}%</span>
              </div>
              <div className="grid grid-cols-4 gap-1 mb-1.5">
                {(["top", "center", "bottom", "custom"] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => onUpdateSubtitleStyle({ position: pos })}
                    className={cn(
                      "border py-1 text-[10px] capitalize cursor-pointer",
                      subtitleStyle.position === pos
                        ? "border-[var(--dv-amber)] text-[var(--dv-text)]"
                        : "border-[var(--dv-border)] text-[var(--dv-muted)]"
                    )}
                  >
                    {pos}
                  </button>
                ))}
              </div>
              <Slider
                value={[subtitleStyle.customYPercent]}
                min={8}
                max={92}
                step={1}
                onValueChange={([v]) =>
                  onUpdateSubtitleStyle({ position: "custom", customYPercent: v })
                }
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-[var(--dv-muted)]">
                <span>Letter Spacing / Line Height</span>
                <span>
                  {subtitleStyle.letterSpacing}px / {subtitleStyle.lineHeight}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Slider
                  value={[subtitleStyle.letterSpacing]}
                  min={-1}
                  max={6}
                  step={0.5}
                  onValueChange={([v]) =>
                    onUpdateSubtitleStyle({ letterSpacing: v })
                  }
                />
                <Slider
                  value={[subtitleStyle.lineHeight]}
                  min={1}
                  max={1.8}
                  step={0.05}
                  onValueChange={([v]) =>
                    onUpdateSubtitleStyle({ lineHeight: v })
                  }
                />
              </div>
            </div>
          </div>

          {/* Subtitle Animation */}
          <div className="border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3 space-y-2.5">
            <span className="text-[11px] uppercase tracking-[0.1em] text-[var(--dv-muted)] block">
              Caption Animation
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {ANIMATIONS.map((anim) => (
                <button
                  key={anim.id}
                  type="button"
                  onClick={() =>
                    onUpdateSubtitleStyle({ animation: anim.id })
                  }
                  className={cn(
                    "border px-2.5 py-1.5 text-xs text-left cursor-pointer",
                    subtitleStyle.animation === anim.id
                      ? "border-[#E8913C] bg-[var(--dv-surface-2)] text-[var(--dv-text)] font-medium"
                      : "border-[var(--dv-border)] text-[var(--dv-muted)]"
                  )}
                >
                  {anim.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between text-xs pt-1">
              <span>Highlight Active Words</span>
              <Switch
                checked={subtitleStyle.highlightKeywords}
                onCheckedChange={(v) =>
                  onUpdateSubtitleStyle({ highlightKeywords: v })
                }
              />
            </div>
          </div>
        </div>
      )}

      {/* SECTION F: SUBTITLE EXPORT */}
      {section === "export" && (
        <div className="border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-3">
          <span className="dv-eyebrow text-[#E8913C] block">
            Export Captions
          </span>
          {!activeTrack ? (
            <p className="text-xs text-[var(--dv-muted)]">
              Generate or import a subtitle track first to download SRT/VTT files.
            </p>
          ) : (
            <>
              <p className="text-xs text-[var(--dv-text-soft)]">
                Active track: <strong>{activeTrack.languageLabel}</strong> (
                {activeTrack.segments.length} cues)
              </p>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={`/api/projects/${projectId}/subtitles/${activeTrack.id}/download?format=srt`}
                  className="inline-flex items-center justify-center gap-1.5 border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] py-2 text-xs font-medium hover:border-[#E8913C]"
                >
                  <Download className="h-3.5 w-3.5" /> Download .SRT
                </a>
                <a
                  href={`/api/projects/${projectId}/subtitles/${activeTrack.id}/download?format=vtt`}
                  className="inline-flex items-center justify-center gap-1.5 border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] py-2 text-xs font-medium hover:border-[#E8913C]"
                >
                  <FileText className="h-3.5 w-3.5" /> Download .VTT
                </a>
              </div>
              {onOpenExportTab && (
                <Button
                  size="sm"
                  className="w-full"
                  onClick={onOpenExportTab}
                >
                  Burn-In or Embed in Video Export →
                </Button>
              )}
            </>
          )}
        </div>
      )}

      {/* Searchable "Show More Languages" Modal */}
      <Dialog
        open={Boolean(moreLangOpen)}
        onOpenChange={(o) => !o && setMoreLangOpen(null)}
      >
        <DialogContent
          title={
            moreLangOpen === "source"
              ? "Select Spoken Language"
              : "Select Translation Language"
          }
          description="Languages supported by Gemini, AssemblyAI, Whisper & Translation."
        >
          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[var(--dv-muted)]" />
              <Input
                value={langSearch}
                onChange={(e) => setLangSearch(e.target.value)}
                placeholder="Search language..."
                className="pl-9"
                autoFocus
              />
            </div>
            <div className="max-h-72 overflow-y-auto grid grid-cols-2 gap-1.5 pr-1">
              {filteredAllLanguages.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => {
                    if (moreLangOpen === "source") {
                      setSourceLanguage(lang.code);
                    } else {
                      setTargetTranslateLang(lang.code);
                    }
                    setMoreLangOpen(null);
                  }}
                  className="flex items-center justify-between border border-[var(--dv-border)] bg-[var(--dv-bg)] px-3 py-2 text-left text-xs hover:border-[#E8913C] cursor-pointer"
                >
                  <span className="font-medium">{lang.label}</span>
                  <span className="text-[11px] text-[var(--dv-muted)]">
                    {lang.nativeLabel}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
