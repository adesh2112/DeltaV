import crypto from "crypto";
import fs from "fs";
import fsp from "fs/promises";
import path from "path";
import { prisma } from "./db";

const BACKUP_DIR = path.resolve(process.cwd(), "storage", "backups");

function getDatabaseFilePath(): string {
  const dbUrl = process.env.DATABASE_URL || "file:./dev.db";
  const rel = dbUrl.replace(/^file:/, "");
  return path.resolve(process.cwd(), "prisma", rel);
}

export async function createDatabaseBackup(
  createdById: string | null,
  isProtected = true
) {
  await fsp.mkdir(BACKUP_DIR, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `deltav-backup-${timestamp}.db`;
  const destPath = path.join(BACKUP_DIR, filename);

  const srcDb = getDatabaseFilePath();
  if (!fs.existsSync(srcDb)) {
    throw new Error("Database file not found for backup.");
  }

  await fsp.copyFile(srcDb, destPath);
  const buf = await fsp.readFile(destPath);
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");

  const record = await prisma.databaseBackup.create({
    data: {
      filename,
      storagePath: `backups/${filename}`,
      sizeBytes: BigInt(buf.byteLength),
      sha256,
      createdById,
      isProtected,
      status: "COMPLETED",
    },
  });

  return {
    ...record,
    sizeBytes: Number(record.sizeBytes),
  };
}

export async function restoreDatabaseBackup(backupId: string) {
  const record = await prisma.databaseBackup.findUnique({
    where: { id: backupId },
  });
  if (!record) {
    throw new Error("Backup record not found.");
  }

  const backupPath = path.resolve(process.cwd(), "storage", record.storagePath);
  if (!fs.existsSync(backupPath)) {
    throw new Error("Backup file is missing from storage.");
  }

  const buf = await fsp.readFile(backupPath);
  const actualHash = crypto.createHash("sha256").update(buf).digest("hex");
  if (actualHash !== record.sha256) {
    throw new Error("Backup integrity check failed (SHA-256 mismatch).");
  }

  // Always take a pre-restore safety snapshot before restoring
  await createDatabaseBackup(null, true).catch(() => undefined);

  const targetDb = getDatabaseFilePath();
  await prisma.$disconnect();
  await fsp.copyFile(backupPath, targetDb);
  await prisma.$connect();

  return { restoredFilename: record.filename };
}

