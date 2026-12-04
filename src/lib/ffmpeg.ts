import { ChildProcess, execFile, spawn } from "child_process";
import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import { promisify } from "util";
import { getDimensionsForAspectRatio, type ExportResolution } from "./presets";
import { segmentsToSRT } from "./utils";
import {
  AudioClip,
  AudioEnhancementSettings,
  ColorAdjustments,
  EffectClip,
  ReframeSettings,
  SilenceInterval,
  SubtitleSegmentDTO,
  SubtitleStyle,
  TextOverlay,
  TransitionClip,
  VideoClip,
} from "./types";

const execFileAsync = promisify(execFile);

function resolveFfmpegPath(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pkgPath = require("ffmpeg-static") as string | null;
    if (pkgPath && fs.existsSync(pkgPath)) return pkgPath;
  } catch {
    // fallback below
  }
  const winFallback = path.resolve(
    process.cwd(),
    "node_modules",
    "ffmpeg-static",
    process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg"
  );
  if (fs.existsSync(winFallback)) return winFallback;
  return "ffmpeg";
}

function resolveFfprobePath(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pkg = require("ffprobe-static") as { path?: string };
    if (pkg?.path && fs.existsSync(pkg.path)) return pkg.path;
  } catch {
    // fallback below
  }
  const platformDir = process.platform === "win32" ? "win32" : process.platform;
  const archDir = process.arch === "x64" ? "x64" : process.arch;
  const winFallback = path.resolve(
    process.cwd(),
    "node_modules",
    "ffprobe-static",
    "bin",
    platformDir,
    archDir,
    process.platform === "win32" ? "ffprobe.exe" : "ffprobe"
  );
  if (fs.existsSync(winFallback)) return winFallback;
  return "ffprobe";
}

export interface VideoProbeInfo {
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  codec: string;
}

export async function probeVideo(filePath: string): Promise<VideoProbeInfo> {
  const ffprobe = resolveFfprobePath();
  const { stdout } = await execFileAsync(ffprobe, [
    "-v",
    "quiet",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    filePath,
  ]);

  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      r_frame_rate?: string;
      avg_frame_rate?: string;
    }>;
  };

  const streams = parsed.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === "video");
  const audioStream = streams.find((s) => s.codec_type === "audio");

  let fps = 30;
  const rateStr = videoStream?.avg_frame_rate || videoStream?.r_frame_rate;
  if (rateStr && rateStr.includes("/")) {
    const [num, den] = rateStr.split("/").map(Number);
    if (num > 0 && den > 0) {
      fps = Math.round((num / den) * 100) / 100;
    }
  }

  return {
    durationSec: Number(parsed.format?.duration ?? 0) || 0,
    width: videoStream?.width ?? 1920,
    height: videoStream?.height ?? 1080,
    fps,
    hasAudio: Boolean(audioStream),
    codec: videoStream?.codec_name ?? "unknown",
  };
}

export async function generateThumbnail(
  videoPath: string,
  outputPath: string,
  timestampSec = 1
): Promise<void> {
  const ffmpeg = resolveFfmpegPath();
  await fsp.mkdir(path.dirname(outputPath), { recursive: true });
  await execFileAsync(ffmpeg, [
    "-y",
    "-ss",
    String(Math.max(0, timestampSec)),
    "-i",
    videoPath,
    "-frames:v",
    "1",
    "-vf",
    "scale=640:-2",
    "-q:v",
    "3",
    outputPath,
  ]);
}

export async function extractAudioForSTT(
  videoPath: string,
  outputAudioPath: string
): Promise<void> {
  const ffmpeg = resolveFfmpegPath();
  await fsp.mkdir(path.dirname(outputAudioPath), { recursive: true });
  await execFileAsync(ffmpeg, [
    "-y",
    "-i",
    videoPath,
    "-vn",
    "-ac",
    "1",
    "-ar",
    "16000",
    "-b:a",
    "48k",
    outputAudioPath,
  ]);
}

export async function extractWaveformPeaks(
  mediaPath: string,
  buckets = 140
): Promise<number[]> {
  const ffmpeg = resolveFfmpegPath();
  return new Promise((resolve) => {
    const proc = spawn(ffmpeg, [
      "-v",
      "error",
      "-i",
      mediaPath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "2000",
      "-f",
      "s16le",
      "pipe:1",
    ]);

    const chunks: Buffer[] = [];
    proc.stdout.on("data", (d: Buffer) => chunks.push(d));
    proc.on("close", () => {
      const buf = Buffer.concat(chunks);
      const totalSamples = Math.floor(buf.length / 2);
      if (totalSamples === 0) {
        resolve(new Array(buckets).fill(0.15));
        return;
      }
      const step = Math.max(1, Math.floor(totalSamples / buckets));
      const peaks: number[] = [];
      let maxVal = 1;
      for (let i = 0; i < buckets; i++) {
        const start = i * step;
        const end = Math.min(totalSamples, start + step);
        let peak = 0;
        for (let s = start; s < end; s += Math.max(1, Math.floor(step / 25))) {
          const sample = Math.abs(buf.readInt16LE(s * 2));
          if (sample > peak) peak = sample;
        }
        if (peak > maxVal) maxVal = peak;
        peaks.push(peak);
      }
      resolve(
        peaks.map((p) => Math.max(0.08, Math.round((p / maxVal) * 100) / 100))
      );
    });
    proc.on("error", () => resolve(new Array(buckets).fill(0.2)));
  });
}

export async function detectSilences(
  mediaPath: string,
  noiseDb = -30,
  minDurationSec = 0.6
): Promise<SilenceInterval[]> {
  const ffmpeg = resolveFfmpegPath();
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpeg, [
      "-i",
      mediaPath,
      "-af",
      `silencedetect=noise=${noiseDb}dB:d=${minDurationSec}`,
      "-f",
      "null",
      "-",
    ]);

    let stderr = "";
    proc.stderr.on("data", (d: Buffer) => {
      stderr += d.toString();
    });
    proc.on("close", (code) => {
      if (code !== 0 && !stderr.includes("silence_")) {
        reject(new Error(`Silence detection failed with code ${code}`));
        return;
      }
      const silences: SilenceInterval[] = [];
      let currentStart: number | null = null;
      const lines = stderr.split(/\r?\n/);
      for (const line of lines) {
        const startMatch = line.match(/silence_start:\s*([0-9.]+)/);
        if (startMatch) {
          currentStart = parseFloat(startMatch[1]);
        }
        const endMatch = line.match(
          /silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)/
        );
        if (endMatch && currentStart !== null) {
          const end = parseFloat(endMatch[1]);
          const duration = parseFloat(endMatch[2]);
          silences.push({
            start: Math.round(currentStart * 100) / 100,
            end: Math.round(end * 100) / 100,
            duration: Math.round(duration * 100) / 100,
          });
          currentStart = null;
        }
      }
      resolve(silences);
    });
    proc.on("error", reject);
  });
}

export async function detectScenes(
  mediaPath: string,
  threshold = 0.32
): Promise<Array<{ time: number; score: number }>> {
  const ffmpeg = resolveFfmpegPath();
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpeg, [
      "-i",
      mediaPath,
      "-vf",
      `select='gt(scene,${threshold})',showinfo`,
      "-f",
      "null",
      "-",
    ]);

    let stderr = "";
    proc.stderr.on("data", (d: Buffer) => {
      stderr += d.toString();
    });
    proc.on("close", (code) => {
      if (code !== 0 && !stderr.includes("showinfo")) {
        reject(new Error(`Scene detection failed with code ${code}`));
        return;
      }
      const scenes: Array<{ time: number; score: number }> = [];
      const lines = stderr.split(/\r?\n/);
      for (const line of lines) {
        if (!line.includes("pts_time:")) continue;
        const tMatch = line.match(/pts_time:\s*([0-9.]+)/);
        if (tMatch) {
          const time = Math.round(parseFloat(tMatch[1]) * 100) / 100;
          if (Number.isFinite(time) && time > 0.2) {
            scenes.push({ time, score: threshold });
          }
        }
      }
      resolve(scenes);
    });
    proc.on("error", reject);
  });
}

function hexToAssColor(hex: string, alpha01 = 1): string {
  const clean = hex.replace("#", "").padEnd(6, "0").slice(0, 6);
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  // ASS alpha: 00 is opaque, FF is transparent
  const a = Math.round((1 - Math.max(0, Math.min(1, alpha01))) * 255)
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
  return `&H${a}${b}${g}${r}`.toUpperCase();
}

function formatAssTime(sec: number): string {
  const s = Math.max(0, sec);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const cs = Math.floor((s % 1) * 100);
  return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(
    2,
    "0"
  )}.${String(cs).padStart(2, "0")}`;
}

function mapFontForAss(fontFamily: string, sampleText: string): string {
  const hasDevanagari = /[\u0900-\u097F]/.test(sampleText);
  if (hasDevanagari || fontFamily.toLowerCase().includes("devanagari")) {
    // Windows includes Nirmala UI which renders Devanagari + Latin cleanly
    return process.platform === "win32" ? "Nirmala UI" : "Noto Sans Devanagari";
  }
  if (fontFamily === "JetBrains Mono") return "Consolas";
  return process.platform === "win32" ? "Arial" : fontFamily;
}

export function buildAssSubtitleDocument(options: {
  width: number;
  height: number;
  segments: SubtitleSegmentDTO[];
  style: SubtitleStyle;
  textOverlays?: TextOverlay[];
}): string {
  const { width, height, segments, style, textOverlays = [] } = options;
  const allText = segments.map((s) => s.text).join(" ");
  const fontName = mapFontForAss(style.fontFamily, allText);
  const scaledFontSize = Math.round((style.fontSize / 40) * (height * 0.048));

  const primaryColor = hexToAssColor(style.textColor, 1);
  const secondaryColor = hexToAssColor(style.highlightColor, 1);
  const outlineColor = hexToAssColor(
    style.showBackgroundBox ? style.backgroundColor : style.strokeColor,
    style.showBackgroundBox ? style.backgroundOpacity : 1
  );
  const backColor = hexToAssColor(style.shadowColor, 0.75);

  const alignment =
    style.position === "top" ? 8 : style.position === "center" ? 5 : 2;
  const marginV =
    style.position === "custom"
      ? Math.max(20, Math.round(((100 - style.customYPercent) / 100) * height))
      : Math.round(height * 0.09);

  const borderStyle = style.showBackgroundBox ? 3 : 1;
  const outline = style.showBackgroundBox
    ? Math.max(6, Math.round(style.paddingY))
    : Math.max(0, style.strokeWidth);
  const shadow = style.showBackgroundBox ? 0 : Math.min(4, Math.round(style.shadowBlur / 4));
  const bold = style.fontWeight >= 600 ? -1 : 0;
  const italic = style.italic ? -1 : 0;

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
ScaledBorderAndShadow: yes
WrapStyle: 1

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${fontName},${scaledFontSize},${primaryColor},${secondaryColor},${outlineColor},${backColor},${bold},${italic},0,0,100,100,${style.letterSpacing},0,${borderStyle},${outline},${shadow},${alignment},48,48,${marginV},1
Style: Overlay,Arial,${Math.round(height * 0.045)},&H00FFFFFF,&H00FFFFFF,&H80000000,&H80000000,-1,0,0,0,100,100,0,0,3,10,0,5,32,32,32,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;

  const dialogueLines = segments.map((seg) => {
    let text = seg.text.replace(/\r?\n/g, "\\N").trim();
    if (style.uppercase) text = text.toUpperCase();
    const animTag =
      style.animation === "fade"
        ? "{\\fad(150,150)}"
        : style.animation === "pop" || style.animation === "bounce"
        ? "{\\fscx92\\fscy92\\t(0,110,\\fscx103\\fscy103)\\t(110,180,\\fscx100\\fscy100)}"
        : "";
    const customPosTag =
      style.position === "custom" && style.customXPercent !== undefined
        ? `{\\an5\\pos(${Math.round((style.customXPercent / 100) * width)},${Math.round(
            (style.customYPercent / 100) * height
          )})}`
        : "";
    return `Dialogue: 0,${formatAssTime(seg.startTime)},${formatAssTime(
      seg.endTime
    )},Default,,0,0,0,,${customPosTag}${animTag}${text}`;
  });

  const overlayLines = [...textOverlays]
    .filter((ov) => !ov.stickerImageUrl)
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
    .map((ov) => {
      const x = Math.round((ov.xPercent / 100) * width);
      const y = Math.round((ov.yPercent / 100) * height);
      const color = hexToAssColor(ov.color, 1);
      const alphaNum = Math.round((1 - Math.max(0.05, Math.min(1, ov.opacity ?? 1))) * 255)
        .toString(16)
        .padStart(2, "0")
        .toUpperCase();
      const rot = Math.round(-(ov.rotationDeg || 0));
      const scalePct = Math.round((ov.scale ?? 1) * 100);
      const rawText =
        ov.textTransform === "uppercase"
          ? ov.text.toUpperCase()
          : ov.textTransform === "lowercase"
          ? ov.text.toLowerCase()
          : ov.text;
      const escaped = rawText.replace(/\r?\n/g, "\\N");
      const ovFont = mapFontForAss(ov.fontFamily || "Inter", rawText);
      const italicTag = ov.italic ? "\\i1" : "";
      const underTag = ov.underline ? "\\u1" : "";
      const strikeTag = ov.strikethrough ? "\\s1" : "";
      const spacingTag =
        ov.letterSpacing !== undefined ? `\\fsp${ov.letterSpacing}` : "";
      const bordTag =
        ov.strokeWidth && ov.strokeWidth > 0 && ov.strokeColor
          ? `\\bord${ov.strokeWidth}\\3c${hexToAssColor(ov.strokeColor, 1)}`
          : ov.backgroundOpacity > 0 && ov.backgroundColor
          ? `\\bord6\\3c${hexToAssColor(ov.backgroundColor, ov.backgroundOpacity)}`
          : "\\bord0";
      const shadTag =
        ov.shadowBlur && ov.shadowBlur > 0
          ? `\\shad${Math.min(6, Math.round(ov.shadowBlur / 3))}`
          : "\\shad0";
      const fadeMs = Math.round((ov.animDurationSec ?? 0.35) * 1000);
      const animAss =
        ov.inAnimation === "fade-in" ||
        ov.outAnimation === "fade-out" ||
        ov.animation === "fade"
          ? `\\fad(${ov.inAnimation === "fade-in" || ov.animation === "fade" ? fadeMs : 0},${
              ov.outAnimation === "fade-out" ? fadeMs : 0
            })`
          : "";
      return `Dialogue: 1,${formatAssTime(ov.startTime)},${formatAssTime(
        ov.endTime
      )},Overlay,,0,0,0,,{\\an5\\fn${ovFont}\\pos(${x},${y})\\frz${rot}\\fscx${scalePct}\\fscy${scalePct}\\alpha&H${alphaNum}&\\1c${color}${italicTag}${underTag}${strikeTag}${spacingTag}${bordTag}${shadTag}${animAss}\\fs${Math.round(
        (ov.fontSize / 32) * (height * 0.042)
      )}}${escaped}`;
    });

  return [header, ...dialogueLines, ...overlayLines].join("\n");
}

function mapTransitionToXfade(type: TransitionClip["type"]): string {
  switch (type) {
    case "dissolve":
      return "dissolve";
    case "fade-black":
      return "fadeblack";
    case "fade-white":
      return "fadewhite";
    case "slide-left":
    case "push":
      return "smoothleft";
    case "slide-right":
      return "smoothright";
    case "wipe":
      return "wipeleft";
    case "zoom":
    case "zoom-in":
    case "zoom-out":
      return "circleopen";
    case "spin":
      return "radial";
    case "blur":
      return "hblur";
    case "fade":
    default:
      return "fade";
  }
}

function escapePathForFfmpegFilter(filePath: string): string {
  // Convert backslashes to forward slashes and escape colon for FFmpeg filter syntax on Windows
  return filePath.replace(/\\/g, "/").replace(/^([A-Za-z]):/, "$1\\:");
}

export interface RenderExportOptions {
  sourceVideoPath: string;
  outputPath: string;
  format?: "MP4" | "MOV";
  codec?: "h264" | "h265";
  embedSubtitles?: boolean;
  resolution: ExportResolution;
  aspectRatio: string;
  fps: number;
  quality: string;
  durationSec: number;
  hasSourceAudio?: boolean;
  videoClips: VideoClip[];
  audioClips: Array<AudioClip & { resolvedPath?: string }>;
  segments: SubtitleSegmentDTO[];
  style: SubtitleStyle;
  burnSubtitles: boolean;
  textOverlays: Array<TextOverlay & { resolvedMediaPath?: string }>;
  effects?: EffectClip[];
  transitions?: TransitionClip[];
  colorAdjustments: ColorAdjustments;
  audioEnhancement: AudioEnhancementSettings;
  reframe: ReframeSettings;
  includeWatermark: boolean;
  onProgress?: (percent: number) => void;
  onProcessSpawn?: (proc: ChildProcess) => void;
}

export async function renderExportVideo(
  opts: RenderExportOptions
): Promise<void> {
  const ffmpeg = resolveFfmpegPath();
  await fsp.mkdir(path.dirname(opts.outputPath), { recursive: true });

  const { width, height } = getDimensionsForAspectRatio(
    opts.aspectRatio,
    opts.resolution
  );

  const tempDir = path.join(path.dirname(opts.outputPath), "_tmp");
  await fsp.mkdir(tempDir, { recursive: true });
  const assPath = path.join(tempDir, `${path.basename(opts.outputPath)}.ass`);
  const srtPath = path.join(tempDir, `${path.basename(opts.outputPath)}.srt`);

  const textOnlyOverlays = opts.textOverlays.filter((ov) => !ov.resolvedMediaPath);
  const resolvedMediaOverlays = opts.textOverlays
    .filter((ov) => Boolean(ov.resolvedMediaPath) && fs.existsSync(ov.resolvedMediaPath!))
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

  const hasSubtitlesOrOverlays =
    (opts.burnSubtitles && opts.segments.length > 0) ||
    textOnlyOverlays.length > 0;

  if (hasSubtitlesOrOverlays) {
    const assDoc = buildAssSubtitleDocument({
      width,
      height,
      segments: opts.burnSubtitles ? opts.segments : [],
      style: opts.style,
      textOverlays: textOnlyOverlays,
    });
    await fsp.writeFile(assPath, assDoc, "utf8");
  }

  const shouldEmbedSubs =
    Boolean(opts.embedSubtitles) && !opts.burnSubtitles && opts.segments.length > 0;
  if (shouldEmbedSubs) {
    await fsp.writeFile(srtPath, segmentsToSRT(opts.segments), "utf8");
  }

  const sortedClips = [...(opts.videoClips || [])].sort(
    (a, b) => a.startTime - b.startTime
  );
  const isMultiClip = sortedClips.length > 1;
  const primaryClip = sortedClips[0];
  const trimStart = !isMultiClip && primaryClip ? Math.max(0, primaryClip.sourceStart) : 0;
  const trimEnd =
    !isMultiClip && primaryClip && primaryClip.sourceEnd > trimStart
      ? primaryClip.sourceEnd
      : opts.durationSec;

  const filters: string[] = [];

  if (!isMultiClip) {
    if (
      primaryClip &&
      ((primaryClip.cropWidth && primaryClip.cropWidth < 100) ||
        (primaryClip.cropHeight && primaryClip.cropHeight < 100))
    ) {
      const cw = Math.max(0.2, (primaryClip.cropWidth || 100) / 100);
      const ch = Math.max(0.2, (primaryClip.cropHeight || 100) / 100);
      const cx = Math.max(0, (primaryClip.cropX || 0) / 100);
      const cy = Math.max(0, (primaryClip.cropY || 0) / 100);
      filters.push(
        `crop=iw*${cw.toFixed(2)}:ih*${ch.toFixed(2)}:iw*${cx.toFixed(2)}:ih*${cy.toFixed(2)}`
      );
    }

    if (primaryClip?.rotateDeg && primaryClip.rotateDeg !== 0) {
      const rad = ((primaryClip.rotateDeg * Math.PI) / 180).toFixed(4);
      filters.push(`rotate=${rad}:fillcolor=black`);
    }

    if (primaryClip?.flipH) filters.push("hflip");
    if (primaryClip?.flipV) filters.push("vflip");

    if (primaryClip?.chromaKey?.enabled) {
      const hex = (primaryClip.chromaKey.color || "#00FF00").replace("#", "0x");
      const sim = Math.max(0.05, Math.min(0.6, primaryClip.chromaKey.similarity ?? 0.25));
      filters.push(`colorkey=${hex}:${sim.toFixed(2)}:0.08`);
    }

    const zoom = Math.max(1, (opts.reframe?.zoom || 1) * (primaryClip?.scale || 1));
    const scaledW = Math.round(width * zoom);
    const scaledH = Math.round(height * zoom);
    filters.push(
      `scale=${scaledW}:${scaledH}:force_original_aspect_ratio=increase`,
      `crop=${width}:${height}`
    );

    const clipSpeed = primaryClip?.speed || 1;
    if (Math.abs(clipSpeed - 1) > 0.05) {
      filters.push(`setpts=PTS/${clipSpeed.toFixed(2)}`);
    }
    if (primaryClip?.reverse) {
      filters.push("reverse");
    }
  }

  // Visual effects (all 26 supported effect types)
  for (const eff of opts.effects || []) {
    const enable = `enable='between(t,${eff.startTime.toFixed(2)},${eff.endTime.toFixed(2)})'`;
    if (eff.type === "vignette" || eff.type === "cinematic") {
      filters.push(`vignette=PI/4`);
      if (eff.type === "cinematic") {
        filters.push(`eq=contrast=1.12:saturation=1.08:${enable}`);
      }
    } else if (
      eff.type === "blur" ||
      eff.type === "lens-blur" ||
      eff.type === "motion-blur" ||
      eff.type === "zoom-blur"
    ) {
      filters.push(`boxblur=${Math.max(2, Math.round(eff.intensity * 6))}:1:${enable}`);
    } else if (eff.type === "film-grain" || eff.type === "noise") {
      filters.push(`noise=alls=${Math.max(6, Math.round(eff.intensity * 18))}:allf=t+u`);
    } else if (eff.type === "chromatic" || eff.type === "rgb-split" || eff.type === "glitch") {
      filters.push(`rgbashift=rh=-4:bh=4:${enable}`);
    } else if (eff.type === "glow" || eff.type === "dreamy" || eff.type === "light-leaks" || eff.type === "film-burn") {
      filters.push(`eq=brightness=0.06:saturation=1.18:${enable}`);
    } else if (eff.type === "sharpen") {
      filters.push(`unsharp=5:5:1.0:5:5:0.0:${enable}`);
    } else if (eff.type === "vintage" || eff.type === "retro" || eff.type === "analog-film") {
      filters.push(`colorbalance=rs=0.09:bs=-0.09,vignette=PI/5`);
    } else if (eff.type === "vhs") {
      filters.push(`rgbashift=rh=-3:bh=3:${enable},noise=alls=10:allf=t+u`);
    }
  }

  // Single-clip fade transitions
  if (!isMultiClip) {
    for (const tr of opts.transitions || []) {
      if (tr.type === "fade" || tr.type === "dissolve" || tr.type === "fade-black") {
        filters.push(
          `fade=t=in:st=${Math.max(0, tr.atTime).toFixed(2)}:d=${Math.max(
            0.2,
            tr.durationSec
          ).toFixed(2)}`
        );
      }
    }
  }

  // Color adjustments
  const c = opts.colorAdjustments;
  const bright = Math.max(-0.5, Math.min(0.5, (c?.brightness || 0) + (c?.exposure || 0) * 0.5));
  const contrast = Math.max(0.5, Math.min(1.8, c?.contrast ?? 1));
  const sat = Math.max(0, Math.min(2, c?.saturation ?? 1));
  if (bright !== 0 || contrast !== 1 || sat !== 1) {
    filters.push(`eq=brightness=${bright.toFixed(2)}:contrast=${contrast.toFixed(2)}:saturation=${sat.toFixed(2)}`);
  }

  if (c?.temperature && Math.abs(c.temperature) > 0.05) {
    const rs = (c.temperature * 0.15).toFixed(2);
    const bs = (-c.temperature * 0.15).toFixed(2);
    filters.push(`colorbalance=rs=${rs}:bs=${bs}`);
  }
  if (c?.tint && Math.abs(c.tint) > 0.05) {
    const gm = (c.tint * 0.18).toFixed(2);
    filters.push(`colorbalance=gm=${gm}`);
  }
  if (c?.hue && Math.abs(c.hue) > 1) {
    filters.push(`hue=h=${c.hue.toFixed(1)}`);
  }

  // Burn in ASS subtitles + text overlays
  if (hasSubtitlesOrOverlays) {
    const escapedAss = escapePathForFfmpegFilter(assPath);
    filters.push(`subtitles='${escapedAss}'`);
  }

  if (opts.includeWatermark) {
    filters.push(
      `drawtext=text='DeltaV':x=w-tw-28:y=28:fontsize=${Math.round(
        height * 0.025
      )}:fontcolor=white@0.65:box=1:boxcolor=black@0.35:boxborderw=8`
    );
  }

  const clipSpeed = primaryClip?.speed || 1;
  const audioFilters: string[] = [];
  if (!isMultiClip) {
    if (Math.abs(clipSpeed - 1) > 0.05 && clipSpeed >= 0.5 && clipSpeed <= 2) {
      audioFilters.push(`atempo=${clipSpeed.toFixed(2)}`);
    }
    if (primaryClip?.reverse) {
      audioFilters.push("areverse");
    }
    if (primaryClip?.muted) {
      audioFilters.push("volume=0");
    } else if (primaryClip && Math.abs(primaryClip.volume - 1) > 0.03) {
      audioFilters.push(`volume=${primaryClip.volume.toFixed(2)}`);
    }
  }
  if (opts.audioEnhancement?.noiseReduction) {
    audioFilters.push("afftdn=nf=-22");
  }
  if (opts.audioEnhancement?.voiceClarity) {
    audioFilters.push("highpass=f=85,equalizer=f=3000:t=q:w=1.5:g=3");
  }
  if (opts.audioEnhancement?.loudnessNormalize) {
    audioFilters.push("dynaudnorm");
  }

  const crfMap: Record<string, string> = {
    draft: "28",
    standard: "23",
    high: "19",
    ultra: "16",
  };
  const crf = crfMap[opts.quality] || "19";

  const resolvedAudioClips = (opts.audioClips || []).filter(
    (a) => Boolean(a.resolvedPath) && fs.existsSync(a.resolvedPath!)
  );

  const args: string[] = ["-y"];
  if (!isMultiClip && trimStart > 0) {
    args.push("-ss", trimStart.toFixed(3));
  }
  args.push("-i", opts.sourceVideoPath);

  if (!isMultiClip && trimEnd > trimStart && trimEnd < opts.durationSec - 0.1) {
    args.push("-t", (trimEnd - trimStart).toFixed(3));
  }

  const audioInputStartIdx = 1;
  for (const ac of resolvedAudioClips) {
    args.push("-i", ac.resolvedPath!);
  }
  const mediaOverlayInputStartIdx = 1 + resolvedAudioClips.length;
  for (const ov of resolvedMediaOverlays) {
    if (ov.resolvedMediaPath!.toLowerCase().endsWith(".gif")) {
      args.push("-ignore_loop", "0");
    }
    args.push("-i", ov.resolvedMediaPath!);
  }
  const srtInputIdx = 1 + resolvedAudioClips.length + resolvedMediaOverlays.length;
  if (shouldEmbedSubs) {
    args.push("-i", srtPath);
  }

  // Separate pre-ASS filters vs post-overlay filters so stickers sit beneath subtitles
  const assIndex = filters.findIndex((f) => f.startsWith("subtitles="));
  const preOverlayVideoFilters =
    assIndex >= 0 ? filters.slice(0, assIndex) : filters;
  const postOverlayVideoFilters =
    assIndex >= 0 ? filters.slice(assIndex) : [];

  const useComplexGraph =
    isMultiClip || resolvedAudioClips.length > 0 || resolvedMediaOverlays.length > 0;

  let expectedDuration = Math.max(1, trimEnd - trimStart || opts.durationSec);

  if (useComplexGraph) {
    const complexParts: string[] = [];
    let currentVideoLabel = "[0:v]";
    const hasSrcAudio = opts.hasSourceAudio !== false;
    let currentMainAudioLabel = hasSrcAudio ? "[0:a]" : "";

    if (isMultiClip) {
      // Trim & transform each clip independently, then join with xfade transitions
      const targetFps = opts.fps || 30;
      const clipDurs: number[] = [];
      sortedClips.forEach((clip, idx) => {
        const s0 = Math.max(0, clip.sourceStart);
        const s1 = Math.max(s0 + 0.25, clip.sourceEnd);
        const spd = clip.speed || 1;
        const cZoom = Math.max(1, (opts.reframe?.zoom || 1) * (clip.scale || 1));
        const sW = Math.round(width * cZoom);
        const sH = Math.round(height * cZoom);
        const vParts = [
          `trim=start=${s0.toFixed(3)}:end=${s1.toFixed(3)}`,
          "setpts=PTS-STARTPTS",
        ];
        if (clip.flipH) vParts.push("hflip");
        if (clip.flipV) vParts.push("vflip");
        if (clip.rotateDeg) {
          vParts.push(`rotate=${((clip.rotateDeg * Math.PI) / 180).toFixed(4)}:fillcolor=black`);
        }
        vParts.push(
          `scale=${sW}:${sH}:force_original_aspect_ratio=increase`,
          `crop=${width}:${height}`,
          `fps=${targetFps}`,
          "setsar=1",
          "format=yuv420p"
        );
        if (Math.abs(spd - 1) > 0.05) vParts.push(`setpts=PTS/${spd.toFixed(2)}`);
        if (clip.reverse) vParts.push("reverse");
        complexParts.push(`[0:v]${vParts.join(",")}[cv${idx}]`);

        if (hasSrcAudio) {
          const aParts = [
            `atrim=start=${s0.toFixed(3)}:end=${s1.toFixed(3)}`,
            "asetpts=PTS-STARTPTS",
            "aresample=44100",
          ];
          if (Math.abs(spd - 1) > 0.05 && spd >= 0.5 && spd <= 2) {
            aParts.push(`atempo=${spd.toFixed(2)}`);
          }
          if (clip.reverse) aParts.push("areverse");
          if (clip.muted) aParts.push("volume=0");
          else if (Math.abs(clip.volume - 1) > 0.03) {
            aParts.push(`volume=${clip.volume.toFixed(2)}`);
          }
          complexParts.push(`[0:a]${aParts.join(",")}[ca${idx}]`);
        }
        clipDurs.push((s1 - s0) / spd);
      });

      let runningV = "[cv0]";
      let runningA = hasSrcAudio ? "[ca0]" : "";
      let accumDur = clipDurs[0];
      for (let i = 1; i < sortedClips.length; i++) {
        const prevClip = sortedClips[i - 1];
        const tr = (opts.transitions || []).find(
          (t) =>
            t.type !== "none" &&
            (t.fromClipId === prevClip.id || Math.abs(t.atTime - prevClip.endTime) < 0.45)
        );
        const trDur = tr
          ? Math.max(0.15, Math.min(1.5, tr.durationSec, accumDur * 0.4, clipDurs[i] * 0.4))
          : 0.04;
        const xfadeType = tr ? mapTransitionToXfade(tr.type) : "fade";
        const offset = Math.max(0.05, accumDur - trDur);
        const outV = `[xv${i}]`;
        complexParts.push(
          `${runningV}[cv${i}]xfade=transition=${xfadeType}:duration=${trDur.toFixed(3)}:offset=${offset.toFixed(3)}${outV}`
        );
        runningV = outV;
        if (hasSrcAudio) {
          const outA = `[xa${i}]`;
          complexParts.push(
            `${runningA}[ca${i}]acrossfade=d=${trDur.toFixed(3)}${outA}`
          );
          runningA = outA;
        }
        accumDur = offset + clipDurs[i];
      }
      currentVideoLabel = runningV;
      currentMainAudioLabel = runningA;
      expectedDuration = Math.max(1, accumDur);
    }

    if (preOverlayVideoFilters.length > 0) {
      complexParts.push(`${currentVideoLabel}${preOverlayVideoFilters.join(",")}[vpre]`);
      currentVideoLabel = "[vpre]";
    }

    // Composite PNG / GIF / Sticker / Logo / Video PiP overlays
    resolvedMediaOverlays.forEach((ov, idx) => {
      const inIdx = mediaOverlayInputStartIdx + idx;
      const ovLabel = `[ov_s_${idx}]`;
      const outLabel = `[v_ov_${idx}]`;
      const targetOvW = Math.max(36, Math.round(height * 0.22 * (ov.scale ?? 1)));
      const ovChain: string[] = [`scale=${targetOvW}:-1`];
      if (ov.rotationDeg && Math.abs(ov.rotationDeg) > 0.5) {
        const rad = ((ov.rotationDeg * Math.PI) / 180).toFixed(4);
        ovChain.push(`format=rgba`, `rotate=${rad}:c=none:ow=rotw(${rad}):oh=roth(${rad})`);
      }
      if (ov.opacity !== undefined && ov.opacity < 0.99) {
        ovChain.push(`format=rgba`, `colorchannelmixer=aa=${Math.max(0.05, ov.opacity).toFixed(2)}`);
      }
      complexParts.push(`[${inIdx}:v]${ovChain.join(",")}${ovLabel}`);

      const xRatio = (ov.xPercent / 100).toFixed(4);
      const yRatio = (ov.yPercent / 100).toFixed(4);
      const enableExpr = `between(t,${ov.startTime.toFixed(2)},${ov.endTime.toFixed(2)})`;
      complexParts.push(
        `${currentVideoLabel}${ovLabel}overlay=x=(W*${xRatio})-w/2:y=(H*${yRatio})-h/2:enable='${enableExpr}':eof_action=pass${outLabel}`
      );
      currentVideoLabel = outLabel;
    });

    if (postOverlayVideoFilters.length > 0) {
      complexParts.push(`${currentVideoLabel}${postOverlayVideoFilters.join(",")}[vout]`);
      currentVideoLabel = "[vout]";
    } else {
      complexParts.push(`${currentVideoLabel}null[vout]`);
      currentVideoLabel = "[vout]";
    }

    if (hasSrcAudio && audioFilters.length > 0) {
      complexParts.push(`${currentMainAudioLabel}${audioFilters.join(",")}[a0]`);
      currentMainAudioLabel = "[a0]";
    }

    if (resolvedAudioClips.length > 0) {
      const mixLabels = currentMainAudioLabel ? [currentMainAudioLabel] : [];
      resolvedAudioClips.forEach((ac, idx) => {
        const inputIdx = audioInputStartIdx + idx;
        const clipDur = Math.max(0.5, ac.endTime - ac.startTime);
        const delayMs = Math.max(0, Math.round(ac.startTime * 1000));
        const parts = [
          `atrim=0:${clipDur.toFixed(2)}`,
          `volume=${ac.muted ? 0 : Math.max(0, ac.volume).toFixed(2)}`,
        ];
        if (ac.eqPreset === "bass-boost") parts.push("bass=g=6:f=100");
        else if (ac.eqPreset === "voice")
          parts.push("highpass=f=100,equalizer=f=2800:t=q:w=1.4:g=4");
        else if (ac.eqPreset === "podcast")
          parts.push("highpass=f=85,acompressor=threshold=-18dB:ratio=3");
        else if (ac.eqPreset === "bright") parts.push("treble=g=5:f=5000");
        if (ac.reverb && ac.reverb > 0.05) parts.push("aecho=0.8:0.88:45:0.25");
        if (ac.pitchSemitones && Math.abs(ac.pitchSemitones) >= 1) {
          const factor = Math.pow(2, ac.pitchSemitones / 12);
          parts.push(`asetrate=${Math.round(44100 * factor)},aresample=44100`);
        }
        if (ac.fadeInSec > 0.05) {
          parts.push(`afade=t=in:st=0:d=${ac.fadeInSec.toFixed(2)}`);
        }
        if (ac.fadeOutSec > 0.05 && clipDur > ac.fadeOutSec) {
          parts.push(
            `afade=t=out:st=${Math.max(0, clipDur - ac.fadeOutSec).toFixed(2)}:d=${ac.fadeOutSec.toFixed(2)}`
          );
        }
        if (delayMs > 0) parts.push(`adelay=${delayMs}|${delayMs}`);
        const label = `[am${idx}]`;
        complexParts.push(`[${inputIdx}:a]${parts.join(",")}${label}`);
        mixLabels.push(label);
      });
      if (mixLabels.length === 1) {
        currentMainAudioLabel = mixLabels[0];
      } else {
        complexParts.push(
          `${mixLabels.join("")}amix=inputs=${mixLabels.length}:duration=first:dropout_transition=2[aout]`
        );
        currentMainAudioLabel = "[aout]";
      }
    }

    args.push("-filter_complex", complexParts.join(";"), "-map", currentVideoLabel);
    if (currentMainAudioLabel) {
      args.push("-map", currentMainAudioLabel);
    } else if (hasSrcAudio) {
      args.push("-map", "0:a?");
    }
  } else {
    args.push("-vf", filters.join(","));
    if (audioFilters.length > 0) {
      args.push("-af", audioFilters.join(","));
    }
    if (shouldEmbedSubs) {
      args.push("-map", "0:v", "-map", "0:a?");
    }
  }

  if (shouldEmbedSubs) {
    args.push("-map", `${srtInputIdx}:0`, "-c:s", "mov_text");
  }

  const videoCodec = opts.codec === "h265" ? "libx265" : "libx264";
  args.push(
    "-r",
    String(opts.fps || 30),
    "-c:v",
    videoCodec,
    "-preset",
    "veryfast",
    "-crf",
    crf,
    "-pix_fmt",
    "yuv420p"
  );
  if (opts.codec === "h265") {
    args.push("-tag:v", "hvc1");
  }
  args.push(
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-movflags",
    "+faststart",
    "-progress",
    "pipe:1",
    opts.outputPath
  );

  await new Promise<void>((resolve, reject) => {
    const proc = spawn(ffmpeg, args);
    opts.onProcessSpawn?.(proc);
    let stderr = "";

    proc.stdout.on("data", (chunk: Buffer) => {
      const lines = chunk.toString().split(/\r?\n/);
      for (const line of lines) {
        if (line.startsWith("out_time_us=")) {
          const us = parseInt(line.split("=")[1], 10);
          if (Number.isFinite(us) && opts.onProgress) {
            const sec = us / 1_000_000;
            const pct = Math.min(99, Math.max(5, Math.round((sec / expectedDuration) * 100)));
            opts.onProgress(pct);
          }
        }
      }
    });

    proc.stderr.on("data", (d: Buffer) => {
      stderr += d.toString();
    });

    proc.on("close", async (code) => {
      await fsp.unlink(assPath).catch(() => undefined);
      await fsp.unlink(srtPath).catch(() => undefined);
      if (code === 0) {
        opts.onProgress?.(100);
        resolve();
      } else {
        reject(new Error(`FFmpeg export failed (code ${code}): ${stderr.slice(-500)}`));
      }
    });

    proc.on("error", reject);
  });
}

export interface AudioChunkInfo {
  filePath: string;
  startSec: number;
  durationSec: number;
}

export async function splitAudioIntoChunks(
  audioPath: string,
  totalDurationSec: number,
  chunkDurationSec: number,
  outDir: string
): Promise<AudioChunkInfo[]> {
  if (totalDurationSec <= chunkDurationSec || chunkDurationSec <= 0) {
    return [{ filePath: audioPath, startSec: 0, durationSec: totalDurationSec }];
  }

  await fsp.mkdir(outDir, { recursive: true });
  const ffmpeg = resolveFfmpegPath();
  const chunks: AudioChunkInfo[] = [];

  for (let start = 0, idx = 0; start < totalDurationSec; start += chunkDurationSec, idx++) {
    const len = Math.min(chunkDurationSec, Math.max(0.5, totalDurationSec - start));
    const chunkPath = path.join(outDir, `chunk_${String(idx).padStart(3, "0")}.mp3`);
    await execFileAsync(ffmpeg, [
      "-y",
      "-ss",
      start.toFixed(2),
      "-t",
      len.toFixed(2),
      "-i",
      audioPath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "48k",
      chunkPath,
    ]);
    chunks.push({ filePath: chunkPath, startSec: start, durationSec: len });
  }

  return chunks;
}

/**
 * Decodes [startSec, endSec] into 8kHz mono PCM and computes RMS energy per 20ms frame.
 * Used for acoustic speech-activity alignment when an STT model does not emit native word offsets.
 */
export async function extractAudioEnergyEnvelope(
  audioPath: string,
  startSec: number,
  endSec: number,
  frameMs = 20
): Promise<number[]> {
  const duration = Math.max(0.1, endSec - startSec);
  const ffmpeg = resolveFfmpegPath();
  const sampleRate = 8000;
  const samplesPerFrame = Math.max(80, Math.round((sampleRate * frameMs) / 1000));

  return new Promise((resolve) => {
    const proc = spawn(ffmpeg, [
      "-v",
      "error",
      "-ss",
      Math.max(0, startSec).toFixed(3),
      "-t",
      duration.toFixed(3),
      "-i",
      audioPath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      String(sampleRate),
      "-f",
      "s16le",
      "pipe:1",
    ]);

    const chunks: Buffer[] = [];
    proc.stdout.on("data", (d: Buffer) => chunks.push(d));
    proc.on("close", () => {
      const buf = Buffer.concat(chunks);
      const totalSamples = Math.floor(buf.length / 2);
      const energies: number[] = [];
      for (let i = 0; i < totalSamples; i += samplesPerFrame) {
        const end = Math.min(totalSamples, i + samplesPerFrame);
        let sumSq = 0;
        for (let s = i; s < end; s++) {
          const val = buf.readInt16LE(s * 2) / 32768;
          sumSq += val * val;
        }
        const rms = Math.sqrt(sumSq / Math.max(1, end - i));
        energies.push(rms);
      }
      resolve(energies);
    });
    proc.on("error", () => resolve([]));
  });
}

