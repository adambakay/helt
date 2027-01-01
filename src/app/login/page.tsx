"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { HeltLogoMark } from "@/components/HeltLogo";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!password) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        const nextPath = searchParams.get("next");
        const safeNext =
          nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
            ? nextPath
            : "/";
        router.replace(safeNext);
        router.refresh();
      } else {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setError(d.error ?? "Incorrect password.");
      }
    } catch {
      setError("Unable to sign in. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="glass-card w-full max-w-[380px] rounded-[7px] p-6 sm:p-8"
    >
      <div className="flex items-center gap-3">
        <HeltLogoMark className="h-8 w-8" />
        <h1 className="text-[20px] font-medium tracking-[0.06em] uppercase text-[var(--ink-primary)]">
          Helt
        </h1>
      </div>

      <div className="mt-6 space-y-3">
        <div>
          <label htmlFor="baseline-password" className="sr-only">
            Password
          </label>
          <input
            id="baseline-password"
            name="password"
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-4 py-3 text-[15px] text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:border-[var(--border-strong)]"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[5px] bg-[var(--accent-danger-soft)] px-3.5 py-2 text-[13px] text-[var(--accent-danger)]"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="btn-tactile inline-flex h-11 w-full items-center justify-center rounded-full bg-[var(--cta-bg)] px-5 text-[14px] font-medium text-[var(--cta-text)] hover:bg-[var(--cta-bg-hover)] disabled:opacity-50"
        >
          {busy ? "Unlocking…" : "Unlock"}
        </button>
      </div>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="flex min-h-[70dvh] items-center justify-center px-2">
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
