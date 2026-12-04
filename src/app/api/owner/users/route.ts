import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, getIpHash } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  canModifyTargetUser,
  hasPermission,
  normalizeRole,
  writeAuditLog,
} from "@/lib/rbac";

const patchUserSchema = z.object({
  targetUserId: z.string(),
  role: z
    .enum(["USER", "SUPPORT", "MODERATOR", "ADMIN", "SUPER_ADMIN"])
    .optional(),
  isSuspended: z.boolean().optional(),
  plan: z.enum(["FREE", "CREATOR_MONTHLY", "CREATOR_YEARLY"]).optional(),
});

export async function PATCH(req: Request) {
  const actor = await getCurrentUser();
  if (!actor || !hasPermission(actor, "MANAGE_USERS")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (actor.role === "OWNER" && !actor.sessionMfaVerified) {
    return NextResponse.json({ error: "Owner MFA required" }, { status: 403 });
  }

  const parsed = patchUserSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid user update" }, { status: 400 });
  }

  const { targetUserId, role, isSuspended, plan } = parsed.data;
  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) {
    return NextResponse.json({ error: "Target user not found" }, { status: 404 });
  }

  const guard = canModifyTargetUser(actor, target);
  if (!guard.ok) {
    await writeAuditLog({
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "BLOCKED_PRIVILEGE_ESCALATION",
      targetType: "USER",
      targetId: target.id,
      newValue: parsed.data,
      success: false,
      ipHash: getIpHash(req),
    });
    return NextResponse.json({ error: guard.reason }, { status: 403 });
  }

  if (role) {
    if (!hasPermission(actor, "MANAGE_ROLES") && actor.role !== "OWNER") {
      return NextResponse.json(
        { error: "Only the OWNER can change administrative roles." },
        { status: 403 }
      );
    }
    const actorNorm = normalizeRole(actor.role);
    if (
      (role === "SUPER_ADMIN" || role === "ADMIN") &&
      actorNorm !== "OWNER"
    ) {
      return NextResponse.json(
        { error: "Only the OWNER can assign Admin or Super Admin roles." },
        { status: 403 }
      );
    }
  }

  if (isSuspended !== undefined && !hasPermission(actor, "SUSPEND_USERS")) {
    return NextResponse.json({ error: "Insufficient permissions" }, { status: 403 });
  }

  const updateData: Record<string, unknown> = {};
  if (role !== undefined) updateData.role = role;
  if (isSuspended !== undefined) {
    updateData.isSuspended = isSuspended;
    if (isSuspended) {
      await prisma.userSession.updateMany({
        where: { userId: target.id },
        data: { revokedAt: new Date() },
      });
    }
  }
  if (plan !== undefined) {
    if (actor.role !== "OWNER") {
      return NextResponse.json(
        { error: "Only the OWNER can manually adjust subscription plans." },
        { status: 403 }
      );
    }
    updateData.plan = plan;
    updateData.subscriptionStatus = plan === "FREE" ? "INACTIVE" : "ACTIVE";
  }

  const updated = await prisma.user.update({
    where: { id: target.id },
    data: updateData,
    select: {
      id: true,
      email: true,
      role: true,
      isSuspended: true,
      plan: true,
    },
  });

  await writeAuditLog({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: "USER_MODIFIED",
    targetType: "USER",
    targetId: target.id,
    previousValue: {
      role: target.role,
      isSuspended: target.isSuspended,
      plan: target.plan,
    },
    newValue: updated,
    ipHash: getIpHash(req),
  });

  return NextResponse.json({ user: updated });
}

