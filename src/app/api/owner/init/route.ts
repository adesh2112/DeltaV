import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createSessionForUser,
  getCurrentUser,
  getIpHash,
  hashPassword,
  setSessionCookie,
} from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import {
  buildOtpAuthUri,
  generateRecoveryCodes,
  generateTotpSecret,
  getOwnerBootstrapToken,
  invalidateOwnerBootstrapToken,
  verifyTotpCode,
} from "@/lib/mfa";
import { getPlatformConfig } from "@/lib/pricing";
import { writeAuditLog } from "@/lib/rbac";

const prepareSchema = z.object({
  step: z.literal("prepare"),
  bootstrapToken: z.string().min(8),
  email: z.string().trim().toLowerCase().email().optional(),
});

const confirmSchema = z.object({
  step: z.literal("confirm"),
  bootstrapToken: z.string().min(8),
  name: z.string().min(2).max(80).optional(),
  email: z.string().trim().toLowerCase().email().optional(),
  password: z.string().min(8).optional(),
  totpSecret: z.string().min(16),
  totpCode: z.string().length(6),
});

function verifyBootstrap(provided: string): boolean {
  const expected = getOwnerBootstrapToken();
  if (provided.trim().length !== expected.length) return false;
  return crypto.timingSafeEqual(
    Buffer.from(provided.trim()),
    Buffer.from(expected)
  );
}

export async function GET() {
  const [cfg, existingOwner, currentUser] = await Promise.all([
    getPlatformConfig(),
    prisma.user.findFirst({ where: { role: "OWNER" }, select: { id: true } }),
    getCurrentUser(),
  ]);

  if (!cfg.ownerLocked && !existingOwner) {
    getOwnerBootstrapToken();
  }

  const intendedOwnerEmail =
    process.env.OWNER_EMAIL || cfg.ownerEmail || "admakasare1234@gmail.com";
  const intendedAccount = await prisma.user.findUnique({
    where: { email: intendedOwnerEmail.trim().toLowerCase() },
    select: { id: true },
  });

  return NextResponse.json({
    initialized: Boolean(cfg.ownerLocked || existingOwner),
    signedInEmail: currentUser?.email || null,
    signedInName: currentUser?.name || null,
    intendedOwnerEmail,
    accountExists: Boolean(intendedAccount),
  });
}

export async function POST(req: Request) {
  const [cfg, existingOwner, currentUser] = await Promise.all([
    getPlatformConfig(),
    prisma.user.findFirst({ where: { role: "OWNER" }, select: { id: true } }),
    getCurrentUser(),
  ]);

  if (cfg.ownerLocked || existingOwner) {
    return NextResponse.json(
      { error: "Ownership is already permanently established." },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const intendedEmail = (
    process.env.OWNER_EMAIL ||
    cfg.ownerEmail ||
    "admakasare1234@gmail.com"
  )
    .trim()
    .toLowerCase();

  if (body.step === "prepare") {
    const parsed = prepareSchema.safeParse(body);
    if (!parsed.success || !verifyBootstrap(parsed.data.bootstrapToken)) {
      return NextResponse.json(
        { error: "Invalid one-time Owner bootstrap token." },
        { status: 403 }
      );
    }

    const targetEmail = currentUser?.email || parsed.data.email;
    if (!targetEmail) {
      return NextResponse.json(
        { error: "Sign in or provide the owner email address." },
        { status: 400 }
      );
    }
    if (targetEmail !== intendedEmail) {
      return NextResponse.json(
        {
          error: `Only the designated owner account (${intendedEmail}) can claim permanent OWNER authority.`,
        },
        { status: 403 }
      );
    }

    const secret = generateTotpSecret();
    const otpAuthUri = buildOtpAuthUri(targetEmail, secret);
    return NextResponse.json({ secret, otpAuthUri });
  }

  const parsed = confirmSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid owner setup details" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (!verifyBootstrap(d.bootstrapToken)) {
    return NextResponse.json(
      { error: "Invalid one-time Owner bootstrap token." },
      { status: 403 }
    );
  }

  const targetEmail = currentUser?.email || d.email;
  if (!targetEmail || targetEmail !== intendedEmail) {
    return NextResponse.json(
      {
        error: `Only the designated owner account (${intendedEmail}) can claim permanent OWNER authority.`,
      },
      { status: 403 }
    );
  }

  if (!verifyTotpCode(d.totpSecret, d.totpCode)) {
    return NextResponse.json(
      { error: "Invalid 6-digit authenticator code. Verify device clock and retry." },
      { status: 400 }
    );
  }

  const recovery = generateRecoveryCodes(8);

  const owner = await prisma.$transaction(async (tx) => {
    const lockCheck = await tx.platformConfig.findUnique({
      where: { id: "singleton" },
    });
    if (lockCheck?.ownerLocked) {
      throw new Error("OWNERSHIP_ALREADY_LOCKED");
    }

    const existingUser = await tx.user.findUnique({
      where: { email: targetEmail },
    });

    // If promoting an existing account, require they are currently securely authenticated as that account!
    if (existingUser && currentUser?.id !== existingUser.id) {
      throw new Error("MUST_SIGN_IN_FIRST");
    }

    if (!existingUser && (!d.password || !d.name)) {
      throw new Error("MISSING_CREDENTIALS");
    }

    const passwordHash = !existingUser
      ? await hashPassword(d.password!)
      : undefined;

    const userRecord = existingUser
      ? await tx.user.update({
          where: { id: existingUser.id },
          data: {
            role: "OWNER",
            lifetimeAccess: true,
            emailVerifiedAt: existingUser.emailVerifiedAt || new Date(),
            mfaEnabled: true,
            mfaSecretEncrypted: encryptSecret(d.totpSecret),
            mfaRecoveryHashes: JSON.stringify(recovery.hashes),
            plan: "LIFETIME_OWNER",
            subscriptionStatus: "ACTIVE",
            editsLimit: 999999,
          },
        })
      : await tx.user.create({
          data: {
            name: d.name!,
            email: targetEmail,
            passwordHash,
            role: "OWNER",
            lifetimeAccess: true,
            emailVerifiedAt: new Date(),
            mfaEnabled: true,
            mfaSecretEncrypted: encryptSecret(d.totpSecret),
            mfaRecoveryHashes: JSON.stringify(recovery.hashes),
            plan: "LIFETIME_OWNER",
            subscriptionStatus: "ACTIVE",
            editsLimit: 999999,
            settings: { create: { defaultLanguage: "en" } },
          },
        });

    await tx.platformConfig.update({
      where: { id: "singleton" },
      data: {
        ownerLocked: true,
        ownerUserId: userRecord.id,
      },
    });

    return userRecord;
  }).catch((err: Error) => {
    if (err.message === "MUST_SIGN_IN_FIRST") return "MUST_SIGN_IN_FIRST" as const;
    if (err.message === "MISSING_CREDENTIALS") return "MISSING_CREDENTIALS" as const;
    throw err;
  });

  if (owner === "MUST_SIGN_IN_FIRST") {
    return NextResponse.json(
      {
        error:
          "Sign in with your existing password for this account first, then complete owner verification.",
      },
      { status: 401 }
    );
  }
  if (owner === "MISSING_CREDENTIALS") {
    return NextResponse.json(
      { error: "Name and password are required to create the owner account." },
      { status: 400 }
    );
  }

  invalidateOwnerBootstrapToken();

  await writeAuditLog({
    actorId: owner.id,
    actorEmail: owner.email,
    actorRole: "OWNER",
    action: "OWNER_VERIFIED_AND_LOCKED",
    targetType: "PLATFORM",
    targetId: owner.id,
    newValue: { email: owner.email, lifetimeAccess: true, mfaEnabled: true },
    ipHash: getIpHash(req),
  });

  const token = await createSessionForUser({
    userId: owner.id,
    email: owner.email,
    name: owner.name,
    mfaVerified: true,
    req,
  });
  await setSessionCookie(token);

  return NextResponse.json(
    {
      ok: true,
      recoveryCodes: recovery.plain,
      owner: { id: owner.id, email: owner.email, role: owner.role },
    },
    { status: 201 }
  );
}
