import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { SubtitleSegmentDTO } from "./types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const hrs = Math.floor(mins / 60);
  if (hrs > 0) {
    const remMins = mins % 60;
    return `${hrs}:${String(remMins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00.0";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

export function formatBytes(bytes: number | bigint): string {
  const num = typeof bytes === "bigint" ? Number(bytes) : bytes;
  if (!Number.isFinite(num) || num <= 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(num) / Math.log(k));
  return `${(num / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}

export function formatRelativeDate(dateInput: string | Date): string {
  const date = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function pad(num: number, size = 2): string {
  return String(Math.floor(num)).padStart(size, "0");
}

export function formatTimestampSRT(seconds: number): string {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const hrs = Math.floor(totalMs / 3_600_000);
  const mins = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)},${pad(ms, 3)}`;
}

export function formatTimestampVTT(seconds: number): string {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const hrs = Math.floor(totalMs / 3_600_000);
  const mins = Math.floor((totalMs % 3_600_000) / 60_000);
  const secs = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}.${pad(ms, 3)}`;
}

export function segmentsToSRT(segments: SubtitleSegmentDTO[]): string {
  return segments
    .slice()
    .sort((a, b) => a.startTime - b.startTime)
    .map((seg, idx) => {
      const body = seg.speaker
        ? `[${seg.speaker}] ${seg.text.trim()}`
        : seg.text.trim();
      return `${idx + 1}\n${formatTimestampSRT(seg.startTime)} --> ${formatTimestampSRT(
        seg.endTime
      )}\n${body}`;
    })
    .join("\n\n");
}

export function segmentsToVTT(segments: SubtitleSegmentDTO[]): string {
  const body = segments
    .slice()
    .sort((a, b) => a.startTime - b.startTime)
    .map((seg, idx) => {
      const text = seg.speaker
        ? `<v ${seg.speaker}>${seg.text.trim()}`
        : seg.text.trim();
      return `${idx + 1}\n${formatTimestampVTT(seg.startTime)} --> ${formatTimestampVTT(
        seg.endTime
      )}\n${text}`;
    })
    .join("\n\n");
  return `WEBVTT\n\n${body}`;
}

function parseTimestamp(raw: string): number {
  const cleaned = raw.trim().replace(",", ".");
  const parts = cleaned.split(":");
  if (parts.length === 3) {
    return (
      parseFloat(parts[0]) * 3600 +
      parseFloat(parts[1]) * 60 +
      parseFloat(parts[2])
    );
  }
  if (parts.length === 2) {
    return parseFloat(parts[0]) * 60 + parseFloat(parts[1]);
  }
  return parseFloat(cleaned) || 0;
}

export function parseSubtitleFile(content: string): Array<{
  startTime: number;
  endTime: number;
  text: string;
}> {
  const normalized = content
    .replace(/\r\n/g, "\n")
    .replace(/^WEBVTT[^\n]*\n+/, "")
    .trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n{2,}/);
  const results: Array<{ startTime: number; endTime: number; text: string }> = [];

  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    const timingLineIdx = lines.findIndex((l) => l.includes("-->"));
    if (timingLineIdx === -1) continue;
    const [startRaw, endRaw] = lines[timingLineIdx].split("-->");
    if (!startRaw || !endRaw) continue;
    const startTime = parseTimestamp(startRaw);
    const endTime = parseTimestamp(endRaw.split(" ")[0]);
    const text = lines
      .slice(timingLineIdx + 1)
      .join(" ")
      .replace(/<[^>]+>/g, "")
      .trim();
    if (text && Number.isFinite(startTime) && Number.isFinite(endTime)) {
      results.push({
        startTime,
        endTime: Math.max(startTime + 0.2, endTime),
        text,
      });
    }
  }
  return results;
}

