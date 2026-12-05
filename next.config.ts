import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "ffmpeg-static",
    "ffprobe-static",
    "@prisma/client",
    "prisma",
  ],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
