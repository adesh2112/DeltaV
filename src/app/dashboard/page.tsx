import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { DashboardClient } from "@/components/dashboard/DashboardClient";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  return (
    <DashboardClient
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        plan: user.plan,
        role: user.role,
      }}
    />
  );
}
