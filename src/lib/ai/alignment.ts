import { extractAudioEnergyEnvelope } from "../ffmpeg";
import { WordTimestamp } from "../types";
import { SegmentationMode, segmentTranscriptWords } from "./segmentation";

export interface RawTranscriptSegment {
  startTime: number;
  endTime: number;
  text: string;
  speaker?: string | null;
  words?: Array<WordTimestamp & { speaker?: string | null }>;
}

function countGraphemesAndWeight(word: string): number {
  const clean = word.trim();
  if (!clean) return 1;
  // Use Intl.Segmenter when available so Devanagari matras / conjuncts count accurately
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    let count = 0;
    for (const _ of seg.segment(clean)) count++;
    return Math.max(1.5, count + 0.8);
  }
  return Math.max(1.5, clean.length + 0.8);
}

/**
 * Aligns segment words to actual voiced audio energy intervals inside [startTime, endTime].
 * Never duplicates raw segment boundaries as fake word timestamps.
 */
export async function alignWordsToSegmentAudio(params: {
  audioFilePath: string;
  segments: RawTranscriptSegment[];
}): Promise<{
  segments: RawTranscriptSegment[];
  alignmentMethod: "native-word-timestamps" | "acoustic-energy-alignment";
}> {
  const frameMs = 20;
  let usedAcoustic = false;
  const out: RawTranscriptSegment[] = [];

  for (const seg of params.segments) {
    const text = seg.text.trim();
    if (!text) continue;

    // Preserve verified native word timestamps if already present and non-degenerate
    if (
      seg.words &&
      seg.words.length > 0 &&
      seg.words.some((w) => w.end > w.start && (w.start !== seg.startTime || w.end !== seg.endTime))
    ) {
      out.push(seg);
      continue;
    }

    const tokens = text.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;

    usedAcoustic = true;
    const segStart = Math.max(0, seg.startTime);
    const segEnd = Math.max(segStart + 0.2, seg.endTime);

    const energies = await extractAudioEnergyEnvelope(
      params.audioFilePath,
      segStart,
      segEnd,
      frameMs
    );

    // Build speech-active time slots above adaptive noise floor
    const activeSlots: Array<{ start: number; end: number }> = [];
    if (energies.length >= 3) {
      const sorted = energies.slice().sort((a, b) => a - b);
      const peak = sorted[sorted.length - 1] || 0;
      const noiseFloor = sorted[Math.floor(sorted.length * 0.2)] || 0;
      const threshold = Math.max(0.008, noiseFloor + (peak - noiseFloor) * 0.14);

      let slotStartFrame: number | null = null;
      for (let i = 0; i < energies.length; i++) {
        if (energies[i] >= threshold) {
          if (slotStartFrame === null) slotStartFrame = i;
        } else if (slotStartFrame !== null) {
          // Bridge brief <80ms dips (inter-syllable plosives)
          const hasSoonSpeech =
            energies.slice(i + 1, i + 4).some((v) => v >= threshold);
          if (!hasSoonSpeech) {
            activeSlots.push({
              start: segStart + (slotStartFrame * frameMs) / 1000,
              end: Math.min(segEnd, segStart + (i * frameMs) / 1000),
            });
            slotStartFrame = null;
          }
        }
      }
      if (slotStartFrame !== null) {
        activeSlots.push({
          start: segStart + (slotStartFrame * frameMs) / 1000,
          end: segEnd,
        });
      }
    }

    // Fallback span if track is very quiet: trim 4% edge margins inside segment
    const effectiveSlots =
      activeSlots.length > 0
        ? activeSlots
        : [
            {
              start: segStart,
              end: segEnd,
            },
          ];

    const totalVoicedDur = Math.max(
      0.15,
      effectiveSlots.reduce((acc, s) => acc + Math.max(0.04, s.end - s.start), 0)
    );

    const weights = tokens.map(countGraphemesAndWeight);
    const totalWeight = weights.reduce((a, b) => a + b, 0);

    // Map cumulative voiced position [0..totalVoicedDur] onto real wall-clock slot times
    const mapVoicedOffsetToClock = (voicedOffset: number): number => {
      let rem = Math.max(0, Math.min(totalVoicedDur, voicedOffset));
      for (const slot of effectiveSlots) {
        const slotDur = Math.max(0.04, slot.end - slot.start);
        if (rem <= slotDur) {
          return Math.round((slot.start + rem) * 100) / 100;
        }
        rem -= slotDur;
      }
      return Math.round(effectiveSlots[effectiveSlots.length - 1].end * 100) / 100;
    };

    const words: WordTimestamp[] = [];
    let cumWeight = 0;
    for (let idx = 0; idx < tokens.length; idx++) {
      const startOffset = (cumWeight / totalWeight) * totalVoicedDur;
      cumWeight += weights[idx];
      const endOffset = (cumWeight / totalWeight) * totalVoicedDur;
      const wStart = mapVoicedOffsetToClock(startOffset);
      const wEnd = Math.max(wStart + 0.04, mapVoicedOffsetToClock(endOffset));
      words.push({
        word: tokens[idx],
        start: wStart,
        end: Math.min(segEnd, wEnd),
      });
    }

    out.push({
      ...seg,
      startTime: words[0]?.start ?? segStart,
      endTime: words[words.length - 1]?.end ?? segEnd,
      words,
    });
  }

  return {
    segments: out,
    alignmentMethod: usedAcoustic
      ? "acoustic-energy-alignment"
      : "native-word-timestamps",
  };
}

export function groupWordsIntoSubtitleSegments(params: {
  words: Array<WordTimestamp & { speaker?: string | null }>;
  mode?: SegmentationMode;
  maxWordsPerCue?: number;
  maxCueDurationSec?: number;
  pauseSplitSec?: number;
}): RawTranscriptSegment[] {
  return segmentTranscriptWords({
    words: params.words,
    mode: params.mode || "sentence",
    maxCueDurationSec: params.maxCueDurationSec,
  });
}
