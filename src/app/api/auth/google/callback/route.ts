import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  createSessionForUser,
  getDeviceLabel,
  getIpHash,
  isGoogleOAuthConfigured,
  setSessionCookie,
} from "@/lib/auth";
import {
  attachDeviceCookie,
  resolveOrCreateDeviceHash,
} from "@/lib/entitlements";
import { getPlatformConfig } from "@/lib/pricing";

export async function GET(req: Request) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(`${appUrl}/login?error=google_not_configured`);
  }

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  if (!code) {
    return NextResponse.redirect(`${appUrl}/login?error=google_cancelled`);
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: `${appUrl}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
    });

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      return NextResponse.redirect(`${appUrl}/login?error=google_token_failed`);
    }

    const userInfoRes = await fetch(
      "https://www.googleapis.com/oauth2/v2/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      }
    );
    const profile = (await userInfoRes.json()) as {
      id?: string;
      email?: string;
      verified_email?: boolean;
      name?: string;
      picture?: string;
    };

    if (!profile.email) {
      return NextResponse.redirect(`${appUrl}/login?error=google_no_email`);
    }

    const cfg = await getPlatformConfig();
    const email = profile.email.toLowerCase();
    const expectedOwnerEmail = (
      process.env.OWNER_EMAIL ||
      cfg.ownerEmail ||
      "admakasare1234@gmail.com"
    )
      .trim()
      .toLowerCase();
    const isVerifiedOwnerClaim =
      Boolean(profile.verified_email) && email === expectedOwnerEmail;

    let user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      if (!cfg.registrationsEnabled && !isVerifiedOwnerClaim) {
        return NextResponse.redirect(`${appUrl}/login?error=registrations_paused`);
      }
      user = await prisma.user.create({
        data: {
          email,
          name: profile.name || email.split("@")[0],
          avatarUrl: profile.picture,
          googleId: profile.id,
          emailVerifiedAt: profile.verified_email ? new Date() : null,
          role: isVerifiedOwnerClaim ? "OWNER" : "USER",
          lifetimeAccess: isVerifiedOwnerClaim,
          plan: isVerifiedOwnerClaim ? "LIFETIME_OWNER" : "FREE",
          subscriptionStatus: isVerifiedOwnerClaim ? "ACTIVE" : "INACTIVE",
          editsLimit: isVerifiedOwnerClaim ? 999999 : cfg.dailyFreeExportsLimit,
          settings: { create: { defaultLanguage: "en" } },
          brandKits: {
            create: {
              name: "Default Brand Kit",
              isDefault: true,
            },
          },
        },
      });
      if (isVerifiedOwnerClaim && !cfg.ownerLocked) {
        await prisma.platformConfig.update({
          where: { id: "singleton" },
          data: { ownerLocked: true, ownerUserId: user.id },
        });
      }
    } else if (user.isSuspended) {
      return NextResponse.redirect(`${appUrl}/login?error=account_suspended`);
    } else if (user.role === "OWNER" && user.mfaEnabled) {
      return NextResponse.redirect(`${appUrl}/login?error=mfa_required`);
    } else {
      const updatePatch: Record<string, unknown> = {};
      if (!user.googleId && profile.id) {
        updatePatch.googleId = profile.id;
        updatePatch.avatarUrl = user.avatarUrl || profile.picture;
      }
      if (profile.verified_email && !user.emailVerifiedAt) {
        updatePatch.emailVerifiedAt = new Date();
      }
      if (isVerifiedOwnerClaim && user.role !== "OWNER" && !cfg.ownerLocked) {
        updatePatch.role = "OWNER";
        updatePatch.lifetimeAccess = true;
        updatePatch.plan = "LIFETIME_OWNER";
        updatePatch.subscriptionStatus = "ACTIVE";
        updatePatch.editsLimit = 999999;
        await prisma.platformConfig.update({
          where: { id: "singleton" },
          data: { ownerLocked: true, ownerUserId: user.id },
        });
      }
      if (Object.keys(updatePatch).length > 0) {
        user = await prisma.user.update({
          where: { id: user.id },
          data: updatePatch,
        });
      }
    }

    const { signedToken, isNew } = await resolveOrCreateDeviceHash(req);
    const jwt = await createSessionForUser({
      userId: user.id,
      email: user.email,
      name: user.name,
      mfaVerified: false,
      req,
    });

    await prisma.loginNotification.create({
      data: {
        userId: user.id,
        deviceLabel: getDeviceLabel(req),
        ipHash: getIpHash(req),
        success: true,
        reason: "Signed in via Google",
      },
    });

    await setSessionCookie(jwt);
    if (isNew) await attachDeviceCookie(signedToken);

    return NextResponse.redirect(`${appUrl}/dashboard`);
  } catch (err) {
    console.error("Google OAuth callback error:", err);
    return NextResponse.redirect(`${appUrl}/login?error=google_failed`);
  }
}
