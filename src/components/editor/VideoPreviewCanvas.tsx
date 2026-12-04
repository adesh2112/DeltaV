"use client";

import React, { useEffect, useRef, useState } from "react";
import { Player, PlayerRef } from "@remotion/player";
import {
  Captions,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { VybeComposition, VybeCompositionProps } from "@/remotion/VybeComposition";
import { getDimensionsForAspectRatio } from "@/lib/presets";
import { AspectRatio, SubtitleStyle, TextOverlay } from "@/lib/types";
import { cn, formatTimecode } from "@/lib/utils";
import { CanvasOverlayStage } from "./CanvasOverlayStage";
import { SelectedElement } from "./types";

export function VideoPreviewCanvas({
  compositionProps,
  aspectRatio,
  onAspectRatioChange,
  durationSec,
  fps,
  currentTime,
  isPlaying,
  onTimeUpdate,
  onPlayStateChange,
  showSubtitles,
  onToggleSubtitles,
  seekSignal,
  selected = null,
  onSelect,
  onUpdateTextOverlay,
  onDuplicateOverlay,
  onDeleteOverlay,
  onBringForward,
  onSendBackward,
  onUpdateSubtitleStyle,
  expandedPreview = false,
  onToggleExpandPreview,
}: {
  compositionProps: VybeCompositionProps;
  aspectRatio: AspectRatio;
  onAspectRatioChange: (ratio: AspectRatio) => void;
  durationSec: number;
  fps: number;
  currentTime: number;
  isPlaying: boolean;
  onTimeUpdate: (timeSec: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  showSubtitles: boolean;
  onToggleSubtitles: () => void;
  seekSignal: { time: number; seq: number } | null;
  selected?: SelectedElement;
  onSelect?: (el: SelectedElement) => void;
  onUpdateTextOverlay?: (id: string, patch: Partial<TextOverlay>, commit?: boolean) => void;
  onDuplicateOverlay?: (id: string) => void;
  onDeleteOverlay?: (id: string) => void;
  onBringForward?: (id: string) => void;
  onSendBackward?: (id: string) => void;
  onUpdateSubtitleStyle?: (patch: Partial<SubtitleStyle>) => void;
  expandedPreview?: boolean;
  onToggleExpandPreview?: () => void;
}) {
  const playerRef = useRef<PlayerRef>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoomScale, setZoomScale] = useState(1);
  const [previewRes, setPreviewRes] = useState<"480p" | "720p">("720p");
  const [isFullscreen, setIsFullscreen] = useState(false);

  const safeFps = Math.max(24, Math.min(60, Math.round(fps || 30)));
  const totalFrames = Math.max(
    safeFps * 2,
    Math.round(Math.max(durationSec, 2) * safeFps)
  );
  const dims = getDimensionsForAspectRatio(aspectRatio, previewRes);

  // Listen to Remotion Player events
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;

    const handleFrameUpdate = (e: { detail: { frame: number } }) => {
      onTimeUpdate(e.detail.frame / safeFps);
    };
    const handlePlay = () => onPlayStateChange(true);
    const handlePause = () => onPlayStateChange(false);
    const handleEnded = () => onPlayStateChange(false);

    player.addEventListener("frameupdate", handleFrameUpdate);
    player.addEventListener("play", handlePlay);
    player.addEventListener("pause", handlePause);
    player.addEventListener("ended", handleEnded);

    return () => {
      player.removeEventListener("frameupdate", handleFrameUpdate);
      player.removeEventListener("play", handlePlay);
      player.removeEventListener("pause", handlePause);
      player.removeEventListener("ended", handleEnded);
    };
  }, [safeFps, onTimeUpdate, onPlayStateChange]);

  // External seek requests (from timeline click or subtitle click)
  useEffect(() => {
    if (!seekSignal || !playerRef.current) return;
    const frame = Math.max(
      0,
      Math.min(totalFrames - 1, Math.round(seekSignal.time * safeFps))
    );
    playerRef.current.seekTo(frame);
  }, [seekSignal, safeFps, totalFrames]);

  // Sync play/pause keyboard toggle from parent
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    if (isPlaying && !player.isPlaying()) {
      player.play();
    } else if (!isPlaying && player.isPlaying()) {
      player.pause();
    }
  }, [isPlaying]);

  function togglePlay() {
    const player = playerRef.current;
    if (!player) return;
    if (player.isPlaying()) {
      player.pause();
    } else {
      player.play();
    }
  }

  function skipBy(deltaSec: number) {
    const next = Math.max(0, Math.min(durationSec, currentTime + deltaSec));
    const frame = Math.round(next * safeFps);
    playerRef.current?.seekTo(frame);
    onTimeUpdate(next);
  }

  async function toggleFullscreen() {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen().catch(() => undefined);
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => undefined);
      setIsFullscreen(false);
    }
  }

  return (
    <div
      ref={containerRef}
      className="flex flex-1 flex-col bg-[var(--dv-bg)] overflow-hidden select-none"
    >
      {/* Top Canvas Controls Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--dv-border)] bg-[var(--dv-bg-alt)] px-4 py-2 text-[var(--dv-text)]">
        <div className="flex items-center gap-1.5">
          {(["16:9", "9:16", "1:1", "4:5"] as AspectRatio[]).map((ratio) => (
            <button
              key={ratio}
              onClick={() => onAspectRatioChange(ratio)}
              className={cn(
                "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer",
                aspectRatio === ratio
                  ? "bg-[var(--dv-amber)]/15 text-[var(--dv-text)] border border-[var(--dv-amber)]/60"
                  : "text-[var(--dv-text-soft)] hover:bg-[var(--dv-hover)] hover:text-[var(--dv-text)]"
              )}
            >
              {ratio}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <select
            value={previewRes}
            onChange={(e) => setPreviewRes(e.target.value as "480p" | "720p")}
            title="Preview Quality"
            className="hidden sm:block h-7 rounded-md border border-[var(--dv-border)] bg-[var(--dv-surface)] px-1.5 text-[10px] font-mono text-[var(--dv-muted)]"
          >
            <option value="720p">720p Preview</option>
            <option value="480p">480p Fast</option>
          </select>

          <button
            onClick={onToggleSubtitles}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium border transition-colors cursor-pointer",
              showSubtitles
                ? "border-[var(--dv-amber)]/60 bg-[var(--dv-amber)]/15 text-[var(--dv-text)]"
                : "border-[var(--dv-border)] text-[var(--dv-text-soft)] hover:text-[var(--dv-text)]"
            )}
            title="Toggle subtitle overlay preview"
          >
            <Captions className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {showSubtitles ? "Captions On" : "Captions Off"}
            </span>
          </button>

          <div className="hidden sm:flex items-center gap-1 rounded-md border border-[var(--dv-border)] bg-[var(--dv-surface)] px-1.5 py-0.5">
            <button
              onClick={() => setZoomScale((z) => Math.max(0.5, +(z - 0.1).toFixed(2)))}
              className="p-1 text-[var(--dv-muted)] hover:text-[var(--dv-text)] cursor-pointer"
              title="Zoom out preview"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <select
              value={String(Math.round(zoomScale * 100))}
              onChange={(e) => {
                const v = e.target.value;
                setZoomScale(v === "fit" ? 1 : Number(v) / 100);
              }}
              title="Preview zoom preset"
              className="bg-transparent font-mono text-[10px] text-[var(--dv-text)] outline-none cursor-pointer"
            >
              <option value="100">Fit (100%)</option>
              <option value="50">50%</option>
              <option value="75">75%</option>
              <option value="150">150%</option>
              <option value="200">200%</option>
            </select>
            <button
              onClick={() => setZoomScale((z) => Math.min(2, +(z + 0.1).toFixed(2)))}
              className="p-1 text-[var(--dv-muted)] hover:text-[var(--dv-text)] cursor-pointer"
              title="Zoom in preview"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          {onToggleExpandPreview && (
            <button
              onClick={onToggleExpandPreview}
              className={cn(
                "hidden lg:inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium border transition-colors cursor-pointer",
                expandedPreview
                  ? "border-[var(--dv-amber)] bg-[var(--dv-amber)]/15 text-[var(--dv-text)]"
                  : "border-[var(--dv-border)] text-[var(--dv-muted)] hover:text-[var(--dv-text)]"
              )}
              title="Toggle expanded studio preview"
            >
              {expandedPreview ? "Normal View" : "Expand View"}
            </button>
          )}

          <button
            onClick={toggleFullscreen}
            className="rounded-md p-1.5 text-[var(--dv-muted)] hover:bg-[var(--dv-hover)] hover:text-[var(--dv-text)] cursor-pointer"
            title="Fullscreen preview"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Video Player Stage */}
      <div className="relative flex-1 flex items-center justify-center p-2 sm:p-4 overflow-auto bg-[radial-gradient(circle_at_center,rgba(232,145,60,0.05),transparent_65%)]">
        <div
          style={{
            transform: `scale(${zoomScale})`,
            aspectRatio: `${dims.width} / ${dims.height}`,
          }}
          className={cn(
            "relative flex items-center justify-center rounded-xl overflow-hidden shadow-[0_20px_70px_rgba(0,0,0,0.55)] ring-1 ring-white/10 bg-black transition-transform duration-150",
            aspectRatio === "9:16" || aspectRatio === "4:5"
              ? "h-full max-h-full max-w-full"
              : "w-full h-full max-w-full max-h-full"
          )}
        >
          {/* Remotion 4.0.548 Free License applies to individuals & for-profit orgs with <=3 employees (Company License required for 4+ employees) */}
          <Player
            ref={playerRef}
            component={VybeComposition}
            inputProps={{
              ...compositionProps,
              showSubtitles,
            }}
            durationInFrames={totalFrames}
            fps={safeFps}
            compositionWidth={dims.width}
            compositionHeight={dims.height}
            style={{
              width: "100%",
              height: "100%",
            }}
            controls={false}
            clickToPlay={false}
            doubleClickToFullscreen
            acknowledgeRemotionLicense
          />

          <CanvasOverlayStage
            currentTime={currentTime}
            textOverlays={compositionProps.textOverlays}
            activeSegment={compositionProps.segments.find(
              (s) => currentTime >= s.startTime && currentTime <= s.endTime
            )}
            subtitleStyle={compositionProps.subtitleStyle}
            showSubtitles={showSubtitles}
            selected={selected}
            onSelect={onSelect || (() => undefined)}
            onUpdateTextOverlay={onUpdateTextOverlay || (() => undefined)}
            onDuplicateOverlay={onDuplicateOverlay || (() => undefined)}
            onDeleteOverlay={onDeleteOverlay || (() => undefined)}
            onBringForward={onBringForward || (() => undefined)}
            onSendBackward={onSendBackward || (() => undefined)}
            onUpdateSubtitleStyle={onUpdateSubtitleStyle || (() => undefined)}
            onTogglePlay={togglePlay}
          />
        </div>
      </div>

      {/* Playback Controls Transport Bar */}
      <div className="flex items-center justify-between gap-2 sm:gap-4 border-t border-[var(--dv-border)] bg-[var(--dv-bg-alt)] px-3 sm:px-4 py-2 text-[var(--dv-text)]">
        <div className="flex items-center gap-1.5 sm:gap-2 font-mono text-xs">
          <span className="font-semibold">
            {formatTimecode(currentTime)}
          </span>
          <span className="text-[var(--dv-muted)]">/</span>
          <span className="text-[var(--dv-muted)]">{formatTimecode(durationSec)}</span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            onClick={() => skipBy(-1 / safeFps)}
            className="rounded-lg p-1.5 text-[var(--dv-text-soft)] hover:bg-[var(--dv-hover)] hover:text-[var(--dv-text)] transition-colors cursor-pointer"
            title="Previous frame"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={() => skipBy(-5)}
            className="rounded-lg p-1.5 text-[var(--dv-text-soft)] hover:bg-[var(--dv-hover)] hover:text-[var(--dv-text)] transition-colors cursor-pointer"
            title="Back 5s"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            onClick={togglePlay}
            className="flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-[var(--dv-text)] text-[var(--dv-bg)] shadow-lg hover:opacity-90 transition-all cursor-pointer"
            title="Play / Pause (Space)"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4 ml-0.5" />
            )}
          </button>

          <button
            onClick={() => skipBy(5)}
            className="rounded-lg p-1.5 text-[var(--dv-text-soft)] hover:bg-[var(--dv-hover)] hover:text-[var(--dv-text)] transition-colors cursor-pointer"
            title="Forward 5s"
          >
            <RotateCw className="h-4 w-4" />
          </button>
          <button
            onClick={() => skipBy(1 / safeFps)}
            className="rounded-lg p-1.5 text-[var(--dv-text-soft)] hover:bg-[var(--dv-hover)] hover:text-[var(--dv-text)] transition-colors cursor-pointer"
            title="Next frame"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="hidden md:flex items-center gap-2 text-[11px] text-[var(--dv-muted)]">
          <span>Space: Play</span>
          <span>•</span>
          <span>S: Split</span>
          <span>•</span>
          <span>Ctrl+Z: Undo</span>
        </div>
      </div>
    </div>
  );
}

