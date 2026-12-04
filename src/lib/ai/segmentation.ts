import { WordTimestamp } from "../types";
import { RawTranscriptSegment } from "./alignment";

export type SegmentationMode = "sentence" | "phrase" | "word" | "custom";

export type TimedWord = WordTimestamp & { speaker?: string | null };

const ABBREVIATIONS = new Set([
  "mr.",
  "mrs.",
  "ms.",
  "dr.",
  "prof.",
  "sr.",
  "jr.",
  "st.",
  "vs.",
  "etc.",
  "e.g.",
  "i.e.",
  "u.s.",
  "u.k.",
  "a.m.",
  "p.m.",
  "no.",
  "fig.",
]);

const CLAUSE_BREAK_WORDS = new Set([
  "and",
  "but",
  "because",
  "so",
  "which",
  "while",
  "when",
  "where",
  "although",
  "though",
  "since",
  "however",
  "then",
  "or",
  "that",
  // Hinglish / Hindi / Marathi natural clause connectors
  "aur",
  "lekin",
  "kyunki",
  "par",
  "magar",
  "toh",
  "phir",
  "ani",
  "pan",
  "mhanun",
  "karan",
  "tar",
  "कि",
  "और",
  "लेकिन",
  "क्योंकि",
  "आणि",
  "पण",
  "म्हणून",
  "कारण",
]);

function isSentenceTerminalWord(rawWord: string): boolean {
  const trimmed = rawWord.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (ABBREVIATIONS.has(lower)) return false;
  // Avoid decimals like "3.5" or "2.0"
  if (/^\d+\.\d+$/.test(trimmed)) return false;
  return /[.!?।॥…]["'”’)\]]*$/.test(trimmed);
}

function isClausePunctuationWord(rawWord: string): boolean {
  const trimmed = rawWord.trim();
  return /[,;:—–]["'”’)\]]*$/.test(trimmed);
}

function buildCueText(words: TimedWord[]): string {
  return words
    .map((w) => w.word.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+([.,!?;:।॥])/g, "$1");
}

function resolveDominantSpeaker(words: TimedWord[]): string | null {
  const counts = new Map<string, number>();
  for (const w of words) {
    if (w.speaker) counts.set(w.speaker, (counts.get(w.speaker) || 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [spk, cnt] of counts.entries()) {
    if (cnt > bestCount) {
      best = spk;
      bestCount = cnt;
    }
  }
  return best;
}

function makeCue(words: TimedWord[]): RawTranscriptSegment {
  const start = Math.max(0, Math.round(words[0].start * 100) / 100);
  const rawEnd = Math.round(words[words.length - 1].end * 100) / 100;
  const end = Math.max(start + 0.18, rawEnd);
  return {
    startTime: start,
    endTime: end,
    text: buildCueText(words),
    speaker: resolveDominantSpeaker(words),
    words: words.map((w) => ({
      word: w.word.trim(),
      start: Math.max(0, Math.round(w.start * 100) / 100),
      end: Math.max(
        Math.round(w.start * 100) / 100 + 0.04,
        Math.round(w.end * 100) / 100
      ),
    })),
  };
}

/**
 * Splits an overly long single grammatical sentence strictly at natural clause boundaries
 * (punctuation or conjunctions) so cues stay ~1-2 readable lines without dropping or duplicating words.
 */
function splitLongSentenceAtClause(
  words: TimedWord[],
  maxCharsPerCue: number,
  maxCueDurationSec: number
): RawTranscriptSegment[] {
  const text = buildCueText(words);
  const dur = words[words.length - 1].end - words[0].start;
  if (words.length <= 4 || (text.length <= maxCharsPerCue && dur <= maxCueDurationSec)) {
    return [makeCue(words)];
  }

  // Find candidate split index closest to ideal midpoint (40%..72% of word list)
  const minIdx = Math.max(2, Math.floor(words.length * 0.35));
  const maxIdx = Math.min(words.length - 2, Math.ceil(words.length * 0.75));
  const targetIdx = Math.floor(words.length / 2);

  let bestIdx = -1;
  let bestScore = -Infinity;

  for (let i = minIdx; i <= maxIdx; i++) {
    const prevWord = words[i - 1];
    const currWord = words[i];
    const gap = currWord.start - prevWord.end;
    let score = -Math.abs(i - targetIdx) * 0.4;

    if (isClausePunctuationWord(prevWord.word)) score += 12;
    if (gap >= 0.35) score += 8 + Math.min(6, gap * 4);
    const currBare = currWord.word.toLowerCase().replace(/[^a-z\u0900-\u097f]/g, "");
    if (CLAUSE_BREAK_WORDS.has(currBare)) score += 6;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  if (bestIdx <= 0 || bestIdx >= words.length) {
    bestIdx = Math.max(2, Math.min(words.length - 2, targetIdx));
  }

  const left = words.slice(0, bestIdx);
  const right = words.slice(bestIdx);
  return [
    ...splitLongSentenceAtClause(left, maxCharsPerCue, maxCueDurationSec),
    ...splitLongSentenceAtClause(right, maxCharsPerCue, maxCueDurationSec),
  ];
}

export function segmentTranscriptWords(params: {
  words: TimedWord[];
  mode?: SegmentationMode;
  maxCharsPerCue?: number;
  maxCueDurationSec?: number;
}): RawTranscriptSegment[] {
  const mode: SegmentationMode = params.mode || "sentence";
  const cleanWords = params.words
    .filter((w) => w.word && w.word.trim().length > 0)
    .map((w) => ({ ...w, word: w.word.trim() }))
    .sort((a, b) => a.start - b.start);

  if (cleanWords.length === 0) return [];

  if (mode === "word") {
    return cleanWords.map((w) => makeCue([w]));
  }

  const maxChars =
    params.maxCharsPerCue ?? (mode === "phrase" ? 42 : 80); // ~2 lines x 40 chars
  const maxDur =
    params.maxCueDurationSec ?? (mode === "phrase" ? 3.2 : 5.6);
  const pauseThreshold = mode === "phrase" ? 0.55 : 1.1;

  // Step 1: Collect natural sentences (breaking on sentence punctuation, speaker change, or long pauses)
  const rawSentences: TimedWord[][] = [];
  let bucket: TimedWord[] = [];

  for (let i = 0; i < cleanWords.length; i++) {
    const w = cleanWords[i];
    const prev = bucket[bucket.length - 1];
    if (prev) {
      const gap = w.start - prev.end;
      const speakerChanged =
        Boolean(w.speaker && prev.speaker && w.speaker !== prev.speaker);
      const prevEndedSentence = isSentenceTerminalWord(prev.word);
      const prevEndedClause =
        mode === "phrase" && isClausePunctuationWord(prev.word);

      if (speakerChanged || prevEndedSentence || prevEndedClause || gap >= pauseThreshold) {
        rawSentences.push(bucket);
        bucket = [];
      }
    }
    bucket.push(w);
  }
  if (bucket.length > 0) rawSentences.push(bucket);

  // Step 2: Enforce line readability while keeping sentences intact whenever possible
  const cues: RawTranscriptSegment[] = [];
  for (const sentenceWords of rawSentences) {
    cues.push(...splitLongSentenceAtClause(sentenceWords, maxChars, maxDur));
  }

  // Step 3: Ensure monotonic non-overlapping cue bounds
  for (let i = 1; i < cues.length; i++) {
    if (cues[i].startTime < cues[i - 1].endTime) {
      const mid =
        Math.round(((cues[i - 1].endTime + cues[i].startTime) / 2) * 100) / 100;
      cues[i - 1].endTime = Math.max(cues[i - 1].startTime + 0.12, mid);
      cues[i].startTime = cues[i - 1].endTime;
    }
  }

  return cues;
}

/**
 * Collects clean ordered TimedWord tokens from existing segments (synthesizing monotonic sub-splits only if words[] missing).
 */
export function collectTimedWordsFromSegments(
  segments: Array<{
    startTime: number;
    endTime: number;
    text: string;
    speaker?: string | null;
    words?: WordTimestamp[];
  }>
): TimedWord[] {
  const all: TimedWord[] = [];
  for (const seg of segments) {
    if (seg.words && seg.words.length > 0) {
      for (const w of seg.words) {
        if (w.word && w.word.trim()) {
          all.push({
            word: w.word.trim(),
            start: w.start,
            end: w.end,
            speaker: seg.speaker || null,
          });
        }
      }
      continue;
    }

    const tokens = seg.text.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const dur = Math.max(0.15, seg.endTime - seg.startTime);
    const totalChars = tokens.reduce((a, t) => a + Math.max(1, t.length), 0);
    let cursor = seg.startTime;
    for (const tok of tokens) {
      const slice = (Math.max(1, tok.length) / totalChars) * dur;
      const start = Math.round(cursor * 100) / 100;
      const end = Math.round((cursor + slice) * 100) / 100;
      all.push({ word: tok, start, end, speaker: seg.speaker || null });
      cursor += slice;
    }
  }
  return all;
}
