import fsp from "fs/promises";
import os from "os";
import path from "path";
import { probeVideo, splitAudioIntoChunks } from "../ffmpeg";
import { WordTimestamp } from "../types";
import {
  alignWordsToSegmentAudio,
  groupWordsIntoSubtitleSegments,
  RawTranscriptSegment,
} from "./alignment";
import { AIProviderError, classifyHttpError } from "./errors";

const GEMINI_API_ROOT = "https://generativelanguage.googleapis.com";
const DEFAULT_TRANSCRIBE_MODEL = "gemini-3.5-transcribe";
const MULTIMODAL_FALLBACK_CANDIDATES = [
  "gemini-3.5-flash",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
];

let cachedModels: { fetchedAt: number; names: Set<string> } | null = null;

export function getGeminiApiKey(): string | null {
  const k = process.env.GEMINI_API_KEY?.trim();
  return k || null;
}

function parseOffsetSeconds(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const clean = val.trim().replace(/s$/i, "");
    if (clean.includes(":")) {
      const parts = clean.split(":").map(Number);
      if (parts.every((n) => Number.isFinite(n))) {
        if (parts.length === 2) return parts[0] * 60 + parts[1];
        if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      }
    }
    const num = parseFloat(clean);
    if (Number.isFinite(num)) return num;
  }
  return null;
}

function mapLanguageHintToGeminiCodes(languageHint: string): string[] {
  const clean = (languageHint || "auto").trim().toLowerCase();
  if (clean === "auto" || !clean) return [];
  if (clean === "hi-en" || clean === "hinglish") return ["hi-IN", "en-IN"];
  if (clean === "hi") return ["hi-IN"];
  if (clean === "mr") return ["mr-IN"];
  if (clean === "en") return ["en-US"];
  if (clean.includes("-")) return [clean];
  return [clean];
}

async function listAvailableGeminiModels(apiKey: string): Promise<Set<string>> {
  const now = Date.now();
  if (cachedModels && now - cachedModels.fetchedAt < 5 * 60 * 1000) {
    return cachedModels.names;
  }

  try {
    const res = await fetch(`${GEMINI_API_ROOT}/v1beta/models?pageSize=100`, {
      headers: { "x-goog-api-key": apiKey },
    });
    if (!res.ok) {
      return new Set<string>();
    }
    const data = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    const names = new Set<string>();
    for (const m of data.models ?? []) {
      if (m.name) {
        names.add(m.name.replace(/^models\//, ""));
      }
    }
    cachedModels = { fetchedAt: now, names };
    return names;
  } catch {
    return new Set<string>();
  }
}

async function uploadAudioToGeminiFiles(
  apiKey: string,
  audioPath: string,
  displayName: string
): Promise<{ uri: string; name: string; mimeType: string }> {
  const buf = await fsp.readFile(audioPath);
  const ext = path.extname(audioPath).toLowerCase();
  const mimeType =
    ext === ".wav"
      ? "audio/wav"
      : ext === ".m4a"
      ? "audio/mp4"
      : ext === ".ogg"
      ? "audio/ogg"
      : "audio/mpeg";

  // Resumable upload protocol per official ai.google.dev Files API spec
  const startRes = await fetch(`${GEMINI_API_ROOT}/upload/v1beta/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": apiKey,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(buf.length),
      "X-Goog-Upload-Header-Content-Type": mimeType,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: displayName } }),
  });

  if (!startRes.ok) {
    const errText = await startRes.text().catch(() => "");
    throw classifyHttpError("Google Gemini Files API", startRes.status, errText);
  }

  const uploadUrl = startRes.headers.get("x-goog-upload-url");
  if (!uploadUrl) {
    throw new AIProviderError(
      "Google Gemini Files API did not return a resumable upload URL.",
      502,
      "PROVIDER_UNAVAILABLE"
    );
  }

  const uploadRes = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "Content-Length": String(buf.length),
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize",
    },
    body: buf,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => "");
    throw classifyHttpError("Google Gemini Files API", uploadRes.status, errText);
  }

  const uploaded = (await uploadRes.json()) as {
    file?: { uri?: string; name?: string; mimeType?: string; state?: string };
  };
  let fileMeta = uploaded.file;
  if (!fileMeta?.uri || !fileMeta?.name) {
    throw new AIProviderError(
      "Google Gemini Files API returned incomplete file metadata.",
      502,
      "PROVIDER_UNAVAILABLE"
    );
  }

  // Wait if Gemini is still finalizing audio ingestion
  for (let i = 0; i < 20 && fileMeta.state === "PROCESSING"; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const checkRes = await fetch(`${GEMINI_API_ROOT}/v1beta/${fileMeta.name}`, {
      headers: { "x-goog-api-key": apiKey },
    });
    if (checkRes.ok) {
      fileMeta = (await checkRes.json()) as typeof fileMeta;
    }
  }

  if (fileMeta.state === "FAILED") {
    throw new AIProviderError(
      "Google Gemini failed to process the uploaded audio file.",
      502,
      "PROVIDER_UNAVAILABLE"
    );
  }

  return {
    uri: fileMeta.uri!,
    name: fileMeta.name!,
    mimeType: fileMeta.mimeType || mimeType,
  };
}

async function deleteGeminiFile(apiKey: string, fileName: string): Promise<void> {
  try {
    await fetch(`${GEMINI_API_ROOT}/v1beta/${fileName}`, {
      method: "DELETE",
      headers: { "x-goog-api-key": apiKey },
    });
  } catch {
    // non-fatal cleanup
  }
}

async function fetchWithRateLimitRetry(
  url: string,
  init: RequestInit,
  providerLabel: string
): Promise<Response> {
  for (let attempt = 0; attempt < 3; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, init);
    } catch (err) {
      if (attempt === 2) {
        throw new AIProviderError(
          `${providerLabel} is unreachable: ${
            err instanceof Error ? err.message : "network error"
          }`,
          503,
          "PROVIDER_UNAVAILABLE"
        );
      }
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      continue;
    }

    if (res.status === 429 && attempt < 2) {
      const retryHeader = Number(res.headers.get("retry-after") || "0");
      const waitMs = Math.min(10_000, Math.max(1500, retryHeader * 1000 || 2500 * (attempt + 1)));
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }

    return res;
  }

  throw new AIProviderError(
    `${providerLabel} rate limit retry exhausted.`,
    429,
    "RATE_LIMIT"
  );
}

interface GeminiAnnotation {
  speakerLabel?: string;
  startOffset?: unknown;
  endOffset?: unknown;
  startTime?: unknown;
  endTime?: unknown;
  startIndex?: number;
  endIndex?: number;
  text?: string;
  word?: string;
}

function extractAnnotationsFromResponse(
  payload: Record<string, unknown>,
  fullTextFallback: string
): Array<WordTimestamp & { speaker?: string | null }> {
  const words: Array<WordTimestamp & { speaker?: string | null }> = [];
  const rawAnnotations: GeminiAnnotation[] = [];

  // Interactions API shape: steps[].content[].annotations[]
  if (Array.isArray(payload.steps)) {
    for (const step of payload.steps as Array<{ content?: Array<{ annotations?: GeminiAnnotation[] }> }>) {
      for (const content of step.content ?? []) {
        for (const ann of content.annotations ?? []) {
          rawAnnotations.push(ann);
        }
      }
    }
  }

  // generateContent shape: candidates[].annotations[]
  if (Array.isArray(payload.candidates)) {
    for (const cand of payload.candidates as Array<{ annotations?: GeminiAnnotation[] }>) {
      for (const ann of cand.annotations ?? []) {
        rawAnnotations.push(ann);
      }
    }
  }

  for (const ann of rawAnnotations) {
    const start =
      parseOffsetSeconds(ann.startOffset) ?? parseOffsetSeconds(ann.startTime);
    const end =
      parseOffsetSeconds(ann.endOffset) ?? parseOffsetSeconds(ann.endTime);
    let tokenText = (ann.word || ann.text || "").trim();
    if (
      !tokenText &&
      typeof ann.startIndex === "number" &&
      typeof ann.endIndex === "number" &&
      ann.endIndex > ann.startIndex
    ) {
      tokenText = fullTextFallback.slice(ann.startIndex, ann.endIndex).trim();
    }
    if (tokenText && start !== null && end !== null && end >= start) {
      words.push({
        word: tokenText,
        start: Math.round(start * 100) / 100,
        end: Math.max(Math.round(start * 100) / 100 + 0.04, Math.round(end * 100) / 100),
        speaker: ann.speakerLabel || null,
      });
    }
  }

  return words;
}

async function runDedicatedTranscribeChunk(params: {
  apiKey: string;
  model: string;
  fileUri: string;
  mimeType: string;
  languageHint: string;
}): Promise<{
  supported: boolean;
  fullText: string;
  words: Array<WordTimestamp & { speaker?: string | null }>;
}> {
  const languageCodes = mapLanguageHintToGeminiCodes(params.languageHint);

  // Official Gemini 3.5 Transcribe Interactions API payload
  const interactionsBody = {
    model: params.model,
    input: [
      {
        type: "audio",
        uri: params.fileUri,
        mime_type: params.mimeType,
      },
    ],
    generation_config: {
      transcription_config: {
        language_codes: languageCodes,
        mode: {
          type: "verbatim",
          timestamp_granularities: ["word"],
          diarization_mode: "speaker",
        },
      },
    },
  };

  let res = await fetchWithRateLimitRetry(
    `${GEMINI_API_ROOT}/v1beta/interactions`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": params.apiKey,
      },
      body: JSON.stringify(interactionsBody),
    },
    "Google Gemini Transcribe"
  );

  // Fallback to generateContent endpoint for gemini-3.5-transcribe if /v1beta/interactions returns 404
  if (res.status === 404) {
    res = await fetchWithRateLimitRetry(
      `${GEMINI_API_ROOT}/v1beta/models/${encodeURIComponent(params.model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": params.apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  fileData: {
                    fileUri: params.fileUri,
                    mimeType: params.mimeType,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            transcriptionConfig: {
              language_codes: languageCodes,
              mode: {
                type: "verbatim",
                timestamp_granularities: ["word"],
                diarization_mode: "speaker",
              },
            },
          },
        }),
      },
      "Google Gemini Transcribe"
    );
  }

  if (res.status === 404 || res.status === 400) {
    const bodyText = await res.text().catch(() => "");
    if (
      res.status === 404 ||
      bodyText.toLowerCase().includes("not found") ||
      bodyText.toLowerCase().includes("not supported") ||
      bodyText.toLowerCase().includes("unknown field")
    ) {
      return { supported: false, fullText: "", words: [] };
    }
    throw classifyHttpError("Google Gemini Transcribe", res.status, bodyText);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw classifyHttpError("Google Gemini Transcribe", res.status, errText);
  }

  const json = (await res.json()) as Record<string, unknown>;
  const candidates = json.candidates as
    | Array<{ content?: { parts?: Array<{ text?: string }> } }>
    | undefined;
  const fullText =
    (typeof json.outputText === "string" && json.outputText) ||
    (typeof json.output_text === "string" && json.output_text) ||
    candidates?.[0]?.content?.parts?.map((p) => p.text || "").join(" ").trim() ||
    "";

  const words = extractAnnotationsFromResponse(json, fullText);
  return { supported: true, fullText, words };
}

async function runMultimodalGeminiChunk(params: {
  apiKey: string;
  model: string;
  fileUri: string;
  mimeType: string;
  languageHint: string;
  chunkDurationSec: number;
}): Promise<{
  detectedLanguage: string;
  fullText: string;
  segments: RawTranscriptSegment[];
}> {
  const langInstruction =
    params.languageHint === "hi"
      ? "The audio is primarily Hindi. Transcribe verbatim in natural Hindi Devanagari script (हिन्दी). Preserve any English brand/tech words accurately."
      : params.languageHint === "mr"
      ? "The audio is primarily Marathi. Transcribe verbatim in natural Marathi Devanagari script (मराठी)."
      : params.languageHint === "hi-en"
      ? "The audio uses Hinglish / Hindi-English code-switching. Preserve the original spoken mix naturally without translating."
      : params.languageHint === "en"
      ? "The audio is English. Transcribe verbatim in English."
      : "Detect the spoken language automatically (English, Hindi Devanagari, Marathi Devanagari, Hinglish code-switching, etc.) and preserve the exact original spoken script/language without translating.";

  const prompt = `Transcribe this audio chunk verbatim (duration ~${params.chunkDurationSec.toFixed(
    1
  )}s).
Requirements:
1. ${langInstruction}
2. Identify distinct speakers sequentially ("Speaker 1", "Speaker 2", etc.).
3. Split into accurate subtitle-sized segments (2-8 words each) with precise decimal second timestamps relative to the start of this audio chunk (0.0 to ${params.chunkDurationSec.toFixed(
    1
  )}).
4. Return strict JSON matching:
{
  "detectedLanguage": "en | hi | mr | hi-en | ...",
  "segments": [
    { "startSec": number, "endSec": number, "speaker": "Speaker 1", "text": string }
  ]
}`;

  const res = await fetchWithRateLimitRetry(
    `${GEMINI_API_ROOT}/v1beta/models/${encodeURIComponent(params.model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": params.apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                fileData: {
                  fileUri: params.fileUri,
                  mimeType: params.mimeType,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    },
    "Google Gemini API"
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw classifyHttpError("Google Gemini API", res.status, errText);
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  const parsed = JSON.parse(rawText) as {
    detectedLanguage?: string;
    segments?: Array<{
      startSec?: number;
      endSec?: number;
      speaker?: string;
      text?: string;
    }>;
  };

  const segments: RawTranscriptSegment[] = (parsed.segments ?? [])
    .filter((s) => s.text && s.text.trim().length > 0)
    .map((s) => {
      const startTime = Math.max(0, Math.round(Number(s.startSec || 0) * 100) / 100);
      const endTime = Math.max(
        startTime + 0.25,
        Math.round(Number(s.endSec || startTime + 2) * 100) / 100
      );
      return {
        startTime,
        endTime,
        speaker: s.speaker || "Speaker 1",
        text: s.text!.trim(),
      };
    });

  return {
    detectedLanguage: parsed.detectedLanguage || params.languageHint || "en",
    fullText: segments.map((s) => s.text).join(" "),
    segments,
  };
}

export async function transcribeWithGemini(params: {
  audioFilePath: string;
  languageHint: string;
}): Promise<{
  provider: "gemini";
  modelUsed: string;
  alignmentMethod: "native-word-timestamps" | "acoustic-energy-alignment";
  detectedLanguage: string;
  fullText: string;
  segments: RawTranscriptSegment[];
}> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new AIProviderError(
      "GEMINI_API_KEY is not configured.",
      422,
      "PROVIDER_UNAVAILABLE"
    );
  }

  const probe = await probeVideo(params.audioFilePath).catch(() => ({
    durationSec: 60,
  }));
  const chunkSec = Math.max(60, Number(process.env.GEMINI_CHUNK_SEC || "900"));
  const chunkDir = path.join(os.tmpdir(), `deltav-gem-${Date.now()}`);
  const chunks = await splitAudioIntoChunks(
    params.audioFilePath,
    probe.durationSec || 60,
    chunkSec,
    chunkDir
  );

  const availableModels = await listAvailableGeminiModels(apiKey);
  const preferredTranscribe =
    process.env.GEMINI_TRANSCRIPTION_MODEL?.trim() || DEFAULT_TRANSCRIBE_MODEL;
  const fallbackMultimodal =
    process.env.GEMINI_MULTIMODAL_MODEL?.trim() ||
    MULTIMODAL_FALLBACK_CANDIDATES.find(
      (m) => availableModels.size === 0 || availableModels.has(m)
    ) ||
    "gemini-2.5-flash";

  const tryDedicatedFirst =
    availableModels.size === 0 || availableModels.has(preferredTranscribe);

  const mergedSegments: RawTranscriptSegment[] = [];
  const fullParts: string[] = [];
  let detectedLanguage = params.languageHint !== "auto" ? params.languageHint : "en";
  let modelUsed = tryDedicatedFirst ? preferredTranscribe : fallbackMultimodal;
  let usedNativeWords = false;
  let usedAcousticAlignment = false;

  try {
    for (let idx = 0; idx < chunks.length; idx++) {
      const chunk = chunks[idx];
      const uploaded = await uploadAudioToGeminiFiles(
        apiKey,
        chunk.filePath,
        `deltav-chunk-${idx}.mp3`
      );

      try {
        let handledByDedicated = false;

        if (tryDedicatedFirst && modelUsed === preferredTranscribe) {
          const res = await runDedicatedTranscribeChunk({
            apiKey,
            model: preferredTranscribe,
            fileUri: uploaded.uri,
            mimeType: uploaded.mimeType,
            languageHint: params.languageHint,
          });
          if (res.supported) {
            handledByDedicated = true;
            if (res.fullText) fullParts.push(res.fullText);

            if (res.words.length > 0) {
              usedNativeWords = true;
              const offsetWords = res.words.map((w) => ({
                ...w,
                start: Math.round((w.start + chunk.startSec) * 100) / 100,
                end: Math.round((w.end + chunk.startSec) * 100) / 100,
              }));
              mergedSegments.push(
                ...groupWordsIntoSubtitleSegments({ words: offsetWords })
              );
            } else if (res.fullText) {
              // Dedicated model returned continuous text without word offsets -> align acoustically
              const aligned = await alignWordsToSegmentAudio({
                audioFilePath: chunk.filePath,
                segments: [
                  {
                    startTime: 0,
                    endTime: Math.max(1, chunk.durationSec),
                    text: res.fullText,
                    speaker: "Speaker 1",
                  },
                ],
              });
              usedAcousticAlignment = true;
              for (const seg of aligned.segments) {
                mergedSegments.push({
                  ...seg,
                  startTime: Math.round((seg.startTime + chunk.startSec) * 100) / 100,
                  endTime: Math.round((seg.endTime + chunk.startSec) * 100) / 100,
                  words: seg.words?.map((w) => ({
                    ...w,
                    start: Math.round((w.start + chunk.startSec) * 100) / 100,
                    end: Math.round((w.end + chunk.startSec) * 100) / 100,
                  })),
                });
              }
            }
          } else {
            modelUsed = fallbackMultimodal;
          }
        }

        if (!handledByDedicated) {
          const mm = await runMultimodalGeminiChunk({
            apiKey,
            model: fallbackMultimodal,
            fileUri: uploaded.uri,
            mimeType: uploaded.mimeType,
            languageHint: params.languageHint,
            chunkDurationSec: chunk.durationSec,
          });
          modelUsed = fallbackMultimodal;
          if (idx === 0 && mm.detectedLanguage) {
            detectedLanguage = mm.detectedLanguage;
          }
          if (mm.fullText) fullParts.push(mm.fullText);

          // Verified multimodal fallback has segment timing -> run real acoustic word alignment!
          const aligned = await alignWordsToSegmentAudio({
            audioFilePath: chunk.filePath,
            segments: mm.segments,
          });
          usedAcousticAlignment = true;
          for (const seg of aligned.segments) {
            mergedSegments.push({
              ...seg,
              startTime: Math.round((seg.startTime + chunk.startSec) * 100) / 100,
              endTime: Math.round((seg.endTime + chunk.startSec) * 100) / 100,
              words: seg.words?.map((w) => ({
                ...w,
                start: Math.round((w.start + chunk.startSec) * 100) / 100,
                end: Math.round((w.end + chunk.startSec) * 100) / 100,
              })),
            });
          }
        }
      } finally {
        await deleteGeminiFile(apiKey, uploaded.name);
      }
    }
  } finally {
    if (chunks.length > 1) {
      await fsp.rm(chunkDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  return {
    provider: "gemini",
    modelUsed,
    alignmentMethod:
      usedNativeWords && !usedAcousticAlignment
        ? "native-word-timestamps"
        : "acoustic-energy-alignment",
    detectedLanguage,
    fullText: fullParts.join(" ").trim() || mergedSegments.map((s) => s.text).join(" "),
    segments: mergedSegments,
  };
}

export async function generateGeminiJson<T>(
  systemPrompt: string,
  userPrompt: string
): Promise<T> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new AIProviderError(
      "GEMINI_API_KEY is not configured.",
      422,
      "PROVIDER_UNAVAILABLE"
    );
  }
  const available = await listAvailableGeminiModels(apiKey);
  const model =
    process.env.GEMINI_LLM_MODEL?.trim() ||
    MULTIMODAL_FALLBACK_CANDIDATES.find(
      (m) => available.size === 0 || available.has(m)
    ) ||
    "gemini-2.5-flash";

  const res = await fetchWithRateLimitRetry(
    `${GEMINI_API_ROOT}/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.25,
          responseMimeType: "application/json",
        },
      }),
    },
    "Google Gemini API"
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw classifyHttpError("Google Gemini API", res.status, errText);
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const content = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!content) {
    throw new AIProviderError(
      "Empty JSON response from Gemini API.",
      502,
      "PROVIDER_UNAVAILABLE"
    );
  }
  return JSON.parse(content) as T;
}
