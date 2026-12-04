import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/rbac";
import { OwnerConsoleClient } from "@/components/owner/OwnerConsoleClient";

export default async function OwnerPage() {
  const user = await getCurrentUser();
  if (!user || !hasPermission(user, "VIEW_ADMIN_PANEL")) {
    notFound();
  }

  if (user.role === "OWNER" && !user.sessionMfaVerified) {
    redirect("/login");
  }

  return <OwnerConsoleClient />;
}

