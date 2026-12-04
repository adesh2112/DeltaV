"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Download,
  HelpCircle,
  Loader2,
  PanelLeft,
  PanelRight,
  Sliders,
  X,
} from "lucide-react";
import { DeltaVLogo } from "@/components/DeltaVLogo";
import { ThemeToggle } from "@/components/ThemeProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { VideoUploadModal } from "@/components/upload/VideoUploadModal";
import {
  createDefaultTimelineData,
  DEFAULT_SUBTITLE_STYLE,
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
  TimelineData,
  TimelineMarker,
  TrackState,
  TransitionClip,
  TransitionType,
  VideoClip,
} from "@/lib/types";
import {
  BrandKitDTO,
  CustomTemplateDTO,
  EditorAllowanceDTO,
  EditorProjectDTO,
  EditorSidebarTab,
  ExportJobDTO,
  HistorySnapshot,
  MediaAssetDTO,
  SelectedElement,
} from "./types";
import { LeftSidebarPanels } from "./LeftSidebarPanels";
import { VideoPreviewCanvas } from "./VideoPreviewCanvas";
import { RightInspectorPanel } from "./RightInspectorPanel";
import { MultitrackTimeline } from "./MultitrackTimeline";
import { cn } from "@/lib/utils";

export function VideoEditorWorkspace({ projectId }: { projectId: string }) {
  const router = useRouter();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [isPaidUser, setIsPaidUser] = useState(false);
  const [allowance, setAllowance] = useState<EditorAllowanceDTO | null>(null);
  const [title, setTitle] = useState("Untitled Project");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("16:9");
  const [durationSec, setDurationSec] = useState(15);
  const [fps, setFps] = useState(30);
  const [subtitlePresetId, setSubtitlePresetId] = useState("viral-creator");

  const [mediaAssets, setMediaAssets] = useState<MediaAssetDTO[]>([]);
  const [tracks, setTracks] = useState<SubtitleTrackDTO[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [timelineData, setTimelineData] = useState<TimelineData>(
    createDefaultTimelineData()
  );
  const [aiMetadata, setAIMetadata] = useState<AIMetadata>({});
  const [brandKits, setBrandKits] = useState<BrandKitDTO[]>([]);
  const [customTemplates, setCustomTemplates] = useState<CustomTemplateDTO[]>([]);
  const [exportJobs, setExportJobs] = useState<ExportJobDTO[]>([]);
  const [initialTranscript, setInitialTranscript] = useState<{
    status: string;
    progress: number;
    stageLabel: string | null;
    errorMessage: string | null;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<EditorSidebarTab>("subtitles");
  const [selected, setSelected] = useState<SelectedElement>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [seekSignal, setSeekSignal] = useState<{
    time: number;
    seq: number;
  } | null>(null);

  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "dirty">(
    "saved"
  );
  const [uploadOpen, setUploadOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [copiedClip, setCopiedClip] = useState<VideoClip | null>(null);
  const [mobilePanel, setMobilePanel] = useState<
    "canvas" | "tools" | "inspector"
  >("canvas");
  const [rightPanelWidth, setRightPanelWidth] = useState<number>(() => {
    if (typeof window === "undefined") return 320;
    try {
      const saved = Number(localStorage.getItem("deltav_right_panel_width"));
      return Number.isFinite(saved) && saved >= 260 && saved <= 520 ? saved : 320;
    } catch {
      return 320;
    }
  });
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem("deltav_right_panel_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const [expandedPreview, setExpandedPreview] = useState(false);

  const [history, setHistory] = useState<HistorySnapshot[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const skipNextSaveRef = useRef(true);
  const dirtyTrackIdsRef = useRef<Set<string>>(new Set());

  function startRightPanelResize(e: React.PointerEvent) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = rightPanelWidth;
    const onMove = (mv: PointerEvent) => {
      const delta = startX - mv.clientX;
      const next = Math.max(260, Math.min(520, startW + delta));
      setRightPanelWidth(next);
      try {
        localStorage.setItem("deltav_right_panel_width", String(Math.round(next)));
      } catch {
        // ignore
      }
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function toggleRightPanelCollapsed() {
    setRightPanelCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("deltav_right_panel_collapsed", String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  function restoreStudioLayout() {
    setRightPanelWidth(320);
    setRightPanelCollapsed(false);
    setExpandedPreview(false);
    try {
      localStorage.setItem("deltav_right_panel_width", "320");
      localStorage.setItem("deltav_right_panel_collapsed", "false");
    } catch {
      // ignore
    }
  }

  const loadProject = useCallback(async () => {
    try {
      const [projRes, meRes] = await Promise.all([
        fetch(`/api/projects/${projectId}`),
        fetch("/api/auth/me"),
      ]);
      if (projRes.status === 401) {
        router.push("/login");
        return;
      }
      if (!projRes.ok) {
        toast({ title: "Project not found", type: "error" });
        router.push("/dashboard");
        return;
      }

      const meData = await meRes.json().catch(() => ({}));
      if (meData?.deviceToken) {
        localStorage.setItem("deltav_device_token", meData.deviceToken);
      }
      if (meData?.allowance) {
        setAllowance(meData.allowance);
        setIsPaidUser(
          Boolean(meData.allowance.isPaid || meData.allowance.isOwnerOrLifetime)
        );
      } else {
        setIsPaidUser(false);
      }

      const data = await projRes.json();
      const p = data.project as EditorProjectDTO;

      skipNextSaveRef.current = true;
      setTitle(p.title);
      setAspectRatio((p.aspectRatio as AspectRatio) || "16:9");
      setDurationSec(p.durationSec || 15);
      setFps(p.fps || 30);
      setSubtitlePresetId(p.subtitlePresetId || "viral-creator");
      setMediaAssets(p.mediaAssets || []);
      setTracks(p.subtitleTracks || []);
      const defaultTrack =
        p.subtitleTracks?.find((t) => t.languageCode === p.activeLanguage) ||
        p.subtitleTracks?.[0] ||
        null;
      setActiveTrackId(defaultTrack?.id || null);

      const mergedTimeline: TimelineData = {
        ...createDefaultTimelineData(),
        ...(p.timelineData || {}),
        transitions: p.timelineData?.transitions || [],
        colorAdjustments: {
          ...createDefaultTimelineData().colorAdjustments,
          ...(p.timelineData?.colorAdjustments || {}),
        },
        audioEnhancement: {
          ...createDefaultTimelineData().audioEnhancement,
          ...(p.timelineData?.audioEnhancement || {}),
        },
        reframe: {
          ...createDefaultTimelineData().reframe,
          ...(p.timelineData?.reframe || {}),
        },
      };
      setTimelineData(mergedTimeline);
      setAIMetadata(p.aiMetadata || {});
      setBrandKits(data.brandKits || []);
      setCustomTemplates(data.customTemplates || []);
      setExportJobs(p.exportJobs || []);
      setInitialTranscript(p.transcripts?.[0] || null);

      setHistory([
        {
          timelineData: mergedTimeline,
          subtitleTracks: p.subtitleTracks || [],
          aspectRatio: (p.aspectRatio as AspectRatio) || "16:9",
        },
      ]);
      setHistoryIndex(0);
    } finally {
      setLoading(false);
    }
  }, [projectId, router, toast]);

  const refreshAllowance = useCallback(async () => {
    try {
      const deviceToken = localStorage.getItem("deltav_device_token") || "";
      const meRes = await fetch("/api/auth/me", {
        headers: deviceToken ? { "X-DeltaV-Device": deviceToken } : undefined,
      });
      const meData = await meRes.json().catch(() => ({}));
      if (meData?.deviceToken) {
        localStorage.setItem("deltav_device_token", meData.deviceToken);
      }
      if (meData?.allowance) {
        setAllowance(meData.allowance);
        setIsPaidUser(
          Boolean(meData.allowance.isPaid || meData.allowance.isOwnerOrLifetime)
        );
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadProject();
  }, [loadProject]);

  const pushHistory = useCallback(
    (
      nextTimeline: TimelineData,
      nextTracks: SubtitleTrackDTO[],
      nextRatio: AspectRatio
    ) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        return [
          ...sliced.slice(-24),
          {
            timelineData: nextTimeline,
            subtitleTracks: nextTracks,
            aspectRatio: nextRatio,
          },
        ];
      });
      setHistoryIndex((idx) => Math.min(24, idx + 1));
    },
    [historyIndex]
  );

  // Debounced Autosave
  useEffect(() => {
    if (loading) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }

    setSaveStatus("dirty");
    const timer = setTimeout(async () => {
      setSaveStatus("saving");
      try {
        const activeTrack = tracks.find((t) => t.id === activeTrackId);
        await fetch(`/api/projects/${projectId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            aspectRatio,
            activeLanguage: activeTrack?.languageCode,
            subtitlePresetId,
            timelineData,
            aiMetadata,
          }),
        });

        const dirtyIds = Array.from(dirtyTrackIdsRef.current);
        dirtyTrackIdsRef.current.clear();
        for (const tid of dirtyIds) {
          const track = tracks.find((t) => t.id === tid);
          if (track) {
            await fetch(`/api/projects/${projectId}/subtitles/${tid}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                style: track.style,
                segments: track.segments,
              }),
            });
          }
        }
        setSaveStatus("saved");
      } catch {
        setSaveStatus("dirty");
      }
    }, 900);

    return () => clearTimeout(timer);
  }, [
    loading,
    projectId,
    title,
    aspectRatio,
    activeTrackId,
    subtitlePresetId,
    timelineData,
    aiMetadata,
    tracks,
  ]);

  const seekTo = useCallback(
    (timeSec: number) => {
      const clamped = Math.max(0, Math.min(durationSec || 60, timeSec));
      setCurrentTime(clamped);
      setSeekSignal((prev) => ({ time: clamped, seq: (prev?.seq || 0) + 1 }));
    },
    [durationSec]
  );

  const handleUndo = useCallback(() => {
    if (historyIndex <= 0) return;
    const prev = history[historyIndex - 1];
    if (!prev) return;
    setTimelineData(prev.timelineData);
    setTracks(prev.subtitleTracks);
    setAspectRatio(prev.aspectRatio);
    setHistoryIndex((i) => i - 1);
    prev.subtitleTracks.forEach((t) => dirtyTrackIdsRef.current.add(t.id));
  }, [history, historyIndex]);

  const handleRedo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const next = history[historyIndex + 1];
    if (!next) return;
    setTimelineData(next.timelineData);
    setTracks(next.subtitleTracks);
    setAspectRatio(next.aspectRatio);
    setHistoryIndex((i) => i + 1);
    next.subtitleTracks.forEach((t) => dirtyTrackIdsRef.current.add(t.id));
  }, [history, historyIndex]);

  const handleSplitClipAt = useCallback(
    (clipId: string, atTime: number) => {
      const clip = timelineData.videoClips.find((c) => c.id === clipId);
      if (!clip || atTime <= clip.startTime + 0.2 || atTime >= clip.endTime - 0.2) {
        toast({
          title: "Click further inside a video clip to split",
          type: "info",
        });
        return;
      }

      const offset = atTime - clip.startTime;
      const splitSource = clip.sourceStart + offset;

      const left: VideoClip = {
        ...clip,
        endTime: Math.round(atTime * 100) / 100,
        sourceEnd: Math.round(splitSource * 100) / 100,
      };
      const right: VideoClip = {
        ...clip,
        id: `clip-${Date.now()}`,
        startTime: Math.round(atTime * 100) / 100,
        sourceStart: Math.round(splitSource * 100) / 100,
      };

      const nextClips = timelineData.videoClips.flatMap((c) =>
        c.id === clip.id ? [left, right] : [c]
      );
      const nextTimeline = { ...timelineData, videoClips: nextClips };
      setTimelineData(nextTimeline);
      pushHistory(nextTimeline, tracks, aspectRatio);
      toast({ title: "Clip split cleanly", type: "success" });
    },
    [timelineData, tracks, aspectRatio, pushHistory, toast]
  );

  const handleSplitAtPlayhead = useCallback(() => {
    const clip = timelineData.videoClips.find(
      (c) => currentTime > c.startTime + 0.25 && currentTime < c.endTime - 0.25
    );
    if (!clip) {
      toast({
        title: "Move playhead inside a video clip to split",
        type: "info",
      });
      return;
    }
    handleSplitClipAt(clip.id, currentTime);
  }, [timelineData.videoClips, currentTime, handleSplitClipAt, toast]);

  const handleDeleteSelected = useCallback(
    (ripple = true) => {
      if (!selected) return;
      const nextTimeline = { ...timelineData };
      let nextTracks = [...tracks];

      if (selected.type === "clip" && timelineData.videoClips.length > 1) {
        const target = timelineData.videoClips.find((c) => c.id === selected.id);
        const removedDur = target ? target.endTime - target.startTime : 0;
        const removedEnd = target ? target.endTime : 0;
        let remaining = timelineData.videoClips.filter((c) => c.id !== selected.id);
        if (ripple && target && removedDur > 0) {
          remaining = remaining.map((c) =>
            c.startTime >= removedEnd - 0.05
              ? {
                  ...c,
                  startTime: Math.max(0, Math.round((c.startTime - removedDur) * 100) / 100),
                  endTime: Math.max(0.2, Math.round((c.endTime - removedDur) * 100) / 100),
                }
              : c
          );
        }
        nextTimeline.videoClips = remaining;
      } else if (selected.type === "audio") {
        nextTimeline.audioClips = timelineData.audioClips.filter(
          (a) => a.id !== selected.id
        );
      } else if (selected.type === "text") {
        nextTimeline.textOverlays = timelineData.textOverlays.filter(
          (t) => t.id !== selected.id
        );
      } else if (selected.type === "effect") {
        nextTimeline.effects = timelineData.effects.filter(
          (e) => e.id !== selected.id
        );
      } else if (selected.type === "subtitle" && activeTrackId) {
        dirtyTrackIdsRef.current.add(activeTrackId);
        nextTracks = tracks.map((t) =>
          t.id === activeTrackId
            ? {
                ...t,
                segments: t.segments
                  .filter((s) => s.id !== selected.id)
                  .map((s, idx) => ({ ...s, index: idx })),
              }
            : t
        );
      }

      setTimelineData(nextTimeline);
      setTracks(nextTracks);
      setSelected(null);
      pushHistory(nextTimeline, nextTracks, aspectRatio);
    },
    [selected, timelineData, tracks, activeTrackId, aspectRatio, pushHistory]
  );

  function handleUpsertTransition(
    fromClipId: string,
    toClipId: string,
    atTime: number,
    type: TransitionType,
    durationVal: number
  ) {
    const existing = timelineData.transitions || [];
    const idx = existing.findIndex(
      (t) => t.fromClipId === fromClipId || Math.abs(t.atTime - atTime) < 0.35
    );
    const labelMap: Record<TransitionType, string> = {
      none: "None",
      dissolve: "Cross Dissolve",
      fade: "Fade",
      "fade-black": "Fade Black",
      "fade-white": "Fade White",
      zoom: "Zoom",
      "zoom-in": "Zoom In",
      "zoom-out": "Zoom Out",
      "slide-left": "Slide Left",
      "slide-right": "Slide Right",
      wipe: "Wipe",
      blur: "Blur",
      spin: "Spin",
      push: "Push",
    };
    const nextItem: TransitionClip = {
      id: idx >= 0 ? existing[idx].id : `tr-${Date.now()}`,
      label: labelMap[type] || type,
      type,
      atTime: Math.round(atTime * 100) / 100,
      durationSec: Math.max(0.2, Math.min(1.5, durationVal)),
      fromClipId,
      toClipId,
    };
    const nextTransitions =
      idx >= 0
        ? existing.map((t, i) => (i === idx ? nextItem : t))
        : [...existing, nextItem];
    const next = { ...timelineData, transitions: nextTransitions };
    setTimelineData(next);
    pushHistory(next, tracks, aspectRatio);
  }

  function handleApplyTransitionAll(type: TransitionType, durationVal: number) {
    const sorted = [...timelineData.videoClips].sort((a, b) => a.startTime - b.startTime);
    const nextTransitions: TransitionClip[] = [];
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (Math.abs(b.startTime - a.endTime) < 0.35) {
        nextTransitions.push({
          id: `tr-all-${i}-${Date.now()}`,
          label: type,
          type,
          atTime: Math.round(a.endTime * 100) / 100,
          durationSec: Math.max(0.2, Math.min(1.5, durationVal)),
          fromClipId: a.id,
          toClipId: b.id,
        });
      }
    }
    const next = { ...timelineData, transitions: nextTransitions };
    setTimelineData(next);
    pushHistory(next, tracks, aspectRatio);
    toast({ title: `Applied transition to ${nextTransitions.length} cuts`, type: "success" });
  }

  function handleRemoveTransition(transitionId: string) {
    const next = {
      ...timelineData,
      transitions: (timelineData.transitions || []).filter(
        (t) => t.id !== transitionId
      ),
    };
    setTimelineData(next);
    pushHistory(next, tracks, aspectRatio);
  }

  function handleCopyClip(clipId: string) {
    const clip = timelineData.videoClips.find((c) => c.id === clipId);
    if (!clip) return;
    setCopiedClip(clip);
    toast({ title: "Clip copied to clipboard", type: "info" });
  }

  function handlePasteClip() {
    if (!copiedClip) return;
    const maxEnd = Math.max(
      0,
      ...timelineData.videoClips.map((c) => c.endTime)
    );
    const dur = Math.max(0.5, copiedClip.endTime - copiedClip.startTime);
    const pasted: VideoClip = {
      ...copiedClip,
      id: `clip-paste-${Date.now()}`,
      label: `${copiedClip.label} (Paste)`,
      startTime: Math.round(maxEnd * 100) / 100,
      endTime: Math.round((maxEnd + dur) * 100) / 100,
    };
    const next = {
      ...timelineData,
      videoClips: [...timelineData.videoClips, pasted],
    };
    setTimelineData(next);
    setSelected({ type: "clip", id: pasted.id });
    pushHistory(next, tracks, aspectRatio);
    toast({ title: "Pasted clip at end of timeline", type: "success" });
  }

  function handleDetachAudioFromClip(clipId: string) {
    const clip = timelineData.videoClips.find((c) => c.id === clipId);
    if (!clip) return;
    const audioClip: AudioClip = {
      id: `aud-detach-${Date.now()}`,
      mediaAssetId: clip.mediaAssetId,
      label: `${clip.label} Audio`,
      kind: "voiceover",
      startTime: clip.startTime,
      endTime: clip.endTime,
      sourceStart: clip.sourceStart,
      volume: clip.volume,
      fadeInSec: 0,
      fadeOutSec: 0,
      srcUrl: `/api/media/${clip.mediaAssetId}/audio`,
    };
    const next = {
      ...timelineData,
      videoClips: timelineData.videoClips.map((c) =>
        c.id === clipId ? { ...c, muted: true } : c
      ),
      audioClips: [...timelineData.audioClips, audioClip],
    };
    setTimelineData(next);
    setSelected({ type: "audio", id: audioClip.id });
    pushHistory(next, tracks, aspectRatio);
    toast({ title: "Detached audio to Audio track", type: "success" });
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const isEditingText =
        tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (isEditingText) return;

      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        seekTo(currentTime - (e.shiftKey ? 0.1 : 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        seekTo(currentTime + (e.shiftKey ? 0.1 : 1));
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (selected) {
          e.preventDefault();
          handleDeleteSelected();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    currentTime,
    seekTo,
    handleUndo,
    handleRedo,
    handleSplitAtPlayhead,
    handleDeleteSelected,
    selected,
  ]);

  const activeTrack = useMemo(
    () => tracks.find((t) => t.id === activeTrackId) || tracks[0] || null,
    [tracks, activeTrackId]
  );

  const activeStyle: SubtitleStyle =
    activeTrack?.style || DEFAULT_SUBTITLE_STYLE;
  const activeSegments: SubtitleSegmentDTO[] = activeTrack?.segments || [];

  const primaryVideo = mediaAssets.find((m) => m.kind === "VIDEO");
  const videoSrc = primaryVideo ? `/api/media/${primaryVideo.id}` : null;
  const activeBrandKit = brandKits.find(
    (b) => b.id === timelineData.brandKitId
  );

  function updateSubtitleStyle(patch: Partial<SubtitleStyle>) {
    if (!activeTrack) {
      toast({
        title: "Generate or add a subtitle track first",
        type: "info",
      });
      return;
    }
    dirtyTrackIdsRef.current.add(activeTrack.id);
    const nextTracks = tracks.map((t) =>
      t.id === activeTrack.id ? { ...t, style: { ...t.style, ...patch } } : t
    );
    setTracks(nextTracks);
    pushHistory(timelineData, nextTracks, aspectRatio);
  }

  function applyTemplate(tpl: SubtitleTemplatePreset) {
    setSubtitlePresetId(tpl.id);
    if (!activeTrack) {
      toast({
        title: `Selected ${tpl.name} preset`,
        description: "Generate or add subtitles to preview it on your video.",
        type: "info",
      });
      return;
    }
    dirtyTrackIdsRef.current.add(activeTrack.id);
    const nextTracks = tracks.map((t) =>
      t.id === activeTrack.id ? { ...t, style: { ...tpl.style } } : t
    );
    setTracks(nextTracks);
    pushHistory(timelineData, nextTracks, aspectRatio);
    toast({ title: `Applied "${tpl.name}" template`, type: "success" });
  }

  async function saveCustomTemplate(presetName: string) {
    const res = await fetch("/api/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: presetName,
        style: activeStyle,
        previewText: activeSegments[0]?.text || "Creator Custom Style",
      }),
    });
    const data = await res.json();
    if (res.ok && data.template) {
      setCustomTemplates((prev) => [data.template, ...prev]);
      toast({ title: `Saved preset "${presetName}"`, type: "success" });
    }
  }

  function applySilenceCuts(silences: SilenceInterval[], paddingSec: number) {
    if (!primaryVideo || silences.length === 0) return;
    const totalDur = primaryVideo.durationSec || durationSec;
    const keepSegments: Array<{ start: number; end: number }> = [];
    let cursor = 0;

    for (const sil of silences) {
      const cutStart = Math.min(totalDur, sil.start + paddingSec);
      const cutEnd = Math.max(cutStart, sil.end - paddingSec);
      if (cutStart > cursor + 0.15) {
        keepSegments.push({ start: cursor, end: cutStart });
      }
      cursor = Math.max(cursor, cutEnd);
    }
    if (totalDur > cursor + 0.15) {
      keepSegments.push({ start: cursor, end: totalDur });
    }

    let timelinePos = 0;
    const newClips: VideoClip[] = keepSegments.map((seg, idx) => {
      const len = seg.end - seg.start;
      const clip: VideoClip = {
        id: `clip-speech-${idx}-${Date.now()}`,
        mediaAssetId: primaryVideo.id,
        label: `Speech ${idx + 1}`,
        startTime: Math.round(timelinePos * 100) / 100,
        endTime: Math.round((timelinePos + len) * 100) / 100,
        sourceStart: Math.round(seg.start * 100) / 100,
        sourceEnd: Math.round(seg.end * 100) / 100,
        speed: 1,
        volume: 1,
        muted: false,
      };
      timelinePos += len;
      return clip;
    });

    const nextTimeline = { ...timelineData, videoClips: newClips };
    setTimelineData(nextTimeline);
    pushHistory(nextTimeline, tracks, aspectRatio);
    toast({
      title: `Trimmed ${silences.length} silent pauses into ${newClips.length} speech clips`,
      type: "success",
    });
  }

  function handleAddBeatMarkers(beats: number[]) {
    const newMarkers: TimelineMarker[] = beats.map((b, i) => ({
      id: `beat-${Date.now()}-${i}`,
      timeSec: b,
      label: `Beat ${i + 1}`,
      kind: "beat",
    }));
    const existingManual = (timelineData.markers || []).filter(
      (m) => m.kind !== "beat"
    );
    const next = {
      ...timelineData,
      markers: [...existingManual, ...newMarkers],
    };
    setTimelineData(next);
    pushHistory(next, tracks, aspectRatio);
  }

  function handleDuplicateSelected() {
    if (!selected) return;
    if (selected.type === "clip") {
      const clip = timelineData.videoClips.find((c) => c.id === selected.id);
      if (!clip) return;
      const dur = clip.endTime - clip.startTime;
      const copy: VideoClip = {
        ...clip,
        id: `clip-dup-${Date.now()}`,
        label: `${clip.label} Copy`,
        startTime: Math.round(clip.endTime * 100) / 100,
        endTime: Math.round((clip.endTime + dur) * 100) / 100,
      };
      const next = {
        ...timelineData,
        videoClips: [...timelineData.videoClips, copy],
      };
      setTimelineData(next);
      setSelected({ type: "clip", id: copy.id });
      pushHistory(next, tracks, aspectRatio);
      toast({ title: "Duplicated video clip", type: "success" });
    } else if (selected.type === "text") {
      const ov = timelineData.textOverlays.find((t) => t.id === selected.id);
      if (!ov) return;
      const copy = {
        ...ov,
        id: `txt-dup-${Date.now()}`,
        startTime: ov.endTime,
        endTime: ov.endTime + (ov.endTime - ov.startTime),
      };
      const next = {
        ...timelineData,
        textOverlays: [...timelineData.textOverlays, copy],
      };
      setTimelineData(next);
      setSelected({ type: "text", id: copy.id });
      pushHistory(next, tracks, aspectRatio);
      toast({ title: "Duplicated overlay", type: "success" });
    }
  }

  function handleFreezeFrameAtPlayhead() {
    const clip = timelineData.videoClips.find(
      (c) => currentTime >= c.startTime && currentTime <= c.endTime
    );
    if (!clip) {
      toast({ title: "Place playhead inside a video clip", type: "info" });
      return;
    }
    const freezeDur = 2;
    const freezeClip: VideoClip = {
      ...clip,
      id: `clip-freeze-${Date.now()}`,
      label: `Freeze @ ${currentTime.toFixed(1)}s`,
      startTime: Math.round(currentTime * 100) / 100,
      endTime: Math.round((currentTime + freezeDur) * 100) / 100,
      sourceStart: Math.round(
        (clip.sourceStart + (currentTime - clip.startTime)) * 100
      ) / 100,
      sourceEnd: Math.round(
        (clip.sourceStart + (currentTime - clip.startTime) + 0.08) * 100
      ) / 100,
      speed: 0.25,
      muted: true,
      freezeAtSec: currentTime,
    };
    const next = {
      ...timelineData,
      videoClips: [...timelineData.videoClips, freezeClip],
    };
    setTimelineData(next);
    setSelected({ type: "clip", id: freezeClip.id });
    pushHistory(next, tracks, aspectRatio);
    toast({ title: "Inserted 2s freeze frame clip", type: "success" });
  }

  function handleToggleTrackState(trackKey: string, patch: Partial<TrackState>) {
    setTimelineData((prev) => ({
      ...prev,
      trackStates: {
        ...(prev.trackStates || {}),
        [trackKey]: {
          ...(prev.trackStates?.[trackKey] || {}),
          ...patch,
        },
      },
    }));
  }

  if (loading) {
    return (
      <div className="h-screen bg-[var(--dv-bg)] flex flex-col items-center justify-center gap-3 text-[var(--dv-muted)]">
        <Loader2 className="h-7 w-7 animate-spin text-[#E8913C]" />
        <p className="text-sm font-medium">Loading DeltaV by AIM Studio...</p>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] pt-[env(safe-area-inset-top)] bg-[var(--dv-bg)] text-[var(--dv-text)] flex flex-col overflow-hidden">
      {/* Top Studio Header */}
      <header className="h-13 shrink-0 border-b border-[var(--dv-border)] bg-[var(--dv-header)] px-2 sm:px-4 flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
          <Link href="/dashboard" className="shrink-0">
            <Button variant="ghost" size="icon" title="Back to Dashboard">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div className="hidden md:block shrink-0">
            <DeltaVLogo size="sm" />
          </div>
          <div className="h-4 w-px bg-[var(--dv-border)] hidden md:block shrink-0" />
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="h-8 min-w-0 max-w-[115px] xs:max-w-[150px] sm:max-w-[260px] bg-transparent border-transparent hover:border-[var(--dv-border)] focus:border-[#E8913C]/60 focus:bg-[var(--dv-surface)] font-semibold text-xs sm:text-sm px-1.5 sm:px-2"
          />
          <span className="hidden lg:inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--dv-surface-2)] px-2.5 py-0.5 text-[11px] text-[var(--dv-muted)]">
            {saveStatus === "saving" ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin text-[#E8913C]" />
                Saving...
              </>
            ) : saveStatus === "dirty" ? (
              "Unsaved"
            ) : (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                Saved
              </>
            )}
          </span>
        </div>

        {/* Tablet/Mobile compact view switcher */}
        <div className="flex lg:hidden items-center gap-0.5 rounded-lg bg-[var(--dv-surface)] p-0.5 border border-[var(--dv-border)] shrink-0">
          <button
            onClick={() => setMobilePanel("tools")}
            className={cn(
              "p-1.5 rounded-md cursor-pointer",
              mobilePanel === "tools"
                ? "bg-[#E8913C] text-[#0A0C0E]"
                : "text-[var(--dv-muted)]"
            )}
            title="Tools Drawer"
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setMobilePanel("canvas")}
            className={cn(
              "px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer",
              mobilePanel === "canvas"
                ? "bg-[#EDE7DC] text-[#0A0C0E]"
                : "text-[var(--dv-muted)]"
            )}
          >
            Studio
          </button>
          <button
            onClick={() => setMobilePanel("inspector")}
            className={cn(
              "p-1.5 rounded-md cursor-pointer",
              mobilePanel === "inspector"
                ? "bg-[#E8913C] text-[#0A0C0E]"
                : "text-[var(--dv-muted)]"
            )}
            title="Inspector"
          >
            <PanelRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {allowance && (
            <button
              onClick={() => setActiveTab("export")}
              className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-[var(--dv-border)] bg-[var(--dv-surface)] px-2.5 py-1 text-[11px] font-medium hover:border-violet-500/40 cursor-pointer"
              title={
                allowance.isOwnerOrLifetime
                  ? "Permanent Owner • Lifetime Access"
                  : `Resets at ${allowance.resetTimeLabel}`
              }
            >
              {allowance.isOwnerOrLifetime ? (
                <span className="text-emerald-400 font-semibold">
                  Owner • Lifetime
                </span>
              ) : allowance.isPaid ? (
                <span className="text-violet-400">{allowance.planLabel}</span>
              ) : (
                <span>
                  {allowance.dailyExportsRemaining}/{allowance.dailyExportsLimit}{" "}
                  exports ({allowance.timezoneShort})
                </span>
              )}
            </button>
          )}
          <ThemeToggle />
          {(rightPanelCollapsed || expandedPreview || rightPanelWidth !== 320) && (
            <Button
              size="sm"
              variant="ghost"
              className="hidden lg:inline-flex text-[11px]"
              onClick={restoreStudioLayout}
              title="Restore default studio panel layout"
            >
              Restore Layout
            </Button>
          )}
          <Button
            size="icon"
            variant="ghost"
            className="hidden lg:inline-flex"
            title={rightPanelCollapsed ? "Open Inspector Panel" : "Collapse Inspector Panel"}
            onClick={toggleRightPanelCollapsed}
          >
            <PanelRight className="h-4 w-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            title="Keyboard shortcuts (?)"
            onClick={() => setShortcutsOpen((o) => !o)}
          >
            <HelpCircle className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="hidden sm:inline-flex"
            onClick={() => setActiveTab("ai")}
          >
            <Sliders className="h-3.5 w-3.5" /> AI Tools
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setActiveTab("export");
              setMobilePanel("tools");
            }}
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden xs:inline sm:inline">Export</span>
          </Button>
        </div>
      </header>

      {/* Main 3-Column Studio */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <div
          className={cn(
            "min-h-0 overflow-hidden",
            expandedPreview ? "lg:hidden" : "lg:flex",
            mobilePanel === "tools" ? "flex w-full" : "hidden"
          )}
        >
          <LeftSidebarPanels
            projectId={projectId}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            textOverlays={timelineData.textOverlays}
            selectedText={
              selected?.type === "text"
                ? timelineData.textOverlays.find((t) => t.id === selected.id) || null
                : null
            }
            onUpdateTextOverlay={(id, patch) =>
              setTimelineData((prev) => ({
                ...prev,
                textOverlays: prev.textOverlays.map((t) =>
                  t.id === id ? { ...t, ...patch } : t
                ),
              }))
            }
            onOpenCaptionsHub={() => setActiveTab("subtitles")}
            mediaAssets={mediaAssets}
            onOpenUploadModal={() => setUploadOpen(true)}
            onAudioAssetUploaded={(asset) =>
              setMediaAssets((prev) => [...prev, asset])
            }
            tracks={tracks}
            activeTrackId={activeTrack?.id || null}
            onSelectTrack={(id) => setActiveTrackId(id)}
            onTracksUpdated={(nextTracks, activeCode) => {
              setTracks(nextTracks);
              if (activeCode) {
                const match = nextTracks.find(
                  (t) => t.languageCode === activeCode
                );
                if (match) setActiveTrackId(match.id);
              } else if (!activeTrackId && nextTracks[0]) {
                setActiveTrackId(nextTracks[0].id);
              }
            }}
            onSegmentsChange={(trackId, segments) => {
              dirtyTrackIdsRef.current.add(trackId);
              const nextTracks = tracks.map((t) =>
                t.id === trackId ? { ...t, segments } : t
              );
              setTracks(nextTracks);
            }}
            currentTime={currentTime}
            durationSec={durationSec}
            onSeek={seekTo}
            initialTranscript={initialTranscript}
            onAddTextOverlay={(ov) => {
              const next = {
                ...timelineData,
                textOverlays: [...timelineData.textOverlays, ov],
              };
              setTimelineData(next);
              setSelected({ type: "text", id: ov.id });
              pushHistory(next, tracks, aspectRatio);
            }}
            subtitleStyle={activeStyle}
            onUpdateSubtitleStyle={updateSubtitleStyle}
            activePresetId={subtitlePresetId}
            customTemplates={customTemplates}
            onApplyTemplate={applyTemplate}
            onSaveCustomTemplate={saveCustomTemplate}
            audioClips={timelineData.audioClips}
            audioEnhancement={timelineData.audioEnhancement}
            onUpdateAudioEnhancement={(
              patch: Partial<AudioEnhancementSettings>
            ) => {
              const next = {
                ...timelineData,
                audioEnhancement: {
                  ...timelineData.audioEnhancement,
                  ...patch,
                },
              };
              setTimelineData(next);
            }}
            onAddAudioClip={(clip: AudioClip) => {
              const next = {
                ...timelineData,
                audioClips: [...timelineData.audioClips, clip],
              };
              setTimelineData(next);
              setSelected({ type: "audio", id: clip.id });
              pushHistory(next, tracks, aspectRatio);
            }}
            colorAdjustments={timelineData.colorAdjustments}
            onUpdateColorAdjustments={(patch: Partial<ColorAdjustments>) => {
              setTimelineData((prev) => ({
                ...prev,
                colorAdjustments: { ...prev.colorAdjustments, ...patch },
              }));
            }}
            onAddEffect={(eff: EffectClip) => {
              const next = {
                ...timelineData,
                effects: [...timelineData.effects, eff],
              };
              setTimelineData(next);
              setSelected({ type: "effect", id: eff.id });
              pushHistory(next, tracks, aspectRatio);
            }}
            transitions={timelineData.transitions || []}
            onAddTransition={(tr: TransitionClip) => {
              const next = {
                ...timelineData,
                transitions: [...(timelineData.transitions || []), tr],
              };
              setTimelineData(next);
              pushHistory(next, tracks, aspectRatio);
            }}
            aiMetadata={aiMetadata}
            onAIMetadataUpdate={setAIMetadata}
            onApplySilenceCuts={applySilenceCuts}
            onCreateShortFromHighlight={(start, end, clipTitle) => {
              if (!primaryVideo) return;
              const shortClip: VideoClip = {
                id: `short-${Date.now()}`,
                mediaAssetId: primaryVideo.id,
                label: clipTitle,
                startTime: 0,
                endTime: Math.max(1, Math.round((end - start) * 100) / 100),
                sourceStart: start,
                sourceEnd: end,
                speed: 1,
                volume: 1,
                muted: false,
              };
              const nextTimeline = { ...timelineData, videoClips: [shortClip] };
              setAspectRatio("9:16");
              setTimelineData(nextTimeline);
              seekTo(0);
              pushHistory(nextTimeline, tracks, "9:16");
              toast({
                title: `Created 9:16 Short: ${clipTitle}`,
                type: "success",
              });
            }}
            aspectRatio={aspectRatio}
            onAspectRatioChange={(r) => {
              setAspectRatio(r);
              pushHistory(timelineData, tracks, r);
            }}
            brandKits={brandKits}
            activeBrandKitId={timelineData.brandKitId}
            showBrandLogo={Boolean(timelineData.showBrandLogo)}
            onApplyBrandKit={(kit) => {
              const next = {
                ...timelineData,
                brandKitId: kit.id,
                showBrandLogo: true,
              };
              setTimelineData(next);
              updateSubtitleStyle({
                fontFamily: kit.fontFamily,
                highlightColor: kit.accentColor,
              });
              toast({ title: `Applied Brand Kit "${kit.name}"`, type: "success" });
            }}
            onToggleBrandLogo={(v) =>
              setTimelineData((prev) => ({ ...prev, showBrandLogo: v }))
            }
            exportJobs={exportJobs}
            onExportJobUpdate={(job) =>
              setExportJobs((prev) => {
                const exists = prev.some((j) => j.id === job.id);
                return exists
                  ? prev.map((j) => (j.id === job.id ? job : j))
                  : [job, ...prev];
              })
            }
            isPaidUser={isPaidUser}
            allowance={allowance}
            onAllowanceRefresh={refreshAllowance}
            onAddBeatMarkers={handleAddBeatMarkers}
            onDeleteMediaAsset={(assetId) =>
              setMediaAssets((prev) => prev.filter((a) => a.id !== assetId))
            }
            onImageAssetUploaded={(asset) =>
              setMediaAssets((prev) => [asset, ...prev])
            }
          />
        </div>

        <div
          className={cn(
            "flex-1 flex-col min-w-0 min-h-0 overflow-hidden",
            mobilePanel === "canvas" ? "flex" : "hidden lg:flex"
          )}
        >
          <VideoPreviewCanvas
            compositionProps={{
              videoSrc,
              clips: timelineData.videoClips,
              audioClips: timelineData.audioClips,
              segments: activeSegments,
              subtitleStyle: activeStyle,
              textOverlays: timelineData.textOverlays,
              effects: timelineData.effects,
              transitions: timelineData.transitions || [],
              colorAdjustments: timelineData.colorAdjustments,
              reframe: timelineData.reframe,
              brandBadgeText: activeBrandKit?.name || "DeltaV by AIM",
              showBrandLogo: Boolean(timelineData.showBrandLogo),
              showSubtitles,
              trackStates: timelineData.trackStates || {},
            }}
            aspectRatio={aspectRatio}
            onAspectRatioChange={(r) => {
              setAspectRatio(r);
              pushHistory(timelineData, tracks, r);
            }}
            durationSec={durationSec}
            fps={fps}
            currentTime={currentTime}
            isPlaying={isPlaying}
            onTimeUpdate={setCurrentTime}
            onPlayStateChange={setIsPlaying}
            showSubtitles={showSubtitles}
            onToggleSubtitles={() => setShowSubtitles((s) => !s)}
            seekSignal={seekSignal}
            selected={selected}
            onSelect={setSelected}
            onUpdateTextOverlay={(id, patch, commit) => {
              setTimelineData((prev) => {
                const next = {
                  ...prev,
                  textOverlays: prev.textOverlays.map((t) =>
                    t.id === id ? { ...t, ...patch } : t
                  ),
                };
                if (commit) pushHistory(next, tracks, aspectRatio);
                return next;
              });
            }}
            onDuplicateOverlay={(id) => {
              const ov = timelineData.textOverlays.find((t) => t.id === id);
              if (!ov) return;
              const copy = {
                ...ov,
                id: `ov-dup-${Date.now()}`,
                xPercent: Math.min(90, ov.xPercent + 6),
                yPercent: Math.min(90, ov.yPercent + 6),
                zIndex: (ov.zIndex ?? 0) + 1,
              };
              const next = {
                ...timelineData,
                textOverlays: [...timelineData.textOverlays, copy],
              };
              setTimelineData(next);
              setSelected({ type: "text", id: copy.id });
              pushHistory(next, tracks, aspectRatio);
            }}
            onDeleteOverlay={(id) => {
              const next = {
                ...timelineData,
                textOverlays: timelineData.textOverlays.filter((t) => t.id !== id),
              };
              setTimelineData(next);
              if (selected?.type === "text" && selected.id === id) setSelected(null);
              pushHistory(next, tracks, aspectRatio);
            }}
            onBringForward={(id) => {
              setTimelineData((prev) => {
                const maxZ = Math.max(
                  0,
                  ...prev.textOverlays.map((t) => t.zIndex ?? 0)
                );
                const next = {
                  ...prev,
                  textOverlays: prev.textOverlays.map((t) =>
                    t.id === id ? { ...t, zIndex: maxZ + 1 } : t
                  ),
                };
                pushHistory(next, tracks, aspectRatio);
                return next;
              });
            }}
            onSendBackward={(id) => {
              setTimelineData((prev) => {
                const minZ = Math.min(
                  0,
                  ...prev.textOverlays.map((t) => t.zIndex ?? 0)
                );
                const next = {
                  ...prev,
                  textOverlays: prev.textOverlays.map((t) =>
                    t.id === id ? { ...t, zIndex: minZ - 1 } : t
                  ),
                };
                pushHistory(next, tracks, aspectRatio);
                return next;
              });
            }}
            onUpdateSubtitleStyle={updateSubtitleStyle}
            expandedPreview={expandedPreview}
            onToggleExpandPreview={() => setExpandedPreview((v) => !v)}
          />

          <MultitrackTimeline
            durationSec={durationSec}
            currentTime={currentTime}
            onSeek={seekTo}
            videoClips={timelineData.videoClips}
            audioClips={timelineData.audioClips}
            waveform={primaryVideo?.waveform || []}
            segments={activeSegments}
            textOverlays={timelineData.textOverlays}
            effects={timelineData.effects}
            silences={aiMetadata.silences || []}
            selected={selected}
            onSelect={setSelected}
            onUpdateVideoClip={(clipId, patch) => {
              setTimelineData((prev) => ({
                ...prev,
                videoClips: prev.videoClips.map((c) =>
                  c.id === clipId ? { ...c, ...patch } : c
                ),
              }));
            }}
            onUpdateAudioClip={(clipId, patch) => {
              setTimelineData((prev) => ({
                ...prev,
                audioClips: prev.audioClips.map((a) =>
                  a.id === clipId ? { ...a, ...patch } : a
                ),
              }));
            }}
            onUpdateTextOverlay={(id, patch) => {
              setTimelineData((prev) => ({
                ...prev,
                textOverlays: prev.textOverlays.map((t) =>
                  t.id === id ? { ...t, ...patch } : t
                ),
              }));
            }}
            onUpdateEffectClip={(id, patch) => {
              setTimelineData((prev) => ({
                ...prev,
                effects: prev.effects.map((e) =>
                  e.id === id ? { ...e, ...patch } : e
                ),
              }));
            }}
            onUpdateSegmentTiming={(segId, startTime, endTime) => {
              if (!activeTrack) return;
              dirtyTrackIdsRef.current.add(activeTrack.id);
              setTracks((prev) =>
                prev.map((t) =>
                  t.id === activeTrack.id
                    ? {
                      ...t,
                      segments: t.segments.map((s) =>
                        s.id === segId ? { ...s, startTime, endTime } : s
                      ),
                    }
                    : t
                )
              );
            }}
            onSplitAtPlayhead={handleSplitAtPlayhead}
            onDeleteSelected={handleDeleteSelected}
            onDuplicateSelected={handleDuplicateSelected}
            onFreezeFrameAtPlayhead={handleFreezeFrameAtPlayhead}
            transitions={timelineData.transitions || []}
            onUpsertTransition={handleUpsertTransition}
            onApplyTransitionAll={handleApplyTransitionAll}
            onRemoveTransition={handleRemoveTransition}
            onSplitClipAt={handleSplitClipAt}
            onCopyClip={handleCopyClip}
            onPasteClip={handlePasteClip}
            hasCopiedClip={Boolean(copiedClip)}
            onDetachAudioFromClip={handleDetachAudioFromClip}
            markers={timelineData.markers || []}
            trackStates={timelineData.trackStates || {}}
            onToggleTrackState={handleToggleTrackState}
            onAddMarker={(timeSec) => {
              const marker: TimelineMarker = {
                id: `mrk-${Date.now()}`,
                timeSec: Math.round(timeSec * 100) / 100,
                label: `Marker`,
                kind: "marker",
              };
              const next = {
                ...timelineData,
                markers: [...(timelineData.markers || []), marker],
              };
              setTimelineData(next);
              pushHistory(next, tracks, aspectRatio);
            }}
            onRemoveMarker={(markerId) => {
              setTimelineData((prev) => ({
                ...prev,
                markers: (prev.markers || []).filter((m) => m.id !== markerId),
              }));
            }}
            canUndo={historyIndex > 0}
            canRedo={historyIndex < history.length - 1}
            onUndo={handleUndo}
            onRedo={handleRedo}
          />
        </div>

        {!rightPanelCollapsed && !expandedPreview && (
          <div
            onPointerDown={startRightPanelResize}
            title="Drag to resize inspector panel"
            className="hidden lg:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-transparent hover:bg-[var(--dv-amber)]/40 transition-colors"
          >
            <div className="h-10 w-0.5 rounded-full bg-[var(--dv-border-strong)]" />
          </div>
        )}

        <div
          style={{
            width: rightPanelCollapsed || expandedPreview ? undefined : rightPanelWidth,
          }}
          className={cn(
            "min-h-0 overflow-hidden shrink-0",
            rightPanelCollapsed || expandedPreview ? "lg:hidden" : "lg:flex",
            mobilePanel === "inspector" ? "flex w-full" : "hidden"
          )}
        >
          <RightInspectorPanel
            selected={selected}
            videoClips={timelineData.videoClips}
            audioClips={timelineData.audioClips}
            textOverlays={timelineData.textOverlays}
            effects={timelineData.effects}
            colorAdjustments={timelineData.colorAdjustments}
            currentTime={currentTime}
            onSeek={seekTo}
            onOpenCaptionsHub={() => setActiveTab("subtitles")}
            onUpdateVideoClip={(id, patch) =>
              setTimelineData((prev) => ({
                ...prev,
                videoClips: prev.videoClips.map((c) =>
                  c.id === id ? { ...c, ...patch } : c
                ),
              }))
            }
            onUpdateAudioClip={(id, patch) =>
              setTimelineData((prev) => ({
                ...prev,
                audioClips: prev.audioClips.map((a) =>
                  a.id === id ? { ...a, ...patch } : a
                ),
              }))
            }
            onUpdateTextOverlay={(id, patch) =>
              setTimelineData((prev) => ({
                ...prev,
                textOverlays: prev.textOverlays.map((t) =>
                  t.id === id ? { ...t, ...patch } : t
                ),
              }))
            }
            onUpdateEffect={(id, patch) =>
              setTimelineData((prev) => ({
                ...prev,
                effects: prev.effects.map((e) =>
                  e.id === id ? { ...e, ...patch } : e
                ),
              }))
            }
            onUpdateColorAdjustments={(patch) =>
              setTimelineData((prev) => ({
                ...prev,
                colorAdjustments: { ...prev.colorAdjustments, ...patch },
              }))
            }
          />
        </div>
      </div>

      {/* One-Handed Mobile Bottom Navigation Bar */}
      <nav className="lg:hidden shrink-0 border-t border-[var(--dv-border)] bg-[var(--dv-header)] px-1 py-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] grid grid-cols-6 gap-0.5 text-[10px]">
        {(
          [
            { id: "canvas", label: "Studio", tab: null },
            { id: "tools", label: "Media", tab: "media" as EditorSidebarTab },
            { id: "tools", label: "Captions", tab: "subtitles" as EditorSidebarTab },
            { id: "tools", label: "Overlays", tab: "stickers" as EditorSidebarTab },
            { id: "inspector", label: "Inspect", tab: null },
            { id: "tools", label: "Export", tab: "export" as EditorSidebarTab },
          ] as const
        ).map((item) => {
          const isActive =
            item.id === "canvas"
              ? mobilePanel === "canvas"
              : item.id === "inspector"
              ? mobilePanel === "inspector"
              : mobilePanel === "tools" && activeTab === item.tab;
          return (
            <button
              key={item.label}
              onClick={() => {
                if (item.tab) setActiveTab(item.tab);
                setMobilePanel(item.id);
              }}
              className={cn(
                "min-h-[42px] flex flex-col items-center justify-center rounded-md px-1 font-medium cursor-pointer transition-colors",
                isActive
                  ? "bg-[#E8913C]/15 text-[#E8913C]"
                  : "text-[var(--dv-muted)]"
              )}
            >
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <VideoUploadModal
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        projectId={projectId}
        onUploaded={() => {
          void loadProject();
        }}
      />

      {shortcutsOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShortcutsOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[var(--dv-text)]">
                Studio Keyboard Shortcuts
              </h3>
              <button
                onClick={() => setShortcutsOpen(false)}
                className="text-[var(--dv-muted)] hover:text-[var(--dv-text)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                { key: "Space", desc: "Play / Pause" },
                { key: "S", desc: "Split at playhead" },
                { key: "Del / Backspace", desc: "Delete selected" },
                { key: "Ctrl + Z", desc: "Undo" },
                { key: "Ctrl + Shift + Z", desc: "Redo" },
                { key: "?", desc: "Toggle shortcuts" },
              ].map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between rounded-lg border border-[var(--dv-border)] bg-[var(--dv-bg)] px-2.5 py-2"
                >
                  <span className="text-[var(--dv-muted)]">{item.desc}</span>
                  <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--dv-surface-2)] text-[var(--dv-text)]">
                    {item.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
