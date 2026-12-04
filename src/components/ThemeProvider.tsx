"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useSyncExternalStore,
} from "react";
import { motion } from "framer-motion";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

export type Theme = "dark" | "light";

const STORAGE_KEY = "deltav-theme";
const COOKIE_NAME = "deltav-theme";
const THEME_EVENT = "deltav-theme-change";

function subscribeNoop() {
  return () => {};
}

function readCookieTheme(): Theme | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(
    /(?:^|;\s*)deltav-theme=(dark|light)(?:;|$)/
  );
  return match && (match[1] === "light" || match[1] === "dark")
    ? match[1]
    : null;
}

function writeCookieTheme(next: Theme) {
  if (typeof document === "undefined") return;
  document.cookie = `${COOKIE_NAME}=${next}; path=/; max-age=31536000; SameSite=Lax`;
}

function resolveClientTheme(fallback: Theme): Theme {
  if (typeof window === "undefined") return fallback;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // ignore storage access issues
  }
  const cookieTheme = readCookieTheme();
  if (cookieTheme) return cookieTheme;
  if (window.matchMedia?.("(prefers-color-scheme: light)").matches) {
    return "light";
  }
  return fallback;
}

function applyThemeClass(next: Theme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.remove("dark", "light");
  root.classList.add(next);
  root.style.colorScheme = next;
}

function subscribeTheme(onStoreChange: () => void) {
  const handler = () => onStoreChange();
  window.addEventListener(THEME_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(THEME_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

const ThemeContext = createContext<{
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (t: Theme) => void;
}>({
  theme: "dark",
  toggleTheme: () => {},
  setTheme: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeProvider({
  children,
  initialTheme = "dark",
}: {
  children: React.ReactNode;
  initialTheme?: Theme;
}) {
  // React guarantees getServerSnapshot (false) is used throughout SSR and the initial hydration pass
  const isHydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );

  const getClientTheme = useCallback(
    () => resolveClientTheme(initialTheme),
    [initialTheme]
  );

  const clientTheme = useSyncExternalStore<Theme>(
    subscribeTheme,
    getClientTheme,
    () => initialTheme
  );

  const theme: Theme = isHydrated ? clientTheme : initialTheme;

  useEffect(() => {
    const resolved = resolveClientTheme(initialTheme);
    try {
      window.localStorage.setItem(STORAGE_KEY, resolved);
    } catch {
      // ignore
    }
    writeCookieTheme(resolved);
    applyThemeClass(resolved);
  }, [initialTheme]);

  useEffect(() => {
    applyThemeClass(theme);
  }, [theme]);

  function setTheme(next: Theme) {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // ignore
      }
      writeCookieTheme(next);
      applyThemeClass(next);
      window.dispatchEvent(new Event(THEME_EVENT));
    }
  }

  function toggleTheme() {
    setTheme(theme === "dark" ? "light" : "dark");
  }

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <motion.button
      type="button"
      onClick={toggleTheme}
      whileHover={{ scale: 1.06, y: -1 }}
      whileTap={{ scale: 0.94 }}
      transition={{ type: "spring", stiffness: 420, damping: 24 }}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
      className={cn(
        "relative inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[var(--dv-border-strong)] bg-[var(--dv-surface-2)] text-[var(--dv-text)] hover:border-[var(--dv-amber)]/60 transition-colors cursor-pointer",
        className
      )}
    >
      {isDark ? (
        <Moon className="h-3.5 w-3.5 text-[#EDE7DC]" />
      ) : (
        <Sun className="h-3.5 w-3.5 text-[var(--dv-amber)]" />
      )}
    </motion.button>
  );
}
