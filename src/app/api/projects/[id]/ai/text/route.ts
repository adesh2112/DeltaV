import { NextResponse } from "next/server";
import { z } from "zod";
import {
  AIProviderError,
  generateCreatorTextWithAI,
  IntegrationNotConfiguredError,
} from "@/lib/ai/providers";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

const schema = z.object({
  action: z.enum([
    "generate",
    "titles",
    "captions",
    "rewrite",
    "shorten",
    "expand",
    "tone",
  ]),
  inputText: z.string().min(1).max(600),
  tone: z.string().max(40).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const project = await prisma.project.findFirst({
    where: { id, userId: user.id },
    include: {
      subtitleTracks: {
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
        take: 1,
        include: { segments: { orderBy: { index: "asc" }, take: 25 } },
      },
    },
  });
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Provide text and a valid AI action." },
      { status: 400 }
    );
  }

  const contextText = project.subtitleTracks[0]?.segments
    .map((s) => s.text)
    .join(" ");

  try {
    const res = await generateCreatorTextWithAI({
      userId: user.id,
      action: parsed.data.action,
      inputText: parsed.data.inputText,
      tone: parsed.data.tone,
      contextText,
    });
    return NextResponse.json({ suggestions: res.suggestions || [] });
  } catch (err) {
    if (err instanceof AIProviderError) {
      return NextResponse.json(
        { code: err.code, error: err.message },
        { status: err.statusCode }
      );
    }
    if (err instanceof IntegrationNotConfiguredError) {
      return NextResponse.json(
        {
          code: err.code,
          error: err.message,
          instructions: err.instructions,
        },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI text request failed" },
      { status: 500 }
    );
  }
}
