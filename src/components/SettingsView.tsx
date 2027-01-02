"use client";

import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, RefreshCw, Database, Cpu, User, Sparkles } from "lucide-react";
import { DeviceConnectorsGrid } from "@/components/DeviceConnectorsGrid";
import { PageHeader } from "@/components/PageHeader";
import { SegmentedControl } from "@/components/SegmentedControl";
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
    <div className="space-y-4">
      <PageHeader title="Settings">
        <SegmentedControl
          label="Settings sections"
          options={[
            { key: "profile", label: "Profile & Targets" },
            { key: "connections", label: "Connections & MCP" },
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>

      {message && (
        <div
          role="status"
          className="inset text-[13px]"
        >
          {message}
        </div>
      )}

      {tab === "profile" ? (
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <section className="glass-card p-4 sm:p-5">
            <div className="flex items-center gap-3">
              <User className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.6} aria-hidden="true" />
              <h2 className="card-title">
                Personal details
              </h2>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="field-label">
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
                  className="field mt-2 tabular-nums"
                />
              </label>

              <label className="field-label">
                Sex
                <select
                  value={profile.sex}
                  onChange={(e) =>
                    setProfile((p) => ({
                      ...p,
                      sex: e.target.value as BiologicalSex,
                    }))
                  }
                  className="field mt-2"
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="not_specified">Not specified</option>
                </select>
              </label>

              <label className="field-label">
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
                  className="field mt-2 tabular-nums"
                />
              </label>

              <label className="field-label">
                Units
                <select
                  value={profile.units}
                  onChange={(e) =>
                    setProfile((p) => ({
                      ...p,
                      units: e.target.value === "imperial" ? "imperial" : "metric",
                    }))
                  }
                  className="field mt-2"
                >
                  <option value="metric">Metric (kg / km)</option>
                  <option value="imperial">Imperial (lb / mi)</option>
                </select>
              </label>
            </div>
          </section>

          <section className="glass-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="card-title">
                Daily nutrition targets
              </h2>

              <div className="flex flex-wrap items-center gap-3">
                <label className="hit-target relative inline-flex cursor-pointer items-center gap-2 text-[12px] text-[var(--ink-secondary)]">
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
                    className="h-4 w-4 accent-[var(--accent-olive)]"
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
                  className="btn-tactile btn btn-secondary btn-sm"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[var(--accent-olive)]" strokeWidth={1.7} />
                  <span>Balance macros</span>
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <label className="field-label">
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
                  className="field mt-2 tabular-nums"
                />
              </label>

              <label className="field-label">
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
                  className="field mt-2 tabular-nums"
                />
              </label>

              <label className="field-label">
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
                  className="field mt-2 tabular-nums"
                />
              </label>

              <label className="field-label">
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
                  className="field mt-2 tabular-nums"
                />
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <span className="text-[12px] tabular-nums text-[var(--ink-muted)]">
                Macro total:{" "}
                {(
                  profile.proteinTargetG * 4 +
                  profile.carbsTargetG * 4 +
                  profile.fatTargetG * 9
                ).toLocaleString("en-US")}{" "}
                kcal (30% P · 45% C · 25% F when balanced)
              </span>
              <button
                type="submit"
                disabled={busy === "profile-save"}
                aria-busy={busy === "profile-save"}
                className="btn-tactile btn btn-primary"
              >
                {busy === "profile-save" ? "Saving…" : "Save profile"}
              </button>
            </div>
          </section>
        </form>
      ) : (
        <div className="space-y-4">
          <section className="glass-card flex items-center gap-3 p-4 sm:px-5">
            <Database className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.6} aria-hidden="true" />
            <div className="text-[13px] text-[var(--ink-primary)]">
              <span className="font-medium">
                {status.storageMode === "postgres" ? "PostgreSQL" : "Local demo store"}
              </span>
              <span className="ml-2 text-[var(--ink-secondary)]">
                {status.storageMode === "postgres"
                  ? "Connected via DATABASE_URL"
                  : "Set DATABASE_URL and run npm run db:push for Postgres"}
              </span>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {/* Google Health API */}
            <div className="glass-card p-4 sm:p-5">
              <div className="flex items-center justify-between gap-4">
                <h2 className="card-title">
                  Google Health API
                </h2>
                <span
                  className={`badge ${status.googleHealth.connected ? "badge-positive" : ""}`}
                >
                  {status.googleHealth.connected ? "Connected" : "Not connected"}
                </span>
              </div>

              <div className="mt-4 flex flex-wrap gap-3">
                <a
                  href="/api/integrations/google/connect"
                  className="btn-tactile btn btn-primary"
                >
                  Connect Google
                  <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => handleSync("google")}
                  disabled={busy === "google"}
                  aria-busy={busy === "google"}
                  className="btn-tactile btn btn-secondary"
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

              <div className="mt-4 inset break-words">
                Primary source for Fitbit Air overnight vitals &amp; sleep. Redirect URI:{" "}
                <code className="break-all font-mono text-[11px] text-[var(--ink-primary)]">
                  {base}/api/integrations/google/callback
                </code>
              </div>
            </div>

            {/* Apple Health / Apple Watch */}
            <div className="glass-card p-4 sm:p-5">
              <div className="flex items-center justify-between gap-4">
                <h2 className="card-title">
                  Apple Health
                </h2>
                <span className="badge badge-positive">
                  Webhook ready
                </span>
              </div>

              <div className="mt-4 flex items-center gap-2">
                <code className="inset min-w-0 flex-1 truncate px-3 py-2 font-mono text-[11px] text-[var(--ink-primary)]">
                  {appleUrl}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy("apple", appleUrl)}
                  className="btn-tactile btn btn-primary"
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

              <div className="mt-4 inset break-words">
                Point iOS <strong>Health Auto Export</strong> (REST API) to this URL for Apple Watch runs &amp; VO2 max. Overlapping workouts (±15m) auto-deduplicate against Hevy and Google Health. On a hosted server, set <code className="font-mono text-[11px] text-[var(--ink-primary)]">APPLE_HEALTH_INGEST_KEY</code> and send it in an <code className="font-mono text-[11px] text-[var(--ink-primary)]">Authorization: Bearer</code> header.
              </div>
            </div>

            {/* Hevy API */}
            <div className="glass-card p-4 sm:p-5">
              <div className="flex items-center justify-between gap-4">
                <h2 className="card-title">
                  Hevy
                </h2>
                <span
                  className={`badge ${status.hevy.connected ? "badge-positive" : ""}`}
                >
                  {status.hevy.connected ? "Connected" : "Not connected"}
                </span>
              </div>

              {!status.hevy.connected || editingHevyKey ? (
                <form onSubmit={handleSaveHevyKey} className="mt-4 flex gap-2">
                  <label htmlFor="hevy-key" className="sr-only">
                    Hevy API Key
                  </label>
                  <input
                    id="hevy-key"
                    type="password"
                    placeholder="Hevy Pro API key"
                    value={hevyKey}
                    onChange={(e) => setHevyKey(e.target.value)}
                    className="field flex-1"
                  />
                  <button
                    type="submit"
                    disabled={busy === "hevy-save"}
                  aria-busy={busy === "hevy-save"}
                    className="btn-tactile btn btn-primary"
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
                      className="btn-tactile btn btn-secondary"
                    >
                      Cancel
                    </button>
                  )}
                </form>
              ) : null}

              <div className={`${!status.hevy.connected || editingHevyKey ? "mt-3" : "mt-4"} flex flex-wrap items-center gap-3`}>
                <button
                  type="button"
                  onClick={() => handleSync("hevy")}
                  disabled={busy === "hevy"}
                  aria-busy={busy === "hevy"}
                  className={`btn-tactile btn ${
                    status.hevy.connected && !editingHevyKey ? "btn-primary" : "btn-secondary"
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
                    className="btn-tactile btn btn-secondary"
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

              <div className="mt-4 inset break-words">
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
          <section className="glass-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <Cpu className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.6} aria-hidden="true" />
                <div className="min-w-0">
                  <h2 className="card-title">
                    MCP server
                  </h2>
                  <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)]">
                    <code className="break-all font-mono text-[12px] text-[var(--accent-indigo)]">{mcpUrl}</code>
                    {" · "}
                    {status.mcp.authRequired ? "Bearer auth enabled" : "Set MCP_API_KEY before hosting"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleCopy("mcp", claudeConfig)}
                className="btn-tactile btn btn-primary"
              >
                {copied === "mcp" ? (
                  <Check className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                )}
                {copied === "mcp" ? "Copied" : "Copy config"}
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              <pre tabIndex={0} aria-label="MCP client configuration" className="inset min-w-0 overflow-x-auto p-4 font-mono text-[var(--ink-primary)]">
                {claudeConfig}
              </pre>

              <div className="min-w-0 divide-y divide-[var(--border-subtle)]">
                {MCP_TOOLS.map((t) => (
                  <div
                    key={t.name}
                    className="py-3 first:pt-0 last:pb-0"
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
