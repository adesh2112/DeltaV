"use client";

import React, { useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Lock,
  RotateCw,
  Trash2,
  Unlock,
} from "lucide-react";
import { SubtitleSegmentDTO, SubtitleStyle, TextOverlay } from "@/lib/types";
import { SelectedElement } from "./types";
import { cn } from "@/lib/utils";

interface CanvasOverlayStageProps {
  currentTime: number;
  textOverlays: TextOverlay[];
  activeSegment: SubtitleSegmentDTO | undefined;
  subtitleStyle: SubtitleStyle;
  showSubtitles: boolean;
  selected: SelectedElement;
  onSelect: (el: SelectedElement) => void;
  onUpdateTextOverlay: (id: string, patch: Partial<TextOverlay>, commit?: boolean) => void;
  onDuplicateOverlay: (id: string) => void;
  onDeleteOverlay: (id: string) => void;
  onBringForward: (id: string) => void;
  onSendBackward: (id: string) => void;
  onUpdateSubtitleStyle: (patch: Partial<SubtitleStyle>) => void;
  onTogglePlay: () => void;
}

export function CanvasOverlayStage({
  currentTime,
  textOverlays,
  activeSegment,
  subtitleStyle,
  showSubtitles,
  selected,
  onSelect,
  onUpdateTextOverlay,
  onDuplicateOverlay,
  onDeleteOverlay,
  onBringForward,
  onSendBackward,
  onUpdateSubtitleStyle,
  onTogglePlay,
}: CanvasOverlayStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [snapGuideX, setSnapGuideX] = useState(false);
  const [snapGuideY, setSnapGuideY] = useState(false);
  const touchStateRef = useRef<{
    dist: number;
    angle: number;
    origScale: number;
    origRot: number;
    overlayId: string;
  } | null>(null);

  const visibleOverlays = [...textOverlays]
    .filter((ov) => currentTime >= ov.startTime && currentTime <= ov.endTime)
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

  const selectedOverlay =
    selected?.type === "text"
      ? visibleOverlays.find((o) => o.id === selected.id) || null
      : null;

  const subtitleYPercent =
    subtitleStyle.position === "top"
      ? 10
      : subtitleStyle.position === "center"
      ? 50
      : subtitleStyle.position === "custom"
      ? subtitleStyle.customYPercent
      : 83;
  const subtitleXPercent =
    subtitleStyle.position === "custom" &&
    subtitleStyle.customXPercent !== undefined
      ? subtitleStyle.customXPercent
      : 50;

  function startOverlayDrag(e: React.PointerEvent, ov: TextOverlay) {
    e.stopPropagation();
    onSelect({ type: "text", id: ov.id });
    if (ov.locked) return;
    const stage = stageRef.current;
    if (!stage) return;

    const rect = stage.getBoundingClientRect();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const origX = ov.xPercent;
    const origY = ov.yPercent;

    const onMove = (mv: PointerEvent) => {
      const dxPct = ((mv.clientX - startClientX) / Math.max(1, rect.width)) * 100;
      const dyPct = ((mv.clientY - startClientY) / Math.max(1, rect.height)) * 100;
      let nextX = Math.max(4, Math.min(96, origX + dxPct));
      let nextY = Math.max(4, Math.min(96, origY + dyPct));

      const snapX = Math.abs(nextX - 50) < 1.8;
      const snapY = Math.abs(nextY - 50) < 1.8;
      if (snapX) nextX = 50;
      if (snapY) nextY = 50;
      setSnapGuideX(snapX);
      setSnapGuideY(snapY);

      onUpdateTextOverlay(
        ov.id,
        {
          xPercent: Math.round(nextX * 10) / 10,
          yPercent: Math.round(nextY * 10) / 10,
        },
        false
      );
    };

    const onUp = () => {
      setSnapGuideX(false);
      setSnapGuideY(false);
      onUpdateTextOverlay(ov.id, {}, true);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function startOverlayResize(
    e: React.PointerEvent,
    ov: TextOverlay,
    cornerSignX: number,
    cornerSignY: number
  ) {
    e.stopPropagation();
    if (ov.locked) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const centerPxX = rect.left + (ov.xPercent / 100) * rect.width;
    const centerPxY = rect.top + (ov.yPercent / 100) * rect.height;
    const origDist = Math.max(
      16,
      Math.hypot(e.clientX - centerPxX, e.clientY - centerPxY)
    );
    const origScale = ov.scale ?? 1;

    const onMove = (mv: PointerEvent) => {
      const dist = Math.max(
        10,
        Math.hypot(mv.clientX - centerPxX, mv.clientY - centerPxY)
      );
      const ratio = dist / origDist;
      const nextScale = Math.max(
        0.3,
        Math.min(3.5, Math.round(origScale * ratio * 100) / 100)
      );
      onUpdateTextOverlay(ov.id, { scale: nextScale }, false);
    };
    const onUp = () => {
      onUpdateTextOverlay(ov.id, {}, true);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    void cornerSignX;
    void cornerSignY;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function startOverlayRotate(e: React.PointerEvent, ov: TextOverlay) {
    e.stopPropagation();
    if (ov.locked) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const centerPxX = rect.left + (ov.xPercent / 100) * rect.width;
    const centerPxY = rect.top + (ov.yPercent / 100) * rect.height;

    const onMove = (mv: PointerEvent) => {
      const rad = Math.atan2(mv.clientY - centerPxY, mv.clientX - centerPxX);
      let deg = Math.round((rad * 180) / Math.PI + 90);
      if (deg > 180) deg -= 360;
      if (deg < -180) deg += 360;
      for (const snapDeg of [0, 90, -90, 180, -180]) {
        if (Math.abs(deg - snapDeg) < 4) {
          deg = snapDeg;
          break;
        }
      }
      onUpdateTextOverlay(ov.id, { rotationDeg: deg }, false);
    };
    const onUp = () => {
      onUpdateTextOverlay(ov.id, {}, true);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function startSubtitleDrag(e: React.PointerEvent, seg: SubtitleSegmentDTO) {
    e.stopPropagation();
    onSelect({ type: "subtitle", id: seg.id });
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = subtitleXPercent;
    const origY = subtitleYPercent;

    const onMove = (mv: PointerEvent) => {
      const dxPct = ((mv.clientX - startX) / Math.max(1, rect.width)) * 100;
      const dyPct = ((mv.clientY - startY) / Math.max(1, rect.height)) * 100;
      let nextX = Math.max(10, Math.min(90, origX + dxPct));
      let nextY = Math.max(8, Math.min(92, origY + dyPct));
      const snapX = Math.abs(nextX - 50) < 2;
      const snapY = Math.abs(nextY - 50) < 2;
      if (snapX) nextX = 50;
      if (snapY) nextY = 50;
      setSnapGuideX(snapX);
      setSnapGuideY(snapY);
      onUpdateSubtitleStyle({
        position: "custom",
        customXPercent: Math.round(nextX * 10) / 10,
        customYPercent: Math.round(nextY * 10) / 10,
      });
    };
    const onUp = () => {
      setSnapGuideX(false);
      setSnapGuideY(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function handleTouchStart(e: React.TouchEvent, ov: TextOverlay) {
    if (ov.locked || e.touches.length !== 2) return;
    const [t1, t2] = [e.touches[0], e.touches[1]];
    touchStateRef.current = {
      dist: Math.max(10, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)),
      angle: Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX),
      origScale: ov.scale ?? 1,
      origRot: ov.rotationDeg ?? 0,
      overlayId: ov.id,
    };
  }

  function handleTouchMove(e: React.TouchEvent) {
    const st = touchStateRef.current;
    if (!st || e.touches.length !== 2) return;
    e.preventDefault();
    const [t1, t2] = [e.touches[0], e.touches[1]];
    const curDist = Math.max(10, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
    const curAngle = Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX);
    const scale = Math.max(
      0.3,
      Math.min(3.5, Math.round(st.origScale * (curDist / st.dist) * 100) / 100)
    );
    const dDeg = ((curAngle - st.angle) * 180) / Math.PI;
    const rotationDeg = Math.round(st.origRot + dDeg);
    onUpdateTextOverlay(st.overlayId, { scale, rotationDeg }, false);
  }

  function handleTouchEnd() {
    if (touchStateRef.current) {
      onUpdateTextOverlay(touchStateRef.current.overlayId, {}, true);
      touchStateRef.current = null;
    }
  }

  return (
    <div
      ref={stageRef}
      onClick={() => {
        onSelect(null);
        onTogglePlay();
      }}
      className="absolute inset-0 z-10 overflow-hidden touch-none"
    >
      {/* Center Alignment Snap Guides */}
      {snapGuideX && (
        <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-px bg-[#E8913C] shadow-[0_0_8px_rgba(232,145,60,0.85)]" />
      )}
      {snapGuideY && (
        <div className="pointer-events-none absolute left-0 right-0 top-1/2 h-px bg-[#E8913C] shadow-[0_0_8px_rgba(232,145,60,0.85)]" />
      )}

      {/* Draggable / Selectable Overlays */}
      {visibleOverlays.map((ov) => {
        const isSel = selected?.type === "text" && selected.id === ov.id;
        const scale = ov.scale ?? 1;
        const rot = ov.rotationDeg ?? 0;
        const boxW = Math.max(58, Math.round((ov.stickerImageUrl ? 110 : Math.min(260, Math.max(80, ov.text.length * 10))) * scale));
        const boxH = Math.max(34, Math.round((ov.stickerImageUrl ? 90 : 44) * scale));

        return (
          <div
            key={ov.id}
            data-overlay-id={ov.id}
            onClick={(e) => {
              e.stopPropagation();
              onSelect({ type: "text", id: ov.id });
            }}
            onPointerDown={(e) => startOverlayDrag(e, ov)}
            onTouchStart={(e) => handleTouchStart(e, ov)}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            style={{
              left: `${ov.xPercent}%`,
              top: `${ov.yPercent}%`,
              width: boxW,
              height: boxH,
              transform: `translate(-50%, -50%) rotate(${rot}deg)`,
            }}
            className={cn(
              "absolute cursor-move select-none transition-shadow",
              isSel
                ? "border-2 border-[#E8913C] shadow-[0_0_0_1px_rgba(10,12,14,0.8)] bg-[#E8913C]/5"
                : "border border-transparent hover:border-white/35"
            )}
          >
            {isSel && !ov.locked && (
              <>
                {/* Rotation handle */}
                <button
                  type="button"
                  title="Drag to rotate"
                  onPointerDown={(e) => startOverlayRotate(e, ov)}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute -top-7 left-1/2 -translate-x-1/2 flex h-5 w-5 items-center justify-center rounded-full border border-[#0A0C0E] bg-[#E8913C] text-[#0A0C0E] shadow cursor-grab active:cursor-grabbing"
                >
                  <RotateCw className="h-3 w-3" />
                </button>
                <div className="pointer-events-none absolute -top-2.5 left-1/2 h-2.5 w-px -translate-x-1/2 bg-[#E8913C]" />

                {/* 4 Corner Resize Handles */}
                {[
                  { cls: "-top-1.5 -left-1.5 cursor-nwse-resize", sx: -1, sy: -1 },
                  { cls: "-top-1.5 -right-1.5 cursor-nesw-resize", sx: 1, sy: -1 },
                  { cls: "-bottom-1.5 -left-1.5 cursor-nesw-resize", sx: -1, sy: 1 },
                  { cls: "-bottom-1.5 -right-1.5 cursor-nwse-resize", sx: 1, sy: 1 },
                ].map((c, idx) => (
                  <div
                    key={idx}
                    onPointerDown={(e) => startOverlayResize(e, ov, c.sx, c.sy)}
                    onClick={(e) => e.stopPropagation()}
                    className={cn(
                      "absolute h-3 w-3 rounded-sm border border-[#0A0C0E] bg-[#EDE7DC]",
                      c.cls
                    )}
                  />
                ))}
              </>
            )}
          </div>
        );
      })}

      {/* Draggable Active Subtitle Hitbox */}
      {showSubtitles && activeSegment && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            onSelect({ type: "subtitle", id: activeSegment.id });
          }}
          onPointerDown={(e) => startSubtitleDrag(e, activeSegment)}
          style={{
            left: `${subtitleXPercent}%`,
            top: `${subtitleYPercent}%`,
            transform: "translate(-50%, -50%)",
          }}
          title="Drag to reposition captions"
          className={cn(
            "absolute min-w-[44%] min-h-[38px] px-4 cursor-move rounded",
            selected?.type === "subtitle"
              ? "border border-dashed border-[#E8913C] bg-[#E8913C]/5"
              : "border border-transparent hover:border-white/30"
          )}
        />
      )}

      {/* Floating Contextual Action Pill for Selected Overlay */}
      {selectedOverlay && (
        <div
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            left: `${Math.min(78, Math.max(22, selectedOverlay.xPercent))}%`,
            top:
              selectedOverlay.yPercent > 65
                ? `${Math.max(8, selectedOverlay.yPercent - 18)}%`
                : `${Math.min(88, selectedOverlay.yPercent + 16)}%`,
            transform: "translate(-50%, 0)",
          }}
          className="absolute z-20 flex items-center gap-0.5 rounded-lg border border-[var(--dv-border-strong)] bg-[#0A0C0E]/92 backdrop-blur-md px-1.5 py-1 shadow-xl text-[10px] text-[#EDE7DC]"
        >
          <button
            type="button"
            title="Cycle Opacity"
            onClick={() => {
              const cur = selectedOverlay.opacity ?? 1;
              const next = cur > 0.8 ? 0.75 : cur > 0.55 ? 0.5 : cur > 0.3 ? 0.25 : 1;
              onUpdateTextOverlay(selectedOverlay.id, { opacity: next }, true);
            }}
            className="px-1.5 py-1 rounded hover:bg-white/10 font-mono cursor-pointer"
          >
            {Math.round((selectedOverlay.opacity ?? 1) * 100)}%
          </button>
          <button
            type="button"
            title="Bring Forward"
            onClick={() => onBringForward(selectedOverlay.id)}
            className="p-1 rounded hover:bg-white/10 cursor-pointer"
          >
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Send Backward"
            onClick={() => onSendBackward(selectedOverlay.id)}
            className="p-1 rounded hover:bg-white/10 cursor-pointer"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={selectedOverlay.locked ? "Unlock Position" : "Lock Position"}
            onClick={() =>
              onUpdateTextOverlay(
                selectedOverlay.id,
                { locked: !selectedOverlay.locked },
                true
              )
            }
            className={cn(
              "p-1 rounded hover:bg-white/10 cursor-pointer",
              selectedOverlay.locked && "text-[#E8913C]"
            )}
          >
            {selectedOverlay.locked ? (
              <Lock className="h-3.5 w-3.5" />
            ) : (
              <Unlock className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            title="Duplicate"
            onClick={() => onDuplicateOverlay(selectedOverlay.id)}
            className="p-1 rounded hover:bg-white/10 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Delete"
            onClick={() => onDeleteOverlay(selectedOverlay.id)}
            className="p-1 rounded hover:bg-red-500/20 text-red-400 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
