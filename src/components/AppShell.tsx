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
      <a
        href="#main-content"
        className="btn btn-primary sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[60] focus:px-4"
      >
        Skip to content
      </a>
      <header className="top-bar sticky top-0 z-50">
        <div className="mx-auto grid h-14 max-w-[1380px] grid-cols-[1fr_auto] items-center gap-3 px-4 sm:h-[76px] sm:grid-cols-[1fr_auto_1fr] sm:px-6">
          <Link
            href="/"
            className="hit-target relative inline-flex items-center justify-self-start rounded-full py-1 text-[17px] font-semibold tracking-[0.1em] text-[var(--ink-primary)]"
          >
            HELT
          </Link>

          {/* Tablet & desktop: floating pill */}
          <nav
            aria-label="Main navigation"
            className="nav-pill hidden items-center gap-0.5 sm:flex"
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
                  className={`nav-item btn-tactile hit-target relative inline-flex h-9 shrink-0 items-center rounded-full px-2 text-[13px] font-medium md:px-3 lg:px-4 ${
                    href === "/settings" ? "max-md:hidden" : ""
                  }`}
                >
                  <span className="hidden lg:inline">{label}</span>
                  <span className="lg:hidden">{shortLabel}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 justify-self-end md:gap-2">
            <Link
              href="/settings"
              aria-label="Settings"
              title="Settings"
              className="btn-tactile btn-icon btn-secondary md:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={() => void triggerSync(true)}
              disabled={syncing}
              aria-label={syncing ? "Syncing latest data" : "Sync latest data"}
              aria-busy={syncing}
              title={syncing ? "Syncing…" : "Sync latest data"}
              className="btn-tactile btn-icon btn-secondary"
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
              className="btn-tactile btn-icon btn-secondary"
            >
              <Sun className="hidden h-4 w-4 dark:block" strokeWidth={1.6} aria-hidden="true" />
              <Moon className="block h-4 w-4 dark:hidden" strokeWidth={1.6} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Lock dashboard"
              title="Lock dashboard"
              className="btn-tactile btn-icon btn-secondary"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1380px] px-4 outline-none pt-3 pb-32 sm:px-6 sm:pt-4 sm:pb-12">
        {children}
      </main>

      {/* Phones: frosted dock */}
      <nav
        aria-label="Mobile navigation"
        className="nav-dock fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-50 sm:hidden"
      >
        <div className="grid grid-cols-6 gap-0.5">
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
                className="nav-item btn-tactile flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-1 rounded-[20px] text-[11px] font-medium"
              >
                <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 1.9 : 1.6} aria-hidden="true" />
                <span>{shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
