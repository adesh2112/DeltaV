import { prisma } from "./db";

export type PlatformRole =
  | "OWNER"
  | "SUPER_ADMIN"
  | "ADMIN"
  | "MODERATOR"
  | "SUPPORT"
  | "USER";

export type Permission =
  | "VIEW_ADMIN_PANEL"
  | "VIEW_ANALYTICS"
  | "MANAGE_USERS"
  | "SUSPEND_USERS"
  | "MANAGE_ROLES"
  | "MANAGE_PRICING"
  | "MANAGE_PAYMENTS"
  | "MANAGE_PLATFORM_SETTINGS"
  | "MANAGE_SYSTEM_AI"
  | "VIEW_AUDIT_LOGS"
  | "MANAGE_BACKUPS"
  | "RESTORE_BACKUPS"
  | "MANAGE_OWNERSHIP";

export const ROLE_RANK: Record<PlatformRole, number> = {
  OWNER: 100,
  SUPER_ADMIN: 80,
  ADMIN: 60,
  MODERATOR: 40,
  SUPPORT: 20,
  USER: 0,
};

const BASE_PERMISSIONS: Record<PlatformRole, Permission[]> = {
  OWNER: [
    "VIEW_ADMIN_PANEL",
    "VIEW_ANALYTICS",
    "MANAGE_USERS",
    "SUSPEND_USERS",
    "MANAGE_ROLES",
    "MANAGE_PRICING",
    "MANAGE_PAYMENTS",
    "MANAGE_PLATFORM_SETTINGS",
    "MANAGE_SYSTEM_AI",
    "VIEW_AUDIT_LOGS",
    "MANAGE_BACKUPS",
    "RESTORE_BACKUPS",
    "MANAGE_OWNERSHIP",
  ],
  SUPER_ADMIN: [
    "VIEW_ADMIN_PANEL",
    "VIEW_ANALYTICS",
    "MANAGE_USERS",
    "SUSPEND_USERS",
    "VIEW_AUDIT_LOGS",
    "MANAGE_BACKUPS",
  ],
  ADMIN: [
    "VIEW_ADMIN_PANEL",
    "VIEW_ANALYTICS",
    "MANAGE_USERS",
    "SUSPEND_USERS",
  ],
  MODERATOR: ["VIEW_ADMIN_PANEL", "SUSPEND_USERS"],
  SUPPORT: ["VIEW_ADMIN_PANEL", "VIEW_ANALYTICS"],
  USER: [],
};

export function normalizeRole(role: string | null | undefined): PlatformRole {
  const upper = (role || "USER").toUpperCase();
  if (upper in ROLE_RANK) return upper as PlatformRole;
  return "USER";
}

export function hasPermission(
  user: { role: string; permissionsJson?: string | null },
  permission: Permission
): boolean {
  const role = normalizeRole(user.role);
  if (role === "OWNER") return true;
  const base = BASE_PERMISSIONS[role] || [];
  if (base.includes(permission)) return true;

  if (user.permissionsJson) {
    try {
      const explicit = JSON.parse(user.permissionsJson) as string[];
      if (Array.isArray(explicit) && explicit.includes(permission)) {
        // Explicit grants can NEVER grant OWNER-exclusive controls to non-owners
        const ownerExclusive: Permission[] = [
          "MANAGE_OWNERSHIP",
          "MANAGE_PAYMENTS",
          "MANAGE_SYSTEM_AI",
          "RESTORE_BACKUPS",
        ];
        if (!ownerExclusive.includes(permission)) {
          return true;
        }
      }
    } catch {
      // ignore malformed JSON
    }
  }
  return false;
}

export function canModifyTargetUser(
  actor: { id: string; role: string },
  target: { id: string; role: string }
): { ok: boolean; reason?: string } {
  const actorRole = normalizeRole(actor.role);
  const targetRole = normalizeRole(target.role);

  // Absolute protection: nobody can remove, demote, suspend, or override the OWNER
  if (targetRole === "OWNER" && actor.id !== target.id) {
    return {
      ok: false,
      reason: "The platform OWNER account is permanently protected and cannot be modified by any other user.",
    };
  }

  if (actorRole !== "OWNER" && ROLE_RANK[actorRole] <= ROLE_RANK[targetRole]) {
    return {
      ok: false,
      reason: "Insufficient privilege hierarchy to modify this account.",
    };
  }

  return { ok: true };
}

export async function writeAuditLog(entry: {
  actorId?: string | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  previousValue?: unknown;
  newValue?: unknown;
  success?: boolean;
  ipHash?: string | null;
}) {
  await prisma.auditLog
    .create({
      data: {
        actorId: entry.actorId || null,
        actorEmail: entry.actorEmail,
        actorRole: entry.actorRole,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId || null,
        previousValue:
          entry.previousValue !== undefined
            ? JSON.stringify(entry.previousValue)
            : null,
        newValue:
          entry.newValue !== undefined ? JSON.stringify(entry.newValue) : null,
        success: entry.success ?? true,
        ipHash: entry.ipHash || null,
      },
    })
    .catch((err) => console.error("Audit log write failed:", err));
}

