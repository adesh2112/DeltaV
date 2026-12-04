import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  createSessionForUser,
  getDeviceLabel,
  getIpHash,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import {
  attachDeviceCookie,
  resolveOrCreateDeviceHash,
} from "@/lib/entitlements";
import { consumeRecoveryCode, verifyTotpCode } from "@/lib/mfa";

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
  totpCode: z.string().optional(),
  recoveryCode: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please enter a valid email and password." },
        { status: 400 }
      );
    }

    const { email, password, totpCode, recoveryCode } = parsed.data;
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || !user.passwordHash) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    if (user.isSuspended) {
      return NextResponse.json(
        { error: "This account has been suspended by an administrator." },
        { status: 403 }
      );
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      await prisma.loginNotification.create({
        data: {
          userId: user.id,
          deviceLabel: getDeviceLabel(req),
          ipHash: getIpHash(req),
          success: false,
          reason: "Invalid password attempt",
        },
      });
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    let mfaVerified = false;
    if (user.mfaEnabled || user.role === "OWNER") {
      if (!user.mfaSecretEncrypted) {
        return NextResponse.json(
          { error: "MFA configuration incomplete for this privileged account." },
          { status: 403 }
        );
      }
      if (!totpCode && !recoveryCode) {
        return NextResponse.json({
          requiresMfa: true,
          message: "Enter the 6-digit authenticator code to complete sign in.",
        });
      }

      if (totpCode) {
        const secret = decryptSecret(user.mfaSecretEncrypted);
        if (!secret || !verifyTotpCode(secret, totpCode)) {
          await prisma.loginNotification.create({
            data: {
              userId: user.id,
              deviceLabel: getDeviceLabel(req),
              ipHash: getIpHash(req),
              success: false,
              reason: "Failed MFA code",
            },
          });
          return NextResponse.json(
            { error: "Invalid authenticator code." },
            { status: 401 }
          );
        }
        mfaVerified = true;
      } else if (recoveryCode) {
        const rec = consumeRecoveryCode(recoveryCode, user.mfaRecoveryHashes);
        if (!rec.valid) {
          return NextResponse.json(
            { error: "Invalid or already-used recovery code." },
            { status: 401 }
          );
        }
        await prisma.user.update({
          where: { id: user.id },
          data: { mfaRecoveryHashes: rec.remainingHashesJson },
        });
        mfaVerified = true;
      }
    }

    const { signedToken, isNew } = await resolveOrCreateDeviceHash(req);
    const token = await createSessionForUser({
      userId: user.id,
      email: user.email,
      name: user.name,
      mfaVerified,
      req,
    });

    await prisma.loginNotification.create({
      data: {
        userId: user.id,
        deviceLabel: getDeviceLabel(req),
        ipHash: getIpHash(req),
        success: true,
        reason: mfaVerified ? "Signed in with MFA" : "Signed in",
      },
    });

    await setSessionCookie(token);
    if (isNew) {
      await attachDeviceCookie(signedToken);
    }

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        plan: user.plan,
        role: user.role,
      },
      deviceToken: signedToken,
    });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Failed to sign in." },
      { status: 500 }
    );
  }
}
