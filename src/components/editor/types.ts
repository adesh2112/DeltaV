import {
  AIMetadata,
  AspectRatio,
  SubtitleTemplatePreset,
  SubtitleTrackDTO,
  TimelineData,
} from "@/lib/types";

export type EditorSidebarTab =
  | "media"
  | "audio"
  | "text"
  | "subtitles"
  | "stickers"
  | "effects"
  | "transitions"
  | "filters"
  | "adjustments"
  | "ai"
  | "brandkit"
  | "export"
  | "templates";

export type SelectedElement =
  | { type: "subtitle"; id: string }
  | { type: "clip"; id: string }
  | { type: "audio"; id: string }
  | { type: "text"; id: string }
  | { type: "effect"; id: string }
  | null;

export interface MediaAssetDTO {
  id: string;
  kind: string;
  filename: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  width: number | null;
  height: number | null;
  fps: number | null;
  hasAudio: boolean;
  codec: string | null;
  thumbnailKey: string | null;
  audioKey: string | null;
  waveform: number[];
}

export interface BrandKitDTO {
  id: string;
  name: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  fontFamily: string;
  introText: string | null;
  outroText: string | null;
}

export interface ExportJobDTO {
  id: string;
  format: string;
  resolution: string;
  aspectRatio: string;
  fps: number;
  quality: string;
  status: string;
  progress: number;
  stageLabel: string | null;
  outputSizeBytes: number | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface EditorProjectDTO {
  id: string;
  title: string;
  status: string;
  aspectRatio: AspectRatio;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  activeLanguage: string;
  subtitlePresetId: string;
  timelineData: TimelineData;
  aiMetadata: AIMetadata;
  mediaAssets: MediaAssetDTO[];
  subtitleTracks: SubtitleTrackDTO[];
  exportJobs: ExportJobDTO[];
  transcripts: Array<{
    id: string;
    status: string;
    progress: number;
    stageLabel: string | null;
    errorMessage: string | null;
    detectedLanguage: string | null;
  }>;
}

export interface HistorySnapshot {
  timelineData: TimelineData;
  subtitleTracks: SubtitleTrackDTO[];
  aspectRatio: AspectRatio;
}

export interface EditorAllowanceDTO {
  plan: string;
  planLabel: string;
  isOwnerOrLifetime: boolean;
  isPaid: boolean;
  dailyExportsLimit: number;
  dailyExportsUsed: number;
  dailyExportsRemaining: number;
  maxResolution: "480p" | "720p" | "1080p" | "2k" | "4k";
  timezone: string;
  timezoneShort: string;
  resetTimeLabel: string;
  canExportVideo: boolean;
  showUpgradePrompt: boolean;
}

export type CustomTemplateDTO = SubtitleTemplatePreset;
