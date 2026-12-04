import crypto from "crypto";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { prisma } from "./db";

export const SESSION_COOKIE = "deltav_session";

function getJwtSecret(): Uint8Array {
  const secret =
    process.env.AUTH_SECRET || "deltav-dev-secret-change-in-production";
  return new TextEncoder().encode(secret);
}

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  tokenId: string;
  mfaVerified?: boolean;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function getIpHash(req?: Request): string | null {
  if (!req) return null;
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local";
  return crypto.createHash("sha256").update(ip).digest("hex").slice(0, 16);
}

export function getDeviceLabel(req?: Request): string {
  const ua = req?.headers.get("user-agent") || "";
  if (!ua) return "Web Browser";
  const browser = ua.includes("Edg")
    ? "Edge"
    : ua.includes("Chrome")
    ? "Chrome"
    : ua.includes("Firefox")
    ? "Firefox"
    : ua.includes("Safari")
    ? "Safari"
    : "Browser";
  const os = ua.includes("Windows")
    ? "Windows"
    : ua.includes("Mac")
    ? "macOS"
    : ua.includes("Android")
    ? "Android"
    : ua.includes("iPhone") || ua.includes("iPad")
    ? "iOS"
    : ua.includes("Linux")
    ? "Linux"
    : "Desktop";
  return `${browser} on ${os}`;
}

export async function createSessionForUser(params: {
  userId: string;
  email: string;
  name: string;
  mfaVerified: boolean;
  req?: Request;
}): Promise<string> {
  const tokenId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30);

  await prisma.userSession.create({
    data: {
      userId: params.userId,
      tokenId,
      deviceLabel: getDeviceLabel(params.req),
      ipHash: getIpHash(params.req),
      mfaVerified: params.mfaVerified,
      expiresAt,
    },
  });

  return new SignJWT({
    userId: params.userId,
    email: params.email,
    name: params.name,
    tokenId,
    mfaVerified: params.mfaVerified,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getJwtSecret());
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (
      typeof payload.userId !== "string" ||
      typeof payload.email !== "string"
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      email: payload.email,
      name: typeof payload.name === "string" ? payload.name : "Creator",
      tokenId: typeof payload.tokenId === "string" ? payload.tokenId : "",
      mfaVerified: Boolean(payload.mfaVerified),
    };
  } catch {
    return null;
  }
}

export async function setSessionCookie(token: string) {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    const parsed = await verifySessionToken(token);
    if (parsed?.tokenId) {
      await prisma.userSession
        .updateMany({
          where: { tokenId: parsed.tokenId },
          data: { revokedAt: new Date() },
        })
        .catch(() => undefined);
    }
  }
  cookieStore.delete(SESSION_COOKIE);
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await verifySessionToken(token);
  if (!session) return null;

  if (session.tokenId) {
    const activeSession = await prisma.userSession.findUnique({
      where: { tokenId: session.tokenId },
    });
    if (
      !activeSession ||
      activeSession.revokedAt ||
      activeSession.expiresAt < new Date()
    ) {
      return null;
    }
    // Update lastActiveAt opportunistically if stale (> 5 min)
    if (Date.now() - activeSession.lastActiveAt.getTime() > 5 * 60 * 1000) {
      await prisma.userSession
        .update({
          where: { id: activeSession.id },
          data: { lastActiveAt: new Date() },
        })
        .catch(() => undefined);
    }
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      email: true,
      name: true,
      avatarUrl: true,
      role: true,
      permissionsJson: true,
      isSuspended: true,
      emailVerifiedAt: true,
      lifetimeAccess: true,
      mfaEnabled: true,
      plan: true,
      subscriptionStatus: true,
      subscriptionStartsAt: true,
      subscriptionEndsAt: true,
      editsLimit: true,
      editsUsed: true,
      freeEditsUsed: true,
      storageLimitBytes: true,
      storageUsedBytes: true,
      createdAt: true,
      settings: true,
    },
  });

  if (!user || user.isSuspended) return null;

  return {
    ...user,
    sessionTokenId: session.tokenId,
    sessionMfaVerified: Boolean(session.mfaVerified),
  };
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );
}
