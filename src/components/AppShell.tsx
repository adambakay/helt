"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Dumbbell,
  HeartPulse,
  LayoutGrid,
  LogOut,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  Utensils,
  BedDouble,
} from "lucide-react";
import { HeltLogoMark } from "@/components/HeltLogo";
import { useTheme } from "@/components/ThemeProvider";

const NAV_ITEMS = [
  { href: "/", label: "Overview", shortLabel: "Home", icon: LayoutGrid },
  { href: "/health", label: "Health", shortLabel: "Health", icon: Activity },
  { href: "/sleep", label: "Sleep", shortLabel: "Sleep", icon: BedDouble },
  { href: "/fitness", label: "Fitness", shortLabel: "Fitness", icon: Dumbbell },
  { href: "/nutrition", label: "Nutrition", shortLabel: "Food", icon: Utensils },
  { href: "/health-age", label: "Ageing", shortLabel: "Ageing", icon: HeartPulse },
  {
    href: "/settings",
    label: "Settings",
    shortLabel: "Settings",
    icon: SlidersHorizontal,
  },
];

const MOBILE_NAV_ITEMS = NAV_ITEMS.filter((item) => item.href !== "/settings");

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, cycleTheme } = useTheme();
  const isLoginPage = pathname === "/login";
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);

  const triggerSync = useCallback(
    async (force: boolean) => {
      if (isLoginPage || syncingRef.current) return;
      syncingRef.current = true;
      setSyncing(true);
      try {
        const res = await fetch("/api/sync/quick", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ force }),
        });
        if (res.ok) {
          const data = (await res.json()) as { synced?: boolean };
          if (data.synced) {
            router.refresh();
          }
        }
      } catch {
        // Silent fail on background sync
      } finally {
        syncingRef.current = false;
        setSyncing(false);
      }
    },
    [isLoginPage, router],
  );

  useEffect(() => {
    if (isLoginPage) return;
    void triggerSync(false);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void triggerSync(false);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [isLoginPage, triggerSync]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  if (isLoginPage) {
    return (
      <div className="min-h-dvh text-[var(--ink-primary)]">
        <main className="mx-auto max-w-[1380px] px-4 py-8 sm:px-6">
          {children}
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-dvh text-[var(--ink-primary)]">
      <header className="glass-nav sticky top-0 z-50">
        <div className="mx-auto flex h-14 max-w-[1380px] items-center justify-between gap-3 px-4 sm:px-6 md:h-16">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2.5 rounded-[5px] py-1 text-[var(--ink-primary)]"
          >
            <HeltLogoMark className="h-7 w-7" />
            <span className="text-[14px] font-medium tracking-[0.08em] uppercase text-[var(--ink-primary)]">
              Helt
            </span>
          </Link>

          {/* Tablet & Desktop top navigation */}
          <nav
            aria-label="Main navigation"
            className="hidden items-center gap-1 md:flex"
          >
            {NAV_ITEMS.map(({ href, label, shortLabel }) => {
              const active =
                href === "/"
                  ? pathname === "/"
                  : pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`btn-tactile shrink-0 rounded-[5px] px-3 py-1.5 text-[13px] lg:px-3.5 lg:text-[13.5px] ${
                    active
                      ? "glass-pill-track font-medium text-[var(--ink-primary)]"
                      : "font-normal text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  <span className="hidden lg:inline">{label}</span>
                  <span className="lg:hidden">{shortLabel}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              href="/settings"
              className="btn-tactile hidden items-center gap-2 rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-[11px] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)] lg:inline-flex"
            >
              <span
                className="h-1.5 w-1.5 rounded-full bg-[var(--accent-olive)]"
                aria-hidden="true"
              />
              <span>MCP</span>
            </Link>

            <Link
              href="/settings"
              aria-label="Settings"
              title="Settings"
              className="btn-tactile inline-flex h-9 w-9 items-center justify-center rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)] md:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={() => void triggerSync(true)}
              disabled={syncing}
              aria-label={syncing ? "Syncing latest data" : "Sync latest data"}
              title={syncing ? "Syncing..." : "Sync latest data"}
              className="btn-tactile inline-flex h-9 w-9 items-center justify-center rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${syncing ? "animate-spin text-[var(--ink-primary)]" : ""}`}
                strokeWidth={1.6}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={cycleTheme}
              aria-label={
                resolvedTheme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
              title={
                resolvedTheme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
              className="btn-tactile inline-flex h-9 w-9 items-center justify-center rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
            >
              <Sun className="hidden h-4 w-4 dark:block" strokeWidth={1.6} aria-hidden="true" />
              <Moon className="block h-4 w-4 dark:hidden" strokeWidth={1.6} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Lock dashboard"
              title="Lock dashboard"
              className="btn-tactile inline-flex h-9 w-9 items-center justify-center rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1380px] px-4 py-5 pb-24 sm:px-6 sm:py-7 md:pb-10">
        {children}
      </main>

      {/* Mobile native bottom tab bar */}
      <nav
        aria-label="Mobile navigation"
        className="glass-bottom-nav fixed inset-x-0 bottom-0 z-50 md:hidden"
      >
        <div className="grid grid-cols-6 px-0.5 pt-1.5 pb-1">
          {MOBILE_NAV_ITEMS.map(({ href, shortLabel, icon: Icon }) => {
            const active =
              href === "/"
                ? pathname === "/"
                : pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`btn-tactile flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-[5px] px-1 py-1 text-[10px] font-medium ${
                  active
                    ? "text-[var(--ink-primary)]"
                    : "text-[var(--ink-muted)]"
                }`}
              >
                <span
                  className={`flex h-7 w-11 items-center justify-center rounded-full ${
                    active ? "glass-pill-track" : ""
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 1.9 : 1.5} aria-hidden="true" />
                </span>
                <span className="truncate">{shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
