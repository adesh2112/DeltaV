# DeltaV — Create More. Edit Less.

AI-powered video editing platform built for creators worldwide with Next.js App Router, TypeScript, Tailwind CSS, Prisma ORM, Remotion, and FFmpeg.

## Core Features

- **Resumable Video Upload & Studio Auto-Launch**: Drag-and-drop MP4, MOV, and WebM uploads with chunked progress, cancellation, retry, FFmpeg metadata probing, thumbnail extraction, and automatic navigation to `/editor/[projectId]`.
- **Multilingual AI Subtitles (English First)**: Prioritizes English, Hindi (`हिन्दी`), Hinglish, and Marathi (`मराठी`) plus a searchable **Show More Languages** selector for Whisper-supported languages, interactive transcript editing, translation tracks, and `.SRT`/`.VTT` downloads.
- **Creative Video Editor**: Remotion composition preview, 5-track timeline, Trim, Split, Crop, Rotate, Scale, Speed, Transitions (`Fade`, `Dissolve`, `Slide`, `Zoom`, `Wipe`), Visual Effects (`Blur`, `Glow`, `Glitch`, `Chromatic`, `Film Grain`, `Vignette`), Color Grading, Silence Removal, Audio Enhancement, and Brand Kits.
- **Device Trial, Pricing & Export Restrictions**:
  - **Free Plan**: 1 free video edit per device (persisted across logins/accounts via signed device entitlement), 720p max export.
  - **Creator Monthly (`₹399/mo`)**: 20 video edits per month, 1080p HD & 4K exports.
  - **Creator Yearly (`₹899/yr`)**: 25 video edits for the entire year, 1080p HD & 4K exports.
  - Dedicated `/pricing` page with INR/USD toggle and Razorpay/Stripe gateway verification.
- **Dark & Light Themes**: Smooth Moon/Sun theme toggle persisting user preference across every route.
- **Owner Master Control System**:
  - One-time cryptographic owner initialization at `/owner-setup` using `OWNER_BOOTSTRAP_TOKEN` (or generated `.owner-bootstrap-token`) and mandatory TOTP MFA.
  - Private `/owner` Master Control Panel with RBAC (`OWNER`, `SUPER_ADMIN`, `ADMIN`, `MODERATOR`, `SUPPORT`, `USER`), immutable OWNER protection, analytics, financial/pricing controls, audit logs, and SHA-256 verified database backups.

## Quickstart

```bash
npm install
npx prisma db push
npx prisma generate
npm run dev
```

Open `http://localhost:3000`. Visit `/owner-setup` once to initialize the platform Owner account with mandatory authenticator MFA.
