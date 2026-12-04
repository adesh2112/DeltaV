"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { Download, RefreshCw, Share, Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const listeners = new Set<(evt: BeforeInstallPromptEvent | null) => void>();
let sharedPrompt: BeforeInstallPromptEvent | null = null;

export function PwaInstallManager() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      sharedPrompt = e as BeforeInstallPromptEvent;
      listeners.forEach((fn) => fn(sharedPrompt));
    };

    const onInstalled = () => {
      sharedPrompt = null;
      listeners.forEach((fn) => fn(null));
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          if (reg.waiting) setWaitingWorker(reg.waiting);
          reg.addEventListener("updatefound", () => {
            const newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener("statechange", () => {
              if (
                newWorker.state === "installed" &&
                navigator.serviceWorker.controller
              ) {
                setWaitingWorker(newWorker);
              }
            });
          });
        })
        .catch(() => undefined);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!waitingWorker) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-xs border border-[#E8913C] bg-[#101317] p-3.5 shadow-2xl text-xs text-[#EDE7DC] flex items-center justify-between gap-3">
      <div>
        <p className="font-semibold">Update available</p>
        <p className="text-[11px] text-[#9EA5A8]">
          A newer DeltaV Studio version is ready.
        </p>
      </div>
      <Button
        size="xs"
        onClick={() => {
          waitingWorker.postMessage({ type: "SKIP_WAITING" });
          window.location.reload();
        }}
      >
        <RefreshCw className="h-3 w-3" /> Reload
      </Button>
    </div>
  );
}

function subscribeNoop() {
  return () => {};
}

function getStandaloneSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // @ts-expect-error Safari iOS standalone check
    Boolean(window.navigator.standalone)
  );
}

function getIosSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function InstallAppButton({
  variant = "outline",
  size = "sm",
  className,
}: {
  variant?: "primary" | "secondary" | "outline" | "ghost";
  size?: "xs" | "sm" | "md";
  className?: string;
}) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    sharedPrompt
  );
  const isStandalone = useSyncExternalStore(
    subscribeNoop,
    getStandaloneSnapshot,
    () => false
  );
  const isIos = useSyncExternalStore(
    subscribeNoop,
    getIosSnapshot,
    () => false
  );
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    const sub = (evt: BeforeInstallPromptEvent | null) => setDeferred(evt);
    listeners.add(sub);
    return () => {
      listeners.delete(sub);
    };
  }, []);

  if (isStandalone) return null;

  const canShow = Boolean(deferred) || isIos;
  if (!canShow) return null;

  async function handleClick() {
    if (deferred) {
      await deferred.prompt();
      const choice = await deferred.userChoice.catch(() => ({ outcome: "dismissed" }));
      if (choice.outcome === "accepted") {
        sharedPrompt = null;
        listeners.forEach((fn) => fn(null));
      }
      return;
    }
    setShowIosGuide(true);
  }

  return (
    <>
      <Button
        variant={variant}
        size={size}
        onClick={handleClick}
        className={className}
      >
        {isIos && !deferred ? (
          <Smartphone className="h-3.5 w-3.5" />
        ) : (
          <Download className="h-3.5 w-3.5" />
        )}
        <span>Install DeltaV</span>
      </Button>

      {showIosGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          onClick={() => setShowIosGuide(false)}
        >
          <div
            className="w-full max-w-sm border border-white/15 bg-[#101317] p-5 space-y-4 text-left text-[#EDE7DC]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold">
                Install DeltaV by AIM on iOS
              </h3>
              <button
                onClick={() => setShowIosGuide(false)}
                className="text-[#9EA5A8] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ol className="space-y-2.5 text-xs text-[#9EA5A8]">
              <li className="flex items-start gap-2">
                <span className="font-mono text-[#E8913C]">01</span>
                <span>
                  Tap the <strong className="text-[#EDE7DC] inline-flex items-center gap-1"><Share className="h-3 w-3" /> Share</strong> button in Safari&apos;s toolbar.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-mono text-[#E8913C]">02</span>
                <span>
                  Scroll down and tap <strong className="text-[#EDE7DC]">Add to Home Screen</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-mono text-[#E8913C]">03</span>
                <span>
                  Tap <strong className="text-[#EDE7DC]">Add</strong> to launch DeltaV in standalone studio mode.
                </span>
              </li>
            </ol>
            <p className="text-[11px] text-[#6C7378]">
              Note: Uploading videos, AI transcription, and FFmpeg exports still require an internet connection.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
