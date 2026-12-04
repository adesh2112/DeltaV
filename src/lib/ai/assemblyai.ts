import fsp from "fs/promises";
import { groupWordsIntoSubtitleSegments, RawTranscriptSegment } from "./alignment";
import { AIProviderError, classifyHttpError } from "./errors";

const ASSEMBLYAI_BASE = "https://api.assemblyai.com";

export function isAssemblyAIAuthorized(): boolean {
  return Boolean(
    process.env.ASSEMBLYAI_API_KEY?.trim() &&
      process.env.ASSEMBLYAI_ENABLED === "true"
  );
}

function mapLanguageHintToAssemblyCode(hint: string): string | null {
  const clean = (hint || "").trim().toLowerCase();
  if (!clean || clean === "auto" || clean === "hi-en") return null;
  if (clean === "en" || clean === "hi" || clean === "mr") return clean;
  return clean.slice(0, 2);
}

export async function transcribeWithAssemblyAI(params: {
  audioFilePath: string;
  languageHint: string;
}): Promise<{
  provider: "assemblyai";
  detectedLanguage: string;
  fullText: string;
  segments: RawTranscriptSegment[];
}> {
  const apiKey = process.env.ASSEMBLYAI_API_KEY?.trim();
  if (!apiKey || process.env.ASSEMBLYAI_ENABLED !== "true") {
    throw new AIProviderError(
      "AssemblyAI backup is disabled unless both ASSEMBLYAI_API_KEY and ASSEMBLYAI_ENABLED=true are configured.",
      422,
      "PROVIDER_UNAVAILABLE"
    );
  }

  const audioBytes = await fsp.readFile(params.audioFilePath);
  const uploadRes = await fetch(`${ASSEMBLYAI_BASE}/v2/upload`, {
    method: "POST",
    headers: {
      Authorization: apiKey,
      "Content-Type": "application/octet-stream",
    },
    body: audioBytes,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => "");
    throw classifyHttpError("AssemblyAI Upload", uploadRes.status, errText);
  }
  const { upload_url } = (await uploadRes.json()) as { upload_url?: string };
  if (!upload_url) {
    throw new AIProviderError(
      "AssemblyAI did not return an upload_url.",
      502,
      "PROVIDER_UNAVAILABLE"
    );
  }

  const explicitCode = mapLanguageHintToAssemblyCode(params.languageHint);
  const reqBody: Record<string, unknown> = {
    audio_url: upload_url,
    speaker_labels: true,
    ...(explicitCode
      ? { language_code: explicitCode }
      : { language_detection: true }),
  };

  const createRes = await fetch(`${ASSEMBLYAI_BASE}/v2/transcript`, {
    method: "POST",
    headers: {
      Authorization: apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(reqBody),
  });

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => "");
    throw classifyHttpError("AssemblyAI Transcript", createRes.status, errText);
  }

  const created = (await createRes.json()) as { id?: string };
  if (!created.id) {
    throw new AIProviderError(
      "AssemblyAI did not return a transcript ID.",
      502,
      "PROVIDER_UNAVAILABLE"
    );
  }

  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const pollRes = await fetch(
      `${ASSEMBLYAI_BASE}/v2/transcript/${created.id}`,
      { headers: { Authorization: apiKey } }
    );
    if (!pollRes.ok) {
      const errText = await pollRes.text().catch(() => "");
      throw classifyHttpError("AssemblyAI Poll", pollRes.status, errText);
    }

    const result = (await pollRes.json()) as {
      status: string;
      error?: string;
      language_code?: string;
      text?: string;
      words?: Array<{
        text: string;
        start: number;
        end: number;
        speaker?: string | null;
      }>;
    };

    if (result.status === "error") {
      throw new AIProviderError(
        result.error || "AssemblyAI transcription failed.",
        502,
        "PROVIDER_UNAVAILABLE"
      );
    }

    if (result.status === "completed") {
      const words = (result.words ?? []).map((w) => ({
        word: w.text,
        start: Math.round((w.start / 1000) * 100) / 100,
        end: Math.max(
          Math.round((w.start / 1000) * 100) / 100 + 0.04,
          Math.round((w.end / 1000) * 100) / 100
        ),
        speaker: w.speaker ? `Speaker ${w.speaker}` : null,
      }));

      const segments = groupWordsIntoSubtitleSegments({ words });
      return {
        provider: "assemblyai",
        detectedLanguage:
          params.languageHint === "hi-en"
            ? "hi-en"
            : result.language_code || params.languageHint || "en",
        fullText: result.text || segments.map((s) => s.text).join(" "),
        segments,
      };
    }
  }

  throw new AIProviderError(
    "AssemblyAI transcription timed out.",
    504,
    "PROVIDER_UNAVAILABLE"
  );
}
