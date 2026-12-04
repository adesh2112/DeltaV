import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/generated/prisma";
import { prisma } from "@/lib/db";
import {
  createSessionForUser,
  getDeviceLabel,
  getIpHash,
  hashPassword,
  setSessionCookie,
} from "@/lib/auth";
import {
  attachDeviceCookie,
  computeSoftClusterHash,
  resolveOrCreateDeviceHash,
} from "@/lib/entitlements";
import { getPlatformConfig } from "@/lib/pricing";

const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(80, "Full name must be 80 characters or fewer."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Please enter a valid email address."),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters long.")
    .max(128, "Password must be 128 characters or fewer."),
});

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload. Expected JSON." },
      { status: 400 }
    );
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid registration details." },
      { status: 400 }
    );
  }

  const { name, email, password } = parsed.data;

  try {
    const cfg = await getPlatformConfig();
    if (!cfg.registrationsEnabled) {
      return NextResponse.json(
        { error: "New registrations are temporarily paused by the administrator." },
        { status: 403 }
      );
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        {
          error:
            "An account with this email already exists. Please sign in instead.",
        },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const { deviceHash, signedToken, isNew } = await resolveOrCreateDeviceHash(req);
    const softClusterHash = computeSoftClusterHash(req);

    await prisma.deviceEntitlement.upsert({
      where: { deviceHash },
      create: {
        deviceHash,
        softClusterHash,
        freeEditsLimit: cfg.dailyFreeExportsLimit,
        freeEditsUsed: 0,
      },
      update: {
        lastSeenAt: new Date(),
      },
    });

    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        role: "USER",
        plan: "FREE",
        editsLimit: cfg.dailyFreeExportsLimit,
        settings: {
          create: {
            defaultLanguage: "en",
            exportQuality: "high",
            exportAspectRatio: "16:9",
          },
        },
        brandKits: {
          create: {
            name: `${name.split(" ")[0]}'s Brand Kit`,
            primaryColor: "#7c3aed",
            secondaryColor: "#3b82f6",
            accentColor: "#f59e0b",
            fontFamily: "Inter",
            isDefault: true,
          },
        },
      },
      select: {
        id: true,
        email: true,
        name: true,
        plan: true,
        role: true,
      },
    });

    await prisma.loginNotification.create({
      data: {
        userId: user.id,
        deviceLabel: getDeviceLabel(req),
        ipHash: getIpHash(req),
        success: true,
        reason: "Account created & signed in",
      },
    });

    const token = await createSessionForUser({
      userId: user.id,
      email: user.email,
      name: user.name,
      mfaVerified: false,
      req,
    });
    await setSessionCookie(token);
    if (isNew) {
      await attachDeviceCookie(signedToken);
    }

    return NextResponse.json({ user, deviceToken: signedToken }, { status: 201 });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2002") {
        return NextResponse.json(
          {
            error:
              "An account with this email already exists. Please sign in instead.",
          },
          { status: 409 }
        );
      }
      if (err.code === "P2021" || err.code === "P2022") {
        console.error("Register DB schema mismatch:", err.code);
        return NextResponse.json(
          {
            error:
              "Database schema is out of sync. Please run database migrations and try again.",
          },
          { status: 503 }
        );
      }
    }

    if (err instanceof Prisma.PrismaClientInitializationError) {
      console.error("Register DB connection error:", err.errorCode || "INIT");
      return NextResponse.json(
        {
          error:
            "Unable to connect to the database. Please try again in a moment.",
        },
        { status: 503 }
      );
    }

    console.error(
      "Register error:",
      err instanceof Error ? err.message : "Unknown error"
    );
    return NextResponse.json(
      { error: "Unable to create account right now. Please try again." },
      { status: 500 }
    );
  }
}
