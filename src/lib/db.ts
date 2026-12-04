import { PrismaClient } from "@/generated/prisma";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createClient() {
  return new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

function hasExpectedModels(client: PrismaClient | undefined): boolean {
  if (!client) return false;
  const record = client as unknown as Record<string, unknown>;
  return Boolean(
    record.user &&
      record.platformConfig &&
      record.deviceEntitlement &&
      record.userSession &&
      record.loginNotification
  );
}

const existingClient = globalForPrisma.prisma;
export const prisma = hasExpectedModels(existingClient)
  ? existingClient!
  : createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
