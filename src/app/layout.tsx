import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AppShell } from "@/components/AppShell";
import { ThemeProvider } from "@/components/ThemeProvider";
import { TimeRangeProvider } from "@/components/TimeRangeProvider";

const geistSans = localFont({
  src: [
    { path: "../assets/fonts/Geist-Regular.woff2", weight: "400" },
    { path: "../assets/fonts/Geist-Medium.woff2", weight: "500" },
    { path: "../assets/fonts/Geist-Bold.woff2", weight: "700" },
  ],
  variable: "--font-geist-sans",
  display: "swap",
});

const geistMono = localFont({
  src: [
    { path: "../assets/fonts/GeistMono-Regular.woff2", weight: "400" },
    { path: "../assets/fonts/GeistMono-Medium.woff2", weight: "500" },
    { path: "../assets/fonts/GeistMono-Bold.woff2", weight: "700" },
  ],
  variable: "--font-geist-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Helt",
  description: "Open-source personal health OS — vitals, sleep, workouts, nutrition, and MCP.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Helt",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f5f7" },
    { media: "(prefers-color-scheme: dark)", color: "#050505" },
  ],
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('baseline-theme')||'dark';var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');else document.documentElement.classList.remove('dark');}catch(e){document.documentElement.classList.add('dark');}})();`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body
        className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--ink-primary)] antialiased"
        suppressHydrationWarning
      >
        <ThemeProvider>
          <TimeRangeProvider>
            <AppShell>{children}</AppShell>
          </TimeRangeProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
