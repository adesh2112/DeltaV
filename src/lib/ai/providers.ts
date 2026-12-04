import fsp from "fs/promises";
import os from "os";
import path from "path";
import { spawn } from "child_process";
import ffmpegStatic from "ffmpeg-static";
import { decryptSecret } from "../crypto";
import { prisma } from "../db";
import { probeVideo, splitAudioIntoChunks } from "../ffmpeg";
import { SUPPORTED_LANGUAGES } from "../presets";
import {
  BRollSuggestion,
  ChapterItem,
  HighlightMoment,
  SubtitleSegmentDTO,
} from "../types";
import { alignWordsToSegmentAudio, RawTranscriptSegment } from "./alignment";
import {
  collectTimedWordsFromSegments,
  SegmentationMode,
  segmentTranscriptWords,
} from "./segmentation";
import { isAssemblyAIAuthorized, transcribeWithAssemblyAI } from "./assemblyai";
import {
  AIProviderError,
  classifyHttpError,
  IntegrationNotConfiguredError,
} from "./errors";
import {
  generateGeminiJson,
  getGeminiApiKey,
  transcribeWithGemini,
} from "./gemini";

export { AIProviderError, IntegrationNotConfiguredError };

export interface ResolvedAIConfig {
  sttMode: "byok" | "gemini" | "assemblyai" | "local-http" | "local-whisper" | "unconfigured";
  sttProviderLabel: string;
  sttApiKey: string | null;
  sttBaseUrl: string;
  sttModel: string;
  llmMode: "byok" | "gemini" | "unconfigured";
  llmProviderLabel: string;
  llmApiKey: string | null;
  llmBaseUrl: string;
  llmModel: string;
  translationMode: "gemini" | "llm" | "libretranslate" | "mymemory" | "unconfigured";
}

export async function resolveAIConfigForUser(
  userId: string
): Promise<ResolvedAIConfig> {
  const [settings, platformCfg] = await Promise.all([
    prisma.userSettings.findUnique({ where: { userId } }),
    prisma.platformConfig.findUnique({ where: { id: "singleton" } }),
  ]);

  const userSttKey = settings?.sttApiKeyEncrypted
    ? decryptSecret(settings.sttApiKeyEncrypted)
    : null;
  const userLlmKey = settings?.llmApiKeyEncrypted
    ? decryptSecret(settings.llmApiKeyEncrypted)
    : null;

  const systemSttKey = platformCfg?.systemSttKeyEnc
    ? decryptSecret(platformCfg.systemSttKeyEnc)
    : null;
  const systemLlmKey = platformCfg?.systemLlmKeyEnc
    ? decryptSecret(platformCfg.systemLlmKeyEnc)
    : null;

  const byokSttKey = userSttKey || systemSttKey;
  const geminiKey = getGeminiApiKey();
  const assemblyAuthorized = isAssemblyAIAuthorized();
  const localWhisperUrl = process.env.LOCAL_WHISPER_URL?.trim() || null;
  const localWhisperEnabled = process.env.ENABLE_LOCAL_WHISPER !== "false";

  let sttMode: ResolvedAIConfig["sttMode"] = "unconfigured";
  let sttProviderLabel = "Not configured";
  if (byokSttKey) {
    sttMode = "byok";
    sttProviderLabel = "Custom BYOK Speech-to-Text";
  } else if (geminiKey) {
    sttMode = "gemini";
    sttProviderLabel = `Google Gemini (${
      process.env.GEMINI_TRANSCRIPTION_MODEL?.trim() || "gemini-3.5-transcribe"
    })`;
  } else if (assemblyAuthorized) {
    sttMode = "assemblyai";
    sttProviderLabel = "AssemblyAI Backup";
  } else if (localWhisperUrl) {
    sttMode = "local-http";
    sttProviderLabel = "Local Whisper HTTP Server";
  } else if (localWhisperEnabled) {
    sttMode = "local-whisper";
    sttProviderLabel = "Local Whisper Fallback (faster-whisper offline)";
  }

  const sttBaseUrl = (
    settings?.sttBaseUrl ||
    platformCfg?.systemSttBaseUrl ||
    (localWhisperUrl && !byokSttKey
      ? localWhisperUrl
      : process.env.OPENAI_BASE_URL || "https://api.openai.com/v1")
  ).replace(/\/+$/, "");

  const sttModel =
    (settings?.sttApiKeyEncrypted ? settings.sttModel : null) ||
    platformCfg?.systemSttModel ||
    process.env.STT_MODEL ||
    "whisper-1";

  const byokLlmKey = userLlmKey || userSttKey || systemLlmKey || systemSttKey;
  let llmMode: ResolvedAIConfig["llmMode"] = "unconfigured";
  let llmProviderLabel = "Free Machine Translation";
  if (byokLlmKey) {
    llmMode = "byok";
    llmProviderLabel = "Configured BYOK LLM";
  } else if (geminiKey) {
    llmMode = "gemini";
    llmProviderLabel = `Google Gemini (${
      process.env.GEMINI_LLM_MODEL?.trim() || "gemini-2.5-flash"
    })`;
  }

  const llmBaseUrl = (
    settings?.llmBaseUrl ||
    (userSttKey ? settings?.sttBaseUrl : null) ||
    platformCfg?.systemLlmBaseUrl ||
    platformCfg?.systemSttBaseUrl ||
    process.env.OPENAI_BASE_URL ||
    "https://api.openai.com/v1"
  ).replace(/\/+$/, "");

  const llmModel =
    (settings?.llmApiKeyEncrypted ? settings.llmModel : null) ||
    platformCfg?.systemLlmModel ||
    process.env.LLM_MODEL ||
    "gpt-4o-mini";

  const libreUrl = process.env.LIBRETRANSLATE_URL?.trim();
  const translationMode: ResolvedAIConfig["translationMode"] = byokLlmKey
    ? "llm"
    : geminiKey
    ? "gemini"
    : libreUrl
    ? "libretranslate"
    : process.env.DISABLE_FREE_MYMEMORY === "true"
    ? "unconfigured"
    : "mymemory";

  return {
    sttMode,
    sttProviderLabel,
    sttApiKey: byokSttKey,
    sttBaseUrl,
    sttModel,
    llmMode,
    llmProviderLabel,
    llmApiKey: byokLlmKey,
    llmBaseUrl,
    llmModel,
    translationMode,
  };
}

async function runSingleLocalWhisperChunk(params: {
  audioFilePath: string;
  languageHint: string;
}): Promise<{
  detectedLanguage: string;
  fullText: string;
  segments: RawTranscriptSegment[];
}> {
  const scriptPath = path.resolve(process.cwd(), "scripts", "local_whisper.py");
  const pythonBin =
    process.env.LOCAL_WHISPER_PYTHON?.trim() ||
    (process.platform === "win32" ? "py" : "python3");
  const modelSize = process.env.LOCAL_WHISPER_MODEL?.trim() || "base";

  return new Promise((resolve, reject) => {
    const cliArgs = [
      scriptPath,
      "--audio",
      params.audioFilePath,
      "--language",
      params.languageHint || "auto",
      "--model",
      modelSize,
    ];
    if (ffmpegStatic) {
      cliArgs.push("--ffmpeg", ffmpegStatic);
    }
    const child = spawn(pythonBin, cliArgs, {
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });

    child.on("error", (err) => {
      reject(
        new IntegrationNotConfiguredError(
          "Speech-to-Text (Gemini / Local Whisper)",
          `Local Python runner (${pythonBin}) failed to start (${err.message}). Configure GEMINI_API_KEY in .env or install faster-whisper.`
        )
      );
    });

    child.on("close", (code) => {
      if (code === 2) {
        reject(
          new IntegrationNotConfiguredError(
            "Speech-to-Text (Gemini / Local Whisper)",
            "Configure GEMINI_API_KEY in .env, or install faster-whisper (`py -m pip install faster-whisper`)."
          )
        );
        return;
      }
      if (code !== 0) {
        reject(
          new AIProviderError(
            `Local Whisper failed (exit ${code}): ${stderr.slice(0, 280) || "unknown error"}`,
            502,
            "PROVIDER_UNAVAILABLE"
          )
        );
        return;
      }
      try {
        const parsed = JSON.parse(stdout.trim());
        resolve({
          detectedLanguage: parsed.detectedLanguage || params.languageHint || "en",
          fullText: parsed.fullText || "",
          segments: parsed.segments || [],
        });
      } catch {
        reject(
          new AIProviderError(
            "Local Whisper returned invalid JSON output.",
            502,
            "PROVIDER_UNAVAILABLE"
          )
        );
      }
    });
  });
}

async function runLocalWhisperWithChunking(params: {
  audioFilePath: string;
  languageHint: string;
}): Promise<{
  provider: "faster-whisper";
  alignmentMethod: "native-word-timestamps" | "acoustic-energy-alignment";
  detectedLanguage: string;
  fullText: string;
  segments: RawTranscriptSegment[];
}> {
  const probe = await probeVideo(params.audioFilePath).catch(() => ({
    durationSec: 60,
  }));
  const chunkDir = path.join(os.tmpdir(), `deltav-lw-${Date.now()}`);
  const chunks = await splitAudioIntoChunks(
    params.audioFilePath,
    probe.durationSec || 60,
    900,
    chunkDir
  );

  const merged: RawTranscriptSegment[] = [];
  const fullParts: string[] = [];
  let detectedLanguage = params.languageHint !== "auto" ? params.languageHint : "en";
  let alignmentMethod: "native-word-timestamps" | "acoustic-energy-alignment" =
    "native-word-timestamps";

  try {
    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      const res = await runSingleLocalWhisperChunk({
        audioFilePath: ch.filePath,
        languageHint: params.languageHint,
      });
      if (i === 0 && res.detectedLanguage) detectedLanguage = res.detectedLanguage;
      if (res.fullText) fullParts.push(res.fullText);

      const aligned = await alignWordsToSegmentAudio({
        audioFilePath: ch.filePath,
        segments: res.segments,
      });
      if (aligned.alignmentMethod === "acoustic-energy-alignment") {
        alignmentMethod = "acoustic-energy-alignment";
      }
      for (const seg of aligned.segments) {
        merged.push({
          ...seg,
          startTime: Math.round((seg.startTime + ch.startSec) * 100) / 100,
          endTime: Math.round((seg.endTime + ch.startSec) * 100) / 100,
          words: seg.words?.map((w) => ({
            ...w,
            start: Math.round((w.start + ch.startSec) * 100) / 100,
            end: Math.round((w.end + ch.startSec) * 100) / 100,
          })),
        });
      }
    }
  } finally {
    if (chunks.length > 1) {
      await fsp.rm(chunkDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  return {
    provider: "faster-whisper",
    alignmentMethod,
    detectedLanguage,
    fullText: fullParts.join(" ").trim(),
    segments: merged,
  };
}

async function runOpenAICompatibleStt(params: {
  cfg: ResolvedAIConfig;
  audioFilePath: string;
  languageHint: string;
}): Promise<{
  provider: string;
  alignmentMethod: "native-word-timestamps" | "acoustic-energy-alignment";
  detectedLanguage: string;
  fullText: string;
  segments: RawTranscriptSegment[];
}> {
  const { cfg } = params;
  const audioBuffer = await fsp.readFile(params.audioFilePath);
  const blob = new Blob([audioBuffer], { type: "audio/mpeg" });
  const form = new FormData();
  form.append("file", blob, path.basename(params.audioFilePath));
  form.append("model", cfg.sttModel);
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "segment");
  form.append("timestamp_granularities[]", "word");

  if (params.languageHint && params.languageHint !== "auto") {
    if (params.languageHint === "hi-en") {
      form.append("language", "hi");
      form.append(
        "prompt",
        "Hinglish creator video mixing Hindi and English words naturally."
      );
    } else {
      form.append("language", params.languageHint);
    }
  } else {
    form.append(
      "prompt",
      "Accurate punctuation for English, Hindi (देवनागरी), Marathi (मराठी), and Hinglish creator speech."
    );
  }

  const headers: Record<string, string> = {};
  if (cfg.sttApiKey) {
    headers.Authorization = `Bearer ${cfg.sttApiKey}`;
  }

  let response: Response;
  try {
    response = await fetch(`${cfg.sttBaseUrl}/audio/transcriptions`, {
      method: "POST",
      headers,
      body: form,
    });
  } catch (err) {
    throw new AIProviderError(
      `${cfg.sttProviderLabel} is currently unreachable: ${
        err instanceof Error ? err.message : "network failure"
      }`,
      503,
      "PROVIDER_UNAVAILABLE"
    );
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw classifyHttpError(cfg.sttProviderLabel, response.status, errText);
  }

  const data = (await response.json()) as {
    language?: string;
    text?: string;
    segments?: Array<{ start: number; end: number; text: string }>;
    words?: Array<{ word: string; start: number; end: number }>;
  };

  const allWords = data.words ?? [];
  const rawSegments = data.segments ?? [];

  const initialSegments: RawTranscriptSegment[] =
    rawSegments.length > 0
      ? rawSegments.map((seg) => {
          const segWords = allWords.filter(
            (w) => w.start >= seg.start - 0.05 && w.end <= seg.end + 0.05
          );
          return {
            startTime: Math.max(0, Math.round(seg.start * 100) / 100),
            endTime: Math.max(seg.start + 0.2, Math.round(seg.end * 100) / 100),
            text: seg.text.trim(),
            words: segWords.length > 0 ? segWords : undefined,
          };
        })
      : data.text
      ? [{ startTime: 0, endTime: 5, text: data.text.trim() }]
      : [];

  const aligned = await alignWordsToSegmentAudio({
    audioFilePath: params.audioFilePath,
    segments: initialSegments,
  });

  return {
    provider: cfg.sttMode,
    alignmentMethod: aligned.alignmentMethod,
    detectedLanguage: data.language || params.languageHint || "en",
    fullText: data.text || aligned.segments.map((s) => s.text).join(" "),
    segments: aligned.segments,
  };
}

export async function transcribeAudioWithAI(params: {
  userId: string;
  audioFilePath: string;
  languageHint: string;
  segmentationMode?: SegmentationMode;
}): Promise<{
  provider: string;
  alignmentMethod: "native-word-timestamps" | "acoustic-energy-alignment";
  detectedLanguage: string;
  fullText: string;
  segments: RawTranscriptSegment[];
}> {
  const segMode: SegmentationMode = params.segmentationMode || "sentence";
  const applySegmentation = (raw: {
    provider: string;
    alignmentMethod: "native-word-timestamps" | "acoustic-energy-alignment";
    detectedLanguage: string;
    fullText: string;
    segments: RawTranscriptSegment[];
  }) => {
    if (segMode === "custom" || raw.segments.length === 0) return raw;
    const words = collectTimedWordsFromSegments(raw.segments);
    if (words.length === 0) return raw;
    return {
      ...raw,
      segments: segmentTranscriptWords({ words, mode: segMode }),
    };
  };

  const cfg = await resolveAIConfigForUser(params.userId);

  if (cfg.sttMode === "unconfigured") {
    throw new IntegrationNotConfiguredError(
      "Speech-to-Text (Google Gemini / Local Whisper)",
      "Set GEMINI_API_KEY in .env (Primary), optionally enable AssemblyAI backup, or install faster-whisper for offline fallback."
    );
  }

  // 1. User BYOK or explicit HTTP endpoint (if configured in Account Settings)
  if (cfg.sttMode === "byok" || cfg.sttMode === "local-http") {
    return applySegmentation(
      await runOpenAICompatibleStt({
        cfg,
        audioFilePath: params.audioFilePath,
        languageHint: params.languageHint,
      })
    );
  }

  // 2. Primary Cloud Provider: Google Gemini API
  if (cfg.sttMode === "gemini") {
    try {
      const gem = await transcribeWithGemini({
        audioFilePath: params.audioFilePath,
        languageHint: params.languageHint,
      });
      return applySegmentation({
        provider: `gemini:${gem.modelUsed}`,
        alignmentMethod: gem.alignmentMethod,
        detectedLanguage: gem.detectedLanguage,
        fullText: gem.fullText,
        segments: gem.segments,
      });
    } catch (geminiErr) {
      // Do not mask invalid API keys with silent fallbacks unless authorized backup or local fallback applies
      if (geminiErr instanceof AIProviderError && geminiErr.code === "INVALID_KEY") {
        throw geminiErr;
      }

      // Backup Cloud Provider: AssemblyAI (ONLY if explicitly configured & authorized)
      if (isAssemblyAIAuthorized()) {
        const aai = await transcribeWithAssemblyAI({
          audioFilePath: params.audioFilePath,
          languageHint: params.languageHint,
        });
        return applySegmentation({
          provider: aai.provider,
          alignmentMethod: "native-word-timestamps",
          detectedLanguage: aai.detectedLanguage,
          fullText: aai.fullText,
          segments: aai.segments,
        });
      }

      // Local Fallback: faster-whisper if enabled and rate-limited / unreachable
      if (process.env.ENABLE_LOCAL_WHISPER !== "false") {
        return applySegmentation(
          await runLocalWhisperWithChunking({
            audioFilePath: params.audioFilePath,
            languageHint: params.languageHint,
          })
        );
      }

      throw geminiErr;
    }
  }

  // 3. Authorized Backup Provider: AssemblyAI
  if (cfg.sttMode === "assemblyai") {
    const aai = await transcribeWithAssemblyAI({
      audioFilePath: params.audioFilePath,
      languageHint: params.languageHint,
    });
    return applySegmentation({
      provider: aai.provider,
      alignmentMethod: "native-word-timestamps",
      detectedLanguage: aai.detectedLanguage,
      fullText: aai.fullText,
      segments: aai.segments,
    });
  }

  // 4. Local Fallback: faster-whisper
  return applySegmentation(
    await runLocalWhisperWithChunking({
      audioFilePath: params.audioFilePath,
      languageHint: params.languageHint,
    })
  );
}

async function callLLMJson<T>(
  userId: string,
  systemPrompt: string,
  userPrompt: string
): Promise<T> {
  const cfg = await resolveAIConfigForUser(userId);
  if (cfg.llmMode === "unconfigured") {
    throw new IntegrationNotConfiguredError(
      "LLM Provider (Google Gemini / OpenAI-compatible)",
      "Add GEMINI_API_KEY in .env or configure a personal LLM key under Account Settings -> AI Providers."
    );
  }

  if (cfg.llmMode === "gemini") {
    return generateGeminiJson<T>(systemPrompt, userPrompt);
  }

  let response: Response;
  try {
    response = await fetch(`${cfg.llmBaseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.llmApiKey}`,
      },
      body: JSON.stringify({
        model: cfg.llmModel,
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });
  } catch (err) {
    throw new AIProviderError(
      `${cfg.llmProviderLabel} is currently unreachable: ${
        err instanceof Error ? err.message : "network failure"
      }`,
      503,
      "PROVIDER_UNAVAILABLE"
    );
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw classifyHttpError(cfg.llmProviderLabel, response.status, errText);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };

  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new AIProviderError(
      "Empty response from LLM provider.",
      502,
      "PROVIDER_UNAVAILABLE"
    );
  }

  return JSON.parse(content) as T;
}

function normalizeMtLangCode(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === "hi-en" || trimmed.includes("hinglish")) return "hi";
  const byLabel = SUPPORTED_LANGUAGES.find(
    (l) => l.code.toLowerCase() === trimmed || l.label.toLowerCase() === trimmed
  );
  if (byLabel && byLabel.code !== "auto" && byLabel.code !== "hi-en") {
    return byLabel.code;
  }
  return trimmed.slice(0, 2) || "en";
}

async function translateViaLibreTranslate(params: {
  segments: SubtitleSegmentDTO[];
  sourceCode: string;
  targetCode: string;
}): Promise<Array<{ index: number; text: string }>> {
  const baseUrl = process.env.LIBRETRANSLATE_URL!.trim().replace(/\/+$/, "");
  const apiKey = process.env.LIBRETRANSLATE_API_KEY?.trim();

  const out: Array<{ index: number; text: string }> = [];
  for (const seg of params.segments) {
    let res: Response;
    try {
      res = await fetch(`${baseUrl}/translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          q: seg.text,
          source: params.sourceCode === "auto" ? "auto" : params.sourceCode,
          target: params.targetCode,
          format: "text",
          ...(apiKey ? { api_key: apiKey } : {}),
        }),
      });
    } catch {
      throw new AIProviderError(
        `LibreTranslate server at ${baseUrl} is unreachable.`,
        503,
        "PROVIDER_UNAVAILABLE"
      );
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw classifyHttpError("LibreTranslate", res.status, errText);
    }
    const json = (await res.json()) as { translatedText?: string };
    out.push({ index: seg.index, text: json.translatedText || seg.text });
  }
  return out;
}

async function translateViaMyMemory(params: {
  segments: SubtitleSegmentDTO[];
  sourceCode: string;
  targetCode: string;
}): Promise<Array<{ index: number; text: string }>> {
  const contactEmail = process.env.MYMEMORY_EMAIL?.trim();
  const src = params.sourceCode === "auto" ? "en" : params.sourceCode;
  if (src === params.targetCode) {
    return params.segments.map((s) => ({ index: s.index, text: s.text }));
  }

  const out: Array<{ index: number; text: string }> = [];
  for (const seg of params.segments) {
    const clean = seg.text.trim();
    if (!clean) {
      out.push({ index: seg.index, text: seg.text });
      continue;
    }
    const url = new URL("https://api.mymemory.translated.net/get");
    url.searchParams.set("q", clean.slice(0, 480));
    url.searchParams.set("langpair", `${src}|${params.targetCode}`);
    if (contactEmail) {
      url.searchParams.set("de", contactEmail);
    }

    let res: Response;
    try {
      res = await fetch(url.toString());
    } catch {
      throw new AIProviderError(
        "Free translation service (MyMemory) is temporarily unreachable.",
        503,
        "PROVIDER_UNAVAILABLE"
      );
    }

    if (res.status === 429) {
      throw new AIProviderError(
        "MyMemory free daily translation limit reached (HTTP 429). Set MYMEMORY_EMAIL or GEMINI_API_KEY in .env.",
        429,
        "RATE_LIMIT"
      );
    }

    const json = (await res.json()) as {
      responseStatus?: number;
      quotaFinished?: boolean;
      responseDetails?: string;
      responseData?: { translatedText?: string };
    };

    if (json.quotaFinished || json.responseStatus === 429) {
      throw new AIProviderError(
        json.responseDetails ||
          "MyMemory free daily translation quota reached. Add MYMEMORY_EMAIL or GEMINI_API_KEY in .env.",
        429,
        "RATE_LIMIT"
      );
    }

    if (!res.ok || (json.responseStatus && json.responseStatus >= 400)) {
      throw new AIProviderError(
        `Free translation failed (${json.responseStatus || res.status}): ${
          json.responseDetails || "Unsupported language pair"
        }`,
        502,
        "PROVIDER_UNAVAILABLE"
      );
    }

    out.push({
      index: seg.index,
      text: json.responseData?.translatedText || seg.text,
    });
  }
  return out;
}

export async function translateSubtitlesWithAI(params: {
  userId: string;
  segments: SubtitleSegmentDTO[];
  sourceLanguage: string;
  targetLanguage: string;
  targetLabel: string;
}): Promise<Array<{ index: number; text: string }>> {
  const cfg = await resolveAIConfigForUser(params.userId);

  if (cfg.translationMode === "unconfigured") {
    throw new IntegrationNotConfiguredError(
      "Subtitle Translation",
      "Configure GEMINI_API_KEY, LIBRETRANSLATE_URL, or enable free MyMemory translation in .env."
    );
  }

  if (cfg.translationMode === "libretranslate" || cfg.translationMode === "mymemory") {
    if (params.targetLanguage === "hi-en") {
      throw new AIProviderError(
        "Romanized Hinglish translation requires GEMINI_API_KEY (or a configured LLM key). Standard Hindi (hi), Marathi (mr), and English (en) work without an API key.",
        422,
        "UNSUPPORTED_FREE_TASK"
      );
    }

    const sourceCode = normalizeMtLangCode(params.sourceLanguage);
    const targetCode = normalizeMtLangCode(params.targetLanguage);

    return cfg.translationMode === "libretranslate"
      ? translateViaLibreTranslate({
          segments: params.segments,
          sourceCode,
          targetCode,
        })
      : translateViaMyMemory({
          segments: params.segments,
          sourceCode,
          targetCode,
        });
  }

  const chunkSize = 35;
  const results: Array<{ index: number; text: string }> = [];

  for (let i = 0; i < params.segments.length; i += chunkSize) {
    const chunk = params.segments.slice(i, i + chunkSize).map((s) => ({
      index: s.index,
      text: s.text,
    }));

    const scriptInstruction =
      params.targetLanguage === "hi"
        ? "Write natural Hindi in Devanagari script (हिन्दी). Keep creator energy crisp."
        : params.targetLanguage === "mr"
        ? "Write natural Marathi in Devanagari script (मराठी). Do not mix Hindi grammar; use authentic Marathi phrasing."
        : params.targetLanguage === "hi-en"
        ? "Write natural Hinglish (Hindi words in Latin script mixed with English) as Indian creators speak."
        : `Write natural, concise creator-ready ${params.targetLabel}.`;

    const res = await callLLMJson<{
      translations: Array<{ index: number; text: string }>;
    }>(
      params.userId,
      `You are an expert subtitle translator specializing in Indian & global creator content (English, Hindi, Marathi, Hinglish). Preserve exact segment count, indices, tone, and concise timing fit. ${scriptInstruction} Return JSON: { "translations": [{ "index": number, "text": string }] }.`,
      JSON.stringify({
        sourceLanguage: params.sourceLanguage,
        targetLanguage: params.targetLabel,
        segments: chunk,
      })
    );

    for (const item of res.translations ?? []) {
      results.push({ index: item.index, text: item.text });
    }
  }

  return results;
}

export async function cleanupSubtitlesWithAI(params: {
  userId: string;
  segments: SubtitleSegmentDTO[];
  languageLabel: string;
}): Promise<Array<{ index: number; text: string }>> {
  const payload = params.segments.map((s) => ({
    index: s.index,
    text: s.text,
  }));

  const res = await callLLMJson<{
    segments: Array<{ index: number; text: string }>;
  }>(
    params.userId,
    `Clean up creator subtitle punctuation, casing, and filler words while preserving exact meaning, Devanagari spelling (if Hindi/Marathi), and segment indices. Return JSON: { "segments": [{ "index": number, "text": string }] }.`,
    JSON.stringify({ language: params.languageLabel, segments: payload })
  );

  return res.segments ?? [];
}

export async function analyzeVideoContentWithAI(params: {
  userId: string;
  segments: SubtitleSegmentDTO[];
  durationSec: number;
  task: "highlights" | "chapters" | "titles" | "captions" | "broll";
}): Promise<{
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
}> {
  const transcriptText = params.segments
    .map((s) => `[${s.startTime.toFixed(1)}s-${s.endTime.toFixed(1)}s] ${s.text}`)
    .join("\n");

  const prompts: Record<string, string> = {
    highlights: `Analyze this timestamped transcript and extract 2-5 high-retention highlight clips suitable for YouTube Shorts / Instagram Reels (15-60s each when duration permits). Return JSON: { "highlights": [{ "id": "h1", "title": string, "startTime": number, "endTime": number, "score": number (1-100), "reason": string, "hook": string }] }.`,
    chapters: `Generate clean YouTube chapters from this timestamped transcript. Return JSON: { "chapters": [{ "time": number, "title": string, "summary": string }] }.`,
    titles: `Generate 6 high-CTR creator titles and 4 scroll-stopping 3-second opening hooks based on this video transcript. Return JSON: { "titles": string[], "hooks": string[] }.`,
    captions: `Generate platform-tailored social media post captions with hashtags for YouTube, Instagram Reels, LinkedIn, and X based on this transcript. Return JSON: { "socialCaptions": { "youtube": string, "instagram": string, "linkedin": string, "x": string } }.`,
    broll: `Suggest 3-6 specific B-roll visual inserts aligned with timestamps in this transcript. Return JSON: { "bRollSuggestions": [{ "startTime": number, "endTime": number, "query": string, "description": string }] }.`,
  };

  return callLLMJson(
    params.userId,
    prompts[params.task],
    `Video duration: ${params.durationSec.toFixed(1)}s\n\nTranscript:\n${transcriptText}`
  );
}

export async function generateCreatorTextWithAI(params: {
  userId: string;
  action: "generate" | "titles" | "captions" | "rewrite" | "shorten" | "expand" | "tone";
  inputText: string;
  tone?: string;
  contextText?: string;
}): Promise<{ suggestions: string[] }> {
  const instructions: Record<typeof params.action, string> = {
    generate:
      "Generate 4 crisp, high-impact video overlay titles or hooks matching the topic. Return JSON: { \"suggestions\": string[] }.",
    titles:
      "Generate 5 catchy YouTube / Reels video title overlays (short, scannable). Return JSON: { \"suggestions\": string[] }.",
    captions:
      "Write 4 punchy social-media overlay captions ready to drop on a video. Return JSON: { \"suggestions\": string[] }.",
    rewrite:
      "Rewrite the input text in 4 clearer, punchier creator variations preserving its original language (English, Hindi, Marathi, or Hinglish). Return JSON: { \"suggestions\": string[] }.",
    shorten:
      "Shorten the input text into 4 tight, 2-5 word on-screen callouts preserving original language. Return JSON: { \"suggestions\": string[] }.",
    expand:
      "Expand the input text into 4 expressive 1-2 line video titles preserving original language. Return JSON: { \"suggestions\": string[] }.",
    tone: `Rewrite the input text in 4 variations using a ${
      params.tone || "cinematic"
    } tone, preserving original language. Return JSON: { "suggestions": string[] }.`,
  };

  return callLLMJson(
    params.userId,
    instructions[params.action],
    `Input text: ${params.inputText}\n${
      params.contextText ? `Transcript context:\n${params.contextText.slice(0, 1500)}` : ""
    }`
  );
}
