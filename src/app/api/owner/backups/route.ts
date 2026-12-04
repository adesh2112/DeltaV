import fsp from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";
import { getCurrentUser, getIpHash } from "@/lib/auth";
import { createDatabaseBackup, restoreDatabaseBackup } from "@/lib/backups";
import { decryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { verifyTotpCode } from "@/lib/mfa";
import { hasPermission, writeAuditLog } from "@/lib/rbac";

export async function POST(req: Request) {
  const actor = await getCurrentUser();
  if (!actor || !hasPermission(actor, "MANAGE_BACKUPS")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (actor.role === "OWNER" && !actor.sessionMfaVerified) {
    return NextResponse.json({ error: "Owner MFA required" }, { status: 403 });
  }

  const backup = await createDatabaseBackup(actor.id, true);
  await writeAuditLog({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: "BACKUP_CREATED",
    targetType: "BACKUP",
    targetId: backup.id,
    newValue: { filename: backup.filename, sha256: backup.sha256 },
    ipHash: getIpHash(req),
  });

  return NextResponse.json({ backup }, { status: 201 });
}

export async function PATCH(req: Request) {
  const actor = await getCurrentUser();
  if (!actor || actor.role !== "OWNER" || !actor.sessionMfaVerified) {
    return NextResponse.json(
      { error: "Only the MFA-verified OWNER may restore database backups." },
      { status: 403 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    backupId?: string;
    confirmTotpCode?: string;
  };
  if (!body.backupId || !body.confirmTotpCode) {
    return NextResponse.json(
      { error: "Backup ID and 6-digit MFA code are required to restore." },
      { status: 400 }
    );
  }

  const owner = await prisma.user.findUnique({
    where: { id: actor.id },
    select: { mfaSecretEncrypted: true },
  });
  const secret = owner?.mfaSecretEncrypted
    ? decryptSecret(owner.mfaSecretEncrypted)
    : null;
  if (!secret || !verifyTotpCode(secret, body.confirmTotpCode)) {
    return NextResponse.json(
      { error: "Invalid MFA confirmation code." },
      { status: 403 }
    );
  }

  const result = await restoreDatabaseBackup(body.backupId);
  await writeAuditLog({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: "BACKUP_RESTORED",
    targetType: "BACKUP",
    targetId: body.backupId,
    newValue: result,
    ipHash: getIpHash(req),
  });

  return NextResponse.json({ ok: true, ...result });
}

export async function DELETE(req: Request) {
  const actor = await getCurrentUser();
  if (!actor || actor.role !== "OWNER" || !actor.sessionMfaVerified) {
    return NextResponse.json(
      { error: "Ordinary administrators cannot delete protected backups." },
      { status: 403 }
    );
  }

  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Backup id required" }, { status: 400 });
  }

  const count = await prisma.databaseBackup.count();
  if (count <= 1) {
    return NextResponse.json(
      { error: "Cannot delete the last remaining database backup." },
      { status: 400 }
    );
  }

  const rec = await prisma.databaseBackup.findUnique({ where: { id } });
  if (!rec) {
    return NextResponse.json({ error: "Backup not found" }, { status: 404 });
  }

  await prisma.databaseBackup.delete({ where: { id } });
  await fsp
    .unlink(path.resolve(process.cwd(), "storage", rec.storagePath))
    .catch(() => undefined);

  await writeAuditLog({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: "BACKUP_DELETED",
    targetType: "BACKUP",
    targetId: id,
    previousValue: { filename: rec.filename },
    ipHash: getIpHash(req),
  });

  return NextResponse.json({ ok: true });
}

