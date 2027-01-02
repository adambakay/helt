"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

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
      className="glass-card w-full max-w-[380px] p-4 sm:p-5"
    >
      <h1 className="text-[24px] font-semibold leading-[1.2] tracking-[0.02em] text-[var(--ink-primary)] sm:text-[30px]">
        HELT
      </h1>

      <div className="mt-5 space-y-4">
        <div>
          <label htmlFor="baseline-password" className="field-label">
            Password
          </label>
          <input
            id="baseline-password"
            name="password"
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "login-error" : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="field mt-2"
          />
        </div>

        {error && (
          <div
            id="login-error"
            role="alert"
            className="rounded-[5px] bg-[var(--accent-danger-soft)] px-3 py-2 text-[13px] text-[var(--accent-danger)]"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          aria-busy={busy}
          className="btn-tactile btn btn-primary w-full"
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
