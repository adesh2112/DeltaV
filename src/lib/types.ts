export type AspectRatio = "16:9" | "9:16" | "1:1" | "4:5";

export type SubtitleAnimation =
  | "none"
  | "fade"
  | "pop"
  | "bounce"
  | "typewriter"
  | "word-reveal"
  | "karaoke";

export type SubtitlePosition = "top" | "center" | "bottom" | "custom";

export interface SubtitleStyle {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  italic: boolean;
  letterSpacing: number;
  lineHeight: number;
  textAlign: "left" | "center" | "right";
  textColor: string;
  backgroundColor: string;
  backgroundOpacity: number;
  highlightColor: string;
  strokeColor: string;
  strokeWidth: number;
  shadowColor: string;
  shadowBlur: number;
  shadowOpacity?: number;
  underline?: boolean;
  borderRadius: number;
  paddingX: number;
  paddingY: number;
  position: SubtitlePosition;
  customYPercent: number;
  customXPercent?: number;
  uppercase: boolean;
  animation: SubtitleAnimation;
  showBackgroundBox: boolean;
  highlightKeywords: boolean;
  maxWordsPerLine: number;
}

export interface SubtitleTemplatePreset {
  id: string;
  name: string;
  category: string;
  previewText: string;
  description: string;
  isPremium?: boolean;
  style: SubtitleStyle;
}

export interface WordTimestamp {
  word: string;
  start: number;
  end: number;
}

export interface SubtitleSegmentDTO {
  id: string;
  index: number;
  startTime: number;
  endTime: number;
  text: string;
  words?: WordTimestamp[];
  speaker?: string | null;
  confidence?: number | null;
}

export interface SubtitleTrackDTO {
  id: string;
  languageCode: string;
  languageLabel: string;
  isOriginal: boolean;
  isDefault: boolean;
  style: SubtitleStyle;
  segments: SubtitleSegmentDTO[];
}

export type BlendMode =
  | "normal"
  | "multiply"
  | "screen"
  | "overlay"
  | "darken"
  | "lighten";

export type MaskShape = "none" | "circle" | "rectangle" | "split-h" | "split-v";

export interface ClipKeyframe {
  id: string;
  timeSec: number;
  scale?: number;
  opacity?: number;
  posX?: number;
  posY?: number;
  rotateDeg?: number;
  easing?: "linear" | "ease-in" | "ease-out" | "ease-in-out";
}

export interface VideoClip {
  id: string;
  mediaAssetId: string;
  label: string;
  startTime: number;
  endTime: number;
  sourceStart: number;
  sourceEnd: number;
  speed: number;
  preservePitch?: boolean;
  speedCurvePreset?: "linear" | "montage" | "hero" | "ramp-in" | "ramp-out";
  volume: number;
  muted: boolean;
  rotateDeg?: number; // 0 | 90 | 180 | 270 | custom
  flipH?: boolean;
  flipV?: boolean;
  posX?: number; // -50..50 %
  posY?: number; // -50..50 %
  opacity?: number; // 0..1
  blendMode?: BlendMode;
  scale?: number; // 0.5..2
  cropX?: number; // 0..50 %
  cropY?: number; // 0..50 %
  cropWidth?: number; // 50..100 %
  cropHeight?: number; // 50..100 %
  maskShape?: MaskShape;
  maskSize?: number; // 20..100 %
  maskFeather?: number; // 0..40 px
  chromaKey?: {
    enabled: boolean;
    color: string;
    similarity: number;
    blend: number;
  };
  keyframes?: ClipKeyframe[];
  reverse?: boolean;
  freezeAtSec?: number | null;
}

export interface AudioClip {
  id: string;
  mediaAssetId?: string;
  label: string;
  kind: "music" | "voiceover" | "sfx";
  startTime: number;
  endTime: number;
  sourceStart: number;
  volume: number;
  muted?: boolean;
  fadeInSec: number;
  fadeOutSec: number;
  speed?: number;
  pitchSemitones?: number;
  eqPreset?: "flat" | "voice" | "podcast" | "bass-boost" | "bright";
  reverb?: number; // 0..1
  srcUrl?: string;
}

export interface TextOverlay {
  id: string;
  text: string;
  startTime: number;
  endTime: number;
  xPercent: number;
  yPercent: number;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  textTransform?: "none" | "uppercase" | "lowercase";
  letterSpacing?: number;
  lineHeight?: number;
  textAlign?: "left" | "center" | "right";
  opacity?: number;
  rotationDeg?: number;
  scale?: number;
  widthPercent?: number;
  heightPercent?: number;
  paddingX?: number;
  paddingY?: number;
  curveDeg?: number;
  locked?: boolean;
  groupId?: string;
  zIndex?: number;
  color: string;
  backgroundColor: string;
  backgroundOpacity: number;
  strokeColor?: string;
  strokeWidth?: number;
  shadowColor?: string;
  shadowBlur?: number;
  shadowDistance?: number;
  glowColor?: string;
  glowBlur?: number;
  gradient?: boolean;
  animation:
    | "none"
    | "fade"
    | "slide"
    | "slide-up"
    | "typewriter"
    | "pop"
    | "bounce"
    | "zoom"
    | "wipe"
    | "blur"
    | "word-reveal"
    | "letter-reveal"
    | "highlight";
  inAnimation?:
    | "none"
    | "fade-in"
    | "slide-in"
    | "zoom-in"
    | "pop-up"
    | "bounce"
    | "typewriter"
    | "wipe"
    | "elastic"
    | "blur-in"
    | "reveal"
    | "letter-reveal"
    | "word-reveal";
  outAnimation?:
    | "none"
    | "fade-out"
    | "slide-out"
    | "zoom-out"
    | "disappear"
    | "wipe-out"
    | "bounce-out"
    | "blur-out";
  loopAnimation?:
    | "none"
    | "flicker"
    | "pulse"
    | "floating"
    | "bounce"
    | "shake"
    | "flash"
    | "wave";
  animDurationSec?: number;
  animDelaySec?: number;
  animSpeed?: number;
  animDirection?: "left" | "right" | "up" | "down";
  animIntensity?: number;
  keyframes?: ClipKeyframe[];
  kind:
    | "title"
    | "callout"
    | "label"
    | "lower-third"
    | "sticker"
    | "shape"
    | "pip"
    | "frame";
  shapeType?: "none" | "rect" | "circle" | "pill" | "arrow" | "bubble" | "frame";
  stickerImageUrl?: string;
  stickerAssetId?: string;
  overlayMediaKind?: "IMAGE" | "GIF" | "VIDEO" | "SVG";
}

export type VisualEffectType =
  | "cinematic"
  | "vintage"
  | "film-grain"
  | "vhs"
  | "retro"
  | "glitch"
  | "rgb-split"
  | "chromatic"
  | "motion-blur"
  | "blur"
  | "lens-blur"
  | "glow"
  | "light-leaks"
  | "film-burn"
  | "camera-shake"
  | "zoom-blur"
  | "distortion"
  | "pixelation"
  | "sharpen"
  | "vignette"
  | "noise"
  | "dreamy"
  | "analog-film"
  | "zoom-in"
  | "zoom-out"
  | "flash";

export interface EffectClip {
  id: string;
  label: string;
  type: VisualEffectType;
  startTime: number;
  endTime: number;
  intensity: number;
}

export type TransitionType =
  | "none"
  | "fade"
  | "dissolve"
  | "fade-black"
  | "fade-white"
  | "zoom"
  | "zoom-in"
  | "zoom-out"
  | "slide-left"
  | "slide-right"
  | "wipe"
  | "blur"
  | "spin"
  | "push";

export interface TransitionClip {
  id: string;
  label: string;
  type: TransitionType;
  atTime: number;
  durationSec: number;
  fromClipId?: string;
  toClipId?: string;
}

export interface ColorAdjustments {
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  exposure: number;
  tint?: number;
  hue?: number;
  highlights?: number;
  shadows?: number;
  whites?: number;
  blacks?: number;
  filterPreset?: string;
  filterIntensity?: number;
}

export interface AudioEnhancementSettings {
  noiseReduction: boolean;
  voiceClarity: boolean;
  loudnessNormalize: boolean;
}

export interface ReframeSettings {
  mode: "center" | "top-focus" | "speaker-smart";
  panX: number;
  panY: number;
  zoom: number;
}

export interface TimelineMarker {
  id: string;
  timeSec: number;
  label: string;
  kind?: "marker" | "beat";
}

export interface TrackState {
  locked?: boolean;
  muted?: boolean;
  hidden?: boolean;
  label?: string;
}

export interface TimelineData {
  videoClips: VideoClip[];
  audioClips: AudioClip[];
  textOverlays: TextOverlay[];
  effects: EffectClip[];
  transitions?: TransitionClip[];
  markers?: TimelineMarker[];
  trackStates?: Record<string, TrackState>;
  colorAdjustments: ColorAdjustments;
  audioEnhancement: AudioEnhancementSettings;
  reframe: ReframeSettings;
  backgroundColor?: string;
  brandKitId?: string | null;
  showBrandLogo?: boolean;
}

export interface SilenceInterval {
  start: number;
  end: number;
  duration: number;
}

export interface HighlightMoment {
  id: string;
  title: string;
  startTime: number;
  endTime: number;
  score: number;
  reason: string;
  hook: string;
}

export interface ChapterItem {
  time: number;
  title: string;
  summary: string;
}

export interface BRollSuggestion {
  startTime: number;
  endTime: number;
  query: string;
  description: string;
}

export interface AIMetadata {
  silences?: SilenceInterval[];
  highlights?: HighlightMoment[];
  chapters?: ChapterItem[];
  titles?: string[];
  hooks?: string[];
  socialCaptions?: {
    youtube?: string;
    instagram?: string;
    linkedin?: string;
    x?: string;
  };
  bRollSuggestions?: BRollSuggestion[];
}

export interface SupportedLanguage {
  code: string;
  label: string;
  nativeLabel: string;
  isDevanagari?: boolean;
  isPrimary?: boolean;
}
