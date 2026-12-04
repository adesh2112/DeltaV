"use client";

import React, { useRef, useState } from "react";
import {
  ArrowRightLeft,
  BookmarkPlus,
  Captions,
  Copy,
  Eye,
  EyeOff,
  Film,
  Hand,
  Link2,
  Link2Off,
  Lock,
  Magnet,
  Maximize2,
  MousePointer2,
  Music,
  Redo2,
  Scissors,
  Snowflake,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  AudioClip,
  EffectClip,
  SilenceInterval,
  SubtitleSegmentDTO,
  TextOverlay,
  TimelineMarker,
  TrackState,
  TransitionClip,
  TransitionType,
  VideoClip,
} from "@/lib/types";
import { SelectedElement } from "./types";
import { cn, formatDuration } from "@/lib/utils";

const TRANSITION_OPTIONS: Array<{ type: TransitionType; label: string }> = [
  { type: "none", label: "None" },
  { type: "dissolve", label: "Cross Dissolve" },
  { type: "fade", label: "Fade" },
  { type: "fade-black", label: "Fade Black" },
  { type: "fade-white", label: "Fade White" },
  { type: "zoom-in", label: "Zoom In" },
  { type: "zoom-out", label: "Zoom Out" },
  { type: "slide-left", label: "Slide Left" },
  { type: "slide-right", label: "Slide Right" },
  { type: "wipe", label: "Wipe" },
  { type: "blur", label: "Blur" },
  { type: "spin", label: "Spin" },
  { type: "push", label: "Push" },
];

export function MultitrackTimeline({
  durationSec,
  currentTime,
  onSeek,
  videoClips,
  audioClips,
  waveform,
  segments,
  textOverlays,
  effects,
  transitions = [],
  silences,
  markers = [],
  trackStates = {},
  onToggleTrackState,
  onAddMarker,
  onRemoveMarker,
  onDuplicateSelected,
  onFreezeFrameAtPlayhead,
  onUpsertTransition,
  onApplyTransitionAll,
  onRemoveTransition,
  onSplitClipAt,
  onCopyClip,
  onPasteClip,
  hasCopiedClip = false,
  onDetachAudioFromClip,
  selected,
  onSelect,
  onUpdateVideoClip,
  onUpdateAudioClip,
  onUpdateSegmentTiming,
  onUpdateTextOverlay,
  onUpdateEffectClip,
  onSplitAtPlayhead,
  onDeleteSelected,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: {
  durationSec: number;
  currentTime: number;
  onSeek: (timeSec: number) => void;
  videoClips: VideoClip[];
  audioClips: AudioClip[];
  waveform: number[];
  segments: SubtitleSegmentDTO[];
  textOverlays: TextOverlay[];
  effects: EffectClip[];
  transitions?: TransitionClip[];
  silences: SilenceInterval[];
  markers?: TimelineMarker[];
  trackStates?: Record<string, TrackState>;
  onToggleTrackState?: (trackKey: string, patch: Partial<TrackState>) => void;
  onAddMarker?: (timeSec: number) => void;
  onRemoveMarker?: (markerId: string) => void;
  onDuplicateSelected?: () => void;
  onFreezeFrameAtPlayhead?: () => void;
  onUpsertTransition?: (
    fromClipId: string,
    toClipId: string,
    atTime: number,
    type: TransitionType,
    durationSec: number
  ) => void;
  onApplyTransitionAll?: (type: TransitionType, durationSec: number) => void;
  onRemoveTransition?: (transitionId: string) => void;
  onSplitClipAt?: (clipId: string, atTime: number) => void;
  onCopyClip?: (clipId: string) => void;
  onPasteClip?: () => void;
  hasCopiedClip?: boolean;
  onDetachAudioFromClip?: (clipId: string) => void;
  selected: SelectedElement;
  onSelect: (el: SelectedElement) => void;
  onUpdateVideoClip: (clipId: string, patch: Partial<VideoClip>) => void;
  onUpdateAudioClip?: (clipId: string, patch: Partial<AudioClip>) => void;
  onUpdateSegmentTiming: (
    segId: string,
    startTime: number,
    endTime: number
  ) => void;
  onUpdateTextOverlay?: (id: string, patch: Partial<TextOverlay>) => void;
  onUpdateEffectClip?: (id: string, patch: Partial<EffectClip>) => void;
  onSplitAtPlayhead: () => void;
  onDeleteSelected: (ripple?: boolean) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}) {
  const [pxPerSec, setPxPerSec] = useState(44);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [rippleEnabled, setRippleEnabled] = useState(true);
  const [linkedAV, setLinkedAV] = useState(true);
  const [toolMode, setToolMode] = useState<"select" | "razor" | "pan">("select");
  const [openSeam, setOpenSeam] = useState<{
    fromClipId: string;
    toClipId: string;
    atTime: number;
  } | null>(null);
  const [clipMenu, setClipMenu] = useState<{
    clipId: string;
    x: number;
    y: number;
  } | null>(null);
  const trackAreaRef = useRef<HTMLDivElement>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pinchDistRef = useRef<{ dist: number; origPx: number } | null>(null);

  const safeDuration = Math.max(10, durationSec || 10);
  const timelineWidth = Math.max(700, Math.ceil(safeDuration * pxPerSec));
  const sortedClips = [...videoClips].sort((a, b) => a.startTime - b.startTime);

  const activeSeamTransition = openSeam
    ? transitions.find(
        (t) =>
          t.fromClipId === openSeam.fromClipId ||
          Math.abs(t.atTime - openSeam.atTime) < 0.35
      )
    : undefined;

  function snapTime(candidate: number): number {
    if (!snapEnabled) return candidate;
    const targets = [0, currentTime, ...markers.map((m) => m.timeSec)];
    for (const target of targets) {
      if (Math.abs(candidate - target) < 0.16) {
        return target;
      }
    }
    return candidate;
  }

  function timeFromClientX(clientX: number): number {
    const el = trackAreaRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left + el.scrollLeft;
    return Math.max(0, Math.min(safeDuration, x / pxPerSec));
  }

  function handleRulerPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    onSeek(timeFromClientX(e.clientX));
    const onMove = (mv: PointerEvent) => {
      onSeek(timeFromClientX(mv.clientX));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function startSegmentDrag(
    e: React.PointerEvent,
    seg: SubtitleSegmentDTO,
    mode: "move" | "left" | "right"
  ) {
    e.stopPropagation();
    const startX = e.clientX;
    const origStart = seg.startTime;
    const origEnd = seg.endTime;
    const dur = origEnd - origStart;

    const onMove = (mv: PointerEvent) => {
      const dt = (mv.clientX - startX) / pxPerSec;
      if (mode === "move") {
        const nextStart = Math.max(0, Math.min(safeDuration - dur, origStart + dt));
        onUpdateSegmentTiming(
          seg.id,
          Math.round(nextStart * 100) / 100,
          Math.round((nextStart + dur) * 100) / 100
        );
      } else if (mode === "left") {
        const nextStart = Math.max(0, Math.min(origEnd - 0.2, origStart + dt));
        onUpdateSegmentTiming(seg.id, Math.round(nextStart * 100) / 100, origEnd);
      } else {
        const nextEnd = Math.max(origStart + 0.2, Math.min(safeDuration, origEnd + dt));
        onUpdateSegmentTiming(seg.id, origStart, Math.round(nextEnd * 100) / 100);
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function startRangeDrag(
    e: React.PointerEvent,
    origStart: number,
    origEnd: number,
    mode: "move" | "left" | "right",
    onPatch: (startTime: number, endTime: number) => void
  ) {
    e.stopPropagation();
    const startX = e.clientX;
    const dur = Math.max(0.25, origEnd - origStart);

    const onMove = (mv: PointerEvent) => {
      const dt = (mv.clientX - startX) / pxPerSec;
      if (mode === "move") {
        const nextStart = Math.max(0, Math.min(safeDuration - dur, origStart + dt));
        onPatch(
          Math.round(nextStart * 100) / 100,
          Math.round((nextStart + dur) * 100) / 100
        );
      } else if (mode === "left") {
        const nextStart = Math.max(0, Math.min(origEnd - 0.25, origStart + dt));
        onPatch(Math.round(nextStart * 100) / 100, origEnd);
      } else {
        const nextEnd = Math.max(
          origStart + 0.25,
          Math.min(safeDuration, origEnd + dt)
        );
        onPatch(origStart, Math.round(nextEnd * 100) / 100);
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function startClipDrag(
    e: React.PointerEvent,
    clip: VideoClip,
    mode: "move" | "left" | "right"
  ) {
    if (trackStates.video?.locked) return;
    e.stopPropagation();
    const startX = e.clientX;
    const origStart = clip.startTime;
    const origEnd = clip.endTime;
    const origSourceStart = clip.sourceStart;
    const origSourceEnd = clip.sourceEnd;
    const dur = Math.max(0.3, origEnd - origStart);

    const onMove = (mv: PointerEvent) => {
      const dt = (mv.clientX - startX) / pxPerSec;
      if (mode === "move") {
        const nextStart = snapTime(
          Math.max(0, Math.min(safeDuration - dur, origStart + dt))
        );
        onUpdateVideoClip(clip.id, {
          startTime: Math.round(nextStart * 100) / 100,
          endTime: Math.round((nextStart + dur) * 100) / 100,
        });
      } else if (mode === "left") {
        const maxDelta = origEnd - origStart - 0.3;
        const clampedDt = Math.max(-origSourceStart, Math.min(maxDelta, dt));
        onUpdateVideoClip(clip.id, {
          startTime: Math.max(0, Math.round((origStart + clampedDt) * 100) / 100),
          sourceStart: Math.max(
            0,
            Math.round((origSourceStart + clampedDt) * 100) / 100
          ),
        });
      } else {
        const minEnd = origStart + 0.3;
        const nextEnd = Math.max(minEnd, Math.min(safeDuration, origEnd + dt));
        const deltaEnd = nextEnd - origEnd;
        onUpdateVideoClip(clip.id, {
          endTime: Math.round(nextEnd * 100) / 100,
          sourceEnd: Math.max(
            origSourceStart + 0.3,
            Math.round((origSourceEnd + deltaEnd) * 100) / 100
          ),
        });
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  const tickStep = pxPerSec < 25 ? 5 : pxPerSec < 50 ? 2 : 1;
  const ticks: number[] = [];
  for (let t = 0; t <= safeDuration; t += tickStep) {
    ticks.push(t);
  }

  return (
    <div className="h-[235px] sm:h-[255px] border-t border-[var(--dv-border)] bg-[var(--dv-bg-alt)] text-[var(--dv-text)] flex flex-col select-none">
      {/* Timeline Action Toolbar */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--dv-border)] bg-[var(--dv-surface)] px-3 py-1.5">
        <div className="flex items-center gap-1">
          <button
            onClick={onUndo}
            disabled={!canUndo}
            className="rounded-md p-1.5 text-[var(--dv-text-soft)] hover:bg-[var(--dv-hover)] hover:text-[var(--dv-text)] disabled:opacity-30 cursor-pointer"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            className="rounded-md p-1.5 text-[var(--dv-text-soft)] hover:bg-[var(--dv-hover)] hover:text-[var(--dv-text)] disabled:opacity-30 cursor-pointer"
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1.5 h-4 w-px bg-[var(--dv-border)]" />

          <button
            onClick={() => setToolMode("select")}
            className={cn(
              "p-1.5 rounded-md cursor-pointer",
              toolMode === "select" ? "bg-[var(--dv-text)] text-[var(--dv-bg)]" : "text-[var(--dv-text-soft)] hover:text-[var(--dv-text)]"
            )}
            title="Selection Tool"
          >
            <MousePointer2 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setToolMode(toolMode === "razor" ? "select" : "razor")}
            className={cn(
              "p-1.5 rounded-md cursor-pointer",
              toolMode === "razor" ? "bg-[var(--dv-amber)] text-white" : "text-[var(--dv-text-soft)] hover:text-[var(--dv-text)]"
            )}
            title="Razor Tool (click clip to split)"
          >
            <Scissors className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setToolMode(toolMode === "pan" ? "select" : "pan")}
            className={cn(
              "hidden sm:inline-flex p-1.5 rounded-md cursor-pointer",
              toolMode === "pan" ? "bg-[var(--dv-text)] text-[var(--dv-bg)]" : "text-[var(--dv-text-soft)] hover:text-[var(--dv-text)]"
            )}
            title="Hand / Pan Tool"
          >
            <Hand className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1 h-4 w-px bg-[var(--dv-border)]" />

          <button
            onClick={onSplitAtPlayhead}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--dv-text)] hover:bg-[var(--dv-hover)] cursor-pointer"
            title="Split video clip at playhead (S)"
          >
            <Scissors className="h-3.5 w-3.5 text-[var(--dv-amber)]" />
            <span>Split</span>
          </button>

          {onDuplicateSelected && (
            <button
              onClick={onDuplicateSelected}
              disabled={!selected}
              className="hidden sm:inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--dv-text-soft)] hover:bg-[var(--dv-hover)] hover:text-[var(--dv-text)] disabled:opacity-30 cursor-pointer"
              title="Duplicate selected clip"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          )}

          {onFreezeFrameAtPlayhead && (
            <button
              onClick={onFreezeFrameAtPlayhead}
              className="hidden md:inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--dv-text-soft)] hover:bg-[var(--dv-hover)] hover:text-[var(--dv-text)] cursor-pointer"
              title="Insert 2s freeze frame at playhead"
            >
              <Snowflake className="h-3.5 w-3.5 text-sky-500" />
            </button>
          )}

          {onAddMarker && (
            <button
              onClick={() => onAddMarker(currentTime)}
              className="hidden sm:inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--dv-text-soft)] hover:bg-[var(--dv-hover)] hover:text-[var(--dv-text)] cursor-pointer"
              title="Add marker at playhead"
            >
              <BookmarkPlus className="h-3.5 w-3.5 text-amber-500" />
            </button>
          )}

          <button
            onClick={() => setSnapEnabled((s) => !s)}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium cursor-pointer",
              snapEnabled
                ? "bg-[var(--dv-amber)]/15 text-[var(--dv-amber)]"
                : "text-[var(--dv-text-soft)] hover:bg-[var(--dv-hover)]"
            )}
            title="Snap to playhead & markers"
          >
            <Magnet className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={() => setRippleEnabled((r) => !r)}
            className={cn(
              "hidden md:inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold uppercase tracking-wider cursor-pointer",
              rippleEnabled
                ? "bg-[var(--dv-teal)]/20 text-[var(--dv-text)] border border-[var(--dv-teal)]"
                : "text-[var(--dv-text-soft)] hover:bg-[var(--dv-hover)]"
            )}
            title="Toggle Ripple Delete"
          >
            Ripple
          </button>

          <button
            onClick={() => setLinkedAV((l) => !l)}
            className={cn(
              "hidden lg:inline-flex p-1.5 rounded-md cursor-pointer",
              linkedAV ? "text-[var(--dv-amber)]" : "text-[var(--dv-muted)]"
            )}
            title={linkedAV ? "Linked Audio & Video" : "Unlinked Audio & Video"}
          >
            {linkedAV ? <Link2 className="h-3.5 w-3.5" /> : <Link2Off className="h-3.5 w-3.5" />}
          </button>

          <button
            onClick={() => onDeleteSelected(rippleEnabled)}
            disabled={!selected}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--dv-text-soft)] hover:bg-red-500/15 hover:text-red-500 disabled:opacity-30 cursor-pointer"
            title="Delete selected item (Del)"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            onClick={() => {
              const containerW = trackAreaRef.current?.clientWidth || 720;
              setPxPerSec(Math.max(12, Math.min(120, Math.floor((containerW - 32) / safeDuration))));
            }}
            className="hidden sm:inline-flex items-center gap-1 rounded border border-[var(--dv-border)] px-2 py-0.5 text-[10px] text-[var(--dv-text-soft)] hover:text-[var(--dv-text)] cursor-pointer"
            title="Fit timeline to project"
          >
            <Maximize2 className="h-3 w-3" /> Fit
          </button>
          <div className="flex items-center gap-1 rounded-md border border-[var(--dv-border)] bg-[var(--dv-bg)] px-1.5 py-0.5">
            <button
              onClick={() => setPxPerSec((p) => Math.max(12, p - 8))}
              className="p-0.5 text-[var(--dv-text-soft)] hover:text-[var(--dv-text)] cursor-pointer"
              title="Zoom out timeline"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono text-[10px] text-[var(--dv-text-soft)] w-9 text-center">
              {pxPerSec}px
            </span>
            <button
              onClick={() => setPxPerSec((p) => Math.min(120, p + 8))}
              className="p-0.5 text-[var(--dv-text-soft)] hover:text-[var(--dv-text)] cursor-pointer"
              title="Zoom in timeline"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Inline Transition Popover for Adjacent Cut Seam */}
      {openSeam && onUpsertTransition && (
        <div className="relative z-40 border-b border-[#E8913C]/40 bg-[#101317] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#E8913C] mr-1">
              Cut Transition ({openSeam.atTime.toFixed(1)}s):
            </span>
            {TRANSITION_OPTIONS.map((opt) => {
              const curType = activeSeamTransition?.type || "none";
              return (
                <button
                  key={opt.type}
                  onClick={() => {
                    if (opt.type === "none") {
                      if (activeSeamTransition && onRemoveTransition) {
                        onRemoveTransition(activeSeamTransition.id);
                      }
                    } else {
                      onUpsertTransition(
                        openSeam.fromClipId,
                        openSeam.toClipId,
                        openSeam.atTime,
                        opt.type,
                        activeSeamTransition?.durationSec ?? 0.6
                      );
                    }
                  }}
                  className={cn(
                    "rounded px-2 py-0.5 text-[10px] border cursor-pointer",
                    curType === opt.type
                      ? "border-[#E8913C] bg-[#E8913C]/20 text-[#EDE7DC]"
                      : "border-white/10 text-zinc-400 hover:text-white"
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            {activeSeamTransition && (
              <>
                <label className="text-[10px] text-zinc-400 flex items-center gap-1">
                  Dur:
                  <input
                    type="range"
                    min={0.2}
                    max={1.5}
                    step={0.1}
                    value={activeSeamTransition.durationSec}
                    onChange={(e) =>
                      onUpsertTransition(
                        openSeam.fromClipId,
                        openSeam.toClipId,
                        openSeam.atTime,
                        activeSeamTransition.type,
                        Number(e.target.value)
                      )
                    }
                    className="w-16 accent-[#E8913C]"
                  />
                  <span className="font-mono">{activeSeamTransition.durationSec.toFixed(1)}s</span>
                </label>
                {onApplyTransitionAll && sortedClips.length > 2 && (
                  <button
                    onClick={() =>
                      onApplyTransitionAll(
                        activeSeamTransition.type,
                        activeSeamTransition.durationSec
                      )
                    }
                    className="rounded border border-[#E8913C]/50 px-2 py-0.5 text-[10px] text-[#E8913C] hover:bg-[#E8913C]/10 cursor-pointer"
                  >
                    Apply All
                  </button>
                )}
              </>
            )}
            <button
              onClick={() => setOpenSeam(null)}
              className="rounded border border-white/15 px-2 py-0.5 text-[10px] text-zinc-300 cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Track Headers + Scrollable Timeline */}
      <div className="flex flex-1 overflow-hidden">
        {/* Track Labels Column */}
        <div className="w-28 sm:w-40 shrink-0 border-r border-[var(--dv-border)] bg-[var(--dv-surface)] flex flex-col">
          <div className="h-6 border-b border-[var(--dv-border)] px-2.5 flex items-center text-[10px] font-mono text-[var(--dv-muted)]">
            TIMECODE
          </div>
          {[
            { key: "video", label: "Video", icon: Film, color: "text-blue-400", hasAudio: true, hasVis: true },
            { key: "audio", label: "Audio", icon: Music, color: "text-emerald-400", hasAudio: true, hasVis: false },
            { key: "subtitles", label: "Subtitles", icon: Captions, color: "text-[#E8913C]", hasAudio: false, hasVis: true },
            { key: "text", label: "Text", icon: Type, color: "text-amber-400", hasAudio: false, hasVis: true },
            { key: "effects", label: "Effects", icon: Sparkles, color: "text-pink-400", hasAudio: false, hasVis: false },
          ].map((track) => {
            const st = trackStates[track.key] || {};
            return (
              <div
                key={track.key}
                className="flex-1 border-b border-[var(--dv-border)] px-2 flex items-center justify-between gap-1 text-[11px] font-medium text-[var(--dv-text)]"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <track.icon className={cn("h-3.5 w-3.5 shrink-0", track.color)} />
                  <span className="truncate">{track.label}</span>
                </div>
                {onToggleTrackState && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    {track.hasAudio && (
                      <button
                        onClick={() =>
                          onToggleTrackState(track.key, { muted: !st.muted })
                        }
                        title={st.muted ? "Unmute track" : "Mute track"}
                        className={cn(
                          "p-0.5 rounded hover:bg-[var(--dv-hover)] cursor-pointer",
                          st.muted ? "text-red-500" : "text-[var(--dv-muted)]"
                        )}
                      >
                        {st.muted ? (
                          <VolumeX className="h-3 w-3" />
                        ) : (
                          <Volume2 className="h-3 w-3" />
                        )}
                      </button>
                    )}
                    {track.hasVis && (
                      <button
                        onClick={() =>
                          onToggleTrackState(track.key, {
                            hidden: !st.hidden,
                          })
                        }
                        title={st.hidden ? "Show track" : "Hide track"}
                        className={cn(
                          "p-0.5 rounded hover:bg-[var(--dv-hover)] cursor-pointer",
                          st.hidden ? "text-amber-500" : "text-[var(--dv-muted)]"
                        )}
                      >
                        {st.hidden ? (
                          <EyeOff className="h-3 w-3" />
                        ) : (
                          <Eye className="h-3 w-3" />
                        )}
                      </button>
                    )}
                    <button
                      onClick={() =>
                        onToggleTrackState(track.key, { locked: !st.locked })
                      }
                      title={st.locked ? "Unlock track" : "Lock track"}
                      className={cn(
                        "p-0.5 rounded hover:bg-[var(--dv-hover)] cursor-pointer",
                        st.locked ? "text-[var(--dv-amber)]" : "text-[var(--dv-muted)]"
                      )}
                    >
                      {st.locked ? (
                        <Lock className="h-3 w-3" />
                      ) : (
                        <Unlock className="h-3 w-3" />
                      )}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Scrollable Tracks Canvas (supports Pinch-to-Zoom & Pan) */}
        <div
          ref={trackAreaRef}
          onTouchStart={(e) => {
            if (e.touches.length === 2) {
              const d = Math.hypot(
                e.touches[1].clientX - e.touches[0].clientX,
                e.touches[1].clientY - e.touches[0].clientY
              );
              pinchDistRef.current = { dist: Math.max(10, d), origPx: pxPerSec };
            }
          }}
          onTouchMove={(e) => {
            if (e.touches.length === 2 && pinchDistRef.current) {
              const d = Math.hypot(
                e.touches[1].clientX - e.touches[0].clientX,
                e.touches[1].clientY - e.touches[0].clientY
              );
              const nextPx = Math.round(
                pinchDistRef.current.origPx * (d / pinchDistRef.current.dist)
              );
              setPxPerSec(Math.max(12, Math.min(120, nextPx)));
            }
          }}
          onTouchEnd={() => {
            pinchDistRef.current = null;
          }}
          onPointerDown={(e) => {
            setClipMenu(null);
            if (toolMode === "pan" && trackAreaRef.current) {
              const startX = e.clientX;
              const startScroll = trackAreaRef.current.scrollLeft;
              const onMove = (mv: PointerEvent) => {
                if (trackAreaRef.current) {
                  trackAreaRef.current.scrollLeft = startScroll - (mv.clientX - startX);
                }
              };
              const onUp = () => {
                window.removeEventListener("pointermove", onMove);
                window.removeEventListener("pointerup", onUp);
              };
              window.addEventListener("pointermove", onMove);
              window.addEventListener("pointerup", onUp);
            }
          }}
          className={cn(
            "relative flex-1 overflow-x-auto overflow-y-hidden bg-[var(--dv-bg)]",
            toolMode === "pan" && "cursor-grab active:cursor-grabbing"
          )}
        >
          <div
            style={{ width: timelineWidth }}
            className="relative h-full flex flex-col"
          >
            {/* Ruler */}
            <div
              onPointerDown={handleRulerPointerDown}
              className="relative h-6 border-b border-[var(--dv-border)] bg-[var(--dv-surface)] cursor-ew-resize"
            >
              {ticks.map((t) => (
                <div
                  key={t}
                  style={{ left: t * pxPerSec }}
                  className="absolute top-0 bottom-0 border-l border-[var(--dv-border)] pl-1 text-[9px] font-mono text-[var(--dv-muted)] flex items-center"
                >
                  {formatDuration(t)}
                </div>
              ))}
              {markers.map((m) => (
                <button
                  key={m.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSeek(m.timeSec);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onRemoveMarker?.(m.id);
                  }}
                  style={{ left: m.timeSec * pxPerSec }}
                  title={`${m.label} (${m.timeSec.toFixed(2)}s) • Double-click to remove`}
                  className={cn(
                    "absolute top-1 -ml-1.5 h-3 w-3 rotate-45 border border-black/60 z-20 cursor-pointer",
                    m.kind === "beat" ? "bg-[#E8913C]" : "bg-sky-400"
                  )}
                />
              ))}
            </div>

            {/* 1. Video Track */}
            <div className="relative flex-1 border-b border-white/[0.05] bg-blue-950/[0.07]">
              {silences.map((sil, idx) => (
                <div
                  key={`sil-${idx}`}
                  style={{
                    left: sil.start * pxPerSec,
                    width: Math.max(4, sil.duration * pxPerSec),
                  }}
                  title={`Silence: ${sil.start.toFixed(1)}s - ${sil.end.toFixed(1)}s`}
                  className="absolute top-0 bottom-0 bg-amber-500/20 border-x border-amber-400/40 pointer-events-none z-10"
                />
              ))}

              {sortedClips.map((clip, idx) => {
                const isSelected =
                  selected?.type === "clip" && selected.id === clip.id;
                const nextClip = sortedClips[idx + 1];
                const hasAdjacentNext =
                  nextClip && Math.abs(nextClip.startTime - clip.endTime) < 0.35;
                const seamTransition = hasAdjacentNext
                  ? transitions.find(
                      (t) =>
                        t.type !== "none" &&
                        (t.fromClipId === clip.id ||
                          Math.abs(t.atTime - clip.endTime) < 0.35)
                    )
                  : undefined;

                return (
                  <React.Fragment key={clip.id}>
                    <div
                      onClick={(e) => {
                        if (toolMode === "razor" && onSplitClipAt) {
                          e.stopPropagation();
                          onSplitClipAt(clip.id, timeFromClientX(e.clientX));
                          return;
                        }
                        onSelect({ type: "clip", id: clip.id });
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        onSelect({ type: "clip", id: clip.id });
                        setClipMenu({
                          clipId: clip.id,
                          x: Math.min(window.innerWidth - 190, e.clientX),
                          y: Math.max(80, e.clientY - 210),
                        });
                      }}
                      onTouchStart={(e) => {
                        if (e.touches.length === 1) {
                          const t = e.touches[0];
                          longPressTimerRef.current = setTimeout(() => {
                            onSelect({ type: "clip", id: clip.id });
                            setClipMenu({
                              clipId: clip.id,
                              x: Math.min(window.innerWidth - 190, t.clientX),
                              y: Math.max(80, t.clientY - 210),
                            });
                          }, 550);
                        }
                      }}
                      onTouchEnd={() => {
                        if (longPressTimerRef.current) {
                          clearTimeout(longPressTimerRef.current);
                          longPressTimerRef.current = null;
                        }
                      }}
                      onPointerDown={(e) => {
                        if (toolMode !== "select") return;
                        startClipDrag(e, clip, "move");
                      }}
                      style={{
                        left: clip.startTime * pxPerSec,
                        width: Math.max(
                          24,
                          (clip.endTime - clip.startTime) * pxPerSec
                        ),
                      }}
                      className={cn(
                        "absolute top-1 bottom-1 rounded-md border px-2 flex items-center justify-between overflow-hidden transition-colors",
                        toolMode === "razor"
                          ? "cursor-crosshair"
                          : "cursor-grab active:cursor-grabbing",
                        isSelected
                          ? "border-blue-400 bg-blue-600/30 ring-1 ring-blue-400/50"
                          : "border-blue-500/40 bg-blue-600/20 hover:bg-blue-600/25"
                      )}
                    >
                      <div
                        onPointerDown={(e) => startClipDrag(e, clip, "left")}
                        className="absolute left-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-white/30"
                      />
                      <span className="truncate text-[11px] font-medium text-blue-100 pl-1">
                        {clip.label}
                        {clip.reverse ? " [REV]" : ""} (
                        {(clip.endTime - clip.startTime).toFixed(1)}s)
                      </span>
                      <div
                        onPointerDown={(e) => startClipDrag(e, clip, "right")}
                        className="absolute right-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-white/30"
                      />
                    </div>

                    {hasAdjacentNext && onUpsertTransition && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenSeam({
                            fromClipId: clip.id,
                            toClipId: nextClip.id,
                            atTime: clip.endTime,
                          });
                        }}
                        style={{ left: clip.endTime * pxPerSec }}
                        title={
                          seamTransition
                            ? `Transition: ${seamTransition.label} (${seamTransition.durationSec}s)`
                            : "Add transition between clips"
                        }
                        className={cn(
                          "absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 flex h-5 min-w-[20px] items-center justify-center rounded border px-1 text-[9px] font-bold shadow cursor-pointer",
                          seamTransition
                            ? "border-[#E8913C] bg-[#E8913C] text-[#0A0C0E]"
                            : "border-white/30 bg-[#0A0C0E]/90 text-[#EDE7DC] hover:border-[#E8913C]"
                        )}
                      >
                        <ArrowRightLeft className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {/* 2. Audio Track (Real Waveform + Music Clips) */}
            <div className="relative flex-1 border-b border-white/[0.05] bg-emerald-950/[0.06] flex items-center">
              {waveform.length > 0 && (
                <div
                  style={{ width: safeDuration * pxPerSec }}
                  className="absolute inset-y-1 left-0 flex items-center gap-[2px] px-1 opacity-75 pointer-events-none"
                >
                  {waveform.map((amp, i) => (
                    <div
                      key={i}
                      className="flex-1 rounded-full bg-emerald-400/60"
                      style={{ height: `${Math.max(12, amp * 100)}%` }}
                    />
                  ))}
                </div>
              )}

              {audioClips.map((ac) => {
                const isSelected =
                  selected?.type === "audio" && selected.id === ac.id;
                return (
                  <div
                    key={ac.id}
                    onClick={() => onSelect({ type: "audio", id: ac.id })}
                    onPointerDown={(e) =>
                      onUpdateAudioClip &&
                      startRangeDrag(
                        e,
                        ac.startTime,
                        ac.endTime,
                        "move",
                        (startTime, endTime) =>
                          onUpdateAudioClip(ac.id, { startTime, endTime })
                      )
                    }
                    style={{
                      left: ac.startTime * pxPerSec,
                      width: Math.max(24, (ac.endTime - ac.startTime) * pxPerSec),
                    }}
                    className={cn(
                      "absolute top-1 bottom-1 rounded-md border px-2 flex items-center text-[10px] font-medium cursor-grab active:cursor-grabbing",
                      isSelected
                        ? "border-emerald-300 bg-emerald-500/35 text-white"
                        : "border-emerald-500/40 bg-emerald-500/20 text-emerald-100"
                    )}
                  >
                    {onUpdateAudioClip && (
                      <div
                        onPointerDown={(e) =>
                          startRangeDrag(
                            e,
                            ac.startTime,
                            ac.endTime,
                            "left",
                            (startTime, endTime) =>
                              onUpdateAudioClip(ac.id, { startTime, endTime })
                          )
                        }
                        className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/40"
                      />
                    )}
                    <span className="truncate pl-1">♪ {ac.label}</span>
                    {onUpdateAudioClip && (
                      <div
                        onPointerDown={(e) =>
                          startRangeDrag(
                            e,
                            ac.startTime,
                            ac.endTime,
                            "right",
                            (startTime, endTime) =>
                              onUpdateAudioClip(ac.id, { startTime, endTime })
                          )
                        }
                        className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/40"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {/* 3. Subtitles Track */}
            <div className="relative flex-1 border-b border-white/[0.05] bg-violet-950/[0.07]">
              {segments.map((seg) => {
                const isSelected =
                  selected?.type === "subtitle" && selected.id === seg.id;
                const width = Math.max(14, (seg.endTime - seg.startTime) * pxPerSec);
                return (
                  <div
                    key={seg.id}
                    onClick={() => {
                      onSelect({ type: "subtitle", id: seg.id });
                      onSeek(seg.startTime);
                    }}
                    onPointerDown={(e) => startSegmentDrag(e, seg, "move")}
                    style={{
                      left: seg.startTime * pxPerSec,
                      width,
                    }}
                    title={seg.text}
                    className={cn(
                      "absolute top-1 bottom-1 rounded border px-1.5 flex items-center overflow-hidden cursor-grab active:cursor-grabbing",
                      isSelected
                        ? "border-violet-300 bg-violet-600/45 text-white ring-1 ring-violet-400"
                        : "border-violet-500/40 bg-violet-600/25 text-violet-100 hover:bg-violet-600/35"
                    )}
                  >
                    <div
                      onPointerDown={(e) => startSegmentDrag(e, seg, "left")}
                      className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/40"
                    />
                    <span className="truncate text-[10px] font-medium pl-1">
                      {seg.text}
                    </span>
                    <div
                      onPointerDown={(e) => startSegmentDrag(e, seg, "right")}
                      className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/40"
                    />
                  </div>
                );
              })}
            </div>

            {/* 4. Text Overlays Track */}
            <div className="relative flex-1 border-b border-white/[0.05] bg-amber-950/[0.05]">
              {textOverlays.map((ov) => {
                const isSelected =
                  selected?.type === "text" && selected.id === ov.id;
                return (
                  <div
                    key={ov.id}
                    onClick={() => {
                      onSelect({ type: "text", id: ov.id });
                      onSeek(ov.startTime);
                    }}
                    onPointerDown={(e) =>
                      onUpdateTextOverlay &&
                      startRangeDrag(
                        e,
                        ov.startTime,
                        ov.endTime,
                        "move",
                        (startTime, endTime) =>
                          onUpdateTextOverlay(ov.id, { startTime, endTime })
                      )
                    }
                    style={{
                      left: ov.startTime * pxPerSec,
                      width: Math.max(24, (ov.endTime - ov.startTime) * pxPerSec),
                    }}
                    className={cn(
                      "absolute top-1 bottom-1 rounded border px-2 flex items-center text-[10px] font-medium cursor-grab active:cursor-grabbing",
                      isSelected
                        ? "border-amber-300 bg-amber-500/35 text-white"
                        : "border-amber-500/40 bg-amber-500/20 text-amber-100"
                    )}
                  >
                    {onUpdateTextOverlay && (
                      <div
                        onPointerDown={(e) =>
                          startRangeDrag(
                            e,
                            ov.startTime,
                            ov.endTime,
                            "left",
                            (startTime, endTime) =>
                              onUpdateTextOverlay(ov.id, { startTime, endTime })
                          )
                        }
                        className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/40"
                      />
                    )}
                    <span className="truncate pl-1">{ov.text}</span>
                    {onUpdateTextOverlay && (
                      <div
                        onPointerDown={(e) =>
                          startRangeDrag(
                            e,
                            ov.startTime,
                            ov.endTime,
                            "right",
                            (startTime, endTime) =>
                              onUpdateTextOverlay(ov.id, { startTime, endTime })
                          )
                        }
                        className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/40"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {/* 5. Effects Track */}
            <div className="relative flex-1 bg-pink-950/[0.05]">
              {effects.map((eff) => {
                const isSelected =
                  selected?.type === "effect" && selected.id === eff.id;
                return (
                  <div
                    key={eff.id}
                    onClick={() => {
                      onSelect({ type: "effect", id: eff.id });
                      onSeek(eff.startTime);
                    }}
                    onPointerDown={(e) =>
                      onUpdateEffectClip &&
                      startRangeDrag(
                        e,
                        eff.startTime,
                        eff.endTime,
                        "move",
                        (startTime, endTime) =>
                          onUpdateEffectClip(eff.id, { startTime, endTime })
                      )
                    }
                    style={{
                      left: eff.startTime * pxPerSec,
                      width: Math.max(24, (eff.endTime - eff.startTime) * pxPerSec),
                    }}
                    className={cn(
                      "absolute top-1 bottom-1 rounded border px-2 flex items-center text-[10px] font-medium cursor-grab active:cursor-grabbing",
                      isSelected
                        ? "border-pink-300 bg-pink-500/35 text-white"
                        : "border-pink-500/40 bg-pink-500/20 text-pink-100"
                    )}
                  >
                    {onUpdateEffectClip && (
                      <div
                        onPointerDown={(e) =>
                          startRangeDrag(
                            e,
                            eff.startTime,
                            eff.endTime,
                            "left",
                            (startTime, endTime) =>
                              onUpdateEffectClip(eff.id, { startTime, endTime })
                          )
                        }
                        className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/40"
                      />
                    )}
                    <span className="truncate pl-1">{eff.label}</span>
                    {onUpdateEffectClip && (
                      <div
                        onPointerDown={(e) =>
                          startRangeDrag(
                            e,
                            eff.startTime,
                            eff.endTime,
                            "right",
                            (startTime, endTime) =>
                              onUpdateEffectClip(eff.id, { startTime, endTime })
                          )
                        }
                        className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-white/40"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {/* Playhead Needle */}
            <div
              style={{ left: currentTime * pxPerSec }}
              className="pointer-events-none absolute top-0 bottom-0 z-30 w-0.5 bg-white shadow-[0_0_10px_rgba(255,255,255,0.85)]"
            >
              <div className=" -ml-1.5 h-3 w-3.5 bg-white rounded-b-sm" />
            </div>
          </div>
        </div>
      </div>

      {/* Contextual Clip Menu (Right-click / Long-press) */}
      {clipMenu && (
        <div
          style={{ left: clipMenu.x, top: clipMenu.y }}
          className="fixed z-50 w-44 rounded-lg border border-[var(--dv-border-strong)] bg-[#101317] p-1 shadow-2xl text-xs text-[#EDE7DC]"
          onClick={(e) => e.stopPropagation()}
        >
          {[
            {
              label: "Split at Playhead",
              fn: () => {
                onSelect({ type: "clip", id: clipMenu.clipId });
                onSplitAtPlayhead();
              },
            },
            {
              label: "Duplicate Clip",
              fn: () => {
                onSelect({ type: "clip", id: clipMenu.clipId });
                onDuplicateSelected?.();
              },
            },
            {
              label: "Copy Clip",
              fn: () => onCopyClip?.(clipMenu.clipId),
            },
            ...(hasCopiedClip
              ? [{ label: "Paste Clip", fn: () => onPasteClip?.() }]
              : []),
            {
              label: "Freeze Frame (2s)",
              fn: () => onFreezeFrameAtPlayhead?.(),
            },
            {
              label: "Reverse Playback",
              fn: () => {
                const c = videoClips.find((v) => v.id === clipMenu.clipId);
                if (c) onUpdateVideoClip(c.id, { reverse: !c.reverse });
              },
            },
            {
              label: "Speed 1.5x / 1.0x",
              fn: () => {
                const c = videoClips.find((v) => v.id === clipMenu.clipId);
                if (c) onUpdateVideoClip(c.id, { speed: c.speed === 1.5 ? 1 : 1.5 });
              },
            },
            {
              label: "Detach Audio Track",
              fn: () => onDetachAudioFromClip?.(clipMenu.clipId),
            },
            {
              label: "Delete Clip",
              danger: true,
              fn: () => {
                onSelect({ type: "clip", id: clipMenu.clipId });
                onDeleteSelected(rippleEnabled);
              },
            },
          ].map((item) => (
            <button
              key={item.label}
              onClick={() => {
                item.fn();
                setClipMenu(null);
              }}
              className={cn(
                "w-full text-left px-2.5 py-1.5 rounded hover:bg-white/10 cursor-pointer",
                item.danger && "text-red-400 hover:bg-red-500/15"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

