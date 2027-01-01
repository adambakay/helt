"use client";

import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, RefreshCw, Database, Cpu, User, Sparkles } from "lucide-react";
import { DeviceConnectorsGrid } from "@/components/DeviceConnectorsGrid";
import type { BiologicalSex, IntegrationStatus, UserProfile } from "@/types/health";

function balanceMacrosForCalories(calories: number): {
  proteinTargetG: number;
  carbsTargetG: number;
  fatTargetG: number;
} {
  const kcal = Math.max(800, Math.round(calories));
  const proteinTargetG = Math.round((kcal * 0.3) / 4);
  const fatTargetG = Math.round((kcal * 0.25) / 9);
  const remainingKcal = Math.max(0, kcal - proteinTargetG * 4 - fatTargetG * 9);
  const carbsTargetG = Math.round(remainingKcal / 4);
  return { proteinTargetG, carbsTargetG, fatTargetG };
}

const MCP_TOOLS = [
  { name: "get_vitals_trends", desc: "Rolling 7d/30d/90d averages, early-warning SWC status, Health Age, sleep regularity, and daily vitals." },
  { name: "compare_periods", desc: "Compare two date ranges across vitals, workouts, and nutrition." },
  { name: "get_recent_workouts", desc: "Workouts, weekly volume, and lift progression (e1RM)." },
  { name: "get_nutrition_summary", desc: "Daily calories, macros, and meal logs." },
  { name: "search_food", desc: "Look up verified macros from USDA FoodData Central & Open Food Facts (or barcode)." },
  { name: "log_food", desc: "Log a meal directly from Claude, ChatGPT, or Cursor." },
  { name: "delete_food_log", desc: "Delete a food entry by ID." },
];

export function SettingsView({
  initialStatus,
  initialProfile,
  appBaseUrl,
}: {
  initialStatus: IntegrationStatus;
  initialProfile: UserProfile;
  appBaseUrl: string;
}) {
  const [tab, setTab] = useState<"profile" | "connections">("profile");
  const [status, setStatus] = useState<IntegrationStatus>(initialStatus);
  const [profile, setProfile] = useState<UserProfile>(initialProfile);
  const [autoBalanceMacros, setAutoBalanceMacros] = useState(false);
  const [hevyKey, setHevyKey] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("tab") === "connections" || params.get("connected") || params.get("error")) {
      setTab("connections");
    }
    const connected = params.get("connected");
    const err = params.get("error");
    if (connected) {
      setMessage(`Connected ${connected} and ran initial 30-day sync.`);
    } else if (err) {
      setMessage(err);
    }
  }, []);
  const [copied, setCopied] = useState<string | null>(null);
  const [editingHevyKey, setEditingHevyKey] = useState(false);

  const base = appBaseUrl.replace(/\/$/, "");
  const mcpUrl = `${base}${status.mcp.endpointPath}`;
  const appleUrl = `${base}${status.appleHealth.endpointPath}`;

  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        helt: {
          type: "http",
          url: mcpUrl,
          ...(status.mcp.authRequired
            ? { headers: { Authorization: "Bearer <YOUR_MCP_API_KEY>" } }
            : {}),
        },
      },
    },
    null,
    2,
  );

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy("profile-save");
    setMessage(null);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          birthDate: profile.birthDate,
          sex: profile.sex,
          heightCm: Number(profile.heightCm),
          units: profile.units,
          calorieTarget: Number(profile.calorieTarget),
          proteinTargetG: Number(profile.proteinTargetG),
          carbsTargetG: Number(profile.carbsTargetG),
          fatTargetG: Number(profile.fatTargetG),
        }),
      });
      if (res.ok) {
        const saved = (await res.json()) as UserProfile;
        setProfile(saved);
        setMessage("Profile & targets saved.");
      } else {
        const d = await res.json();
        setMessage(d.error ?? "Unable to save profile.");
      }
    } finally {
      setBusy(null);
    }
  }

  async function refreshStatus() {
    const res = await fetch("/api/integrations/status");
    if (res.ok) setStatus(await res.json());
  }

  async function handleSaveHevyKey(e: React.FormEvent) {
    e.preventDefault();
    if (!hevyKey.trim()) return;
    setBusy("hevy-save");
    setMessage(null);
    try {
      const res = await fetch("/api/integrations/hevy/key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: hevyKey.trim() }),
      });
      if (res.ok) {
        setHevyKey("");
        setEditingHevyKey(false);
        setMessage("Hevy API key saved.");
        await refreshStatus();
      } else {
        const d = await res.json();
        setMessage(d.error ?? "Unable to save key.");
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleSync(provider: "google" | "hevy") {
    setBusy(provider);
    setMessage(null);
    try {
      const res = await fetch(`/api/sync/${provider}`, { method: "POST" });
      const data = await res.json();
      if (data.syncRun?.status === "success") {
        setMessage(
          `Synced ${data.syncRun.recordsSynced} records from ${provider === "google" ? "Google Health" : "Hevy"}.`,
        );
      } else {
        setMessage(data.syncRun?.errorMessage ?? "Sync failed.");
      }
      await refreshStatus();
    } finally {
      setBusy(null);
    }
  }

  function handleCopy(key: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  }

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[26px] font-semibold tracking-[-0.03em] text-[var(--ink-primary)] sm:text-[30px]">
          Settings
        </h1>

        <div
          role="tablist"
          aria-label="Settings sections"
          className="glass-pill-track inline-flex items-center gap-1 rounded-full p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "profile"}
            onClick={() => setTab("profile")}
            className={`btn-tactile rounded-full px-4 py-1.5 text-[12px] font-medium ${
              tab === "profile"
                ? "bg-[var(--cta-bg)] text-[var(--cta-text)]"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Profile &amp; Targets
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "connections"}
            onClick={() => setTab("connections")}
            className={`btn-tactile rounded-full px-4 py-1.5 text-[12px] font-medium ${
              tab === "connections"
                ? "bg-[var(--cta-bg)] text-[var(--cta-text)]"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Connections &amp; MCP
          </button>
        </div>
      </header>

      {message && (
        <div
          role="status"
          className="rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-cream)] px-4 py-2.5 text-[13px] text-[var(--ink-secondary)]"
        >
          {message}
        </div>
      )}

      {tab === "profile" ? (
        <form onSubmit={handleSaveProfile} className="space-y-6">
          <section className="glass-card rounded-[7px] p-6">
            <div className="flex items-center gap-2.5">
              <User className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.6} aria-hidden="true" />
              <h2 className="text-[17px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
                Personal details
              </h2>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block text-[12px] text-[var(--ink-secondary)]">
                Birth date ({profile.chronologicalAge.toFixed(1)} yrs)
                <input
                  type="date"
                  value={profile.birthDate}
                  max={new Date().toISOString().slice(0, 10)}
                  onChange={(e) =>
                    setProfile((p) => ({
                      ...p,
                      birthDate: e.target.value,
                    }))
                  }
                  className="mt-1.5 w-full rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[14px] tabular-nums text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                />
              </label>

              <label className="block text-[12px] text-[var(--ink-secondary)]">
                Sex
                <select
                  value={profile.sex}
                  onChange={(e) =>
                    setProfile((p) => ({
                      ...p,
                      sex: e.target.value as BiologicalSex,
                    }))
                  }
                  className="mt-1.5 w-full rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[14px] text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="not_specified">Not specified</option>
                </select>
              </label>

              <label className="block text-[12px] text-[var(--ink-secondary)]">
                Height (cm)
                <input
                  type="number"
                  min={120}
                  max={230}
                  value={profile.heightCm}
                  onChange={(e) =>
                    setProfile((p) => ({
                      ...p,
                      heightCm: Number(e.target.value) || 175,
                    }))
                  }
                  className="mt-1.5 w-full rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[14px] tabular-nums text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                />
              </label>

              <label className="block text-[12px] text-[var(--ink-secondary)]">
                Units
                <select
                  value={profile.units}
                  onChange={(e) =>
                    setProfile((p) => ({
                      ...p,
                      units: e.target.value === "imperial" ? "imperial" : "metric",
                    }))
                  }
                  className="mt-1.5 w-full rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[14px] text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                >
                  <option value="metric">Metric (kg / km)</option>
                  <option value="imperial">Imperial (lb / mi)</option>
                </select>
              </label>
            </div>
          </section>

          <section className="glass-card rounded-[7px] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[17px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
                Daily nutrition targets
              </h2>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] text-[var(--ink-secondary)]">
                  <input
                    type="checkbox"
                    checked={autoBalanceMacros}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setAutoBalanceMacros(next);
                      if (next) {
                        setProfile((p) => ({
                          ...p,
                          ...balanceMacrosForCalories(p.calorieTarget),
                        }));
                      }
                    }}
                    className="h-3.5 w-3.5 accent-[var(--accent-olive)]"
                  />
                  <span>Auto-balance macros on calorie change</span>
                </label>

                <button
                  type="button"
                  onClick={() =>
                    setProfile((p) => ({
                      ...p,
                      ...balanceMacrosForCalories(p.calorieTarget),
                    }))
                  }
                  className="btn-tactile inline-flex items-center gap-1.5 rounded-full border border-[var(--border-line)] bg-[var(--bg-cream)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent-olive)]" strokeWidth={1.7} />
                  <span>Balance macros</span>
                </button>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <label className="block text-[12px] text-[var(--ink-secondary)]">
                Calories (kcal)
                <input
                  type="number"
                  min={800}
                  max={8000}
                  step={50}
                  value={profile.calorieTarget}
                  onChange={(e) => {
                    const nextKcal = Number(e.target.value) || 2200;
                    setProfile((p) => ({
                      ...p,
                      calorieTarget: nextKcal,
                      ...(autoBalanceMacros ? balanceMacrosForCalories(nextKcal) : {}),
                    }));
                  }}
                  className="mt-1.5 w-full rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[14px] tabular-nums text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                />
              </label>

              <label className="block text-[12px] text-[var(--ink-secondary)]">
                Protein (g)
                <input
                  type="number"
                  min={20}
                  max={500}
                  value={profile.proteinTargetG}
                  onChange={(e) =>
                    setProfile((p) => ({
                      ...p,
                      proteinTargetG: Number(e.target.value) || 150,
                    }))
                  }
                  className="mt-1.5 w-full rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[14px] tabular-nums text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                />
              </label>

              <label className="block text-[12px] text-[var(--ink-secondary)]">
                Carbs (g)
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={profile.carbsTargetG}
                  onChange={(e) =>
                    setProfile((p) => ({
                      ...p,
                      carbsTargetG: Number(e.target.value) || 240,
                    }))
                  }
                  className="mt-1.5 w-full rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[14px] tabular-nums text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                />
              </label>

              <label className="block text-[12px] text-[var(--ink-secondary)]">
                Fat (g)
                <input
                  type="number"
                  min={15}
                  max={300}
                  value={profile.fatTargetG}
                  onChange={(e) =>
                    setProfile((p) => ({
                      ...p,
                      fatTargetG: Number(e.target.value) || 70,
                    }))
                  }
                  className="mt-1.5 w-full rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[14px] tabular-nums text-[var(--ink-primary)] outline-none focus:border-[var(--border-strong)]"
                />
              </label>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <span className="text-[12px] tabular-nums text-[var(--ink-muted)]">
                Macro total:{" "}
                {(
                  profile.proteinTargetG * 4 +
                  profile.carbsTargetG * 4 +
                  profile.fatTargetG * 9
                ).toLocaleString()}{" "}
                kcal (30% P · 45% C · 25% F when balanced)
              </span>
              <button
                type="submit"
                disabled={busy === "profile-save"}
                className="btn-tactile rounded-full bg-[var(--cta-bg)] px-6 py-2.5 text-[13px] font-medium text-[var(--cta-text)] hover:bg-[var(--cta-bg-hover)] disabled:opacity-50"
              >
                {busy === "profile-save" ? "Saving…" : "Save profile"}
              </button>
            </div>
          </section>
        </form>
      ) : (
        <div className="space-y-8">
      <section className="glass-card flex items-center gap-3 rounded-[7px] px-6 py-4">
        <Database className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.6} aria-hidden="true" />
        <div className="text-[14px] text-[var(--ink-primary)]">
          <span className="font-medium">
            {status.storageMode === "postgres" ? "PostgreSQL" : "Local demo store"}
          </span>
          <span className="ml-2 text-[13px] text-[var(--ink-secondary)]">
            {status.storageMode === "postgres"
              ? "Connected via DATABASE_URL"
              : "Set DATABASE_URL and run npm run db:push for Postgres"}
          </span>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        {/* Google Health API */}
        <div className="glass-card glass-card-interactive rounded-[7px] p-6">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-[17px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
              Google Health API
            </h2>
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-medium ${
                status.googleHealth.connected
                  ? "bg-[var(--accent-olive-soft)] text-[var(--accent-olive)]"
                  : "bg-[var(--bg-cream)] text-[var(--ink-secondary)]"
              }`}
            >
              {status.googleHealth.connected ? "Connected" : "Not connected"}
            </span>
          </div>

          <div className="mt-5 flex flex-wrap gap-2.5">
            <a
              href="/api/integrations/google/connect"
              className="btn-tactile inline-flex h-10 items-center gap-2 rounded-full bg-[var(--cta-bg)] px-4 text-[13px] font-medium text-[var(--cta-text)] hover:bg-[var(--cta-bg-hover)]"
            >
              Connect Google
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => handleSync("google")}
              disabled={busy === "google"}
              className="btn-tactile inline-flex h-10 items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 text-[13px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-cream)] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${busy === "google" ? "animate-spin" : ""}`}
                strokeWidth={1.6}
                aria-hidden="true"
              />
              Sync 30d
            </button>
          </div>

          {status.googleHealth.lastSync && (
            <div className="mt-3 text-[12px] tabular-nums text-[var(--ink-muted)]">
              Last sync: {status.googleHealth.lastSync.finishedAt.slice(0, 16).replace("T", " ")} UTC (
              {status.googleHealth.lastSync.recordsSynced} days)
            </div>
          )}

          <div className="mt-5 rounded-[5px] bg-[var(--bg-canvas)] p-4 text-[12px] leading-relaxed text-[var(--ink-secondary)]">
            Primary source for Fitbit Air overnight vitals &amp; sleep. Redirect URI:{" "}
            <code className="font-mono text-[11px] text-[var(--ink-primary)]">
              {base}/api/integrations/google/callback
            </code>
          </div>
        </div>

        {/* Apple Health / Apple Watch */}
        <div className="glass-card glass-card-interactive rounded-[7px] p-6">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-[17px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
              Apple Health
            </h2>
            <span className="rounded-full bg-[var(--accent-olive-soft)] px-3 py-1 text-[11px] font-medium text-[var(--accent-olive)]">
              Webhook ready
            </span>
          </div>

          <div className="mt-5 flex items-center gap-2">
            <code className="flex-1 truncate rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-[11px] text-[var(--ink-primary)]">
              {appleUrl}
            </code>
            <button
              type="button"
              onClick={() => handleCopy("apple", appleUrl)}
              className="btn-tactile inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--cta-bg)] px-3.5 text-[12px] font-medium text-[var(--cta-text)] hover:bg-[var(--cta-bg-hover)]"
            >
              {copied === "apple" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied === "apple" ? "Copied" : "Copy"}
            </button>
          </div>

          {status.appleHealth.lastSync && (
            <div className="mt-3 text-[12px] tabular-nums text-[var(--ink-muted)]">
              Last push: {status.appleHealth.lastSync.finishedAt.slice(0, 16).replace("T", " ")} UTC (
              {status.appleHealth.lastSync.recordsSynced} items)
            </div>
          )}

          <div className="mt-5 rounded-[5px] bg-[var(--bg-canvas)] p-4 text-[12px] leading-relaxed text-[var(--ink-secondary)]">
            Point iOS <strong>Health Auto Export</strong> (REST API) to this URL for Apple Watch runs &amp; VO2 max. Overlapping workouts (±15m) auto-deduplicate against Hevy and Google Health. On a hosted server, set <code className="font-mono text-[11px] text-[var(--ink-primary)]">APPLE_HEALTH_INGEST_KEY</code> and send it in an <code className="font-mono text-[11px] text-[var(--ink-primary)]">Authorization: Bearer</code> header.
          </div>
        </div>

        {/* Hevy API */}
        <div className="glass-card glass-card-interactive rounded-[7px] p-6">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-[17px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
              Hevy
            </h2>
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-medium ${
                status.hevy.connected
                  ? "bg-[var(--accent-olive-soft)] text-[var(--accent-olive)]"
                  : "bg-[var(--bg-cream)] text-[var(--ink-secondary)]"
              }`}
            >
              {status.hevy.connected ? "Connected" : "Not connected"}
            </span>
          </div>

          {!status.hevy.connected || editingHevyKey ? (
            <form onSubmit={handleSaveHevyKey} className="mt-5 flex gap-2">
              <label htmlFor="hevy-key" className="sr-only">
                Hevy API Key
              </label>
              <input
                id="hevy-key"
                type="password"
                placeholder="Hevy Pro API key"
                value={hevyKey}
                onChange={(e) => setHevyKey(e.target.value)}
                className="min-w-0 flex-1 rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-3 py-2 text-[13px] text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:border-[var(--border-strong)]"
              />
              <button
                type="submit"
                disabled={busy === "hevy-save"}
                className="btn-tactile h-10 rounded-full bg-[var(--cta-bg)] px-4 text-[13px] font-medium text-[var(--cta-text)] hover:bg-[var(--cta-bg-hover)] disabled:opacity-50"
              >
                Save
              </button>
              {status.hevy.connected && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingHevyKey(false);
                    setHevyKey("");
                  }}
                  className="btn-tactile h-10 rounded-full border border-[var(--border-line)] px-3 text-[12px] text-[var(--ink-secondary)] hover:bg-[var(--bg-cream)]"
                >
                  Cancel
                </button>
              )}
            </form>
          ) : null}

          <div className={`${!status.hevy.connected || editingHevyKey ? "mt-3" : "mt-5"} flex flex-wrap items-center gap-2.5`}>
            <button
              type="button"
              onClick={() => handleSync("hevy")}
              disabled={busy === "hevy"}
              className={`btn-tactile inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13px] font-medium disabled:opacity-50 ${
                status.hevy.connected && !editingHevyKey
                  ? "bg-[var(--cta-bg)] text-[var(--cta-text)] hover:bg-[var(--cta-bg-hover)]"
                  : "border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] hover:bg-[var(--bg-cream)]"
              }`}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${busy === "hevy" ? "animate-spin" : ""}`}
                strokeWidth={1.6}
                aria-hidden="true"
              />
              Sync workouts
            </button>
            {status.hevy.connected && !editingHevyKey && (
              <button
                type="button"
                onClick={() => setEditingHevyKey(true)}
                className="btn-tactile inline-flex h-10 items-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 text-[13px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-cream)]"
              >
                Replace key
              </button>
            )}
          </div>

          {status.hevy.lastSync && (
            <div className="mt-3 text-[12px] tabular-nums text-[var(--ink-muted)]">
              Last sync: {status.hevy.lastSync.finishedAt.slice(0, 16).replace("T", " ")} UTC (
              {status.hevy.lastSync.recordsSynced} workouts)
            </div>
          )}

          <div className="mt-5 rounded-[5px] bg-[var(--bg-canvas)] p-4 text-[12px] text-[var(--ink-secondary)]">
            Settings → Developer → API Key in Hevy Web, or set{" "}
            <code className="font-mono text-[11px] text-[var(--ink-primary)]">HEVY_API_KEY</code>.
          </div>
        </div>
      </section>

      {/* Multi-Device Wearable Connectors (Oura, WHOOP, Polar, Strava, Withings, Ultrahuman, Garmin, Amazfit, Samsung, Coros/Suunto + GPX/TCX) */}
      <DeviceConnectorsGrid
        status={status}
        baseUrl={base}
        onMessage={(msg) => setMessage(msg || null)}
        onRefreshStatus={refreshStatus}
      />

      {/* MCP Server Panel */}
      <section className="glass-card rounded-[7px] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Cpu className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.6} aria-hidden="true" />
            <div>
              <h2 className="text-[17px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
                MCP server
              </h2>
              <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)]">
                <code className="font-mono text-[12px] text-[var(--accent-indigo)]">{mcpUrl}</code>
                {" · "}
                {status.mcp.authRequired ? "Bearer auth enabled" : "Set MCP_API_KEY before hosting"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleCopy("mcp", claudeConfig)}
            className="btn-tactile inline-flex h-9 items-center gap-2 rounded-[5px] bg-[var(--cta-bg)] px-4 text-[12px] font-medium text-[var(--cta-text)] hover:bg-[var(--cta-bg-hover)]"
          >
            {copied === "mcp" ? (
              <Check className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
            )}
            {copied === "mcp" ? "Copied" : "Copy config"}
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-2">
          <pre className="overflow-x-auto rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 font-mono text-[12px] text-[var(--ink-primary)]">
            {claudeConfig}
          </pre>

          <div className="space-y-2">
            {MCP_TOOLS.map((t) => (
              <div
                key={t.name}
                className="rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2.5"
              >
                <code className="font-mono text-[12px] text-[var(--accent-indigo)]">
                  {t.name}
                </code>
                <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)]">{t.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
        </div>
      )}
    </div>
  );
}
