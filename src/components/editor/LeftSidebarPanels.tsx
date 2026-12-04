"use client";

import React, { useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowRightLeft,
  Captions,
  Contrast,
  Download,
  Film,
  FolderUp,
  Image as ImageIcon,
  Music,
  Palette,
  Plus,
  Search,
  Sliders,
  Sparkles,
  Star,
  Sticker,
  Trash2,
  Type,
  Wand2,
} from "lucide-react";
import {
  DEFAULT_COLOR_ADJUSTMENTS,
  FILTER_PRESETS,
  SUBTITLE_TEMPLATES,
} from "@/lib/presets";
import {
  AIMetadata,
  AspectRatio,
  AudioClip,
  AudioEnhancementSettings,
  ColorAdjustments,
  EffectClip,
  SilenceInterval,
  SubtitleSegmentDTO,
  SubtitleStyle,
  SubtitleTemplatePreset,
  SubtitleTrackDTO,
  TextOverlay,
  TransitionClip,
  TransitionType,
  VisualEffectType,
} from "@/lib/types";
import {
  BrandKitDTO,
  CustomTemplateDTO,
  EditorAllowanceDTO,
  EditorSidebarTab,
  ExportJobDTO,
  MediaAssetDTO,
} from "./types";
import { SubtitlesPanel } from "./SubtitlesPanel";
import { TextStudioPanel } from "./TextStudioPanel";
import {
  AIToolsPanel,
  BrandKitPanel,
  ExportPanel,
} from "./AIToolsAndExportPanels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider, Switch } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { cn, formatBytes, formatDuration } from "@/lib/utils";

const NAV_TABS: Array<{
  id: EditorSidebarTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "media", label: "Media", icon: FolderUp },
  { id: "audio", label: "Audio", icon: Music },
  { id: "text", label: "Text", icon: Type },
  { id: "subtitles", label: "Captions", icon: Captions },
  { id: "stickers", label: "Stickers", icon: Sticker },
  { id: "effects", label: "Effects", icon: Sparkles },
  { id: "transitions", label: "Transitions", icon: ArrowRightLeft },
  { id: "filters", label: "Filters", icon: Contrast },
  { id: "adjustments", label: "Adjust", icon: Sliders },
  { id: "ai", label: "AI Tools", icon: Wand2 },
  { id: "brandkit", label: "Brand Kit", icon: Palette },
  { id: "export", label: "Export", icon: Download },
];

export function LeftSidebarPanels(props: {
  projectId: string;
  activeTab: EditorSidebarTab;
  onTabChange: (t: EditorSidebarTab) => void;
  mediaAssets: MediaAssetDTO[];
  onOpenUploadModal: () => void;
  onAudioAssetUploaded: (asset: MediaAssetDTO) => void;
  tracks: SubtitleTrackDTO[];
  activeTrackId: string | null;
  onSelectTrack: (id: string) => void;
  onTracksUpdated: (tracks: SubtitleTrackDTO[], activeCode?: string) => void;
  onSegmentsChange: (trackId: string, segments: SubtitleSegmentDTO[]) => void;
  currentTime: number;
  durationSec: number;
  onSeek: (time: number) => void;
  initialTranscript: {
    status: string;
    progress: number;
    stageLabel: string | null;
    errorMessage: string | null;
  } | null;
  onAddTextOverlay: (ov: TextOverlay) => void;
  selectedText?: TextOverlay | null;
  onUpdateTextOverlay?: (id: string, patch: Partial<TextOverlay>) => void;
  textOverlays?: TextOverlay[];
  onOpenCaptionsHub?: () => void;
  subtitleStyle: SubtitleStyle;
  onUpdateSubtitleStyle: (patch: Partial<SubtitleStyle>) => void;
  activePresetId: string;
  customTemplates: CustomTemplateDTO[];
  onApplyTemplate: (tpl: SubtitleTemplatePreset) => void;
  onSaveCustomTemplate: (name: string) => void;
  audioClips: AudioClip[];
  audioEnhancement: AudioEnhancementSettings;
  onUpdateAudioEnhancement: (patch: Partial<AudioEnhancementSettings>) => void;
  onAddAudioClip: (clip: AudioClip) => void;
  colorAdjustments: ColorAdjustments;
  onUpdateColorAdjustments: (patch: Partial<ColorAdjustments>) => void;
  onAddEffect: (eff: EffectClip) => void;
  transitions: TransitionClip[];
  onAddTransition: (tr: TransitionClip) => void;
  aiMetadata: AIMetadata;
  onAIMetadataUpdate: (meta: AIMetadata) => void;
  onApplySilenceCuts: (silences: SilenceInterval[], paddingSec: number) => void;
  onCreateShortFromHighlight: (start: number, end: number, title: string) => void;
  aspectRatio: AspectRatio;
  onAspectRatioChange: (r: AspectRatio) => void;
  brandKits: BrandKitDTO[];
  activeBrandKitId: string | null | undefined;
  showBrandLogo: boolean;
  onApplyBrandKit: (kit: BrandKitDTO) => void;
  onToggleBrandLogo: (v: boolean) => void;
  exportJobs: ExportJobDTO[];
  onExportJobUpdate: (job: ExportJobDTO) => void;
  isPaidUser: boolean;
  allowance?: EditorAllowanceDTO | null;
  onAllowanceRefresh?: () => void;
  onAddBeatMarkers?: (beats: number[]) => void;
  onDeleteMediaAsset?: (assetId: string) => void;
  onImageAssetUploaded?: (asset: MediaAssetDTO) => void;
}) {
  const { toast } = useToast();
  const audioInputRef = useRef<HTMLInputElement>(null);
  const stickerInputRef = useRef<HTMLInputElement>(null);
  const [customTplName, setCustomTplName] = useState("");
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [uploadingSticker, setUploadingSticker] = useState(false);
  const [detectingBeats, setDetectingBeats] = useState(false);
  const [detectedBeats, setDetectedBeats] = useState<number[]>([]);
  const [filterCategory, setFilterCategory] = useState("All");
  const [mediaQuery, setMediaQuery] = useState("");
  const [mediaFilter, setMediaFilter] = useState<"ALL" | "VIDEO" | "AUDIO" | "IMAGE">("ALL");
  const [favoriteEffects, setFavoriteEffects] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem("deltav_fav_effects");
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [favoriteFilters, setFavoriteFilters] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem("deltav_fav_filters");
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  function toggleFavoriteEffect(id: string) {
    setFavoriteEffects((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem("deltav_fav_effects", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  function toggleFavoriteFilter(id: string) {
    setFavoriteFilters((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem("deltav_fav_filters", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  async function handleDeleteAsset(assetId: string) {
    try {
      const res = await fetch(`/api/media/${assetId}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: data.error || "Could not delete asset", type: "error" });
        return;
      }
      props.onDeleteMediaAsset?.(assetId);
      toast({ title: "Media asset deleted", type: "info" });
    } catch {
      toast({ title: "Could not delete asset", type: "error" });
    }
  }

  const primaryVideo = props.mediaAssets.find((m) => m.kind === "VIDEO");

  async function handleStickerUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSticker(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "IMAGE");
      form.append("projectId", props.projectId);
      form.append("fileName", file.name);
      form.append("mimeType", file.type || "image/png");

      const res = await fetch("/api/upload", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: data.error || "Sticker upload failed", type: "error" });
        return;
      }

      const asset = data.asset as MediaAssetDTO;
      props.onImageAssetUploaded?.(asset);
      props.onAddTextOverlay({
        id: `stk-${Date.now()}`,
        text: asset.originalName,
        startTime: Math.round(props.currentTime * 100) / 100,
        endTime:
          Math.round(
            Math.min(Math.max(props.durationSec, 5), props.currentTime + 4) * 100
          ) / 100,
        xPercent: 50,
        yPercent: 50,
        fontFamily: "Sora",
        fontSize: 44,
        fontWeight: 700,
        color: "#EDE7DC",
        backgroundColor: "#0A0C0E",
        backgroundOpacity: 0,
        gradient: false,
        animation: "pop",
        kind: "sticker",
        stickerAssetId: asset.id,
        overlayMediaKind: file.type === "image/gif" ? "GIF" : "IMAGE",
        stickerImageUrl: `/api/media/${asset.id}`,
      });
      toast({ title: "Image sticker added to overlay track", type: "success" });
    } catch {
      toast({ title: "Sticker upload failed", type: "error" });
    } finally {
      setUploadingSticker(false);
      if (stickerInputRef.current) stickerInputRef.current.value = "";
    }
  }

  async function handleDetectBeats() {
    setDetectingBeats(true);
    try {
      const res = await fetch(`/api/projects/${props.projectId}/ai/beats`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: data.error || "Beat detection failed", type: "error" });
        return;
      }
      const beats: number[] = Array.isArray(data.beats) ? data.beats : [];
      setDetectedBeats(beats);
      props.onAddBeatMarkers?.(beats);
      toast({
        title: `Detected ${beats.length} beat markers (~${data.estimatedBpm || 120} BPM)`,
        type: "success",
      });
    } catch {
      toast({ title: "Beat detection failed", type: "error" });
    } finally {
      setDetectingBeats(false);
    }
  }

  async function handleAudioUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAudio(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "AUDIO");
      form.append("projectId", props.projectId);
      form.append("fileName", file.name);
      form.append("mimeType", file.type || "audio/mpeg");

      const res = await fetch("/api/upload", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: data.error || "Audio upload failed", type: "error" });
        return;
      }

      const asset = data.asset as MediaAssetDTO;
      props.onAudioAssetUploaded(asset);
      props.onAddAudioClip({
        id: `aud-${Date.now()}`,
        mediaAssetId: asset.id,
        label: asset.originalName,
        kind: "music",
        startTime: 0,
        endTime: Math.min(
          props.durationSec || asset.durationSec || 15,
          asset.durationSec || 30
        ),
        sourceStart: 0,
        volume: 0.28,
        fadeInSec: 1,
        fadeOutSec: 1.5,
        srcUrl: `/api/media/${asset.id}`,
      });
      toast({ title: "Background audio added to timeline", type: "success" });
    } finally {
      setUploadingAudio(false);
    }
  }

  return (
    <div className="flex w-full lg:w-[375px] shrink-0 border-r border-[var(--dv-border)] bg-[var(--dv-surface)] overflow-hidden">
      {/* Icon Rail */}
      <nav className="w-[66px] shrink-0 border-r border-[var(--dv-border)] bg-[var(--dv-bg-alt)] py-2 flex flex-col items-center gap-1 overflow-y-auto">
        {NAV_TABS.map((tab) => {
          const active = props.activeTab === tab.id;
          return (
            <motion.button
              key={tab.id}
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => props.onTabChange(tab.id)}
              className={cn(
                "flex w-14 flex-col items-center justify-center gap-1 rounded-xl py-2 px-1 text-[10px] font-medium transition-colors cursor-pointer",
                active
                  ? "bg-violet-600/20 text-violet-400 border border-violet-500/35"
                  : "text-[var(--dv-muted)] hover:bg-[var(--dv-hover)] hover:text-[var(--dv-text)]"
              )}
            >
              <tab.icon className="h-4 w-4" />
              <span className="truncate max-w-full">{tab.label}</span>
            </motion.button>
          );
        })}
      </nav>

      {/* Active Drawer Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {props.activeTab === "media" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--dv-muted)]">
                Project Media
              </h2>
              <Button size="xs" onClick={props.onOpenUploadModal}>
                <Plus className="h-3 w-3" /> Upload Video
              </Button>
            </div>

            {props.mediaAssets.length > 0 && (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-[var(--dv-muted)] absolute left-2.5 top-2.5" />
                  <Input
                    value={mediaQuery}
                    onChange={(e) => setMediaQuery(e.target.value)}
                    placeholder="Search project media..."
                    className="h-8 pl-8 text-xs"
                  />
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(["ALL", "VIDEO", "AUDIO", "IMAGE"] as const).map((k) => (
                    <button
                      key={k}
                      onClick={() => setMediaFilter(k)}
                      className={cn(
                        "rounded-md border py-1 text-[10px] font-semibold cursor-pointer transition-colors",
                        mediaFilter === k
                          ? "border-[var(--dv-amber)] bg-[var(--dv-amber)]/15 text-[var(--dv-text)]"
                          : "border-[var(--dv-border)] text-[var(--dv-muted)]"
                      )}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {props.mediaAssets.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--dv-border-strong)] bg-[var(--dv-bg)] p-6 text-center space-y-3">
                <Film className="h-7 w-7 text-[#E8913C] mx-auto" />
                <p className="text-xs text-[var(--dv-muted)]">
                  Upload an MP4, MOV, or WebM video to start editing.
                </p>
                <Button size="sm" onClick={props.onOpenUploadModal}>
                  Select Video File
                </Button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {props.mediaAssets
                  .filter((asset) => {
                    if (mediaFilter !== "ALL" && asset.kind !== mediaFilter) {
                      return false;
                    }
                    if (
                      mediaQuery.trim() &&
                      !asset.originalName
                        .toLowerCase()
                        .includes(mediaQuery.trim().toLowerCase())
                    ) {
                      return false;
                    }
                    return true;
                  })
                  .map((asset) => (
                    <div
                      key={asset.id}
                      className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3 space-y-2"
                    >
                      {asset.kind === "VIDEO" && asset.thumbnailKey && (
                        <img
                          src={`/api/media/${asset.id}/thumbnail`}
                          alt={asset.originalName}
                          className="aspect-video w-full rounded-lg object-cover bg-black"
                        />
                      )}
                      {asset.kind === "IMAGE" && (
                        <img
                          src={`/api/media/${asset.id}`}
                          alt={asset.originalName}
                          className="max-h-28 w-full rounded-lg object-contain bg-black/50 p-1"
                        />
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold truncate">
                          {asset.originalName}
                        </p>
                        {props.onDeleteMediaAsset && (
                          <button
                            onClick={() => handleDeleteAsset(asset.id)}
                            className="text-[var(--dv-muted)] hover:text-red-400 shrink-0 cursor-pointer"
                            title="Delete media asset"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-1 text-[10px] text-[var(--dv-muted)]">
                        <span>Duration: {formatDuration(asset.durationSec)}</span>
                        <span>Size: {formatBytes(asset.sizeBytes)}</span>
                        {asset.width && asset.height && (
                          <span>
                            {asset.width}×{asset.height}
                          </span>
                        )}
                        <span>{asset.fps ? `${asset.fps} fps` : asset.kind}</span>
                      </div>
                      {asset.kind === "VIDEO" && asset.hasAudio && (
                        <a
                          href={`/api/media/${asset.id}/audio`}
                          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#E8913C] hover:underline"
                        >
                          <Download className="h-3 w-3" /> Extract &amp; Download MP3
                        </a>
                      )}
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}

        {props.activeTab === "subtitles" && (
          <SubtitlesPanel
            projectId={props.projectId}
            tracks={props.tracks}
            activeTrackId={props.activeTrackId}
            onSelectTrack={props.onSelectTrack}
            onTracksUpdated={props.onTracksUpdated}
            onSegmentsChange={props.onSegmentsChange}
            currentTime={props.currentTime}
            onSeek={props.onSeek}
            hasVideo={Boolean(primaryVideo)}
            initialTranscript={props.initialTranscript}
            subtitleStyle={props.subtitleStyle}
            onUpdateSubtitleStyle={props.onUpdateSubtitleStyle}
            activePresetId={props.activePresetId}
            customTemplates={props.customTemplates}
            onApplyTemplate={props.onApplyTemplate}
            onSaveCustomTemplate={props.onSaveCustomTemplate}
            onOpenExportTab={() => props.onTabChange("export")}
          />
        )}

        {props.activeTab === "templates" && (
          <div className="space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--dv-muted)]">
              Subtitle &amp; Style Templates
            </h2>

            <div className="grid grid-cols-1 gap-2.5">
              {[...props.customTemplates, ...SUBTITLE_TEMPLATES].map((tpl) => {
                const isSelected = props.activePresetId === tpl.id;
                return (
                  <motion.button
                    key={tpl.id}
                    whileHover={{ y: -2, scale: 1.01 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => props.onApplyTemplate(tpl)}
                    className={cn(
                      "rounded-xl border p-3 text-left transition-colors cursor-pointer",
                      isSelected
                        ? "border-violet-500 bg-violet-500/15"
                        : "border-[var(--dv-border)] bg-[var(--dv-bg)] hover:border-violet-500/40"
                    )}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-semibold">{tpl.name}</span>
                      <span className="text-[10px] text-[var(--dv-muted)]">
                        {tpl.category}
                      </span>
                    </div>
                    <div className="rounded-lg bg-[#050508] py-2.5 px-3 flex items-center justify-center">
                      <span
                        style={{
                          fontFamily: tpl.style.fontFamily,
                          color: tpl.style.textColor,
                          backgroundColor: tpl.style.showBackgroundBox
                            ? tpl.style.backgroundColor
                            : "transparent",
                          borderRadius: Math.min(10, tpl.style.borderRadius),
                          padding: tpl.style.showBackgroundBox
                            ? "4px 10px"
                            : "2px 4px",
                          fontWeight: tpl.style.fontWeight,
                        }}
                        className={cn(
                          "text-xs text-center",
                          tpl.style.uppercase && "uppercase"
                        )}
                      >
                        {tpl.previewText}
                      </span>
                    </div>
                  </motion.button>
                );
              })}
            </div>

            <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3 space-y-2">
              <p className="text-[11px] font-semibold text-[var(--dv-muted)]">
                Save Current Style as Preset
              </p>
              <div className="flex gap-1.5">
                <Input
                  value={customTplName}
                  onChange={(e) => setCustomTplName(e.target.value)}
                  placeholder="Preset name..."
                  className="h-8 text-xs"
                />
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    if (!customTplName.trim()) return;
                    props.onSaveCustomTemplate(customTplName.trim());
                    setCustomTplName("");
                  }}
                >
                  Save
                </Button>
              </div>
            </div>
          </div>
        )}

        {props.activeTab === "text" && (
          <TextStudioPanel
            projectId={props.projectId}
            currentTime={props.currentTime}
            durationSec={props.durationSec}
            onAddTextOverlay={props.onAddTextOverlay}
            selectedText={props.selectedText}
            onUpdateTextOverlay={props.onUpdateTextOverlay}
            textOverlays={props.textOverlays}
            brandKits={props.brandKits}
            onOpenCaptionsHub={
              props.onOpenCaptionsHub || (() => props.onTabChange("subtitles"))
            }
          />
        )}

        {props.activeTab === "stickers" && (
          <div className="space-y-4">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--dv-muted)]">
              Stickers, Shapes, Emojis &amp; PiP Overlays
            </h2>

            <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-3">
              <span className="text-xs font-semibold block">
                Creator Badges, Arrows &amp; Callouts
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: "LIVE", text: "● LIVE", bg: "#B91C1C", shape: "pill" as const },
                  { label: "NEW", text: "NEW", bg: "#E8913C", shape: "pill" as const },
                  { label: "PART 2", text: "PART 2 →", bg: "#2E6B72", shape: "rect" as const },
                  { label: "SUBSCRIBE", text: "SUBSCRIBE", bg: "#101317", shape: "pill" as const },
                  { label: "LIKE", text: "LIKE & FOLLOW", bg: "#E8913C", shape: "pill" as const },
                  { label: "LINK ↓", text: "LINK BELOW ↓", bg: "#101317", shape: "bubble" as const },
                ].map((stk) => (
                  <button
                    key={stk.label}
                    onClick={() => {
                      props.onAddTextOverlay({
                        id: `stk-${Date.now()}`,
                        text: stk.text,
                        startTime: Math.round(props.currentTime * 100) / 100,
                        endTime:
                          Math.round(
                            Math.min(
                              Math.max(props.durationSec, 5),
                              props.currentTime + 3.5
                            ) * 100
                          ) / 100,
                        xPercent: 50,
                        yPercent: 26,
                        fontFamily: "Syne",
                        fontSize: 22,
                        fontWeight: 700,
                        color: "#EDE7DC",
                        backgroundColor: stk.bg,
                        backgroundOpacity: 0.92,
                        gradient: false,
                        animation: "pop",
                        kind: "sticker",
                        shapeType: stk.shape,
                      });
                      toast({ title: `Added ${stk.label}`, type: "success" });
                    }}
                    className="rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] py-2 px-1 text-[10px] font-semibold text-[var(--dv-text)] hover:border-[var(--dv-amber)] transition-colors cursor-pointer"
                  >
                    {stk.text}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-3">
              <span className="text-xs font-semibold block">
                Shapes, Frames &amp; Emojis
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: "Rectangle", text: "FOCUS BOX", shape: "rect" as const, kind: "shape" as const },
                  { label: "Circle", text: "●", shape: "circle" as const, kind: "shape" as const },
                  { label: "Frame", text: "STUDIO CUT", shape: "frame" as const, kind: "frame" as const },
                  { label: "Fire", text: "🔥", shape: "none" as const, kind: "sticker" as const },
                  { label: "Sparkle", text: "✨", shape: "none" as const, kind: "sticker" as const },
                  { label: "Rocket", text: "🚀", shape: "none" as const, kind: "sticker" as const },
                ].map((shp) => (
                  <button
                    key={shp.label}
                    onClick={() => {
                      props.onAddTextOverlay({
                        id: `shp-${Date.now()}`,
                        text: shp.text,
                        startTime: Math.round(props.currentTime * 100) / 100,
                        endTime:
                          Math.round(
                            Math.min(
                              Math.max(props.durationSec, 5),
                              props.currentTime + 4
                            ) * 100
                          ) / 100,
                        xPercent: 50,
                        yPercent: 50,
                        fontFamily: "Sora",
                        fontSize: shp.shape === "none" ? 42 : 24,
                        fontWeight: 700,
                        color: "#EDE7DC",
                        backgroundColor: "#101317",
                        backgroundOpacity: shp.shape === "none" ? 0 : 0.78,
                        gradient: false,
                        animation: "pop",
                        kind: shp.kind,
                        shapeType: shp.shape,
                      });
                      toast({ title: `Added ${shp.label}`, type: "success" });
                    }}
                    className="rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] py-2 px-1 text-[10px] font-semibold text-[var(--dv-text)] hover:border-[var(--dv-amber)] cursor-pointer"
                  >
                    {shp.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-2.5">
              <span className="text-xs font-semibold block">
                Upload PNG, WebP, GIF, or Logo Overlay
              </span>
              <input
                ref={stickerInputRef}
                type="file"
                accept="image/png,image/webp,image/jpeg,image/gif,.png,.webp,.jpg,.jpeg,.gif"
                className="hidden"
                onChange={handleStickerUpload}
              />
              <Button
                size="sm"
                variant="secondary"
                className="w-full"
                disabled={uploadingSticker}
                onClick={() => stickerInputRef.current?.click()}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                {uploadingSticker ? "Uploading Overlay..." : "Upload Image / GIF / Logo"}
              </Button>
            </div>
          </div>
        )}

        {props.activeTab === "audio" && (
          <div className="space-y-4">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--dv-muted)]">
              Audio &amp; Music Studio
            </h2>

            <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-3">
              <span className="text-xs font-semibold block">
                FFmpeg Audio Enhancement
              </span>
              <div className="flex items-center justify-between text-xs">
                <span>Background Noise Reduction</span>
                <Switch
                  checked={props.audioEnhancement.noiseReduction}
                  onCheckedChange={(v) =>
                    props.onUpdateAudioEnhancement({ noiseReduction: v })
                  }
                />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span>Speech Clarity Boost</span>
                <Switch
                  checked={props.audioEnhancement.voiceClarity}
                  onCheckedChange={(v) =>
                    props.onUpdateAudioEnhancement({ voiceClarity: v })
                  }
                />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span>Loudness Normalization</span>
                <Switch
                  checked={props.audioEnhancement.loudnessNormalize}
                  onCheckedChange={(v) =>
                    props.onUpdateAudioEnhancement({ loudnessNormalize: v })
                  }
                />
              </div>
            </div>

            <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-2.5">
              <span className="text-xs font-semibold block">
                Background Music &amp; SFX
              </span>
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/mpeg,audio/wav,audio/mp4,.mp3,.wav,.m4a"
                className="hidden"
                onChange={handleAudioUpload}
              />
              <Button
                size="sm"
                variant="secondary"
                className="w-full"
                disabled={uploadingAudio}
                onClick={() => audioInputRef.current?.click()}
              >
                <Plus className="h-3.5 w-3.5" />
                {uploadingAudio ? "Uploading Audio..." : "Add Music / SFX"}
              </Button>
            </div>

            <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Audio Beat Detection</span>
                <Activity className="h-3.5 w-3.5 text-[#E8913C]" />
              </div>
              <p className="text-[11px] text-[var(--dv-muted)] leading-relaxed">
                Analyze audio energy peaks via FFmpeg and drop beat markers onto the timeline ruler for rhythm cuts.
              </p>
              <Button
                size="sm"
                variant="secondary"
                className="w-full"
                disabled={detectingBeats || !primaryVideo}
                onClick={handleDetectBeats}
              >
                <Activity className="h-3.5 w-3.5" />
                {detectingBeats ? "Analyzing Audio Energy..." : "Detect Beat Markers"}
              </Button>
              {detectedBeats.length > 0 && (
                <p className="text-[10px] font-mono text-[#E8913C]">
                  Added {detectedBeats.length} beat markers to timeline
                </p>
              )}
            </div>
          </div>
        )}

        {props.activeTab === "effects" && (
          <div className="space-y-4">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--dv-muted)]">
              DeltaV Visual Effects Library
            </h2>

            <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-2.5">
              <span className="text-xs font-semibold block">
                Add Effect at Playhead ({props.currentTime.toFixed(1)}s)
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { type: "cinematic", label: "Cinematic" },
                    { type: "vintage", label: "Vintage" },
                    { type: "analog-film", label: "Analog Film" },
                    { type: "film-grain", label: "Film Grain" },
                    { type: "vhs", label: "VHS Tape" },
                    { type: "retro", label: "Retro" },
                    { type: "glitch", label: "Glitch" },
                    { type: "rgb-split", label: "RGB Split" },
                    { type: "chromatic", label: "Chromatic" },
                    { type: "blur", label: "Gaussian Blur" },
                    { type: "lens-blur", label: "Lens Blur" },
                    { type: "motion-blur", label: "Motion Blur" },
                    { type: "zoom-blur", label: "Zoom Blur" },
                    { type: "glow", label: "Soft Glow" },
                    { type: "dreamy", label: "Dreamy" },
                    { type: "light-leaks", label: "Light Leaks" },
                    { type: "film-burn", label: "Film Burn" },
                    { type: "camera-shake", label: "Camera Shake" },
                    { type: "distortion", label: "Distortion" },
                    { type: "pixelation", label: "Pixelation" },
                    { type: "sharpen", label: "Sharpen" },
                    { type: "vignette", label: "Vignette" },
                    { type: "noise", label: "Sensor Noise" },
                    { type: "zoom-in", label: "Zoom In" },
                    { type: "zoom-out", label: "Zoom Out" },
                    { type: "flash", label: "Flash" },
                  ] as Array<{ type: VisualEffectType; label: string }>
                )
                  .sort((a, b) => {
                    const fa = favoriteEffects.includes(a.type) ? 0 : 1;
                    const fb = favoriteEffects.includes(b.type) ? 0 : 1;
                    return fa - fb;
                  })
                  .map((ef) => {
                    const isFav = favoriteEffects.includes(ef.type);
                    return (
                      <div
                        key={ef.type}
                        className="flex items-center rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] overflow-hidden"
                      >
                        <button
                          onClick={() => {
                            props.onAddEffect({
                              id: `eff-${Date.now()}`,
                              label: ef.label,
                              type: ef.type,
                              startTime: Math.round(props.currentTime * 100) / 100,
                              endTime:
                                Math.round(
                                  Math.min(
                                    Math.max(props.durationSec, 5),
                                    props.currentTime + 2.5
                                  ) * 100
                                ) / 100,
                              intensity: 0.7,
                            });
                            toast({ title: `Added ${ef.label}`, type: "success" });
                          }}
                          className="flex-1 flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium text-left hover:text-[var(--dv-text)] cursor-pointer truncate"
                        >
                          <Plus className="h-3 w-3 shrink-0 text-[var(--dv-amber)]" />
                          <span className="truncate">{ef.label}</span>
                        </button>
                        <button
                          onClick={() => toggleFavoriteEffect(ef.type)}
                          title="Toggle favorite"
                          className="px-1.5 py-1.5 text-[var(--dv-muted)] hover:text-[var(--dv-amber)] cursor-pointer"
                        >
                          <Star
                            className={cn(
                              "h-3 w-3",
                              isFav && "fill-[#E8913C] text-[#E8913C]"
                            )}
                          />
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        )}

        {props.activeTab === "transitions" && (
          <div className="space-y-4">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--dv-muted)]">
              Clip Transitions
            </h2>
            <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-2.5">
              <p className="text-xs text-[var(--dv-muted)]">
                Insert transition at playhead ({props.currentTime.toFixed(1)}s) or click any cut handle on the timeline:
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { type: "dissolve", label: "Cross Dissolve" },
                    { type: "fade", label: "Fade" },
                    { type: "fade-black", label: "Fade to Black" },
                    { type: "fade-white", label: "Fade to White" },
                    { type: "zoom-in", label: "Zoom In" },
                    { type: "zoom-out", label: "Zoom Out" },
                    { type: "slide-left", label: "Slide Left" },
                    { type: "slide-right", label: "Slide Right" },
                    { type: "wipe", label: "Center Wipe" },
                    { type: "blur", label: "Blur" },
                    { type: "spin", label: "Spin" },
                    { type: "push", label: "Push" },
                  ] as Array<{ type: TransitionType; label: string }>
                ).map((tr) => (
                  <Button
                    key={tr.type}
                    size="xs"
                    variant="secondary"
                    onClick={() => {
                      props.onAddTransition({
                        id: `tr-${Date.now()}`,
                        label: tr.label,
                        type: tr.type,
                        atTime: Math.round(props.currentTime * 100) / 100,
                        durationSec: 0.7,
                      });
                      toast({ title: `Added ${tr.label} transition`, type: "success" });
                    }}
                  >
                    <Plus className="h-3 w-3" /> {tr.label}
                  </Button>
                ))}
              </div>
              {props.transitions.length > 0 && (
                <div className="pt-2 space-y-1">
                  {props.transitions.map((tr) => (
                    <div
                      key={tr.id}
                      onClick={() => props.onSeek(tr.atTime)}
                      className="flex items-center justify-between rounded-lg bg-[var(--dv-surface)] px-2.5 py-1.5 text-xs cursor-pointer"
                    >
                      <span>{tr.label}</span>
                      <span className="font-mono text-[10px] text-[var(--dv-muted)]">
                        {tr.atTime.toFixed(1)}s
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {props.activeTab === "filters" && (
          <div className="space-y-4">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--dv-muted)]">
              Color Filters &amp; Looks
            </h2>

            <div className="flex flex-wrap gap-1.5">
              {[
                "All",
                "Cinematic",
                "Black and white",
                "Retro",
                "Vintage",
                "Portrait",
                "Night",
                "Film",
              ].map((cat) => (
                <button
                  key={cat}
                  onClick={() => setFilterCategory(cat)}
                  className={cn(
                    "px-2 py-1 rounded-md border text-[10px] font-medium cursor-pointer transition-colors",
                    filterCategory === cat
                      ? "border-[var(--dv-amber)] bg-[var(--dv-amber)]/15 text-[var(--dv-text)]"
                      : "border-[var(--dv-border)] text-[var(--dv-muted)] hover:text-[var(--dv-text)]"
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {FILTER_PRESETS.filter(
                (f) => filterCategory === "All" || f.category === filterCategory
              )
                .sort((a, b) => {
                  const fa = favoriteFilters.includes(a.id) ? 0 : 1;
                  const fb = favoriteFilters.includes(b.id) ? 0 : 1;
                  return fa - fb;
                })
                .map((preset) => {
                  const isSelected =
                    (props.colorAdjustments.filterPreset || "none") === preset.id;
                  const isFav = favoriteFilters.includes(preset.id);
                  return (
                    <div
                      key={preset.id}
                      className={cn(
                        "rounded-lg border p-2.5 flex items-start justify-between gap-1 transition-colors",
                        isSelected
                          ? "border-[#E8913C] bg-[#E8913C]/10"
                          : "border-[var(--dv-border)] bg-[var(--dv-bg)] hover:border-[var(--dv-muted)]"
                      )}
                    >
                      <button
                        onClick={() => {
                          props.onUpdateColorAdjustments({
                            ...DEFAULT_COLOR_ADJUSTMENTS,
                            ...preset.adjustments,
                            filterPreset: preset.id,
                            filterIntensity: 1,
                          });
                          toast({ title: `Applied ${preset.label} look`, type: "success" });
                        }}
                        className="flex-1 text-left cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-[var(--dv-text)]">
                          {preset.label}
                        </div>
                        <div className="text-[10px] text-[var(--dv-muted)]">
                          {preset.category}
                        </div>
                      </button>
                      <button
                        onClick={() => toggleFavoriteFilter(preset.id)}
                        title="Toggle favorite preset"
                        className="text-[var(--dv-muted)] hover:text-[var(--dv-amber)] cursor-pointer"
                      >
                        <Star
                          className={cn(
                            "h-3 w-3",
                            isFav && "fill-[#E8913C] text-[#E8913C]"
                          )}
                        />
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {props.activeTab === "adjustments" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--dv-muted)]">
                Color Grading &amp; Tone
              </h2>
              <button
                onClick={() => {
                  props.onUpdateColorAdjustments({ ...DEFAULT_COLOR_ADJUSTMENTS });
                  toast({ title: "Reset color adjustments", type: "info" });
                }}
                className="text-[11px] text-[#E8913C] hover:underline cursor-pointer"
              >
                Reset
              </button>
            </div>

            <div className="rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5 space-y-3">
              {[
                {
                  key: "brightness" as const,
                  label: "Brightness",
                  min: -0.4,
                  max: 0.4,
                  step: 0.02,
                  val: props.colorAdjustments.brightness ?? 0,
                  fmt: (v: number) => `${v >= 0 ? "+" : ""}${Math.round(v * 100)}`,
                },
                {
                  key: "contrast" as const,
                  label: "Contrast",
                  min: 0.5,
                  max: 1.6,
                  step: 0.02,
                  val: props.colorAdjustments.contrast ?? 1,
                  fmt: (v: number) => `${v.toFixed(2)}×`,
                },
                {
                  key: "exposure" as const,
                  label: "Exposure",
                  min: -0.5,
                  max: 0.5,
                  step: 0.02,
                  val: props.colorAdjustments.exposure ?? 0,
                  fmt: (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}`,
                },
                {
                  key: "saturation" as const,
                  label: "Saturation",
                  min: 0,
                  max: 2,
                  step: 0.05,
                  val: props.colorAdjustments.saturation ?? 1,
                  fmt: (v: number) => `${v.toFixed(2)}×`,
                },
                {
                  key: "temperature" as const,
                  label: "Temperature",
                  min: -0.5,
                  max: 0.5,
                  step: 0.02,
                  val: props.colorAdjustments.temperature ?? 0,
                  fmt: (v: number) => `${v >= 0 ? "+" : ""}${Math.round(v * 100)}`,
                },
                {
                  key: "tint" as const,
                  label: "Tint",
                  min: -0.5,
                  max: 0.5,
                  step: 0.02,
                  val: props.colorAdjustments.tint ?? 0,
                  fmt: (v: number) => `${v >= 0 ? "+" : ""}${Math.round(v * 100)}`,
                },
                {
                  key: "hue" as const,
                  label: "Hue Shift",
                  min: -180,
                  max: 180,
                  step: 2,
                  val: props.colorAdjustments.hue ?? 0,
                  fmt: (v: number) => `${v}°`,
                },
                {
                  key: "highlights" as const,
                  label: "Highlights",
                  min: -0.5,
                  max: 0.5,
                  step: 0.02,
                  val: props.colorAdjustments.highlights ?? 0,
                  fmt: (v: number) => `${v >= 0 ? "+" : ""}${Math.round(v * 100)}`,
                },
                {
                  key: "shadows" as const,
                  label: "Shadows",
                  min: -0.5,
                  max: 0.5,
                  step: 0.02,
                  val: props.colorAdjustments.shadows ?? 0,
                  fmt: (v: number) => `${v >= 0 ? "+" : ""}${Math.round(v * 100)}`,
                },
              ].map((ctrl) => (
                <div key={ctrl.key} className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[var(--dv-muted)]">{ctrl.label}</span>
                    <span className="font-mono text-[var(--dv-text)]">
                      {ctrl.fmt(ctrl.val)}
                    </span>
                  </div>
                  <Slider
                    value={[ctrl.val]}
                    min={ctrl.min}
                    max={ctrl.max}
                    step={ctrl.step}
                    onValueChange={([v]) =>
                      props.onUpdateColorAdjustments({ [ctrl.key]: v })
                    }
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {props.activeTab === "ai" && (
          <AIToolsPanel
            projectId={props.projectId}
            aiMetadata={props.aiMetadata}
            onAIMetadataUpdate={props.onAIMetadataUpdate}
            onApplySilenceCuts={props.onApplySilenceCuts}
            onCreateShortFromHighlight={props.onCreateShortFromHighlight}
            onSeek={props.onSeek}
            aspectRatio={props.aspectRatio}
            onAspectRatioChange={props.onAspectRatioChange}
          />
        )}

        {props.activeTab === "brandkit" && (
          <BrandKitPanel
            brandKits={props.brandKits}
            activeBrandKitId={props.activeBrandKitId}
            showBrandLogo={props.showBrandLogo}
            onApplyBrandKit={props.onApplyBrandKit}
            onToggleBrandLogo={props.onToggleBrandLogo}
          />
        )}

        {props.activeTab === "export" && (
          <ExportPanel
            projectId={props.projectId}
            aspectRatio={props.aspectRatio}
            durationSec={props.durationSec}
            tracks={props.tracks}
            activeTrackId={props.activeTrackId}
            exportJobs={props.exportJobs}
            onExportJobUpdate={props.onExportJobUpdate}
            hasVideo={Boolean(primaryVideo)}
            isPaidUser={props.isPaidUser}
            allowance={props.allowance}
            onAllowanceRefresh={props.onAllowanceRefresh}
          />
        )}
      </div>
    </div>
  );
}
