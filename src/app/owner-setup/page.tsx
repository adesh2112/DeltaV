import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getOwnerBootstrapToken } from "@/lib/mfa";
import { getPlatformConfig } from "@/lib/pricing";
import { OwnerSetupClient } from "@/components/owner/OwnerSetupClient";

export const dynamic = "force-dynamic";

export default async function OwnerSetupPage() {
  const [cfg, existingOwner] = await Promise.all([
    getPlatformConfig(),
    prisma.user.findFirst({ where: { role: "OWNER" }, select: { id: true } }),
  ]);

  if (cfg.ownerLocked || existingOwner) {
    notFound();
  }

  getOwnerBootstrapToken();
  return <OwnerSetupClient />;
}

