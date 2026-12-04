"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Copy,
  Download,
  Film,
  Hash,
  Loader2,
  Lock,
  Palette,
  Scissors,
  Sparkles,
  Volume2,
  Wand2,
} from "lucide-react";
import { ExportResolution } from "@/lib/presets";
import {
  AIMetadata,
  AspectRatio,
  SilenceInterval,
  SubtitleTrackDTO,
} from "@/lib/types";
import { BrandKitDTO, EditorAllowanceDTO, ExportJobDTO } from "./types";
import { Button } from "@/components/ui/button";
import { Slider, Switch } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { cn, formatBytes, formatDuration } from "@/lib/utils";

export function AIToolsPanel({
  projectId,
  aiMetadata,
  onAIMetadataUpdate,
  onApplySilenceCuts,
  onCreateShortFromHighlight,
  onSeek,
  aspectRatio,
  onAspectRatioChange,
}: {
  projectId: string;
  aiMetadata: AIMetadata;
  onAIMetadataUpdate: (meta: AIMetadata) => void;
  onApplySilenceCuts: (silences: SilenceInterval[], paddingSec: number) => void;
  onCreateShortFromHighlight: (start: number, end: number, title: string) => void;
  onSeek: (time: number) => void;
  aspectRatio: AspectRatio;
  onAspectRatioChange: (r: AspectRatio) => void;
}) {
  const { toast } = useToast();
  const [noiseDb, setNoiseDb] = useState(-30);
  const [minSilenceSec, setMinSilenceSec] = useState(0.6);
  const [paddingSec, setPaddingSec] = useState(0.12);
  const [detectingSilences, setDetectingSilences] = useState(false);
  const [detectingScenes, setDetectingScenes] = useState(false);
  const [scenes, setScenes] = useState<number[]>([]);
  const [runningTask, setRunningTask] = useState<string | null>(null);

  async function runSceneDetection() {
    setDetectingScenes(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/ai/scenes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ threshold: 0.3 }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: data.error || "Scene detection failed", type: "error" });
        return;
      }
      setScenes(data.scenes || []);
      toast({
        title: `Detected ${(data.scenes || []).length} scene transitions`,
        type: (data.scenes || []).length > 0 ? "success" : "info",
      });
    } finally {
      setDetectingScenes(false);
    }
  }

  async function runSilenceDetection() {
    setDetectingSilences(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/ai/silences`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ noiseDb, minDurationSec: minSilenceSec }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: data.error || "Silence detection failed", type: "error" });
        return;
      }
      onAIMetadataUpdate({ ...aiMetadata, silences: data.silences });
      toast({
        title: `Detected ${data.silences.length} silent pauses`,
        type: data.silences.length > 0 ? "success" : "info",
      });
    } finally {
      setDetectingSilences(false);
    }
  }

  async function runLLMTask(
    task: "highlights" | "chapters" | "titles" | "captions" | "broll"
  ) {
    setRunningTask(task);
    try {
      const res = await fetch(`/api/projects/${projectId}/ai/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: data.error || "AI analysis failed",
          description: data.instructions,
          type: "error",
        });
        return;
      }
      onAIMetadataUpdate(data.aiMetadata);
      toast({ title: "AI analysis complete", type: "success" });
    } finally {
      setRunningTask(null);
    }
  }

  const silences = aiMetadata.silences || [];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold flex items-center gap-1.5">
            <Scissors className="h-3.5 w-3.5 text-violet-400" />
            Smart Silence Removal
          </span>
          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-400">
            FFmpeg Local
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex justify-between text-[11px] text-[var(--dv-muted)]">
            <span>Silence Threshold</span>
            <span className="font-mono">{noiseDb} dB</span>
          </div>
          <Slider
            value={[noiseDb]}
            min={-50}
            max={-18}
            step={2}
            onValueChange={([v]) => setNoiseDb(v)}
          />
        </div>

        <div className="space-y-2">
          <div className="flex justify-between text-[11px] text-[var(--dv-muted)]">
            <span>Min Pause Duration</span>
            <span className="font-mono">{minSilenceSec}s</span>
          </div>
          <Slider
            value={[minSilenceSec]}
            min={0.3}
            max={2.5}
            step={0.1}
            onValueChange={([v]) => setMinSilenceSec(v)}
          />
        </div>

        <div className="space-y-2">
          <div className="flex justify-between text-[11px] text-[var(--dv-muted)]">
            <span>Speech Padding</span>
            <span className="font-mono">{paddingSec}s</span>
          </div>
          <Slider
            value={[paddingSec]}
            min={0}
            max={0.4}
            step={0.04}
            onValueChange={([v]) => setPaddingSec(v)}
          />
        </div>

        <Button
          size="sm"
          variant="secondary"
          className="w-full"
          disabled={detectingSilences}
          onClick={runSilenceDetection}
        >
          {detectingSilences ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Volume2 className="h-3.5 w-3.5" />
          )}
          Analyze Pauses
        </Button>

        {silences.length > 0 && (
          <div className="space-y-2 pt-1">
            <p className="text-[11px] text-amber-400">
              Found {silences.length} silent segments (
              {silences.reduce((acc, s) => acc + s.duration, 0).toFixed(1)}s
              total)
            </p>
            <Button
              size="xs"
              className="w-full"
              onClick={() => onApplySilenceCuts(silences, paddingSec)}
            >
              Remove All Silences on Timeline
            </Button>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-2.5">
        <span className="text-xs font-semibold block">
          Auto Reframe Aspect Ratio
        </span>
        <div className="grid grid-cols-4 gap-1.5">
          {(["16:9", "9:16", "1:1", "4:5"] as AspectRatio[]).map((r) => (
            <button
              key={r}
              onClick={() => onAspectRatioChange(r)}
              className={cn(
                "rounded-lg border py-1.5 text-[11px] font-semibold cursor-pointer",
                aspectRatio === r
                  ? "border-violet-500 bg-violet-500/20 text-[var(--dv-text)]"
                  : "border-[var(--dv-border)] text-[var(--dv-muted)]"
              )}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-2.5">
        <span className="text-xs font-semibold block">
          Smart Scene Detection (FFmpeg)
        </span>
        <Button
          size="sm"
          variant="secondary"
          className="w-full"
          disabled={detectingScenes}
          onClick={runSceneDetection}
        >
          {detectingScenes ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Scissors className="h-3.5 w-3.5 text-violet-400" />
          )}
          Detect Scene Cuts
        </Button>
        {scenes.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {scenes.slice(0, 16).map((t, idx) => (
              <button
                key={idx}
                onClick={() => onSeek(t)}
                className="rounded border border-[var(--dv-border)] bg-[var(--dv-surface)] px-2 py-0.5 font-mono text-[10px] text-blue-400 hover:border-violet-500/50 cursor-pointer"
              >
                {formatDuration(t)}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-1.5">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span>AI Background Removal</span>
          <span className="rounded bg-zinc-500/20 px-1.5 py-0.5 text-[10px] text-[var(--dv-muted)]">
            Unavailable
          </span>
        </div>
        <p className="text-[11px] text-[var(--dv-muted)]">
          Neural matting requires an external video matting API (not configured). Use real FFmpeg Chroma Key in the clip inspector for green/blue screen removal.
        </p>
      </div>

      <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-1.5">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span>AI Vocal / Stem Separation</span>
          <span className="rounded bg-zinc-500/20 px-1.5 py-0.5 text-[10px] text-[var(--dv-muted)]">
            Unavailable
          </span>
        </div>
        <p className="text-[11px] text-[var(--dv-muted)]">
          External stem-separation model not configured. Use FFmpeg Voice Clarity &amp; Noise Reduction in the Audio tab.
        </p>
      </div>

      <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-2.5">
        <span className="text-xs font-semibold flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-blue-400" />
          AI Content Intelligence
        </span>

        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { id: "highlights", label: "Shorts & Highlights" },
              { id: "chapters", label: "Auto Chapters" },
              { id: "titles", label: "Titles & Hooks" },
              { id: "captions", label: "Social Captions" },
              { id: "broll", label: "B-Roll Ideas" },
            ] as const
          ).map((item) => (
            <Button
              key={item.id}
              size="xs"
              variant="secondary"
              disabled={Boolean(runningTask)}
              onClick={() => runLLMTask(item.id)}
              className="justify-start"
            >
              {runningTask === item.id ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Wand2 className="h-3 w-3 text-violet-400" />
              )}
              {item.label}
            </Button>
          ))}
        </div>

        {aiMetadata.highlights && aiMetadata.highlights.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-[var(--dv-border)]">
            <p className="text-[11px] font-semibold text-[var(--dv-muted)]">
              AI Highlights (Turn into Shorts)
            </p>
            {aiMetadata.highlights.map((h) => (
              <div
                key={h.id}
                className="rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">{h.title}</span>
                  <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] text-violet-400">
                    {h.score}/100
                  </span>
                </div>
                <p className="text-[11px] text-[var(--dv-muted)]">{h.reason}</p>
                <div className="flex items-center justify-between pt-1">
                  <button
                    onClick={() => onSeek(h.startTime)}
                    className="font-mono text-[10px] text-blue-400 hover:underline cursor-pointer"
                  >
                    {formatDuration(h.startTime)} – {formatDuration(h.endTime)}
                  </button>
                  <Button
                    size="xs"
                    onClick={() =>
                      onCreateShortFromHighlight(h.startTime, h.endTime, h.title)
                    }
                  >
                    Make 9:16 Short
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {aiMetadata.chapters && aiMetadata.chapters.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-[var(--dv-border)]">
            <p className="text-[11px] font-semibold text-[var(--dv-muted)]">
              Chapters
            </p>
            {aiMetadata.chapters.map((ch, i) => (
              <button
                key={i}
                onClick={() => onSeek(ch.time)}
                className="flex w-full items-start gap-2 rounded-lg bg-[var(--dv-surface)] p-2 text-left hover:bg-[var(--dv-hover)] cursor-pointer"
              >
                <span className="font-mono text-[10px] text-violet-400 shrink-0 mt-0.5">
                  {formatDuration(ch.time)}
                </span>
                <div>
                  <p className="text-xs font-medium">{ch.title}</p>
                  <p className="text-[10px] text-[var(--dv-muted)]">
                    {ch.summary}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}

        {aiMetadata.titles && aiMetadata.titles.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-[var(--dv-border)]">
            <p className="text-[11px] font-semibold text-[var(--dv-muted)]">
              AI Titles &amp; Hooks
            </p>
            {aiMetadata.titles.map((t, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-2 rounded-lg bg-[var(--dv-surface)] px-2.5 py-1.5 text-xs"
              >
                <span className="truncate">{t}</span>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(t);
                    toast({ title: "Copied title", type: "info" });
                  }}
                  className="text-[var(--dv-muted)] hover:text-[var(--dv-text)] shrink-0 cursor-pointer"
                >
                  <Copy className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {aiMetadata.socialCaptions && (
          <div className="space-y-2 pt-2 border-t border-[var(--dv-border)]">
            <p className="text-[11px] font-semibold text-[var(--dv-muted)] flex items-center gap-1">
              <Hash className="h-3 w-3 text-blue-400" /> Social Captions
            </p>
            {Object.entries(aiMetadata.socialCaptions).map(([plat, txt]) =>
              txt ? (
                <div
                  key={plat}
                  className="rounded-lg bg-[var(--dv-surface)] p-2.5 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase text-violet-400">
                      {plat}
                    </span>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(txt);
                        toast({ title: `Copied ${plat} caption`, type: "info" });
                      }}
                      className="text-[var(--dv-muted)] hover:text-[var(--dv-text)] cursor-pointer"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </div>
                  <p className="text-[11px] text-[var(--dv-text-soft)] whitespace-pre-wrap">
                    {txt}
                  </p>
                </div>
              ) : null
            )}
          </div>
        )}

        {aiMetadata.bRollSuggestions && aiMetadata.bRollSuggestions.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-[var(--dv-border)]">
            <p className="text-[11px] font-semibold text-[var(--dv-muted)]">
              AI B-Roll Suggestions
            </p>
            {aiMetadata.bRollSuggestions.map((b, i) => (
              <div
                key={i}
                onClick={() => onSeek(b.startTime)}
                className="rounded-lg bg-[var(--dv-surface)] p-2 text-xs cursor-pointer hover:bg-[var(--dv-hover)]"
              >
                <span className="font-mono text-[10px] text-violet-400">
                  {formatDuration(b.startTime)} – {formatDuration(b.endTime)}
                </span>
                <p className="font-medium">{b.query}</p>
                <p className="text-[10px] text-[var(--dv-muted)]">
                  {b.description}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function BrandKitPanel({
  brandKits,
  activeBrandKitId,
  showBrandLogo,
  onApplyBrandKit,
  onToggleBrandLogo,
}: {
  brandKits: BrandKitDTO[];
  activeBrandKitId: string | null | undefined;
  showBrandLogo: boolean;
  onApplyBrandKit: (kit: BrandKitDTO) => void;
  onToggleBrandLogo: (v: boolean) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--dv-muted)]">
          Brand Kit
        </h2>
        <Link
          href="/settings"
          className="text-[11px] text-violet-400 hover:underline"
        >
          Manage Kits
        </Link>
      </div>

      <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span>Show Brand Badge on Video</span>
          <Switch checked={showBrandLogo} onCheckedChange={onToggleBrandLogo} />
        </div>

        {brandKits.length === 0 ? (
          <p className="text-xs text-[var(--dv-muted)]">
            Create a Brand Kit in Settings to save your channel fonts and
            colors.
          </p>
        ) : (
          <div className="space-y-2">
            {brandKits.map((kit) => (
              <button
                key={kit.id}
                onClick={() => onApplyBrandKit(kit)}
                className={cn(
                  "flex w-full items-center justify-between rounded-xl border p-3 text-left text-xs cursor-pointer transition-all",
                  activeBrandKitId === kit.id
                    ? "border-amber-500/60 bg-amber-500/15"
                    : "border-[var(--dv-border)] bg-[var(--dv-surface)] hover:border-[var(--dv-border-strong)]"
                )}
              >
                <div>
                  <p className="font-semibold flex items-center gap-1.5">
                    <Palette className="h-3.5 w-3.5 text-amber-400" />
                    {kit.name}
                  </p>
                  <p className="text-[10px] text-[var(--dv-muted)] mt-0.5">
                    Font: {kit.fontFamily}
                  </p>
                </div>
                <div className="flex gap-1">
                  <span
                    className="h-4 w-4 rounded-full border border-white/20"
                    style={{ backgroundColor: kit.primaryColor }}
                  />
                  <span
                    className="h-4 w-4 rounded-full border border-white/20"
                    style={{ backgroundColor: kit.accentColor }}
                  />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function ExportPanel({
  projectId,
  aspectRatio,
  durationSec,
  tracks,
  activeTrackId,
  exportJobs,
  onExportJobUpdate,
  hasVideo,
  isPaidUser,
  allowance,
  onAllowanceRefresh,
}: {
  projectId: string;
  aspectRatio: AspectRatio;
  durationSec: number;
  tracks: SubtitleTrackDTO[];
  activeTrackId: string | null;
  exportJobs: ExportJobDTO[];
  onExportJobUpdate: (job: ExportJobDTO) => void;
  hasVideo: boolean;
  isPaidUser: boolean;
  allowance?: EditorAllowanceDTO | null;
  onAllowanceRefresh?: () => void;
}) {
  const { toast } = useToast();
  const [format, setFormat] = useState<"MP4" | "MOV" | "SRT" | "VTT">("MP4");
  const [resolution, setResolution] = useState<ExportResolution>(
    isPaidUser ? "1080p" : "720p"
  );
  const [exportRatio, setExportRatio] = useState<AspectRatio>(aspectRatio);
  const [fps, setFps] = useState(30);
  const [quality, setQuality] = useState<"draft" | "standard" | "high" | "ultra">(
    "high"
  );
  const [codec, setCodec] = useState<"h264" | "h265">("h264");
  const [selectedTrackId, setSelectedTrackId] = useState<string>(
    activeTrackId || tracks[0]?.id || ""
  );
  const [burnSubtitles, setBurnSubtitles] = useState(true);
  const [embedSubtitles, setEmbedSubtitles] = useState(false);
  const [includeWatermark, setIncludeWatermark] = useState(false);
  const [exporting, setExporting] = useState(false);

  const isVideoFormat = format === "MP4" || format === "MOV";
  const selectedTrack =
    tracks.find((t) => t.id === (selectedTrackId || activeTrackId)) || tracks[0];

  // Rough bitrate-based estimated size for preview summary
  const estimatedMb = isVideoFormat
    ? Math.max(
        0.5,
        Math.round(
          ((resolution === "4k"
            ? 18
            : resolution === "2k"
            ? 11
            : resolution === "1080p"
            ? 6
            : resolution === "480p"
            ? 1.5
            : 2.8) *
            Math.max(1, durationSec)) /
            8 *
            10
        ) / 10
      )
    : 0.02;

  async function handleCancelExport(jobId: string) {
    try {
      const res = await fetch(`/api/exports/${jobId}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (data.job) {
        onExportJobUpdate(data.job);
      }
      setExporting(false);
      onAllowanceRefresh?.();
      toast({
        title: "Export cancelled",
        description: "Cancelled exports do not consume your daily allowance.",
        type: "info",
      });
    } catch {
      toast({ title: "Could not cancel export", type: "error" });
    }
  }

  async function handleStartExport() {
    if (isVideoFormat && !hasVideo) {
      toast({ title: `Upload a video before exporting ${format}`, type: "error" });
      return;
    }

    const canExportHighRes = Boolean(isPaidUser || allowance?.isOwnerOrLifetime);
    if (
      isVideoFormat &&
      !canExportHighRes &&
      resolution !== "720p" &&
      resolution !== "480p"
    ) {
      toast({
        title: "Creator plan required for HD / 2K / 4K",
        description: "Free accounts support 480p & 720p maximum.",
        type: "error",
      });
      return;
    }

    setExporting(true);
    try {
      const deviceToken =
        typeof window !== "undefined"
          ? localStorage.getItem("deltav_device_token") || ""
          : "";
      const res = await fetch(`/api/projects/${projectId}/export`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(deviceToken ? { "X-DeltaV-Device": deviceToken } : {}),
        },
        body: JSON.stringify({
          format,
          resolution,
          aspectRatio: exportRatio,
          fps,
          quality,
          codec,
          subtitleTrackId: selectedTrackId || activeTrackId || null,
          burnSubtitles,
          embedSubtitles: !burnSubtitles && embedSubtitles,
          includeWatermark,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setExporting(false);
        onAllowanceRefresh?.();
        toast({
          title: data.error || "Export failed",
          description:
            data.resetTimeLabel
              ? `Daily quota resets at ${data.resetTimeLabel}`
              : undefined,
          type: "error",
        });
        return;
      }

      const createdJob = data.job as ExportJobDTO;
      onExportJobUpdate(createdJob);

      if (createdJob.status === "COMPLETED") {
        setExporting(false);
        onAllowanceRefresh?.();
        toast({ title: `${format} export ready!`, type: "success" });
        return;
      }

      const poll = async () => {
        const jRes = await fetch(`/api/exports/${createdJob.id}`);
        const jData = await jRes.json();
        if (jData.job) {
          onExportJobUpdate(jData.job);
          if (jData.job.status === "COMPLETED") {
            setExporting(false);
            onAllowanceRefresh?.();
            toast({
              title: "MP4 Render Complete!",
              description: "Click Download to save your finished video.",
              type: "success",
            });
            return;
          }
          if (jData.job.status === "FAILED" || jData.job.status === "CANCELLED") {
            setExporting(false);
            onAllowanceRefresh?.();
            if (jData.job.status === "FAILED") {
              toast({
                title: "Export failed",
                description: jData.job.errorMessage || undefined,
                type: "error",
              });
            }
            return;
          }
        }
        setTimeout(poll, 1200);
      };
      setTimeout(poll, 1200);
    } catch {
      setExporting(false);
      toast({ title: "Network error starting export", type: "error" });
    }
  }

  const canExportHighRes = Boolean(isPaidUser || allowance?.isOwnerOrLifetime);

  return (
    <div className="space-y-4">
      {allowance && (
        <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-3 text-xs space-y-1">
          {allowance.isOwnerOrLifetime ? (
            <div className="flex items-center justify-between">
              <span className="font-semibold text-emerald-400">
                Owner • Lifetime Access
              </span>
              <span className="text-[11px] text-[var(--dv-muted)]">
                Unlimited 4K
              </span>
            </div>
          ) : allowance.isPaid ? (
            <div className="flex items-center justify-between">
              <span className="font-semibold text-violet-400">
                {allowance.planLabel}
              </span>
              <span className="text-[11px] text-[var(--dv-muted)]">
                Max {allowance.maxResolution.toUpperCase()}
              </span>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <span className="font-semibold">
                  Daily Exports: {allowance.dailyExportsRemaining} /{" "}
                  {allowance.dailyExportsLimit} left
                </span>
                <span className="text-[10px] text-[var(--dv-muted)]">
                  {allowance.timezoneShort}
                </span>
              </div>
              <p className="text-[10px] text-[var(--dv-muted)]">
                Resets at {allowance.resetTimeLabel}. Editing &amp; preview remain unlocked.
              </p>
              {!allowance.canExportVideo && allowance.showUpgradePrompt && (
                <div className="pt-1">
                  <Link
                    href="/pricing"
                    className="text-[11px] font-semibold text-violet-400 hover:underline"
                  >
                    Daily export limit reached • Upgrade for more exports →
                  </Link>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-3">
        <span className="text-xs font-semibold flex items-center gap-1.5">
          <Film className="h-3.5 w-3.5 text-violet-400" />
          Export Settings
        </span>

        <div>
          <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
            Format
          </label>
          <div className="grid grid-cols-4 gap-1.5">
            {(["MP4", "MOV", "SRT", "VTT"] as const).map((fmt) => (
              <button
                key={fmt}
                onClick={() => setFormat(fmt)}
                className={cn(
                  "rounded-lg border py-1.5 text-xs font-semibold cursor-pointer transition-colors",
                  format === fmt
                    ? "border-[var(--dv-amber)] bg-[var(--dv-amber)]/15 text-[var(--dv-text)]"
                    : "border-[var(--dv-border)] text-[var(--dv-muted)]"
                )}
              >
                {fmt}
              </button>
            ))}
          </div>
        </div>

        {isVideoFormat && (
          <>
            <div>
              <div className="flex items-center justify-between text-[11px] text-[var(--dv-muted)] mb-1">
                <span>Resolution</span>
                {!canExportHighRes && (
                  <Link href="/pricing" className="text-[#E8913C] hover:underline">
                    Unlock 1080p–4K →
                  </Link>
                )}
              </div>
              <div className="grid grid-cols-5 gap-1">
                {(["480p", "720p", "1080p", "2k", "4k"] as const).map((res) => {
                  const locked =
                    !canExportHighRes && res !== "720p" && res !== "480p";
                  return (
                    <button
                      key={res}
                      onClick={() => !locked && setResolution(res)}
                      className={cn(
                        "flex items-center justify-center gap-0.5 rounded-lg border py-1.5 text-[11px] font-semibold uppercase",
                        locked
                          ? "border-[var(--dv-border)] opacity-45 cursor-not-allowed text-[var(--dv-muted)]"
                          : resolution === res
                          ? "border-[var(--dv-amber)] bg-[var(--dv-amber)]/15 text-[var(--dv-text)] cursor-pointer"
                          : "border-[var(--dv-border)] text-[var(--dv-muted)] cursor-pointer"
                      )}
                      title={
                        locked
                          ? "Upgrade to Monthly (₹399), 6 Months (₹1,999), or Yearly (₹3,499) for HD/2K/4K"
                          : undefined
                      }
                    >
                      {locked && <Lock className="h-2.5 w-2.5" />}
                      {res}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                  Aspect Ratio
                </label>
                <select
                  value={exportRatio}
                  onChange={(e) => setExportRatio(e.target.value as AspectRatio)}
                  className="h-8 w-full rounded-lg border border-[var(--dv-border-strong)] bg-[var(--dv-input-bg)] px-2 text-xs"
                >
                  <option value="16:9">16:9 YouTube</option>
                  <option value="9:16">9:16 Reels/Shorts</option>
                  <option value="1:1">1:1 Square</option>
                  <option value="4:5">4:5 Portrait</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                  Frame Rate
                </label>
                <select
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value))}
                  className="h-8 w-full rounded-lg border border-[var(--dv-border-strong)] bg-[var(--dv-input-bg)] px-2 text-xs"
                >
                  <option value={24}>24 fps (Cinema)</option>
                  <option value={25}>25 fps (PAL)</option>
                  <option value={30}>30 fps (Standard)</option>
                  <option value={50}>50 fps</option>
                  <option value={60}>60 fps (Smooth)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                  Quality
                </label>
                <select
                  value={quality}
                  onChange={(e) =>
                    setQuality(
                      e.target.value as "draft" | "standard" | "high" | "ultra"
                    )
                  }
                  className="h-8 w-full rounded-lg border border-[var(--dv-border-strong)] bg-[var(--dv-input-bg)] px-2 text-xs"
                >
                  <option value="draft">Draft (Fast)</option>
                  <option value="standard">Standard</option>
                  <option value="high">High (Studio)</option>
                  <option value="ultra">Ultra (Master)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
                  Codec
                </label>
                <select
                  value={codec}
                  onChange={(e) => setCodec(e.target.value as "h264" | "h265")}
                  className="h-8 w-full rounded-lg border border-[var(--dv-border-strong)] bg-[var(--dv-input-bg)] px-2 text-xs"
                >
                  <option value="h264">H.264 (Universal)</option>
                  <option value="h265">H.265 (HEVC)</option>
                </select>
              </div>
            </div>
          </>
        )}

        {tracks.length > 0 && (
          <div>
            <label className="block text-[11px] text-[var(--dv-muted)] mb-1">
              Subtitle Language Track
            </label>
            <select
              value={selectedTrackId || activeTrackId || tracks[0]?.id}
              onChange={(e) => setSelectedTrackId(e.target.value)}
              className="h-8 w-full rounded-lg border border-[var(--dv-border-strong)] bg-[var(--dv-input-bg)] px-2 text-xs"
            >
              {tracks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.languageLabel} ({t.segments.length} lines)
                </option>
              ))}
            </select>
          </div>
        )}

        {isVideoFormat && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-xs">
              <span>Burn Subtitles into Video</span>
              <Switch checked={burnSubtitles} onCheckedChange={setBurnSubtitles} />
            </div>
            {!burnSubtitles && tracks.length > 0 && (
              <div className="flex items-center justify-between text-xs">
                <span>Embed Soft Subtitles Track</span>
                <Switch
                  checked={embedSubtitles}
                  onCheckedChange={setEmbedSubtitles}
                />
              </div>
            )}
            <div className="flex items-center justify-between text-xs">
              <span>Include DeltaV by AIM Watermark</span>
              <Switch
                checked={includeWatermark}
                onCheckedChange={setIncludeWatermark}
              />
            </div>
          </div>
        )}

        {/* Export Summary */}
        <div className="rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] p-2.5 text-[11px] space-y-1 text-[var(--dv-muted)]">
          <div className="flex justify-between">
            <span>Output</span>
            <span className="font-semibold text-[var(--dv-text)]">
              {format} {isVideoFormat ? `• ${resolution} • ${fps}fps • ${codec.toUpperCase()}` : ""}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Aspect / Captions</span>
            <span className="font-semibold text-[var(--dv-text)]">
              {exportRatio} • {selectedTrack?.languageLabel || "None"}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Est. File Size</span>
            <span className="font-mono text-[var(--dv-text)]">
              ~{estimatedMb} MB
            </span>
          </div>
        </div>

        <Button
          onClick={handleStartExport}
          disabled={exporting}
          className="w-full"
        >
          {exporting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          {exporting ? "Rendering Video..." : `Export ${format}`}
        </Button>
      </div>

      {exportJobs.length > 0 && (
        <div className="space-y-2">
          <span className="text-xs font-semibold text-[var(--dv-muted)] block">
            Export Queue &amp; Downloads
          </span>
          {exportJobs.map((job) => (
            <div
              key={job.id}
              className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3 space-y-2"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">
                  {job.format} • {job.resolution} ({job.aspectRatio})
                </span>
                <span
                  className={cn(
                    "text-[10px] font-semibold px-1.5 py-0.5 rounded",
                    job.status === "COMPLETED"
                      ? "bg-emerald-500/20 text-emerald-400"
                      : job.status === "FAILED"
                      ? "bg-red-500/20 text-red-400"
                      : "bg-violet-500/20 text-violet-400"
                  )}
                >
                  {job.status}
                </span>
              </div>

              {(job.status === "QUEUED" || job.status === "RENDERING") && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                    <span>{job.stageLabel || "Rendering..."}</span>
                    <span>{job.progress}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-violet-500 to-blue-500 transition-all"
                      style={{ width: `${job.progress}%` }}
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      onClick={() => handleCancelExport(job.id)}
                      className="text-[10px] text-red-400 hover:underline cursor-pointer"
                    >
                      Cancel Render (Does not use quota)
                    </button>
                  </div>
                </div>
              )}

              {job.status === "FAILED" && job.errorMessage && (
                <p className="text-[11px] text-red-400">{job.errorMessage}</p>
              )}

              {job.status === "COMPLETED" && (
                <div className="flex items-center justify-between pt-1">
                  <span className="flex items-center gap-1 text-[11px] text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {job.outputSizeBytes
                      ? formatBytes(job.outputSizeBytes)
                      : "Ready"}
                  </span>
                  <a
                    href={`/api/exports/${job.id}/download`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 px-3 py-1 text-xs font-semibold text-white transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" /> Download
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
