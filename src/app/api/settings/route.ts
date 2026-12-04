import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";

const settingsSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  defaultLanguage: z.string().max(16).optional(),
  exportQuality: z.enum(["draft", "standard", "high", "ultra"]).optional(),
  exportAspectRatio: z.enum(["16:9", "9:16", "1:1", "4:5"]).optional(),
  autoSaveIntervalSec: z.number().int().min(2).max(60).optional(),
  sttProvider: z.string().max(40).optional(),
  sttApiKey: z.string().max(300).optional(),
  sttBaseUrl: z.string().max(300).optional(),
  sttModel: z.string().max(100).optional(),
  llmApiKey: z.string().max(300).optional(),
  llmBaseUrl: z.string().max(300).optional(),
  llmModel: z.string().max(100).optional(),
  clearSttKey: z.boolean().optional(),
  clearLlmKey: z.boolean().optional(),
});

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid settings payload" },
        { status: 400 }
      );
    }

    const d = parsed.data;

    if (d.name) {
      await prisma.user.update({
        where: { id: user.id },
        data: { name: d.name },
      });
    }

    const updateData: Record<string, unknown> = {};
    if (d.defaultLanguage !== undefined)
      updateData.defaultLanguage = d.defaultLanguage;
    if (d.exportQuality !== undefined)
      updateData.exportQuality = d.exportQuality;
    if (d.exportAspectRatio !== undefined)
      updateData.exportAspectRatio = d.exportAspectRatio;
    if (d.autoSaveIntervalSec !== undefined)
      updateData.autoSaveIntervalSec = d.autoSaveIntervalSec;
    if (d.sttProvider !== undefined) updateData.sttProvider = d.sttProvider;
    if (d.sttBaseUrl !== undefined) updateData.sttBaseUrl = d.sttBaseUrl || null;
    if (d.sttModel !== undefined) updateData.sttModel = d.sttModel || null;
    if (d.llmBaseUrl !== undefined) updateData.llmBaseUrl = d.llmBaseUrl || null;
    if (d.llmModel !== undefined) updateData.llmModel = d.llmModel || null;

    if (d.clearSttKey) {
      updateData.sttApiKeyEncrypted = null;
    } else if (d.sttApiKey && d.sttApiKey.trim()) {
      updateData.sttApiKeyEncrypted = encryptSecret(d.sttApiKey.trim());
    }

    if (d.clearLlmKey) {
      updateData.llmApiKeyEncrypted = null;
    } else if (d.llmApiKey && d.llmApiKey.trim()) {
      updateData.llmApiKeyEncrypted = encryptSecret(d.llmApiKey.trim());
    }

    await prisma.userSettings.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        ...updateData,
      },
      update: updateData,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Update settings error:", err);
    return NextResponse.json(
      { error: "Failed to save settings" },
      { status: 500 }
    );
  }
}

