import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [sessions, notifications] = await Promise.all([
    prisma.userSession.findMany({
      where: {
        userId: user.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { lastActiveAt: "desc" },
      select: {
        id: true,
        tokenId: true,
        deviceLabel: true,
        ipHash: true,
        mfaVerified: true,
        lastActiveAt: true,
        createdAt: true,
      },
    }),
    prisma.loginNotification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 12,
    }),
  ]);

  return NextResponse.json({
    sessions: sessions.map((s) => ({
      ...s,
      isCurrent: s.tokenId === user.sessionTokenId,
    })),
    notifications,
  });
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const sessionId = url.searchParams.get("sessionId");
  const allOthers = url.searchParams.get("allOthers") === "true";

  if (allOthers) {
    await prisma.userSession.updateMany({
      where: {
        userId: user.id,
        tokenId: { not: user.sessionTokenId },
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    return NextResponse.json({ ok: true });
  }

  if (sessionId) {
    await prisma.userSession.updateMany({
      where: { id: sessionId, userId: user.id },
      data: { revokedAt: new Date() },
    });
  }

  return NextResponse.json({ ok: true });
}

