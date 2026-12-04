import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { VideoEditorWorkspace } from "@/components/editor/VideoEditorWorkspace";

export default async function EditorPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const { projectId } = await params;
  return <VideoEditorWorkspace projectId={projectId} />;
}

