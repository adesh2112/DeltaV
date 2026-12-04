import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { ThemeProvider, type Theme } from "@/components/ThemeProvider";
import { ToastProvider } from "@/components/ui/toast";
import { PwaInstallManager } from "@/components/pwa/PwaInstallManager";
import "./globals.css";

export const metadata: Metadata = {
  title: "DeltaV by AIM — Create More. Edit Less.",
  description:
    "DeltaV by AIM is an AI-powered video editing platform for creators worldwide. Automatic multilingual subtitles in English, Hindi, Hinglish, Marathi, and global languages with studio-grade editing and export.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "DeltaV by AIM",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#0A0C0E",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const cookieTheme = cookieStore.get("deltav-theme")?.value;
  const initialTheme: Theme = cookieTheme === "light" ? "light" : "dark";

  return (
    <html lang="en" className={`${initialTheme} h-full antialiased`}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Abril+Fatface&family=Anton&family=Archivo:wght@400;600;700;800&family=Bebas+Neue&family=Cinzel:wght@400;600;700&family=DM+Sans:ital,wght@0,400;0,500;0,700;1,400&family=Dancing+Script:wght@500;700&family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&family=Lato:wght@400;700;900&family=League+Spartan:wght@500;700;800&family=Merriweather:ital,wght@0,400;0,700;1,400&family=Montserrat:wght@400;600;700;800&family=Noto+Sans+Devanagari:wght@400;500;600;700;800&family=Noto+Serif+Devanagari:wght@400;600;700&family=Nunito:wght@400;600;700;800&family=Oswald:wght@400;500;600;700&family=Outfit:wght@400;500;600;700;800&family=Pacifico&family=Playfair+Display:ital,wght@0,400;0,600;0,700;1,400&family=Poppins:wght@400;600;700;800&family=Raleway:wght@400;600;700;800&family=Roboto:wght@400;500;700;900&family=Sora:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&family=Syne:wght@600;700;800&display=swap"
        />
      </head>
      <body className="min-h-full bg-[var(--dv-bg)] text-[var(--dv-text)] font-sans overflow-x-clip selection:bg-[var(--dv-amber)]/30 selection:text-[var(--dv-text)]">
        <ThemeProvider initialTheme={initialTheme}>
          <ToastProvider>
            {children}
            <PwaInstallManager />
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
