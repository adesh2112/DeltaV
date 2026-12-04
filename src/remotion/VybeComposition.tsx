"use client";

import React from "react";
import {
  AbsoluteFill,
  Html5Audio,
  Html5Video,
  interpolate,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  AudioClip,
  ClipKeyframe,
  ColorAdjustments,
  EffectClip,
  ReframeSettings,
  SubtitleSegmentDTO,
  SubtitleStyle,
  TextOverlay,
  TrackState,
  TransitionClip,
  VideoClip,
} from "@/lib/types";

export interface VybeCompositionProps {
  videoSrc: string | null;
  clips: VideoClip[];
  audioClips: AudioClip[];
  segments: SubtitleSegmentDTO[];
  subtitleStyle: SubtitleStyle;
  textOverlays: TextOverlay[];
  effects: EffectClip[];
  transitions?: TransitionClip[];
  colorAdjustments: ColorAdjustments;
  reframe: ReframeSettings;
  brandBadgeText?: string | null;
  showBrandLogo?: boolean;
  showSubtitles?: boolean;
  backgroundColor?: string;
  trackStates?: Record<string, TrackState>;
}

function applyKeyframeEasing(t: number, easing: ClipKeyframe["easing"]): number {
  const x = Math.max(0, Math.min(1, t));
  if (easing === "ease-in") return x * x;
  if (easing === "ease-out") return 1 - (1 - x) * (1 - x);
  if (easing === "ease-in-out") {
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  }
  return x;
}

function interpolateClipKeyframes(
  keyframes: ClipKeyframe[] | undefined,
  clipElapsed: number,
  property: "scale" | "opacity" | "posX" | "posY" | "rotateDeg",
  fallback: number
): number {
  if (!keyframes || keyframes.length === 0) return fallback;
  const matching = keyframes
    .filter((k) => k[property] !== undefined)
    .sort((a, b) => a.timeSec - b.timeSec);
  if (matching.length === 0) return fallback;
  if (clipElapsed <= matching[0].timeSec) {
    return matching[0][property] ?? fallback;
  }
  const last = matching[matching.length - 1];
  if (clipElapsed >= last.timeSec) {
    return last[property] ?? fallback;
  }
  for (let i = 0; i < matching.length - 1; i++) {
    const a = matching[i];
    const b = matching[i + 1];
    if (clipElapsed >= a.timeSec && clipElapsed <= b.timeSec) {
      const span = Math.max(0.001, b.timeSec - a.timeSec);
      const rawT = (clipElapsed - a.timeSec) / span;
      const eased = applyKeyframeEasing(rawT, b.easing || a.easing);
      const va = a[property] ?? fallback;
      const vb = b[property] ?? fallback;
      return va + (vb - va) * eased;
    }
  }
  return fallback;
}

function hexToRgba(hex: string, opacity: number): string {
  const clean = hex.replace("#", "").padEnd(6, "0").slice(0, 6);
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, opacity))})`;
}

export const VybeComposition: React.FC<VybeCompositionProps> = ({
  videoSrc,
  clips,
  audioClips,
  segments,
  subtitleStyle,
  textOverlays,
  effects,
  transitions = [],
  colorAdjustments,
  reframe,
  brandBadgeText,
  showBrandLogo,
  showSubtitles = true,
  backgroundColor = "#0A0C0E",
  trackStates = {},
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentTime = frame / fps;

  const activeClip =
    clips.find(
      (c) => currentTime >= c.startTime && currentTime <= c.endTime
    ) || clips[0];

  const clipElapsed = activeClip ? Math.max(0, currentTime - activeClip.startTime) : currentTime;

  const activeEffects = effects.filter(
    (e) => currentTime >= e.startTime && currentTime <= e.endTime
  );

  const kfScale = interpolateClipKeyframes(
    activeClip?.keyframes,
    clipElapsed,
    "scale",
    activeClip?.scale ?? 1
  );
  const kfOpacity = interpolateClipKeyframes(
    activeClip?.keyframes,
    clipElapsed,
    "opacity",
    activeClip?.opacity ?? 1
  );
  const kfPosX = interpolateClipKeyframes(
    activeClip?.keyframes,
    clipElapsed,
    "posX",
    activeClip?.posX ?? 0
  );
  const kfPosY = interpolateClipKeyframes(
    activeClip?.keyframes,
    clipElapsed,
    "posY",
    activeClip?.posY ?? 0
  );
  const kfRotate = interpolateClipKeyframes(
    activeClip?.keyframes,
    clipElapsed,
    "rotateDeg",
    activeClip?.rotateDeg ?? 0
  );

  let dynamicZoom = (reframe?.zoom || 1) * kfScale;
  let hasVignette = false;
  let flashOpacity = 0;
  let extraBlurPx = 0;
  let extraGlow = 0;
  let extraContrast = 0;
  let extraSepia = 0;
  let extraSaturate = 0;
  let hasChromatic = false;
  let hasGrain = false;
  let hasLightLeak = false;
  let hasVhs = false;
  let glitchOffsetX = 0;
  let shakeX = 0;
  let shakeY = 0;

  for (const eff of activeEffects) {
    const progress =
      (currentTime - eff.startTime) /
      Math.max(0.1, eff.endTime - eff.startTime);
    const k = eff.intensity;
    if (eff.type === "zoom-in") {
      dynamicZoom *= 1 + k * 0.24 * progress;
    } else if (eff.type === "zoom-out") {
      dynamicZoom *= 1 + k * 0.24 * (1 - progress);
    } else if (eff.type === "vignette") {
      hasVignette = true;
    } else if (eff.type === "flash") {
      flashOpacity = Math.max(0, (1 - progress) * 0.48 * k);
    } else if (
      eff.type === "blur" ||
      eff.type === "lens-blur" ||
      eff.type === "motion-blur" ||
      eff.type === "zoom-blur"
    ) {
      extraBlurPx = Math.max(extraBlurPx, Math.round(k * 9));
      if (eff.type === "zoom-blur") dynamicZoom *= 1 + k * 0.08;
    } else if (eff.type === "glow" || eff.type === "dreamy") {
      extraGlow = Math.max(extraGlow, k * 0.22);
      if (eff.type === "dreamy") extraBlurPx = Math.max(extraBlurPx, Math.round(k * 2.5));
    } else if (eff.type === "chromatic" || eff.type === "rgb-split") {
      hasChromatic = true;
    } else if (eff.type === "film-grain" || eff.type === "noise") {
      hasGrain = true;
    } else if (eff.type === "glitch") {
      hasChromatic = true;
      glitchOffsetX = Math.sin(frame * 1.9) * 6 * k;
    } else if (eff.type === "camera-shake") {
      shakeX = Math.sin(frame * 1.4) * 2.4 * k;
      shakeY = Math.cos(frame * 1.9) * 1.8 * k;
    } else if (eff.type === "vintage" || eff.type === "retro" || eff.type === "analog-film") {
      extraSepia = Math.max(extraSepia, 0.34 * k);
      hasGrain = true;
      hasVignette = true;
    } else if (eff.type === "cinematic") {
      extraContrast += 0.18 * k;
      hasVignette = true;
    } else if (eff.type === "vhs") {
      hasVhs = true;
      hasChromatic = true;
      hasGrain = true;
    } else if (eff.type === "light-leaks" || eff.type === "film-burn") {
      hasLightLeak = true;
      extraGlow = Math.max(extraGlow, 0.14 * k);
    } else if (eff.type === "sharpen") {
      extraContrast += 0.14 * k;
      extraSaturate += 0.1 * k;
    } else if (eff.type === "pixelation" || eff.type === "distortion") {
      extraContrast += 0.08 * k;
      extraBlurPx = Math.max(extraBlurPx, Math.round(k * 3));
    }
  }

  // Active transitions
  let transitionOpacity = 1;
  let transitionTranslateX = 0;
  let transitionClipInset = 0;
  let transitionRotateDeg = 0;
  let transitionWhiteFlash = 0;
  for (const tr of transitions) {
    if (
      tr.type !== "none" &&
      currentTime >= tr.atTime &&
      currentTime <= tr.atTime + tr.durationSec
    ) {
      const p =
        (currentTime - tr.atTime) / Math.max(0.1, tr.durationSec);
      if (tr.type === "fade" || tr.type === "dissolve" || tr.type === "fade-black") {
        transitionOpacity = Math.min(transitionOpacity, p);
      } else if (tr.type === "fade-white") {
        transitionWhiteFlash = Math.max(transitionWhiteFlash, (1 - p) * 0.85);
      } else if (tr.type === "slide-left" || tr.type === "push") {
        transitionTranslateX = (1 - p) * 32;
      } else if (tr.type === "slide-right") {
        transitionTranslateX = -(1 - p) * 32;
      } else if (tr.type === "zoom" || tr.type === "zoom-in") {
        dynamicZoom *= 1 + (1 - p) * 0.28;
      } else if (tr.type === "zoom-out") {
        dynamicZoom *= 0.78 + p * 0.22;
      } else if (tr.type === "wipe") {
        transitionClipInset = Math.round((1 - p) * 50);
      } else if (tr.type === "blur") {
        extraBlurPx = Math.max(extraBlurPx, Math.round((1 - p) * 14));
      } else if (tr.type === "spin") {
        transitionRotateDeg = (1 - p) * 90;
      }
    }
  }

  // CSS Color Filter (including highlights, shadows, hue, tint, whites, blacks)
  const brightness =
    1 +
    (colorAdjustments?.brightness || 0) +
    (colorAdjustments?.exposure || 0) * 0.4 +
    (colorAdjustments?.highlights || 0) * 0.12 +
    (colorAdjustments?.whites || 0) * 0.1 -
    (colorAdjustments?.shadows || 0) * 0.08 +
    extraGlow;
  const contrast =
    (colorAdjustments?.contrast ?? 1) +
    (colorAdjustments?.highlights || 0) * 0.1 -
    (colorAdjustments?.shadows || 0) * 0.08 -
    (colorAdjustments?.blacks || 0) * 0.08 +
    extraContrast;
  const saturate =
    (colorAdjustments?.saturation ?? 1) + extraGlow * 0.6 + extraSaturate;
  const sepia = Math.min(
    1,
    (colorAdjustments?.temperature > 0
      ? colorAdjustments.temperature * 0.22
      : 0) + extraSepia
  );
  const hueRotate =
    (colorAdjustments?.temperature < 0 ? colorAdjustments.temperature * 18 : 0) +
    (colorAdjustments?.hue || 0) +
    (colorAdjustments?.tint || 0) * 28;

  const filterCss = `brightness(${brightness.toFixed(2)}) contrast(${contrast.toFixed(
    2
  )}) saturate(${saturate.toFixed(2)}) sepia(${sepia.toFixed(
    2
  )}) hue-rotate(${hueRotate.toFixed(1)}deg)${
    extraBlurPx > 0 ? ` blur(${extraBlurPx}px)` : ""
  }`;

  const cropX = activeClip?.cropX || 0;
  const cropY = activeClip?.cropY || 0;
  const cropW = activeClip?.cropWidth || 100;
  const cropH = activeClip?.cropHeight || 100;
  const clipInsetTop = Math.max(transitionClipInset, cropY);
  const clipInsetLeft = Math.max(0, cropX);
  const clipInsetRight = Math.max(0, 100 - (cropX + cropW));
  const clipInsetBottom = Math.max(0, 100 - (cropY + cropH));

  const maskSize = Math.max(15, Math.min(100, activeClip?.maskSize ?? 75));
  const computedClipPath =
    activeClip?.maskShape === "circle"
      ? `circle(${Math.round(maskSize * 0.5)}% at 50% 50%)`
      : activeClip?.maskShape === "rectangle"
      ? `inset(${Math.round((100 - maskSize) / 2)}% round 12px)`
      : activeClip?.maskShape === "split-h"
      ? `inset(0% 0% ${100 - maskSize}% 0%)`
      : activeClip?.maskShape === "split-v"
      ? `inset(0% ${100 - maskSize}% 0% 0%)`
      : `inset(${clipInsetTop}% ${clipInsetRight}% ${clipInsetBottom}% ${clipInsetLeft}%)`;

  const videoTrackHidden = trackStates.video?.hidden === true;
  const videoTrackMuted = trackStates.video?.muted === true;
  const audioTrackMuted = trackStates.audio?.muted === true;
  const textTrackHidden = trackStates.text?.hidden === true;
  const subsTrackHidden = trackStates.subtitles?.hidden === true;

  const activeSegment = showSubtitles
    ? segments.find(
        (s) => currentTime >= s.startTime && currentTime <= s.endTime
      )
    : undefined;

  let subOpacity = 1;
  let subScale = 1;
  let subTranslateY = 0;

  if (activeSegment) {
    const segFrame = Math.max(
      0,
      Math.round((currentTime - activeSegment.startTime) * fps)
    );
    const segTotalFrames = Math.max(
      4,
      Math.round((activeSegment.endTime - activeSegment.startTime) * fps)
    );

    if (subtitleStyle.animation === "fade") {
      subOpacity = interpolate(
        segFrame,
        [0, 5, Math.max(6, segTotalFrames - 5), segTotalFrames],
        [0, 1, 1, 0],
        { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
      );
    } else if (subtitleStyle.animation === "pop") {
      const spr = spring({
        frame: segFrame,
        fps,
        config: { damping: 14, stiffness: 220, mass: 0.6 },
      });
      subScale = interpolate(spr, [0, 1], [0.84, 1]);
      subOpacity = interpolate(spr, [0, 1], [0.2, 1]);
    } else if (subtitleStyle.animation === "bounce") {
      const spr = spring({
        frame: segFrame,
        fps,
        config: { damping: 9, stiffness: 260, mass: 0.7 },
      });
      subTranslateY = interpolate(spr, [0, 1], [18, 0]);
      subScale = interpolate(spr, [0, 1], [0.88, 1]);
    }
  }

  const topPercent =
    subtitleStyle.position === "top"
      ? 10
      : subtitleStyle.position === "center"
      ? 50
      : subtitleStyle.position === "custom"
      ? subtitleStyle.customYPercent
      : 83;

  const renderSubtitleText = (seg: SubtitleSegmentDTO) => {
    const raw = subtitleStyle.uppercase ? seg.text.toUpperCase() : seg.text;
    const words = raw.split(/\s+/).filter(Boolean);
    const segDuration = Math.max(0.2, seg.endTime - seg.startTime);
    const relTime = Math.max(0, currentTime - seg.startTime);

    if (subtitleStyle.animation === "typewriter") {
      const ratio = Math.min(1, relTime / (segDuration * 0.8));
      const charCount = Math.max(1, Math.floor(raw.length * ratio));
      return <span>{raw.slice(0, charCount)}</span>;
    }

    if (
      subtitleStyle.animation === "karaoke" ||
      subtitleStyle.animation === "word-reveal"
    ) {
      const wordTimestamps = seg.words;
      const activeIdx =
        wordTimestamps && wordTimestamps.length > 0
          ? wordTimestamps.findIndex(
              (w) => currentTime >= w.start && currentTime <= w.end
            )
          : Math.min(
              words.length - 1,
              Math.floor((relTime / segDuration) * words.length)
            );

      return words.map((word, idx) => {
        const isCurrent = idx === activeIdx;
        const isRevealed =
          subtitleStyle.animation === "word-reveal" ? idx <= activeIdx : true;

        if (!isRevealed) {
          return (
            <span key={idx} style={{ opacity: 0.15 }}>
              {word}{" "}
            </span>
          );
        }

        return (
          <span
            key={idx}
            style={{
              color:
                isCurrent && subtitleStyle.highlightKeywords
                  ? subtitleStyle.highlightColor
                  : subtitleStyle.textColor,
              display: "inline-block",
              transform: isCurrent ? "scale(1.06)" : "scale(1)",
              transition: "transform 80ms ease",
              marginRight: "0.28em",
            }}
          >
            {word}
          </span>
        );
      });
    }

    if (subtitleStyle.highlightKeywords && words.length >= 3) {
      const highlightIdx = words.length - 1;
      return words.map((word, idx) => (
        <span
          key={idx}
          style={{
            color:
              idx === highlightIdx
                ? subtitleStyle.highlightColor
                : subtitleStyle.textColor,
            marginRight: "0.28em",
          }}
        >
          {word}
        </span>
      ));
    }

    return <span>{raw}</span>;
  };

  const sortedClips = [...clips].sort((a, b) => a.startTime - b.startTime);

  return (
    <AbsoluteFill style={{ backgroundColor, overflow: "hidden" }}>
      {videoSrc && !videoTrackHidden ? (
        <AbsoluteFill
          style={{
            opacity: Math.max(0, Math.min(1, transitionOpacity * kfOpacity)),
            filter: filterCss,
            mixBlendMode: (activeClip?.blendMode || "normal") as React.CSSProperties["mixBlendMode"],
            clipPath: computedClipPath,
            transform: `scale(${dynamicZoom}) scaleX(${
              activeClip?.flipH ? -1 : 1
            }) scaleY(${activeClip?.flipV ? -1 : 1}) translate(${
              (reframe?.panX || 0) + kfPosX + transitionTranslateX + glitchOffsetX + shakeX
            }%, ${(reframe?.panY || 0) + kfPosY + shakeY}%) rotate(${kfRotate + transitionRotateDeg}deg)`,
            transition: "transform 80ms linear",
          }}
        >
          {sortedClips.length > 0 ? (
            sortedClips.map((clip) => {
              const fromFrame = Math.max(0, Math.round(clip.startTime * fps));
              const durFrames = Math.max(
                1,
                Math.round((clip.endTime - clip.startTime) * fps)
              );
              const trimBeforeFrames = Math.max(
                0,
                Math.round((clip.sourceStart || 0) * fps)
              );
              return (
                <Sequence
                  key={clip.id}
                  from={fromFrame}
                  durationInFrames={durFrames}
                >
                  <Html5Video
                    src={videoSrc}
                    trimBefore={trimBeforeFrames}
                    muted={(clip.muted ?? false) || videoTrackMuted}
                    volume={clip.volume ?? 1}
                    playbackRate={clip.speed ?? 1}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                    }}
                  />
                </Sequence>
              );
            })
          ) : (
            <Html5Video
              src={videoSrc}
              muted={(activeClip?.muted ?? false) || videoTrackMuted}
              volume={activeClip?.volume ?? 1}
              playbackRate={activeClip?.speed ?? 1}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
              }}
            />
          )}
        </AbsoluteFill>
      ) : (
        <AbsoluteFill
          style={{
            background:
              "radial-gradient(circle at 35% 30%, rgba(232,145,60,0.09), transparent 58%), #0A0C0E",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#9EA5A8",
            fontSize: 22,
            fontFamily: "Sora, sans-serif",
            letterSpacing: "-0.01em",
          }}
        >
          {videoTrackHidden
            ? "Video track hidden"
            : "Upload a video in Media to start previewing in DeltaV by AIM"}
        </AbsoluteFill>
      )}

      {!audioTrackMuted &&
        audioClips.map((ac) =>
          ac.srcUrl && currentTime >= ac.startTime && currentTime <= ac.endTime ? (
            <Html5Audio
              key={ac.id}
              src={ac.srcUrl}
              volume={ac.muted ? 0 : ac.volume}
              playbackRate={ac.speed ?? 1}
            />
          ) : null
        )}

      {hasChromatic && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            boxShadow:
              "inset 6px 0 18px rgba(239,68,68,0.28), inset -6px 0 18px rgba(59,130,246,0.28)",
            mixBlendMode: "screen",
          }}
        />
      )}

      {hasGrain && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            opacity: 0.14,
            backgroundImage:
              "repeating-radial-gradient(circle at 17% 32%, rgba(255,255,255,0.25) 0, rgba(0,0,0,0.2) 2px)",
          }}
        />
      )}

      {hasVignette && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            background:
              "radial-gradient(circle, transparent 45%, rgba(0,0,0,0.75) 100%)",
          }}
        />
      )}

      {(flashOpacity > 0 || transitionWhiteFlash > 0) && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            backgroundColor: `rgba(255,255,255,${Math.max(
              flashOpacity,
              transitionWhiteFlash
            )})`,
          }}
        />
      )}

      {hasLightLeak && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            background:
              "radial-gradient(circle at 12% 20%, rgba(232,145,60,0.42), transparent 55%)",
            mixBlendMode: "screen",
          }}
        />
      )}

      {hasVhs && (
        <AbsoluteFill
          style={{
            pointerEvents: "none",
            backgroundImage:
              "repeating-linear-gradient(0deg, rgba(255,255,255,0.06) 0px, rgba(0,0,0,0.18) 2px, transparent 4px)",
          }}
        />
      )}

      {showBrandLogo && brandBadgeText && (
        <div
          style={{
            position: "absolute",
            top: 28,
            right: 28,
            padding: "6px 14px",
            borderRadius: 10,
            backgroundColor: "rgba(9, 9, 14, 0.72)",
            border: "1px solid rgba(255,255,255,0.18)",
            color: "#FFFFFF",
            fontSize: 18,
            fontWeight: 700,
            letterSpacing: "0.04em",
            fontFamily: "Inter, sans-serif",
          }}
        >
          {brandBadgeText}
        </div>
      )}

      {!textTrackHidden &&
        [...textOverlays]
          .filter((ov) => currentTime >= ov.startTime && currentTime <= ov.endTime)
          .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
          .map((ov) => {
            const ovElapsed = Math.max(0, currentTime - ov.startTime);
            const ovBaseScale = interpolateClipKeyframes(
              ov.keyframes,
              ovElapsed,
              "scale",
              ov.scale ?? 1
            );
            const ovBaseOpacity = interpolateClipKeyframes(
              ov.keyframes,
              ovElapsed,
              "opacity",
              ov.opacity ?? 1
            );
            const ovX = interpolateClipKeyframes(
              ov.keyframes,
              ovElapsed,
              "posX",
              ov.xPercent
            );
            const ovY = interpolateClipKeyframes(
              ov.keyframes,
              ovElapsed,
              "posY",
              ov.yPercent
            );
            const ovRot = interpolateClipKeyframes(
              ov.keyframes,
              ovElapsed,
              "rotateDeg",
              ov.rotationDeg ?? 0
            );

            const animDur = Math.max(0.1, ov.animDurationSec ?? 0.45);
            const animDelay = Math.max(0, ov.animDelaySec ?? 0);
            const speedMul = Math.max(0.25, ov.animSpeed ?? 1);
            const intensity = Math.max(0.2, Math.min(2.5, ov.animIntensity ?? 1));
            const effectiveDur = animDur / speedMul;
            const inT = Math.max(
              0,
              Math.min(1, (ovElapsed - animDelay) / Math.max(0.05, effectiveDur))
            );
            const remaining = Math.max(0, ov.endTime - currentTime);
            const outT =
              ov.outAnimation && ov.outAnimation !== "none"
                ? Math.max(0, Math.min(1, 1 - remaining / Math.max(0.05, effectiveDur)))
                : 0;

            let animOpacity = 1;
            let animScale = 1;
            let animTx = 0;
            let animTy = 0;
            let animBlur = 0;
            let clipPath: string | undefined;

            const inAnim =
              ov.inAnimation && ov.inAnimation !== "none"
                ? ov.inAnimation
                : ov.animation !== "none"
                ? ov.animation
                : "none";

            if (inAnim === "fade-in" || inAnim === "fade") {
              animOpacity *= inT;
            } else if (
              inAnim === "slide-in" ||
              inAnim === "slide" ||
              inAnim === "slide-up"
            ) {
              const dist = (1 - inT) * 44 * intensity;
              const dir = ov.animDirection || (inAnim === "slide-up" ? "up" : "up");
              if (dir === "left") animTx -= dist;
              else if (dir === "right") animTx += dist;
              else if (dir === "down") animTy -= dist;
              else animTy += dist;
              animOpacity *= Math.min(1, inT * 1.6);
            } else if (inAnim === "zoom-in" || inAnim === "zoom") {
              animScale *= 0.45 + 0.55 * inT;
              animOpacity *= Math.min(1, inT * 1.4);
            } else if (
              inAnim === "pop-up" ||
              inAnim === "pop" ||
              inAnim === "elastic"
            ) {
              const sp = spring({
                frame: Math.max(0, Math.round((ovElapsed - animDelay) * fps * speedMul)),
                fps,
                config: { damping: inAnim === "elastic" ? 8 : 13, stiffness: 190 },
              });
              animScale *= 0.35 + 0.65 * sp;
            } else if (inAnim === "bounce") {
              const b = Math.abs(Math.sin(inT * Math.PI * 1.5)) * (1 - inT) * 24 * intensity;
              animTy -= b;
              animScale *= 0.8 + 0.2 * inT;
            } else if (inAnim === "blur-in" || inAnim === "blur") {
              animBlur += (1 - inT) * 10 * intensity;
              animOpacity *= inT;
            } else if (inAnim === "wipe" || inAnim === "reveal") {
              clipPath = `inset(0 ${Math.round((1 - inT) * 100)}% 0 0)`;
            }

            if (ov.outAnimation === "fade-out" || ov.outAnimation === "disappear") {
              animOpacity *= 1 - outT;
            } else if (ov.outAnimation === "slide-out") {
              animTx += outT * 56 * intensity;
              animOpacity *= 1 - outT;
            } else if (ov.outAnimation === "zoom-out") {
              animScale *= 1 - outT * 0.6;
              animOpacity *= 1 - outT;
            } else if (ov.outAnimation === "wipe-out") {
              clipPath = `inset(0 0 0 ${Math.round(outT * 100)}%)`;
            } else if (ov.outAnimation === "bounce-out") {
              animScale *= 1 + Math.sin(outT * Math.PI) * 0.14 - outT * 0.85;
              animOpacity *= 1 - outT;
            } else if (ov.outAnimation === "blur-out") {
              animBlur += outT * 10 * intensity;
              animOpacity *= 1 - outT;
            }

            if (ov.loopAnimation === "pulse") {
              animScale *= 1 + Math.sin(ovElapsed * 4 * speedMul) * 0.05 * intensity;
            } else if (ov.loopAnimation === "floating") {
              animTy += Math.sin(ovElapsed * 2.6 * speedMul) * 8 * intensity;
            } else if (ov.loopAnimation === "bounce") {
              animTy -= Math.abs(Math.sin(ovElapsed * 4.2 * speedMul)) * 12 * intensity;
            } else if (ov.loopAnimation === "shake") {
              animTx += Math.sin(ovElapsed * 28 * speedMul) * 4 * intensity;
            } else if (ov.loopAnimation === "flicker" || ov.loopAnimation === "flash") {
              animOpacity *= 0.65 + 0.35 * Math.sin(ovElapsed * 18 * speedMul);
            } else if (ov.loopAnimation === "wave") {
              animTy += Math.sin(ovElapsed * 5 * speedMul) * 5 * intensity;
            }

            let displayText = ov.text || "";
            if (ov.textTransform === "uppercase") displayText = displayText.toUpperCase();
            else if (ov.textTransform === "lowercase") displayText = displayText.toLowerCase();

            if (
              (inAnim === "typewriter" || inAnim === "letter-reveal") &&
              inT < 1 &&
              displayText.length > 0
            ) {
              const count = Math.max(1, Math.ceil(displayText.length * inT));
              displayText = displayText.slice(0, count);
            } else if (inAnim === "word-reveal" && inT < 1 && displayText.length > 0) {
              const words = displayText.split(/\s+/);
              const count = Math.max(1, Math.ceil(words.length * inT));
              displayText = words.slice(0, count).join(" ");
            }

            const ovScale = ovBaseScale * animScale;
            const isCircleShape = ov.shapeType === "circle";
            const isFrameShape = ov.shapeType === "frame" || ov.kind === "frame";
            const decorations: string[] = [];
            if (ov.underline) decorations.push("underline");
            if (ov.strikethrough) decorations.push("line-through");

            const shadows: string[] = [];
            if ((ov.shadowBlur ?? 0) > 0 || (ov.shadowDistance ?? 0) > 0) {
              shadows.push(
                `0px ${ov.shadowDistance ?? 2}px ${ov.shadowBlur ?? 6}px ${
                  ov.shadowColor || "rgba(0,0,0,0.7)"
                }`
              );
            }
            if ((ov.glowBlur ?? 0) > 0) {
              shadows.push(
                `0px 0px ${ov.glowBlur}px ${ov.glowColor || ov.color || "#E8913C"}`
              );
            }

            const curveVal = ov.curveDeg ?? 0;
            const isCurved = !ov.stickerImageUrl && Math.abs(curveVal) >= 5;
            const curvePathId = `curve-path-${ov.id}`;
            const padX =
              ov.paddingX !== undefined
                ? ov.paddingX
                : isFrameShape
                ? 26
                : isCircleShape
                ? 20
                : ov.kind === "lower-third"
                ? 22
                : !ov.gradient && ov.backgroundOpacity > 0
                ? 18
                : 6;
            const padY =
              ov.paddingY !== undefined
                ? ov.paddingY
                : isFrameShape
                ? 18
                : isCircleShape
                ? 16
                : ov.kind === "lower-third"
                ? 10
                : !ov.gradient && ov.backgroundOpacity > 0
                ? 8
                : 2;

            return (
              <div
                key={ov.id}
                style={{
                  position: "absolute",
                  left: `${ovX}%`,
                  top: `${ovY}%`,
                  transform: `translate(-50%, -50%) translate(${animTx}px, ${animTy}px) scale(${ovScale}) rotate(${ovRot}deg)`,
                  opacity: Math.max(0, Math.min(1, ovBaseOpacity * animOpacity)),
                  filter: animBlur > 0.2 ? `blur(${animBlur.toFixed(1)}px)` : undefined,
                  clipPath,
                  color: ov.gradient ? "transparent" : ov.color,
                  backgroundImage: ov.gradient
                    ? "linear-gradient(90deg, #E8913C, #EDE7DC, #2E6B72)"
                    : undefined,
                  WebkitBackgroundClip: ov.gradient ? "text" : undefined,
                  fontFamily: `${ov.fontFamily}, var(--font-devanagari), sans-serif`,
                  fontSize: ov.fontSize,
                  fontWeight: ov.fontWeight,
                  fontStyle: ov.italic ? "italic" : "normal",
                  textDecoration: decorations.length > 0 ? decorations.join(" ") : undefined,
                  lineHeight: ov.lineHeight ?? 1.2,
                  letterSpacing:
                    ov.letterSpacing !== undefined
                      ? `${ov.letterSpacing}px`
                      : undefined,
                  WebkitTextStroke:
                    ov.strokeWidth && ov.strokeWidth > 0 && !ov.gradient
                      ? `${ov.strokeWidth}px ${ov.strokeColor || "#000000"}`
                      : undefined,
                  textShadow: shadows.length > 0 ? shadows.join(", ") : undefined,
                  backgroundColor: isFrameShape
                    ? "transparent"
                    : !ov.gradient && ov.backgroundOpacity > 0
                    ? hexToRgba(ov.backgroundColor, ov.backgroundOpacity)
                    : "transparent",
                  border: isFrameShape
                    ? `4px solid ${ov.color || "#E8913C"}`
                    : undefined,
                  padding: `${padY}px ${padX}px`,
                  borderLeft:
                    ov.kind === "lower-third" ? "3px solid #E8913C" : undefined,
                  borderRadius: isCircleShape
                    ? 9999
                    : ov.shapeType === "pill"
                    ? 999
                    : ov.kind === "lower-third"
                    ? 4
                    : 8,
                  textAlign:
                    ov.textAlign ?? (ov.kind === "lower-third" ? "left" : "center"),
                  width: ov.widthPercent ? `${ov.widthPercent}%` : undefined,
                  minHeight: ov.heightPercent ? `${ov.heightPercent}%` : undefined,
                  maxWidth: "85%",
                  boxShadow:
                    !ov.gradient && ov.backgroundOpacity > 0 && !isFrameShape
                      ? "0 10px 30px rgba(0,0,0,0.45)"
                      : undefined,
                }}
              >
                {ov.stickerImageUrl && ov.overlayMediaKind === "VIDEO" ? (
                  <Html5Video
                    src={ov.stickerImageUrl}
                    muted
                    style={{
                      width: Math.max(120, ov.fontSize * 5.2),
                      height: "auto",
                      borderRadius: 10,
                      objectFit: "cover",
                      display: "block",
                    }}
                  />
                ) : ov.stickerImageUrl ? (
                  <img
                    src={ov.stickerImageUrl}
                    alt={ov.text || "Overlay"}
                    style={{
                      maxWidth: ov.fontSize * 3.2,
                      maxHeight: ov.fontSize * 3.2,
                      objectFit: "contain",
                      display: "block",
                    }}
                  />
                ) : isCurved ? (
                  <svg
                    width={Math.max(220, displayText.length * ov.fontSize * 0.65)}
                    height={Math.max(90, ov.fontSize * 2.8)}
                    viewBox="0 0 360 120"
                    style={{ overflow: "visible", display: "block" }}
                  >
                    <defs>
                      <path
                        id={curvePathId}
                        d={`M 20,75 Q 180,${75 - curveVal * 0.9} 340,75`}
                      />
                    </defs>
                    <text
                      fill={ov.color || "#EDE7DC"}
                      fontSize={ov.fontSize}
                      fontWeight={ov.fontWeight}
                      fontFamily={`${ov.fontFamily}, sans-serif`}
                      letterSpacing={ov.letterSpacing ?? 0}
                    >
                      <textPath
                        href={`#${curvePathId}`}
                        startOffset="50%"
                        textAnchor="middle"
                      >
                        {displayText}
                      </textPath>
                    </text>
                  </svg>
                ) : (
                  displayText
                )}
              </div>
            );
          })}

      {!subsTrackHidden && activeSegment && (
        <div
          style={{
            position: "absolute",
            left:
              subtitleStyle.position === "custom" &&
              subtitleStyle.customXPercent !== undefined
                ? `${subtitleStyle.customXPercent}%`
                : "6%",
            right:
              subtitleStyle.position === "custom" &&
              subtitleStyle.customXPercent !== undefined
                ? undefined
                : "6%",
            top: `${topPercent}%`,
            transform:
              subtitleStyle.position === "custom" &&
              subtitleStyle.customXPercent !== undefined
                ? `translate(-50%, calc(-50% + ${subTranslateY}px)) scale(${subScale})`
                : `translateY(calc(-50% + ${subTranslateY}px)) scale(${subScale})`,
            opacity: subOpacity,
            display: "flex",
            justifyContent:
              subtitleStyle.textAlign === "left"
                ? "flex-start"
                : subtitleStyle.textAlign === "right"
                ? "flex-end"
                : "center",
            maxWidth:
              subtitleStyle.position === "custom" ? "88%" : undefined,
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              fontFamily: `"${subtitleStyle.fontFamily}", var(--font-devanagari), var(--font-inter), sans-serif`,
              fontSize: subtitleStyle.fontSize,
              fontWeight: subtitleStyle.fontWeight,
              fontStyle: subtitleStyle.italic ? "italic" : "normal",
              textDecoration: subtitleStyle.underline ? "underline" : undefined,
              letterSpacing: `${subtitleStyle.letterSpacing}px`,
              lineHeight: subtitleStyle.lineHeight,
              textAlign: subtitleStyle.textAlign,
              color: subtitleStyle.textColor,
              backgroundColor: subtitleStyle.showBackgroundBox
                ? hexToRgba(
                    subtitleStyle.backgroundColor,
                    subtitleStyle.backgroundOpacity
                  )
                : "transparent",
              borderRadius: subtitleStyle.borderRadius,
              padding: subtitleStyle.showBackgroundBox
                ? `${subtitleStyle.paddingY}px ${subtitleStyle.paddingX}px`
                : "2px 8px",
              WebkitTextStroke:
                subtitleStyle.strokeWidth > 0
                  ? `${subtitleStyle.strokeWidth}px ${subtitleStyle.strokeColor}`
                  : undefined,
              paintOrder: "stroke fill",
              textShadow:
                subtitleStyle.shadowBlur > 0
                  ? `0 3px ${subtitleStyle.shadowBlur}px ${hexToRgba(
                      subtitleStyle.shadowColor,
                      subtitleStyle.shadowOpacity ?? 0.85
                    )}`
                  : undefined,
              maxWidth: "100%",
              wordBreak: "break-word",
            }}
          >
            {renderSubtitleText(activeSegment)}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
