"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  Clock,
  Copy,
  Crown,
  Download,
  Edit3,
  FileVideo,
  Folder as FolderIcon,
  FolderPlus,
  HardDrive,
  LogOut,
  MoreVertical,
  Plus,
  Search,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { DeltaVLogo } from "@/components/DeltaVLogo";
import { ThemeToggle } from "@/components/ThemeProvider";
import { InstallAppButton } from "@/components/pwa/PwaInstallManager";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { VideoUploadModal } from "@/components/upload/VideoUploadModal";
import { cn, formatBytes, formatDuration, formatRelativeDate } from "@/lib/utils";

interface FolderDTO {
  id: string;
  name: string;
  color: string;
  _count?: { projects: number };
}

interface ProjectSummaryDTO {
  id: string;
  title: string;
  status: string;
  aspectRatio: string;
  durationSec: number;
  width: number;
  height: number;
  thumbnailUrl: string | null;
  activeLanguage: string;
  folderId: string | null;
  folder: FolderDTO | null;
  updatedAt: string;
  mediaAssets: Array<{
    id: string;
    originalName: string;
    sizeBytes: number;
    durationSec: number;
    width: number | null;
    height: number | null;
    thumbnailKey: string | null;
  }>;
  subtitleTracks: Array<{
    id: string;
    languageCode: string;
    languageLabel: string;
    _count: { segments: number };
  }>;
}

interface ExportSummaryDTO {
  id: string;
  format: string;
  resolution: string;
  aspectRatio: string;
  status: string;
  outputSizeBytes: number | null;
  createdAt: string;
  project: { id: string; title: string };
}

interface AllowanceDTO {
  plan: string;
  planLabel: string;
  subscriptionStatus: string;
  isOwnerOrLifetime: boolean;
  isPaid: boolean;
  editsLimit: number;
  editsUsed: number;
  editsRemaining: number;
  dailyExportsLimit: number;
  dailyExportsUsed: number;
  dailyExportsRemaining: number;
  maxResolution: string;
  timezone: string;
  timezoneShort: string;
  resetTimeLabel: string;
  canUploadAndEdit: boolean;
  canExportVideo: boolean;
  showUpgradePrompt: boolean;
  ownerVerificationPending: boolean;
}

export function DashboardClient({
  user,
}: {
  user: {
    id: string;
    name: string;
    email: string;
    plan: string;
    role: string;
  };
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [projects, setProjects] = useState<ProjectSummaryDTO[]>([]);
  const [folders, setFolders] = useState<FolderDTO[]>([]);
  const [recentExports, setRecentExports] = useState<ExportSummaryDTO[]>([]);
  const [storage, setStorage] = useState({ usedBytes: 0, limitBytes: 5368709120 });
  const [allowance, setAllowance] = useState<AllowanceDTO | null>(null);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [folderFilter, setFolderFilter] = useState("ALL");

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newProjectTitle, setNewProjectTitle] = useState("");
  const [renameProject, setRenameProject] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);

  const loadAllowance = useCallback(async () => {
    try {
      const deviceToken = localStorage.getItem("deltav_device_token") || "";
      const res = await fetch("/api/auth/me", {
        headers: deviceToken ? { "X-DeltaV-Device": deviceToken } : undefined,
      });
      const data = await res.json();
      if (data.deviceToken) {
        localStorage.setItem("deltav_device_token", data.deviceToken);
      }
      if (data.allowance) setAllowance(data.allowance);
    } catch {
      // ignore
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (folderFilter !== "ALL") params.set("folderId", folderFilter);

      const res = await fetch(`/api/projects?${params.toString()}`);
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const data = await res.json();
      setProjects(data.projects || []);
      setFolders(data.folders || []);
      setRecentExports(data.recentExports || []);
      if (data.storage) setStorage(data.storage);
    } catch {
      toast({ title: "Failed to load projects", type: "error" });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, folderFilter, router, toast]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadAllowance();
    }, 0);
    return () => clearTimeout(t);
  }, [loadAllowance]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadDashboard();
    }, 120);
    return () => clearTimeout(t);
  }, [loadDashboard]);

  async function handleCreateBlankProject(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: newProjectTitle.trim() || "Untitled DeltaV Project",
        folderId:
          folderFilter !== "ALL" && folderFilter !== "UNFILED"
            ? folderFilter
            : null,
      }),
    });
    const data = await res.json();
    if (res.ok && data.project) {
      setNewProjectOpen(false);
      setNewProjectTitle("");
      router.push(`/editor/${data.project.id}`);
    } else {
      toast({ title: data.error || "Could not create project", type: "error" });
    }
  }

  async function handleCreateFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    const res = await fetch("/api/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newFolderName.trim() }),
    });
    if (res.ok) {
      setNewFolderName("");
      setNewFolderOpen(false);
      toast({ title: "Folder created", type: "success" });
      void loadDashboard();
    }
  }

  async function handleRenameSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!renameProject || !renameProject.title.trim()) return;
    const res = await fetch(`/api/projects/${renameProject.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: renameProject.title.trim() }),
    });
    if (res.ok) {
      toast({ title: "Project renamed", type: "success" });
      setRenameProject(null);
      void loadDashboard();
    }
  }

  async function handleMoveToFolder(
    projectId: string,
    targetFolderId: string | null
  ) {
    await fetch(`/api/projects/${projectId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folderId: targetFolderId }),
    });
    setActiveMenuId(null);
    void loadDashboard();
  }

  async function handleDuplicateProject(projectId: string) {
    const res = await fetch(`/api/projects/${projectId}/duplicate`, {
      method: "POST",
    });
    if (res.ok) {
      toast({ title: "Project duplicated", type: "success" });
      setActiveMenuId(null);
      void loadDashboard();
    } else {
      toast({ title: "Could not duplicate project", type: "error" });
    }
  }

  async function handleDeleteProject(projectId: string) {
    const res = await fetch(`/api/projects/${projectId}`, { method: "DELETE" });
    if (res.ok) {
      toast({ title: "Project deleted", type: "info" });
      setActiveMenuId(null);
      void loadDashboard();
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const storagePercent = Math.min(
    100,
    Math.round((storage.usedBytes / Math.max(1, storage.limitBytes)) * 100)
  );

  const isPrivileged = user.role !== "USER" && user.role !== "CREATOR";

  return (
    <div className="min-h-screen bg-[var(--dv-bg)] text-[var(--dv-text)] flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-[var(--dv-border)] bg-[var(--dv-header)] backdrop-blur-[14px]">
        <div className="mx-auto flex h-[58px] max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-5">
            <Link href="/">
              <DeltaVLogo size="sm" />
            </Link>
            {allowance?.isOwnerOrLifetime ? (
              <Link
                href="/owner"
                className="hidden sm:inline-flex items-center gap-1.5 border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] px-2.5 py-1 text-[10.5px] uppercase tracking-[0.12em] font-medium text-[#2E6B72] hover:border-[#E8913C] transition-colors"
              >
                <Shield className="h-3 w-3 text-[#E8913C]" />
                Owner • Lifetime
              </Link>
            ) : (
              <Link
                href="/pricing"
                className="hidden sm:inline-flex items-center gap-1.5 border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] px-2.5 py-1 text-[10.5px] uppercase tracking-[0.12em] font-medium text-[var(--dv-text-soft)] hover:border-[#E8913C] transition-colors"
              >
                <Crown className="h-3 w-3 text-[#E8913C]" />
                {allowance?.isPaid
                  ? allowance.planLabel
                  : "Free Plan"}
              </Link>
            )}
          </div>

          <div className="flex items-center gap-2">
            <InstallAppButton variant="outline" size="sm" />
            <ThemeToggle />

            {isPrivileged && (
              <Link href="/owner">
                <Button variant="outline" size="sm">
                  <Shield className="h-3.5 w-3.5 text-violet-400" />
                  <span className="hidden sm:inline">Control Panel</span>
                </Button>
              </Link>
            )}

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setNewProjectOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New Project</span>
            </Button>

            <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
              <Button size="sm" onClick={() => setUploadModalOpen(true)}>
                <Upload className="h-3.5 w-3.5" />
                <span>Upload Video</span>
              </Button>
            </motion.div>

            <Link href="/settings">
              <Button variant="ghost" size="icon" title="Account Settings">
                <Settings className="h-4 w-4" />
              </Button>
            </Link>

            <div className="flex items-center gap-2 pl-2 border-l border-[var(--dv-border)]">
              <div className="h-8 w-8 rounded-full bg-gradient-to-br from-violet-600 to-blue-600 flex items-center justify-center text-xs font-bold text-white">
                {user.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="hidden md:block text-left leading-tight">
                <p className="text-xs font-semibold">{user.name}</p>
                <p className="text-[10px] text-[var(--dv-muted)]">
                  {allowance
                    ? allowance.isOwnerOrLifetime
                      ? "Owner • Lifetime Access"
                      : allowance.isPaid
                      ? `${allowance.editsRemaining}/${allowance.editsLimit} edits left`
                      : `${allowance.dailyExportsRemaining}/${allowance.dailyExportsLimit} exports today (${allowance.timezoneShort})`
                    : user.plan}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={handleLogout}
                title="Sign out"
              >
                <LogOut className="h-4 w-4 text-[var(--dv-muted)]" />
              </Button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="mx-auto w-full max-w-[1440px] flex-1 px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Navigation & Allowance */}
        <aside className="lg:col-span-3 space-y-5">
          {/* Subscription & Export Allowance */}
          {allowance && (
            <div className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--dv-muted)]">
                  {allowance.isOwnerOrLifetime
                    ? "Owner Entitlement"
                    : allowance.isPaid
                    ? "Creator Allowance"
                    : "Daily Exports"}
                </span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                    allowance.isOwnerOrLifetime
                      ? "bg-emerald-500/15 text-emerald-400"
                      : "bg-violet-500/15 text-violet-400"
                  )}
                >
                  Max {allowance.maxResolution.toUpperCase()}
                </span>
              </div>

              {allowance.isOwnerOrLifetime ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xl font-bold text-emerald-400">
                      Unlimited
                    </span>
                    <Link
                      href="/owner"
                      className="text-xs font-semibold text-violet-400 hover:underline"
                    >
                      Control Panel
                    </Link>
                  </div>
                  <p className="text-[11px] text-[var(--dv-muted)]">
                    Permanent Owner &amp; lifetime access active across all
                    resolutions and AI tools.
                  </p>
                </div>
              ) : allowance.isPaid ? (
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-bold">
                    {allowance.editsRemaining}
                    <span className="text-xs font-normal text-[var(--dv-muted)]">
                      {" "}
                      / {allowance.editsLimit} left
                    </span>
                  </span>
                  <Link
                    href="/pricing"
                    className="text-xs font-semibold text-violet-400 hover:underline"
                  >
                    Manage Plan
                  </Link>
                </div>
              ) : (
                <>
                  <div className="flex items-baseline justify-between">
                    <span className="text-2xl font-bold">
                      {allowance.dailyExportsRemaining}
                      <span className="text-xs font-normal text-[var(--dv-muted)]">
                        {" "}
                        / {allowance.dailyExportsLimit} today
                      </span>
                    </span>
                    {allowance.showUpgradePrompt && (
                      <Link
                        href="/pricing"
                        className="text-xs font-semibold text-violet-400 hover:underline"
                      >
                        Upgrade
                      </Link>
                    )}
                  </div>
                  <p className="text-[11px] text-[var(--dv-muted)] flex items-center gap-1.5">
                    <Clock className="h-3 w-3 shrink-0 text-violet-400" />
                    Resets at {allowance.resetTimeLabel}
                  </p>
                </>
              )}

              {allowance.ownerVerificationPending && (
                <div className="rounded-lg border border-violet-500/30 bg-violet-500/10 p-2.5 text-[11px] text-violet-300">
                  Owner verification pending.{" "}
                  <Link href="/owner-setup" className="underline font-semibold">
                    Complete MFA verification →
                  </Link>
                </div>
              )}

              {allowance.showUpgradePrompt && !allowance.canExportVideo && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-400">
                  Today&apos;s {allowance.dailyExportsLimit} free exports used. Editing &amp; preview remain unlocked.{" "}
                  <Link href="/pricing" className="underline font-semibold">
                    Upgrade for 1080p/4K →
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* Folders */}
          <div className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--dv-muted)]">
                Folders
              </span>
              <button
                onClick={() => setNewFolderOpen(true)}
                className="rounded-lg p-1 text-[var(--dv-muted)] hover:bg-[var(--dv-hover)] hover:text-[var(--dv-text)] transition-colors cursor-pointer"
                title="New folder"
              >
                <FolderPlus className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1">
              {[
                { id: "ALL", name: "All Projects" },
                { id: "UNFILED", name: "Unfiled" },
              ].map((item) => (
                <button
                  key={item.id}
                  onClick={() => setFolderFilter(item.id)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer",
                    folderFilter === item.id
                      ? "bg-violet-500/15 text-violet-400 border border-violet-500/30"
                      : "text-[var(--dv-muted)] hover:bg-[var(--dv-hover)] hover:text-[var(--dv-text)]"
                  )}
                >
                  <span className="flex items-center gap-2">
                    <FolderIcon className="h-3.5 w-3.5" />
                    {item.name}
                  </span>
                </button>
              ))}

              {folders.map((folder) => (
                <button
                  key={folder.id}
                  onClick={() => setFolderFilter(folder.id)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer",
                    folderFilter === folder.id
                      ? "bg-violet-500/15 text-violet-400 border border-violet-500/30"
                      : "text-[var(--dv-muted)] hover:bg-[var(--dv-hover)] hover:text-[var(--dv-text)]"
                  )}
                >
                  <span className="flex items-center gap-2 truncate">
                    <FolderIcon
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: folder.color }}
                    />
                    <span className="truncate">{folder.name}</span>
                  </span>
                  <span className="text-[10px] text-[var(--dv-muted)]">
                    {folder._count?.projects ?? 0}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Storage Usage */}
          <div className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 font-medium">
                <HardDrive className="h-3.5 w-3.5 text-violet-400" />
                Storage Usage
              </span>
              <span className="font-mono text-[11px] text-[var(--dv-muted)]">
                {storagePercent}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--dv-border)] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-violet-600 to-blue-500"
                style={{ width: `${Math.max(2, storagePercent)}%` }}
              />
            </div>
            <p className="text-[11px] text-[var(--dv-muted)]">
              {formatBytes(storage.usedBytes)} of {formatBytes(storage.limitBytes)}{" "}
              used
            </p>
          </div>

          {/* Export History */}
          <div className="rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] p-4 space-y-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--dv-muted)] block">
              Export History
            </span>
            {recentExports.length === 0 ? (
              <p className="text-xs text-[var(--dv-muted)]">
                Your exported MP4, SRT, and VTT files will appear here.
              </p>
            ) : (
              <div className="space-y-2">
                {recentExports.slice(0, 5).map((exp) => (
                  <div
                    key={exp.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--dv-border)] bg-[var(--dv-bg)] px-2.5 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">
                        {exp.project.title}
                      </p>
                      <p className="text-[10px] text-[var(--dv-muted)]">
                        {exp.format} • {exp.resolution} • {exp.status}
                      </p>
                    </div>
                    {exp.status === "COMPLETED" && (
                      <a
                        href={`/api/exports/${exp.id}/download`}
                        className="rounded-md p-1.5 text-violet-400 hover:bg-violet-500/15"
                        title="Download export"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* Main Projects Area */}
        <main className="lg:col-span-9 space-y-6">
          <div className="border border-[var(--dv-border)] bg-[var(--dv-surface)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="dv-eyebrow text-[#E8913C] mb-1">Studio Workspace</p>
              <h1 className="font-display text-xl sm:text-2xl font-bold tracking-[-0.02em]">
                Welcome back, {user.name.split(" ")[0]}
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-[var(--dv-text-soft)]">
                DeltaV by AIM — Create More. Edit Less. Upload footage to open
                the multitrack studio and generate sentence captions.
              </p>
            </div>
            <div className="shrink-0">
              <Button onClick={() => setUploadModalOpen(true)}>
                <Upload className="h-4 w-4" />
                Upload Video
              </Button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[var(--dv-muted)]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search projects..."
                className="pl-9"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
              {["ALL", "READY", "DRAFT", "EXPORTED"].map((status) => (
                <button
                  key={status}
                  onClick={() => setStatusFilter(status)}
                  className={cn(
                    "px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer shrink-0",
                    statusFilter === status
                      ? "border-violet-500/50 bg-violet-500/15 text-[var(--dv-text)]"
                      : "border-[var(--dv-border)] bg-[var(--dv-surface)] text-[var(--dv-muted)] hover:text-[var(--dv-text)]"
                  )}
                >
                  {status === "ALL"
                    ? "All"
                    : status.charAt(0) + status.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-64 rounded-2xl border border-[var(--dv-border)] bg-[var(--dv-surface)] animate-pulse"
                />
              ))}
            </div>
          ) : projects.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--dv-border-strong)] bg-[var(--dv-surface)] p-12 text-center">
              <div className="mx-auto h-14 w-14 rounded-2xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-violet-400 mb-4">
                <Sparkles className="h-7 w-7" />
              </div>
              <h2 className="text-lg font-semibold">No projects yet</h2>
              <p className="mt-1.5 text-sm text-[var(--dv-muted)] max-w-md mx-auto">
                Upload your first MP4, MOV, or WebM video to automatically extract
                audio, generate multilingual captions, and open DeltaV Studio.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Button onClick={() => setUploadModalOpen(true)}>
                  <Upload className="h-4 w-4" />
                  Upload Your First Video
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setNewProjectOpen(true)}
                >
                  <Plus className="h-4 w-4" />
                  Create Empty Project
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {projects.map((project, idx) => (
                <motion.div
                  key={project.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.18, delay: idx * 0.02 }}
                  className="group relative border border-[var(--dv-border)] bg-[var(--dv-surface)] overflow-hidden hover:border-[#E8913C]/60 shadow-[0_12px_30px_rgba(0,0,0,0.28)] transition-all"
                >
                  <Link
                    href={`/editor/${project.id}`}
                    className="relative block aspect-video bg-black overflow-hidden"
                  >
                    {project.thumbnailUrl ? (
                      <img
                        src={project.thumbnailUrl}
                        alt={project.title}
                        className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <div className="h-full w-full flex flex-col items-center justify-center text-zinc-500">
                        <FileVideo className="h-8 w-8 mb-1" />
                        <span className="text-[11px]">No video uploaded</span>
                      </div>
                    )}

                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />

                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                      <span className="rounded-md bg-black/70 backdrop-blur px-2 py-0.5 text-[10px] font-semibold text-zinc-200 border border-white/10">
                        {project.aspectRatio}
                      </span>
                      <span
                        className={cn(
                          "rounded-md px-2 py-0.5 text-[10px] font-semibold border",
                          project.status === "EXPORTED"
                            ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                            : project.status === "READY"
                            ? "bg-violet-500/20 text-violet-200 border-violet-500/30"
                            : "bg-zinc-800/80 text-zinc-300 border-white/10"
                        )}
                      >
                        {project.status}
                      </span>
                    </div>

                    {project.durationSec > 0 && (
                      <span className="absolute bottom-2.5 right-2.5 rounded-md bg-black/75 px-2 py-0.5 font-mono text-[10px] text-white">
                        {formatDuration(project.durationSec)}
                      </span>
                    )}
                  </Link>

                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={`/editor/${project.id}`}
                        className="font-semibold text-sm hover:text-violet-400 transition-colors truncate"
                      >
                        {project.title}
                      </Link>

                      <div className="relative">
                        <button
                          onClick={() =>
                            setActiveMenuId(
                              activeMenuId === project.id ? null : project.id
                            )
                          }
                          className="rounded-md p-1 text-[var(--dv-muted)] hover:bg-[var(--dv-hover)] hover:text-[var(--dv-text)] cursor-pointer"
                          aria-label="Project options"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>

                        {activeMenuId === project.id && (
                          <div className="absolute right-0 bottom-7 z-20 w-44 border border-[var(--dv-border-strong)] bg-[var(--dv-surface)] p-1 shadow-2xl">
                            <button
                              onClick={() => {
                                setRenameProject({
                                  id: project.id,
                                  title: project.title,
                                });
                                setActiveMenuId(null);
                              }}
                              className="flex w-full items-center gap-2 px-2.5 py-1.5 text-xs hover:bg-[var(--dv-hover)] cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" /> Rename
                            </button>
                            <button
                              onClick={() => handleDuplicateProject(project.id)}
                              className="flex w-full items-center gap-2 px-2.5 py-1.5 text-xs hover:bg-[var(--dv-hover)] cursor-pointer"
                            >
                              <Copy className="h-3.5 w-3.5" /> Duplicate
                            </button>
                            {folders.length > 0 && (
                              <div className="my-1 border-t border-[var(--dv-border)] pt-1">
                                <p className="px-2.5 py-1 text-[10px] uppercase text-[var(--dv-muted)]">
                                  Move to folder
                                </p>
                                {folders.map((f) => (
                                  <button
                                    key={f.id}
                                    onClick={() =>
                                      handleMoveToFolder(project.id, f.id)
                                    }
                                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1 text-xs text-[var(--dv-text-soft)] hover:bg-[var(--dv-hover)] cursor-pointer"
                                  >
                                    <FolderIcon className="h-3 w-3" />
                                    <span className="truncate">{f.name}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                            <button
                              onClick={() => handleDeleteProject(project.id)}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-red-400 hover:bg-red-500/15 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Delete Project
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--dv-muted)]">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatRelativeDate(project.updatedAt)}
                      </span>
                      <span>
                        {project.subtitleTracks.length > 0
                          ? `${project.subtitleTracks.length} subtitle track${
                              project.subtitleTracks.length > 1 ? "s" : ""
                            }`
                          : "No captions yet"}
                      </span>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </main>
      </div>

      <VideoUploadModal
        open={uploadModalOpen}
        onOpenChange={setUploadModalOpen}
        folderId={
          folderFilter !== "ALL" && folderFilter !== "UNFILED"
            ? folderFilter
            : null
        }
        onUploaded={() => {
          void loadDashboard();
          void loadAllowance();
        }}
      />

      <Dialog open={newProjectOpen} onOpenChange={setNewProjectOpen}>
        <DialogContent
          title="Create New Project"
          description="Start an empty workspace and upload media inside DeltaV Studio."
        >
          <form onSubmit={handleCreateBlankProject} className="space-y-4">
            <Input
              value={newProjectTitle}
              onChange={(e) => setNewProjectTitle(e.target.value)}
              placeholder="e.g., Podcast Ep 14 — Marathi Reels"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setNewProjectOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit">Create &amp; Open Editor</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={newFolderOpen} onOpenChange={setNewFolderOpen}>
        <DialogContent title="Create Folder">
          <form onSubmit={handleCreateFolder} className="space-y-4">
            <Input
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="e.g., Instagram Reels"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setNewFolderOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit">Create Folder</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(renameProject)}
        onOpenChange={(o) => !o && setRenameProject(null)}
      >
        <DialogContent title="Rename Project">
          <form onSubmit={handleRenameSubmit} className="space-y-4">
            <Input
              value={renameProject?.title || ""}
              onChange={(e) =>
                setRenameProject((prev) =>
                  prev ? { ...prev, title: e.target.value } : null
                )
              }
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setRenameProject(null)}
              >
                Cancel
              </Button>
              <Button type="submit">Save Name</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
