"use client";

import React, { useState } from "react";
import {
  FlipHorizontal2,
  FlipVertical2,
  KeyRound,
  Plus,
  RotateCw,
  Trash2,
} from "lucide-react";
import {
  AudioClip,
  BlendMode,
  ClipKeyframe,
  ColorAdjustments,
  EffectClip,
  MaskShape,
  TextOverlay,
  VideoClip,
} from "@/lib/types";
import { SelectedElement } from "./types";
import { Slider, Switch } from "@/components/ui/primitives";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function RightInspectorPanel({
  selected,
  videoClips,
  audioClips,
  textOverlays,
  effects,
  colorAdjustments,
  currentTime = 0,
  onSeek,
  onOpenCaptionsHub,
  onUpdateVideoClip,
  onUpdateAudioClip,
  onUpdateTextOverlay,
  onUpdateEffect,
  onUpdateColorAdjustments,
}: {
  selected: SelectedElement;
  videoClips: VideoClip[];
  audioClips: AudioClip[];
  textOverlays: TextOverlay[];
  effects: EffectClip[];
  colorAdjustments: ColorAdjustments;
  currentTime?: number;
  onSeek?: (timeSec: number) => void;
  onOpenCaptionsHub?: () => void;
  onUpdateVideoClip: (id: string, patch: Partial<VideoClip>) => void;
  onUpdateAudioClip: (id: string, patch: Partial<AudioClip>) => void;
  onUpdateTextOverlay: (id: string, patch: Partial<TextOverlay>) => void;
  onUpdateEffect: (id: string, patch: Partial<EffectClip>) => void;
  onUpdateColorAdjustments: (patch: Partial<ColorAdjustments>) => void;
}) {
  type KeyframeProp = "scale" | "opacity" | "posX" | "posY" | "rotateDeg";
  const [kfProperty, setKfProperty] = useState<KeyframeProp>("scale");
  const [kfEasing, setKfEasing] = useState<ClipKeyframe["easing"]>("ease-out");
  const selectedClip =
    selected?.type === "clip"
      ? videoClips.find((c) => c.id === selected.id)
      : null;
  const selectedAudio =
    selected?.type === "audio"
      ? audioClips.find((a) => a.id === selected.id)
      : null;
  const selectedText =
    selected?.type === "text"
      ? textOverlays.find((t) => t.id === selected.id)
      : null;
  const selectedEffect =
    selected?.type === "effect"
      ? effects.find((e) => e.id === selected.id)
      : null;

  return (
    <aside className="w-full h-full shrink-0 border-l border-[var(--dv-border)] bg-[var(--dv-surface)] flex flex-col overflow-y-auto">
      {selected?.type === "subtitle" && (
        <div className="border-b border-[var(--dv-border)] p-4 space-y-2.5 bg-[var(--dv-surface-2)]">
          <p className="dv-eyebrow text-[#E8913C]">Caption Cue Selected</p>
          <p className="text-xs text-[var(--dv-text-soft)] leading-relaxed">
            All subtitle templates, fonts, animations, and sentence editing live inside the Captions tab.
          </p>
          {onOpenCaptionsHub && (
            <Button
              size="sm"
              variant="outline"
              className="w-full"
              onClick={onOpenCaptionsHub}
            >
              Open Captions Hub →
            </Button>
          )}
        </div>
      )}
      {/* Contextual Selected Video Clip Inspector (Volume, Speed, Rotate, Scale, Crop) */}
      {selectedClip && (
        <div className="border-b border-[var(--dv-border)] p-4 space-y-3 bg-blue-500/[0.05]">
          <div className="flex items-center justify-between gap-2">
            <Input
              value={selectedClip.label}
              onChange={(e) =>
                onUpdateVideoClip(selectedClip.id, { label: e.target.value })
              }
              className="h-7 text-xs font-semibold text-blue-300 bg-transparent border-transparent hover:border-[var(--dv-border)] px-1.5"
              title="Rename clip"
            />
            <span className="text-[10px] font-mono text-[var(--dv-muted)] shrink-0">
              {selectedClip.startTime.toFixed(1)}s –{" "}
              {selectedClip.endTime.toFixed(1)}s
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--dv-muted)]">Clip Volume</span>
              <span className="font-mono">
                {Math.round(selectedClip.volume * 100)}%
              </span>
            </div>
            <Slider
              value={[selectedClip.volume]}
              min={0}
              max={1.5}
              step={0.05}
              onValueChange={([v]) =>
                onUpdateVideoClip(selectedClip.id, { volume: v })
              }
            />
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--dv-muted)]">Mute Clip Audio</span>
            <Switch
              checked={selectedClip.muted}
              onCheckedChange={(v) =>
                onUpdateVideoClip(selectedClip.id, { muted: v })
              }
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--dv-muted)]">Speed &amp; Time</span>
              <span className="font-mono">{selectedClip.speed}x</span>
            </div>
            <div className="grid grid-cols-5 gap-1">
              {[
                { spd: 0.5, label: "Slow" },
                { spd: 1, label: "1x" },
                { spd: 1.25, label: "1.25x" },
                { spd: 1.5, label: "Fast" },
                { spd: 2, label: "2x" },
              ].map((item) => (
                <button
                  key={item.spd}
                  onClick={() =>
                    onUpdateVideoClip(selectedClip.id, { speed: item.spd })
                  }
                  className={cn(
                    "rounded py-1 text-[10px] font-mono border cursor-pointer",
                    selectedClip.speed === item.spd
                      ? "border-blue-500 bg-blue-500/20 text-[var(--dv-text)]"
                      : "border-[var(--dv-border)] text-[var(--dv-muted)]"
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--dv-muted)] flex items-center gap-1">
                <RotateCw className="h-3 w-3" /> Rotate
              </span>
              <span className="font-mono">{selectedClip.rotateDeg || 0}°</span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[0, 90, 180, 270].map((deg) => (
                <button
                  key={deg}
                  onClick={() =>
                    onUpdateVideoClip(selectedClip.id, { rotateDeg: deg })
                  }
                  className={cn(
                    "rounded py-1 text-[11px] font-mono border cursor-pointer",
                    (selectedClip.rotateDeg || 0) === deg
                      ? "border-blue-500 bg-blue-500/20"
                      : "border-[var(--dv-border)] text-[var(--dv-muted)]"
                  )}
                >
                  {deg}°
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--dv-muted)]">Resize / Scale</span>
              <span className="font-mono">
                {Math.round((selectedClip.scale || 1) * 100)}%
              </span>
            </div>
            <Slider
              value={[selectedClip.scale || 1]}
              min={0.6}
              max={1.8}
              step={0.05}
              onValueChange={([v]) =>
                onUpdateVideoClip(selectedClip.id, { scale: v })
              }
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--dv-muted)]">Crop Frame Width</span>
              <span className="font-mono">
                {selectedClip.cropWidth || 100}%
              </span>
            </div>
            <Slider
              value={[selectedClip.cropWidth || 100]}
              min={50}
              max={100}
              step={2}
              onValueChange={([v]) =>
                onUpdateVideoClip(selectedClip.id, {
                  cropWidth: v,
                  cropX: Math.round((100 - v) / 2),
                })
              }
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--dv-muted)]">Crop Frame Height</span>
              <span className="font-mono">
                {selectedClip.cropHeight || 100}%
              </span>
            </div>
            <Slider
              value={[selectedClip.cropHeight || 100]}
              min={50}
              max={100}
              step={2}
              onValueChange={([v]) =>
                onUpdateVideoClip(selectedClip.id, {
                  cropHeight: v,
                  cropY: Math.round((100 - v) / 2),
                })
              }
            />
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--dv-muted)]">Reverse Clip Playback</span>
            <Switch
              checked={Boolean(selectedClip.reverse)}
              onCheckedChange={(v) =>
                onUpdateVideoClip(selectedClip.id, { reverse: v })
              }
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-1">
            <Button
              size="xs"
              variant={selectedClip.flipH ? "primary" : "outline"}
              onClick={() =>
                onUpdateVideoClip(selectedClip.id, { flipH: !selectedClip.flipH })
              }
            >
              <FlipHorizontal2 className="h-3 w-3" /> Flip H
            </Button>
            <Button
              size="xs"
              variant={selectedClip.flipV ? "primary" : "outline"}
              onClick={() =>
                onUpdateVideoClip(selectedClip.id, { flipV: !selectedClip.flipV })
              }
            >
              <FlipVertical2 className="h-3 w-3" /> Flip V
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                <span>Pos X</span>
                <span>{selectedClip.posX || 0}%</span>
              </div>
              <Slider
                value={[selectedClip.posX || 0]}
                min={-40}
                max={40}
                step={1}
                onValueChange={([v]) =>
                  onUpdateVideoClip(selectedClip.id, { posX: v })
                }
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                <span>Pos Y</span>
                <span>{selectedClip.posY || 0}%</span>
              </div>
              <Slider
                value={[selectedClip.posY || 0]}
                min={-40}
                max={40}
                step={1}
                onValueChange={([v]) =>
                  onUpdateVideoClip(selectedClip.id, { posY: v })
                }
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-[var(--dv-muted)]">
              <span>Opacity</span>
              <span className="font-mono">
                {Math.round((selectedClip.opacity ?? 1) * 100)}%
              </span>
            </div>
            <Slider
              value={[selectedClip.opacity ?? 1]}
              min={0.1}
              max={1}
              step={0.05}
              onValueChange={([v]) =>
                onUpdateVideoClip(selectedClip.id, { opacity: v })
              }
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-[var(--dv-muted)] mb-1">
                Blend Mode
              </label>
              <select
                value={selectedClip.blendMode || "normal"}
                onChange={(e) =>
                  onUpdateVideoClip(selectedClip.id, {
                    blendMode: e.target.value as BlendMode,
                  })
                }
                className="h-8 w-full rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] px-2 text-xs"
              >
                <option value="normal">Normal</option>
                <option value="multiply">Multiply</option>
                <option value="screen">Screen</option>
                <option value="overlay">Overlay</option>
                <option value="darken">Darken</option>
                <option value="lighten">Lighten</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-[var(--dv-muted)] mb-1">
                Mask Shape
              </label>
              <select
                value={selectedClip.maskShape || "none"}
                onChange={(e) =>
                  onUpdateVideoClip(selectedClip.id, {
                    maskShape: e.target.value as MaskShape,
                  })
                }
                className="h-8 w-full rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] px-2 text-xs"
              >
                <option value="none">None</option>
                <option value="circle">Circle</option>
                <option value="rectangle">Rectangle</option>
                <option value="split-h">Split Top/Bot</option>
                <option value="split-v">Split Left/Right</option>
              </select>
            </div>
          </div>

          {selectedClip.maskShape && selectedClip.maskShape !== "none" && (
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                <span>Mask Size</span>
                <span>{selectedClip.maskSize ?? 75}%</span>
              </div>
              <Slider
                value={[selectedClip.maskSize ?? 75]}
                min={20}
                max={100}
                step={2}
                onValueChange={([v]) =>
                  onUpdateVideoClip(selectedClip.id, { maskSize: v })
                }
              />
            </div>
          )}

          {/* Chroma Key */}
          <div className="rounded-lg border border-[var(--dv-border)] bg-[var(--dv-bg)] p-2.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium">Chroma Key (Export)</span>
              <Switch
                checked={Boolean(selectedClip.chromaKey?.enabled)}
                onCheckedChange={(enabled) =>
                  onUpdateVideoClip(selectedClip.id, {
                    chromaKey: {
                      enabled,
                      color: selectedClip.chromaKey?.color || "#00FF00",
                      similarity: selectedClip.chromaKey?.similarity ?? 0.25,
                      blend: selectedClip.chromaKey?.blend ?? 0.08,
                    },
                  })
                }
              />
            </div>
            {selectedClip.chromaKey?.enabled && (
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={selectedClip.chromaKey.color}
                  onChange={(e) =>
                    onUpdateVideoClip(selectedClip.id, {
                      chromaKey: {
                        ...selectedClip.chromaKey!,
                        color: e.target.value,
                      },
                    })
                  }
                  className="h-6 w-8 rounded bg-transparent cursor-pointer"
                />
                <Slider
                  value={[selectedClip.chromaKey.similarity]}
                  min={0.05}
                  max={0.5}
                  step={0.02}
                  onValueChange={([similarity]) =>
                    onUpdateVideoClip(selectedClip.id, {
                      chromaKey: { ...selectedClip.chromaKey!, similarity },
                    })
                  }
                />
              </div>
            )}
          </div>

          {/* Keyframes */}
          <div className="rounded-lg border border-[var(--dv-border)] bg-[var(--dv-bg)] p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold flex items-center gap-1 text-[var(--dv-text)]">
                <KeyRound className="h-3 w-3 text-[#E8913C]" /> Keyframes
              </span>
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  const timeSec = Math.max(
                    0,
                    Math.round((currentTime - selectedClip.startTime) * 100) / 100
                  );
                  const val =
                    kfProperty === "scale"
                      ? selectedClip.scale ?? 1
                      : kfProperty === "opacity"
                      ? selectedClip.opacity ?? 1
                      : kfProperty === "posX"
                      ? selectedClip.posX ?? 0
                      : kfProperty === "posY"
                      ? selectedClip.posY ?? 0
                      : selectedClip.rotateDeg ?? 0;
                  const nextKf: ClipKeyframe = {
                    id: `kf-${Date.now()}`,
                    timeSec,
                    [kfProperty]: val,
                    easing: kfEasing,
                  };
                  onUpdateVideoClip(selectedClip.id, {
                    keyframes: [...(selectedClip.keyframes || []), nextKf],
                  });
                }}
              >
                <Plus className="h-3 w-3" /> Add
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={kfProperty}
                onChange={(e) => setKfProperty(e.target.value as KeyframeProp)}
                className="h-7 rounded border border-[var(--dv-border)] bg-[var(--dv-surface)] px-1.5 text-[11px]"
              >
                <option value="scale">Scale</option>
                <option value="opacity">Opacity</option>
                <option value="posX">Pos X</option>
                <option value="posY">Pos Y</option>
                <option value="rotateDeg">Rotate</option>
              </select>
              <select
                value={kfEasing}
                onChange={(e) =>
                  setKfEasing(e.target.value as ClipKeyframe["easing"])
                }
                className="h-7 rounded border border-[var(--dv-border)] bg-[var(--dv-surface)] px-1.5 text-[11px]"
              >
                <option value="linear">Linear</option>
                <option value="ease-in">Ease In</option>
                <option value="ease-out">Ease Out</option>
                <option value="ease-in-out">Ease In/Out</option>
              </select>
            </div>
            {(selectedClip.keyframes || []).length > 0 && (
              <div className="space-y-1 max-h-24 overflow-y-auto">
                {(selectedClip.keyframes || []).map((kf) => {
                  const summary = [
                    kf.scale !== undefined ? `scale:${kf.scale}` : null,
                    kf.opacity !== undefined ? `op:${kf.opacity}` : null,
                    kf.posX !== undefined ? `x:${kf.posX}` : null,
                    kf.posY !== undefined ? `y:${kf.posY}` : null,
                    kf.rotateDeg !== undefined ? `rot:${kf.rotateDeg}` : null,
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <div
                      key={kf.id}
                      className="flex items-center justify-between text-[10px] rounded bg-[var(--dv-surface)] px-2 py-1"
                    >
                      <button
                        onClick={() =>
                          onSeek?.(selectedClip.startTime + kf.timeSec)
                        }
                        className="font-mono text-[#E8913C] hover:underline cursor-pointer"
                      >
                        +{kf.timeSec.toFixed(1)}s • {summary || "kf"}
                      </button>
                      <button
                        onClick={() =>
                          onUpdateVideoClip(selectedClip.id, {
                            keyframes: (selectedClip.keyframes || []).filter(
                              (k) => k.id !== kf.id
                            ),
                          })
                        }
                        className="text-[var(--dv-muted)] hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {selectedText && (
        <div className="border-b border-[var(--dv-border)] p-4 space-y-3 bg-amber-500/[0.05]">
          <span className="text-xs font-semibold text-amber-400 block">
            Text Overlay Properties
          </span>
          <Input
            value={selectedText.text}
            onChange={(e) =>
              onUpdateTextOverlay(selectedText.id, { text: e.target.value })
            }
          />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-[var(--dv-muted)]">
                Start (s)
              </label>
              <Input
                type="number"
                step="0.1"
                value={selectedText.startTime}
                onChange={(e) =>
                  onUpdateTextOverlay(selectedText.id, {
                    startTime: Math.max(0, Number(e.target.value)),
                  })
                }
              />
            </div>
            <div>
              <label className="text-[10px] text-[var(--dv-muted)]">
                End (s)
              </label>
              <Input
                type="number"
                step="0.1"
                value={selectedText.endTime}
                onChange={(e) =>
                  onUpdateTextOverlay(selectedText.id, {
                    endTime: Math.max(
                      selectedText.startTime + 0.3,
                      Number(e.target.value)
                    ),
                  })
                }
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                <span>Pos X</span>
                <span>{selectedText.xPercent}%</span>
              </div>
              <Slider
                value={[selectedText.xPercent]}
                min={5}
                max={95}
                step={1}
                onValueChange={([v]) =>
                  onUpdateTextOverlay(selectedText.id, { xPercent: v })
                }
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                <span>Pos Y</span>
                <span>{selectedText.yPercent}%</span>
              </div>
              <Slider
                value={[selectedText.yPercent]}
                min={5}
                max={95}
                step={1}
                onValueChange={([v]) =>
                  onUpdateTextOverlay(selectedText.id, { yPercent: v })
                }
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                <span>Scale</span>
                <span>{Math.round((selectedText.scale ?? 1) * 100)}%</span>
              </div>
              <Slider
                value={[selectedText.scale ?? 1]}
                min={0.3}
                max={3.5}
                step={0.05}
                onValueChange={([v]) =>
                  onUpdateTextOverlay(selectedText.id, { scale: v })
                }
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                <span>Rotate</span>
                <span>{selectedText.rotationDeg ?? 0}°</span>
              </div>
              <Slider
                value={[selectedText.rotationDeg ?? 0]}
                min={-180}
                max={180}
                step={1}
                onValueChange={([v]) =>
                  onUpdateTextOverlay(selectedText.id, { rotationDeg: v })
                }
              />
            </div>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--dv-muted)]">Lock Overlay Position</span>
            <Switch
              checked={Boolean(selectedText.locked)}
              onCheckedChange={(locked) =>
                onUpdateTextOverlay(selectedText.id, { locked })
              }
            />
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--dv-muted)]">Gradient Fill</span>
            <Switch
              checked={Boolean(selectedText.gradient)}
              onCheckedChange={(v) =>
                onUpdateTextOverlay(selectedText.id, { gradient: v })
              }
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--dv-muted)]">Text Color</span>
            <input
              type="color"
              value={selectedText.color}
              onChange={(e) =>
                onUpdateTextOverlay(selectedText.id, { color: e.target.value })
              }
              className="h-7 w-10 rounded bg-transparent cursor-pointer"
            />
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <Button
              size="xs"
              variant={selectedText.italic ? "primary" : "outline"}
              onClick={() =>
                onUpdateTextOverlay(selectedText.id, {
                  italic: !selectedText.italic,
                })
              }
            >
              Italic
            </Button>
            <Button
              size="xs"
              variant={selectedText.underline ? "primary" : "outline"}
              onClick={() =>
                onUpdateTextOverlay(selectedText.id, {
                  underline: !selectedText.underline,
                })
              }
            >
              Underline
            </Button>
            <Button
              size="xs"
              variant={selectedText.strikethrough ? "primary" : "outline"}
              onClick={() =>
                onUpdateTextOverlay(selectedText.id, {
                  strikethrough: !selectedText.strikethrough,
                })
              }
            >
              Strike
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(["none", "uppercase", "lowercase"] as const).map((tr) => (
              <button
                key={tr}
                onClick={() =>
                  onUpdateTextOverlay(selectedText.id, { textTransform: tr })
                }
                className={cn(
                  "rounded border py-1 text-[10px] font-medium cursor-pointer transition-colors",
                  (selectedText.textTransform || "none") === tr
                    ? "border-[var(--dv-amber)] bg-[var(--dv-amber)]/15 text-[var(--dv-text)]"
                    : "border-[var(--dv-border)] text-[var(--dv-muted)]"
                )}
              >
                {tr === "none" ? "Aa" : tr === "uppercase" ? "AA" : "aa"}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(["left", "center", "right"] as const).map((al) => (
              <button
                key={al}
                onClick={() =>
                  onUpdateTextOverlay(selectedText.id, { textAlign: al })
                }
                className={cn(
                  "rounded border py-1 text-[10px] font-medium capitalize cursor-pointer transition-colors",
                  (selectedText.textAlign || "center") === al
                    ? "border-[var(--dv-amber)] bg-[var(--dv-amber)]/15 text-[var(--dv-text)]"
                    : "border-[var(--dv-border)] text-[var(--dv-muted)]"
                )}
              >
                {al}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                <span>Letter Spc</span>
                <span>{selectedText.letterSpacing ?? 0}px</span>
              </div>
              <Slider
                value={[selectedText.letterSpacing ?? 0]}
                min={-3}
                max={16}
                step={0.5}
                onValueChange={([v]) =>
                  onUpdateTextOverlay(selectedText.id, { letterSpacing: v })
                }
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                <span>Line Spc</span>
                <span>{(selectedText.lineHeight ?? 1.2).toFixed(2)}</span>
              </div>
              <Slider
                value={[selectedText.lineHeight ?? 1.2]}
                min={0.8}
                max={2.4}
                step={0.05}
                onValueChange={([v]) =>
                  onUpdateTextOverlay(selectedText.id, { lineHeight: v })
                }
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex items-center justify-between text-[10px] text-[var(--dv-muted)]">
              <span>Stroke</span>
              <input
                type="color"
                value={selectedText.strokeColor || "#000000"}
                onChange={(e) =>
                  onUpdateTextOverlay(selectedText.id, {
                    strokeColor: e.target.value,
                  })
                }
                className="h-6 w-8 rounded bg-transparent cursor-pointer"
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                <span>Stroke W</span>
                <span>{selectedText.strokeWidth ?? 0}px</span>
              </div>
              <Slider
                value={[selectedText.strokeWidth ?? 0]}
                min={0}
                max={8}
                step={0.5}
                onValueChange={([v]) =>
                  onUpdateTextOverlay(selectedText.id, { strokeWidth: v })
                }
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                <span>Glow</span>
                <span>{selectedText.glowBlur ?? 0}px</span>
              </div>
              <Slider
                value={[selectedText.glowBlur ?? 0]}
                min={0}
                max={32}
                step={1}
                onValueChange={([v]) =>
                  onUpdateTextOverlay(selectedText.id, { glowBlur: v })
                }
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                <span>Curve</span>
                <span>{selectedText.curveDeg ?? 0}°</span>
              </div>
              <Slider
                value={[selectedText.curveDeg ?? 0]}
                min={-65}
                max={65}
                step={5}
                onValueChange={([v]) =>
                  onUpdateTextOverlay(selectedText.id, { curveDeg: v })
                }
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                <span>Shadow Blur</span>
                <span>{selectedText.shadowBlur ?? 0}px</span>
              </div>
              <Slider
                value={[selectedText.shadowBlur ?? 0]}
                min={0}
                max={24}
                step={1}
                onValueChange={([v]) =>
                  onUpdateTextOverlay(selectedText.id, { shadowBlur: v })
                }
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-[var(--dv-muted)]">
                <span>BG Opacity</span>
                <span>{Math.round((selectedText.backgroundOpacity ?? 0) * 100)}%</span>
              </div>
              <Slider
                value={[selectedText.backgroundOpacity ?? 0]}
                min={0}
                max={1}
                step={0.05}
                onValueChange={([v]) =>
                  onUpdateTextOverlay(selectedText.id, { backgroundOpacity: v })
                }
              />
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-[var(--dv-muted)]">
              <span>Opacity</span>
              <span>{Math.round((selectedText.opacity ?? 1) * 100)}%</span>
            </div>
            <Slider
              value={[selectedText.opacity ?? 1]}
              min={0.1}
              max={1}
              step={0.05}
              onValueChange={([v]) =>
                onUpdateTextOverlay(selectedText.id, { opacity: v })
              }
            />
          </div>
          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-[var(--dv-muted)]">
              Text Keyframes ({selectedText.keyframes?.length ?? 0})
            </span>
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                const kf = {
                  id: `tkf-${Date.now()}`,
                  timeSec: Math.max(0, Math.round((currentTime - selectedText.startTime) * 100) / 100),
                  scale: selectedText.scale ?? 1,
                  opacity: selectedText.opacity ?? 1,
                  posX: selectedText.xPercent,
                  posY: selectedText.yPercent,
                  rotateDeg: selectedText.rotationDeg ?? 0,
                  easing: "ease-in-out" as const,
                };
                onUpdateTextOverlay(selectedText.id, {
                  keyframes: [...(selectedText.keyframes || []), kf],
                });
              }}
            >
              + Keyframe
            </Button>
          </div>
        </div>
      )}

      {selectedAudio && (
        <div className="border-b border-[var(--dv-border)] p-4 space-y-3 bg-emerald-500/[0.05]">
          <span className="text-xs font-semibold text-emerald-400 block">
            Audio Track: {selectedAudio.label}
          </span>
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-[var(--dv-muted)]">
              <span>Volume</span>
              <span>{Math.round(selectedAudio.volume * 100)}%</span>
            </div>
            <Slider
              value={[selectedAudio.volume]}
              min={0}
              max={1.2}
              step={0.05}
              onValueChange={([v]) =>
                onUpdateAudioClip(selectedAudio.id, { volume: v })
              }
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-[var(--dv-muted)]">
                Fade In (s)
              </label>
              <Input
                type="number"
                step="0.2"
                min={0}
                value={selectedAudio.fadeInSec}
                onChange={(e) =>
                  onUpdateAudioClip(selectedAudio.id, {
                    fadeInSec: Math.max(0, Number(e.target.value)),
                  })
                }
              />
            </div>
            <div>
              <label className="text-[10px] text-[var(--dv-muted)]">
                Fade Out (s)
              </label>
              <Input
                type="number"
                step="0.2"
                min={0}
                value={selectedAudio.fadeOutSec}
                onChange={(e) =>
                  onUpdateAudioClip(selectedAudio.id, {
                    fadeOutSec: Math.max(0, Number(e.target.value)),
                  })
                }
              />
            </div>
          </div>
          <div>
            <label className="block text-[10px] text-[var(--dv-muted)] mb-1">
              Equalizer Preset
            </label>
            <select
              value={selectedAudio.eqPreset || "flat"}
              onChange={(e) =>
                onUpdateAudioClip(selectedAudio.id, {
                  eqPreset: e.target.value as AudioClip["eqPreset"],
                })
              }
              className="h-8 w-full rounded-lg border border-[var(--dv-border)] bg-[var(--dv-surface)] px-2 text-xs"
            >
              <option value="flat">Flat (Original)</option>
              <option value="voice">Voice Clarity</option>
              <option value="podcast">Podcast Broadcast</option>
              <option value="bass-boost">Bass Boost</option>
              <option value="bright">Bright Crisp</option>
            </select>
          </div>
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-[var(--dv-muted)]">
              <span>Pitch Shift</span>
              <span>{selectedAudio.pitchSemitones || 0} st</span>
            </div>
            <Slider
              value={[selectedAudio.pitchSemitones || 0]}
              min={-6}
              max={6}
              step={1}
              onValueChange={([v]) =>
                onUpdateAudioClip(selectedAudio.id, { pitchSemitones: v })
              }
            />
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--dv-muted)]">Studio Reverb</span>
            <Switch
              checked={Boolean(selectedAudio.reverb && selectedAudio.reverb > 0)}
              onCheckedChange={(on) =>
                onUpdateAudioClip(selectedAudio.id, { reverb: on ? 0.35 : 0 })
              }
            />
          </div>
        </div>
      )}

      {selectedEffect && (
        <div className="border-b border-[var(--dv-border)] p-4 space-y-3 bg-pink-500/[0.05]">
          <span className="text-xs font-semibold text-pink-400 block">
            Effect: {selectedEffect.label}
          </span>
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-[var(--dv-muted)]">
              <span>Intensity</span>
              <span>{Math.round(selectedEffect.intensity * 100)}%</span>
            </div>
            <Slider
              value={[selectedEffect.intensity]}
              min={0.1}
              max={1}
              step={0.05}
              onValueChange={([v]) =>
                onUpdateEffect(selectedEffect.id, { intensity: v })
              }
            />
          </div>
        </div>
      )}

      {!selectedClip &&
        !selectedAudio &&
        !selectedText &&
        !selectedEffect &&
        selected?.type !== "subtitle" && (
          <div className="p-4 border-b border-[var(--dv-border)] space-y-2">
            <p className="dv-eyebrow text-[#E8913C]">Properties Inspector</p>
            <p className="text-xs text-[var(--dv-text-soft)] leading-relaxed">
              Select a video clip, audio track, text layer, or effect on the timeline to inspect transforms, timing, speed, crop, and mix.
            </p>
          </div>
        )}

      {/* Quick Video Color Readout */}
      <div className="mt-auto border-t border-[var(--dv-border)] p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--dv-muted)]">
            Color Grade
          </span>
          <Button
            variant="ghost"
            size="xs"
            onClick={() =>
              onUpdateColorAdjustments({
                brightness: 0,
                contrast: 1,
                saturation: 1,
                temperature: 0,
                exposure: 0,
              })
            }
          >
            Reset
          </Button>
        </div>
        <div className="space-y-2">
          <div className="flex justify-between text-[11px] text-[var(--dv-muted)]">
            <span>Contrast</span>
            <span>{colorAdjustments.contrast.toFixed(2)}</span>
          </div>
          <Slider
            value={[colorAdjustments.contrast]}
            min={0.6}
            max={1.6}
            step={0.05}
            onValueChange={([v]) => onUpdateColorAdjustments({ contrast: v })}
          />
          <div className="flex justify-between text-[11px] text-[var(--dv-muted)]">
            <span>Saturation</span>
            <span>{colorAdjustments.saturation.toFixed(2)}</span>
          </div>
          <Slider
            value={[colorAdjustments.saturation]}
            min={0}
            max={1.8}
            step={0.05}
            onValueChange={([v]) =>
              onUpdateColorAdjustments({ saturation: v })
            }
          />
        </div>
      </div>
    </aside>
  );
}
