import { NextResponse } from "next/server";
import { resolveAIConfigForUser } from "@/lib/ai/providers";
import { getCurrentUser, isGoogleOAuthConfigured } from "@/lib/auth";
import { decryptSecret, maskSecret } from "@/lib/crypto";
import {
  attachDeviceCookie,
  getUserAllowanceSummary,
  resolveOrCreateDeviceHash,
} from "@/lib/entitlements";
import { getPlatformConfig } from "@/lib/pricing";
import { isSupabaseStorageConfigured } from "@/lib/storage";

export async function GET(req: Request) {
  const [user, cfg, deviceInfo] = await Promise.all([
    getCurrentUser(),
    getPlatformConfig(),
    resolveOrCreateDeviceHash(req),
  ]);

  if (deviceInfo.isNew) {
    await attachDeviceCookie(deviceInfo.signedToken);
  }

  if (!user) {
    return NextResponse.json({
      user: null,
      deviceToken: deviceInfo.signedToken,
      integrations: {
        googleOAuth: isGoogleOAuthConfigured(),
        supabaseStorage: isSupabaseStorageConfigured(),
        envSttConfigured: Boolean(
          process.env.GEMINI_API_KEY ||
            (process.env.ASSEMBLYAI_API_KEY &&
              process.env.ASSEMBLYAI_ENABLED === "true") ||
            process.env.LOCAL_WHISPER_URL ||
            process.env.ENABLE_LOCAL_WHISPER !== "false" ||
            cfg.systemSttKeyEnc
        ),
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
        assemblyAiAuthorized: Boolean(
          process.env.ASSEMBLYAI_API_KEY &&
            process.env.ASSEMBLYAI_ENABLED === "true"
        ),
        freeTranslation:
          process.env.DISABLE_FREE_MYMEMORY !== "true" ||
          Boolean(process.env.LIBRETRANSLATE_URL),
        ownerInitialized: cfg.ownerLocked,
      },
    });
  }

  const [allowance, aiCfg] = await Promise.all([
    getUserAllowanceSummary(user.id, deviceInfo.deviceHash),
    resolveAIConfigForUser(user.id),
  ]);

  const decryptedStt = user.settings?.sttApiKeyEncrypted
    ? decryptSecret(user.settings.sttApiKeyEncrypted)
    : null;
  const decryptedLlm = user.settings?.llmApiKeyEncrypted
    ? decryptSecret(user.settings.llmApiKeyEncrypted)
    : null;

  return NextResponse.json({
    deviceToken: deviceInfo.signedToken,
    allowance,
    aiStatus: {
      sttMode: aiCfg.sttMode,
      sttProviderLabel: aiCfg.sttProviderLabel,
      llmMode: aiCfg.llmMode,
      llmProviderLabel: aiCfg.llmProviderLabel,
      translationMode: aiCfg.translationMode,
    },
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      role: user.role,
      lifetimeAccess: user.lifetimeAccess,
      emailVerifiedAt: user.emailVerifiedAt,
      mfaEnabled: user.mfaEnabled,
      plan: user.plan,
      subscriptionStatus: user.subscriptionStatus,
      subscriptionEndsAt: user.subscriptionEndsAt,
      storageLimitBytes: Number(user.storageLimitBytes),
      storageUsedBytes: Number(user.storageUsedBytes),
      createdAt: user.createdAt,
      settings: user.settings
        ? {
            defaultLanguage: user.settings.defaultLanguage,
            exportQuality: user.settings.exportQuality,
            exportAspectRatio: user.settings.exportAspectRatio,
            autoSaveIntervalSec: user.settings.autoSaveIntervalSec,
            themePreference: user.settings.themePreference,
            sttProvider: user.settings.sttProvider,
            sttBaseUrl: user.settings.sttBaseUrl || "https://api.openai.com/v1",
            sttModel: user.settings.sttModel || "whisper-1",
            sttKeyConfigured: Boolean(
              decryptedStt ||
                cfg.systemSttKeyEnc ||
                process.env.GEMINI_API_KEY ||
                (process.env.ASSEMBLYAI_API_KEY &&
                  process.env.ASSEMBLYAI_ENABLED === "true") ||
                process.env.LOCAL_WHISPER_URL ||
                process.env.ENABLE_LOCAL_WHISPER !== "false"
            ),
            sttKeyMasked: decryptedStt
              ? maskSecret(decryptedStt)
              : cfg.systemSttKeyEnc || process.env.GEMINI_API_KEY
              ? aiCfg.sttProviderLabel
              : aiCfg.sttMode !== "unconfigured"
              ? aiCfg.sttProviderLabel
              : "",
            llmBaseUrl:
              user.settings.llmBaseUrl ||
              "https://generativelanguage.googleapis.com/v1beta/openai",
            llmModel: user.settings.llmModel || "gemini-2.5-flash",
            llmKeyConfigured: Boolean(
              decryptedLlm ||
                decryptedStt ||
                cfg.systemLlmKeyEnc ||
                process.env.GEMINI_API_KEY
            ),
            llmKeyMasked: decryptedLlm
              ? maskSecret(decryptedLlm)
              : decryptedStt
              ? "Shared with STT key"
              : cfg.systemLlmKeyEnc || process.env.GEMINI_API_KEY
              ? aiCfg.llmProviderLabel
              : "",
          }
        : null,
    },
    integrations: {
      googleOAuth: isGoogleOAuthConfigured(),
      supabaseStorage: isSupabaseStorageConfigured(),
      envSttConfigured: Boolean(process.env.OPENAI_API_KEY || cfg.systemSttKeyEnc),
      ownerInitialized: cfg.ownerLocked,
    },
  });
}
