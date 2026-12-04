"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  FileVideo,
  Loader2,
  RefreshCw,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/primitives";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { cn, formatBytes } from "@/lib/utils";

interface UploadedMeta {
  projectId: string;
  asset: {
    id: string;
    originalName: string;
    sizeBytes: number;
    durationSec: number;
    width: number | null;
    height: number | null;
    fps: number | null;
    hasAudio: boolean;
  };
}

const CHUNK_SIZE = 2 * 1024 * 1024; // 2 MB chunks for smooth progress & proxy compatibility

function sendChunkWithProgress(
  formData: FormData,
  deviceToken: string | null,
  onChunkProgress: (loadedBytes: number) => void,
  onRegisterXhr: (xhr: XMLHttpRequest) => void
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    onRegisterXhr(xhr);
    xhr.open("POST", "/api/upload", true);
    if (deviceToken) {
      xhr.setRequestHeader("X-DeltaV-Device", deviceToken);
    }

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        onChunkProgress(e.loaded);
      }
    };

    xhr.onload = () => {
      try {
        const json = JSON.parse(xhr.responseText || "{}");
        resolve({
          ok: xhr.status >= 200 && xhr.status < 300,
          status: xhr.status,
          data: json,
        });
      } catch {
        reject(new Error("Unexpected server response during upload."));
      }
    };

    xhr.onerror = () =>
      reject(new Error("Network error during upload. Check your connection and retry."));
    xhr.onabort = () =>
      reject(new DOMException("Upload cancelled", "AbortError"));

    xhr.send(formData);
  });
}

export function VideoUploadModal({
  open,
  onOpenChange,
  folderId,
  projectId,
  onUploaded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folderId?: string | null;
  projectId?: string | null;
  onUploaded?: (result: UploadedMeta) => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const cancelledRef = useRef(false);

  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [projectTitle, setProjectTitle] = useState("");
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stageLabel, setStageLabel] = useState("");
  const [error, setError] = useState("");
  const [needsUpgrade, setNeedsUpgrade] = useState(false);
  const [completed, setCompleted] = useState(false);

  function resetState() {
    setSelectedFile(null);
    setProjectTitle("");
    setUploading(false);
    setProgress(0);
    setStageLabel("");
    setError("");
    setNeedsUpgrade(false);
    setCompleted(false);
    cancelledRef.current = false;
  }

  function validateAndSelectFile(file: File) {
    setError("");
    setNeedsUpgrade(false);
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const allowed = ["mp4", "mov", "webm", "mkv", "m4v"];
    if (!allowed.includes(ext) && !file.type.startsWith("video/")) {
      setError(
        "Unsupported file format. Please select an MP4, MOV, or WebM video."
      );
      return;
    }
    if (file.size <= 0) {
      setError("The selected file is empty.");
      return;
    }
    if (file.size > 2 * 1024 * 1024 * 1024) {
      setError("File exceeds 2 GB single-upload limit.");
      return;
    }
    setSelectedFile(file);
    setProjectTitle(
      file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ")
    );
  }

  async function startUpload() {
    if (!selectedFile) return;
    setUploading(true);
    setError("");
    setNeedsUpgrade(false);
    setProgress(1);
    setStageLabel("Preparing upload...");
    cancelledRef.current = false;

    const totalChunks = Math.max(1, Math.ceil(selectedFile.size / CHUNK_SIZE));
    const uploadId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const ext = `.${selectedFile.name.split(".").pop()?.toLowerCase() || "mp4"}`;
    const deviceToken =
      typeof window !== "undefined"
        ? localStorage.getItem("deltav_device_token")
        : null;

    try {
      let finalResponse: UploadedMeta | null = null;

      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        if (cancelledRef.current) {
          throw new DOMException("Upload cancelled", "AbortError");
        }

        const start = chunkIndex * CHUNK_SIZE;
        const end = Math.min(selectedFile.size, start + CHUNK_SIZE);
        const chunkBlob = selectedFile.slice(start, end);

        const formData = new FormData();
        formData.append("file", chunkBlob, selectedFile.name);
        formData.append("kind", "VIDEO");
        formData.append("fileName", selectedFile.name);
        formData.append("mimeType", selectedFile.type || "video/mp4");
        formData.append("totalSize", String(selectedFile.size));
        formData.append("uploadId", uploadId);
        formData.append("chunkIndex", String(chunkIndex));
        formData.append("totalChunks", String(totalChunks));
        if (projectTitle.trim()) formData.append("title", projectTitle.trim());
        if (folderId) formData.append("folderId", folderId);
        if (projectId) formData.append("projectId", projectId);

        setStageLabel(
          chunkIndex === totalChunks - 1
            ? "Extracting metadata & generating thumbnail..."
            : `Uploading video (${chunkIndex + 1}/${totalChunks})...`
        );

        const result = await sendChunkWithProgress(
          formData,
          deviceToken,
          (loaded) => {
            const totalUploaded = Math.min(selectedFile.size, start + loaded);
            const pct = Math.max(
              1,
              Math.min(
                98,
                Math.round((totalUploaded / selectedFile.size) * 95)
              )
            );
            setProgress(pct);
          },
          (xhr) => {
            xhrRef.current = xhr;
          }
        );

        if (!result.ok) {
          if (result.status === 402) {
            setNeedsUpgrade(true);
          }
          throw new Error(
            (result.data.error as string) || "Upload failed. Please retry."
          );
        }

        if (result.data.complete) {
          finalResponse = result.data as unknown as UploadedMeta;
        }
      }

      if (!finalResponse) {
        throw new Error("Server did not finalize upload.");
      }

      setProgress(100);
      setCompleted(true);
      setStageLabel("Opening DeltaV Studio...");

      toast({
        title: "Video ready in DeltaV Studio",
        description: `${finalResponse.asset.originalName} uploaded & probed.`,
        type: "success",
      });

      onUploaded?.(finalResponse);
      onOpenChange(false);

      // Automatically open editor in the current browser tab
      if (!projectId) {
        router.push(`/editor/${finalResponse.projectId}`);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setError("Upload cancelled.");
        fetch(
          `/api/upload?uploadId=${encodeURIComponent(
            uploadId
          )}&ext=${encodeURIComponent(ext)}`,
          { method: "DELETE" }
        ).catch(() => undefined);
      } else {
        setError(err instanceof Error ? err.message : "Upload failed.");
      }
    } finally {
      setUploading(false);
      xhrRef.current = null;
    }
  }

  function handleCancelUpload() {
    cancelledRef.current = true;
    xhrRef.current?.abort();
    setUploading(false);
    setProgress(0);
    setStageLabel("");
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && uploading) handleCancelUpload();
        if (!next) resetState();
        onOpenChange(next);
      }}
    >
      <DialogContent
        title="Upload Video to DeltaV"
        description="Supports MP4, MOV, and WebM. Automatically creates your project and opens DeltaV Studio."
        className="max-w-xl"
      >
        <div className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0];
              if (f) validateAndSelectFile(f);
            }}
            onClick={() => !uploading && fileInputRef.current?.click()}
            className={cn(
              "relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-all cursor-pointer",
              dragActive
                ? "border-violet-500 bg-violet-500/10"
                : "border-[var(--dv-border-strong)] bg-[var(--dv-bg)] hover:border-violet-500/50",
              uploading && "pointer-events-none opacity-80"
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*,.mp4,.mov,.webm,.mkv,.m4v"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) validateAndSelectFile(f);
                e.target.value = "";
              }}
            />

            {selectedFile ? (
              <div className="flex flex-col items-center gap-2">
                <div className="h-12 w-12 rounded-xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-violet-400">
                  <FileVideo className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold max-w-sm truncate">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-[var(--dv-muted)]">
                  {formatBytes(selectedFile.size)} •{" "}
                  {selectedFile.type || "Video file"}
                </p>
                {!uploading && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedFile(null);
                      setError("");
                    }}
                    className="mt-1 text-xs text-violet-400 hover:underline cursor-pointer"
                  >
                    Choose a different file
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="h-12 w-12 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-400 mb-3">
                  <UploadCloud className="h-6 w-6" />
                </div>
                <p className="text-sm font-medium">
                  Drag and drop your video here, or click to browse
                </p>
                <p className="mt-1 text-xs text-[var(--dv-muted)]">
                  MP4, MOV, WebM • Chunked upload with real-time metadata probing
                </p>
              </>
            )}
          </div>

          {selectedFile && !projectId && (
            <div>
              <label className="block text-xs font-medium text-[var(--dv-muted)] mb-1.5">
                Project Title
              </label>
              <Input
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                disabled={uploading}
                placeholder="Enter project name"
              />
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 space-y-2 text-xs text-red-400">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              {needsUpgrade && (
                <Link
                  href="/pricing"
                  onClick={() => onOpenChange(false)}
                  className="inline-flex items-center gap-1.5 font-semibold text-[var(--dv-amber)] hover:underline"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Upgrade to Monthly (₹399), 6 Months (₹1,999), or Yearly (₹3,499) →
                </Link>
              )}
            </div>
          )}

          {(uploading || completed) && (
            <div className="space-y-2 rounded-xl border border-[var(--dv-border)] bg-[var(--dv-bg)] p-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 font-medium">
                  {completed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-400" />
                  )}
                  {stageLabel}
                </span>
                <span className="font-mono text-[var(--dv-muted)]">
                  {progress}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-violet-600 to-blue-500 transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            {uploading ? (
              <Button variant="danger" onClick={handleCancelUpload}>
                <X className="h-4 w-4" /> Cancel Upload
              </Button>
            ) : (
              <>
                <Button variant="ghost" onClick={() => onOpenChange(false)}>
                  Close
                </Button>
                {error && selectedFile && !needsUpgrade ? (
                  <Button onClick={startUpload}>
                    <RefreshCw className="h-4 w-4" /> Retry Upload
                  </Button>
                ) : (
                  <Button disabled={!selectedFile} onClick={startUpload}>
                    Upload & Open Editor
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
