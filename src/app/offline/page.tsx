import Link from "next/link";
import { WifiOff, RefreshCw } from "lucide-react";
import { DeltaVLogo } from "@/components/DeltaVLogo";

export default function OfflinePage() {
  return (
    <div className="min-h-screen bg-[#0A0C0E] text-[#EDE7DC] flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="max-w-md w-full border border-white/15 bg-[#101317] p-8 space-y-6">
        <div className="flex justify-center">
          <DeltaVLogo size="md" />
        </div>
        <div className="mx-auto flex h-12 w-12 items-center justify-center border border-[#E8913C]/40 bg-[#E8913C]/10 text-[#E8913C]">
          <WifiOff className="h-5 w-5" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold tracking-tight">
            You Are Currently Offline
          </h1>
          <p className="text-sm text-[#9EA5A8] leading-relaxed">
            DeltaV by AIM&apos;s app shell is installed, but video uploading, AI
            subtitle transcription, cloud rendering/FFmpeg export, and Razorpay
            billing require an active internet connection.
          </p>
        </div>
        <div className="pt-2 flex flex-col sm:flex-row gap-3 justify-center">
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center gap-2 border border-[#EDE7DC] bg-[#EDE7DC] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.12em] text-[#0A0C0E]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Try Reconnecting
          </Link>
        </div>
      </div>
    </div>
  );
}
