"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ExternalLink,
  RefreshCw,
  Upload,
  Unplug,
  Watch,
} from "lucide-react";
import {
  DEVICE_CONNECTORS,
  type DirectWearableProvider,
  type WearableCategory,
} from "@/lib/integrations/providers";
import type { IntegrationStatus, ProviderConnectionState } from "@/types/health";

type FilterTab = "all" | WearableCategory;

const FILTER_TABS: Array<{ key: FilterTab; label: string }> = [
  { key: "all", label: "All devices" },
  { key: "rings", label: "Rings" },
  { key: "watches", label: "Watches & bands" },
  { key: "fitness", label: "Cardio hubs" },
  { key: "scales", label: "Scales" },
  { key: "bridges", label: "Garmin · Amazfit · More" },
];

export function DeviceConnectorsGrid({
  status,
  baseUrl,
  onMessage,
  onRefreshStatus,
}: {
  status: IntegrationStatus;
  baseUrl: string;
  onMessage: (msg: string) => void;
  onRefreshStatus: () => Promise<void>;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<FilterTab>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [tokenInputs, setTokenInputs] = useState<Record<string, string>>({});
  const [emailInputs, setEmailInputs] = useState<Record<string, string>>({});
  const [editingToken, setEditingToken] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const getState = (id: DirectWearableProvider): ProviderConnectionState => status[id];

  async function handleSaveToken(provider: "oura" | "ultrahuman") {
    const token = (tokenInputs[provider] ?? "").trim();
    const email = (emailInputs[provider] ?? "").trim();
    if (!token) return;
    setBusy(`save-${provider}`);
    onMessage("");
    try {
      const res = await fetch(`/api/integrations/${provider}/token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, email: email || undefined }),
      });
      const data = (await res.json()) as { error?: string; sync?: { recordsSynced?: number; error?: string } };
      if (!res.ok) {
        onMessage(data.error ?? `Failed to connect ${provider}.`);
      } else {
        setTokenInputs((p) => ({ ...p, [provider]: "" }));
        setEditingToken((p) => ({ ...p, [provider]: false }));
        const synced = data.sync?.recordsSynced ?? 0;
        onMessage(
          data.sync?.error
            ? `Token saved, but initial sync reported: ${data.sync.error}`
            : `Connected ${provider} and synced ${synced} records.`,
        );
        await onRefreshStatus();
        router.refresh();
      }
    } catch {
      onMessage(`Failed to connect ${provider}.`);
    } finally {
      setBusy(null);
    }
  }

  async function handleSync(provider: DirectWearableProvider) {
    setBusy(`sync-${provider}`);
    onMessage("");
    try {
      const res = await fetch(`/api/sync/${provider}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days: 30 }),
      });
      const data = (await res.json()) as { recordsSynced?: number; error?: string };
      if (!res.ok || data.error) {
        onMessage(data.error ?? `${provider} sync failed.`);
      } else {
        onMessage(`Synced ${data.recordsSynced ?? 0} records from ${provider}.`);
        await onRefreshStatus();
        router.refresh();
      }
    } catch {
      onMessage(`${provider} sync failed.`);
    } finally {
      setBusy(null);
    }
  }

  async function handleDisconnect(provider: DirectWearableProvider) {
    setBusy(`disconnect-${provider}`);
    onMessage("");
    try {
      await fetch(`/api/integrations/${provider}/token`, { method: "DELETE" });
      onMessage(`Disconnected ${provider}.`);
      await onRefreshStatus();
      router.refresh();
    } catch {
      onMessage(`Failed to disconnect ${provider}.`);
    } finally {
      setBusy(null);
    }
  }

  async function handleWorkoutFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy("file-import");
    onMessage("");
    try {
      const form = new FormData();
      for (const f of Array.from(files)) {
        form.append("files", f);
      }
      const res = await fetch("/api/ingest/workout-file", {
        method: "POST",
        body: form,
      });
      const data = (await res.json()) as { imported?: number; error?: string };
      if (!res.ok) {
        onMessage(data.error ?? "Failed to import workout files.");
      } else {
        onMessage(`Imported ${data.imported ?? 0} workout(s) from GPX/TCX.`);
        router.refresh();
      }
    } catch {
      onMessage("Failed to upload workout files.");
    } finally {
      setBusy(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  const visible =
    filter === "all"
      ? DEVICE_CONNECTORS
      : DEVICE_CONNECTORS.filter((c) => c.category === filter);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Watch className="h-4 w-4 text-[var(--ink-secondary)]" strokeWidth={1.6} aria-hidden="true" />
          <h2 className="text-[17px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
            Wearables &amp; device connectors
          </h2>
        </div>

        <div className="glass-pill-track inline-flex flex-wrap items-center gap-0.5 rounded-[5px] p-0.5">
          {FILTER_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setFilter(t.key)}
              className={`btn-tactile rounded-[4px] px-2.5 py-1 text-[11px] font-medium ${
                filter === t.key
                  ? "bg-[var(--cta-bg)] text-[var(--cta-text)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visible.map((c) => {
          const isDirect = c.authKind !== "bridge";
          const conn = isDirect ? getState(c.id as DirectWearableProvider) : null;
          const connected = Boolean(conn?.connected);
          const isEditing = Boolean(editingToken[c.id]);

          return (
            <div
              key={c.id}
              className="glass-card glass-card-interactive flex flex-col justify-between rounded-[7px] p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-[15px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
                      {c.name}
                    </h3>
                    <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
                      {c.subtitle}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-[4px] px-2 py-0.5 text-[11px] font-medium ${
                      connected
                        ? "bg-[var(--accent-olive-soft)] text-[var(--accent-olive)]"
                        : c.authKind === "bridge"
                          ? "border border-[var(--border-line)] bg-[var(--bg-cream)] text-[var(--ink-secondary)]"
                          : "border border-[var(--border-line)] bg-[var(--bg-cream)] text-[var(--ink-muted)]"
                    }`}
                  >
                    {connected
                      ? "Connected"
                      : c.authKind === "bridge"
                        ? "Bridge / Import"
                        : "Not connected"}
                  </span>
                </div>

                {/* Data badges */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {c.dataTypes.map((dt) => (
                    <span
                      key={dt}
                      className="rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] text-[var(--ink-secondary)]"
                    >
                      {dt}
                    </span>
                  ))}
                </div>

                {/* Token / PAT Auth Form (Oura, Ultrahuman) */}
                {(c.authKind === "token" || c.authKind === "token_with_email") &&
                  (!connected || isEditing) && (
                    <div className="mt-4 space-y-2">
                      {c.authKind === "token_with_email" && (
                        <input
                          type="email"
                          placeholder="Account email"
                          value={emailInputs[c.id] ?? ""}
                          onChange={(e) =>
                            setEmailInputs((p) => ({ ...p, [c.id]: e.target.value }))
                          }
                          className="w-full rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--border-strong)]"
                        />
                      )}
                      <div className="flex gap-2">
                        <input
                          type="password"
                          placeholder={c.tokenPlaceholder ?? "API token"}
                          value={tokenInputs[c.id] ?? ""}
                          onChange={(e) =>
                            setTokenInputs((p) => ({ ...p, [c.id]: e.target.value }))
                          }
                          className="min-w-0 flex-1 rounded-[5px] border border-[var(--border-line)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--border-strong)]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void handleSaveToken(c.id as "oura" | "ultrahuman")
                          }
                          disabled={busy === `save-${c.id}`}
                          className="btn-tactile rounded-[5px] bg-[var(--cta-bg)] px-3 py-1.5 text-[12px] font-medium text-[var(--cta-text)] hover:bg-[var(--cta-bg-hover)] disabled:opacity-50"
                        >
                          {busy === `save-${c.id}` ? "Saving..." : "Connect"}
                        </button>
                      </div>
                    </div>
                  )}

                {/* OAuth Actions (WHOOP, Polar, Strava, Withings) */}
                {c.authKind === "oauth" && (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <a
                      href={`/api/integrations/${c.id}/connect`}
                      className="btn-tactile inline-flex h-8 items-center gap-1.5 rounded-[5px] bg-[var(--cta-bg)] px-3 text-[12px] font-medium text-[var(--cta-text)] hover:bg-[var(--cta-bg-hover)]"
                    >
                      {connected ? "Reconnect" : `Connect ${c.name}`}
                      <ExternalLink className="h-3 w-3" strokeWidth={1.7} aria-hidden="true" />
                    </a>
                    {connected && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleSync(c.id as DirectWearableProvider)}
                          disabled={busy === `sync-${c.id}`}
                          className="btn-tactile inline-flex h-8 items-center gap-1.5 rounded-[5px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${busy === `sync-${c.id}` ? "animate-spin" : ""}`}
                            strokeWidth={1.7}
                          />
                          Sync 30d
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDisconnect(c.id as DirectWearableProvider)}
                          disabled={busy === `disconnect-${c.id}`}
                          title={`Disconnect ${c.name}`}
                          className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-[5px] border border-[var(--border-line)] text-[var(--ink-muted)] hover:border-[var(--accent-danger)] hover:text-[var(--accent-danger)]"
                        >
                          <Unplug className="h-3.5 w-3.5" strokeWidth={1.6} />
                        </button>
                      </>
                    )}
                  </div>
                )}

                {/* Connected Token Actions */}
                {(c.authKind === "token" || c.authKind === "token_with_email") &&
                  connected &&
                  !isEditing && (
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSync(c.id as DirectWearableProvider)}
                        disabled={busy === `sync-${c.id}`}
                        className="btn-tactile inline-flex h-8 items-center gap-1.5 rounded-[5px] bg-[var(--cta-bg)] px-3 text-[12px] font-medium text-[var(--cta-text)] hover:bg-[var(--cta-bg-hover)] disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${busy === `sync-${c.id}` ? "animate-spin" : ""}`}
                          strokeWidth={1.7}
                        />
                        Sync 30d
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingToken((p) => ({ ...p, [c.id]: true }))}
                        className="btn-tactile inline-flex h-8 items-center rounded-[5px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)]"
                      >
                        Replace key
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDisconnect(c.id as DirectWearableProvider)}
                        disabled={busy === `disconnect-${c.id}`}
                        title={`Disconnect ${c.name}`}
                        className="btn-tactile inline-flex h-8 w-8 items-center justify-center rounded-[5px] border border-[var(--border-line)] text-[var(--ink-muted)] hover:border-[var(--accent-danger)] hover:text-[var(--accent-danger)]"
                      >
                        <Unplug className="h-3.5 w-3.5" strokeWidth={1.6} />
                      </button>
                    </div>
                  )}

                {conn?.lastSync && (
                  <div className="mt-2.5 text-[11px] tabular-nums text-[var(--ink-muted)]">
                    Last sync: {conn.lastSync.finishedAt.slice(0, 16).replace("T", " ")} UTC ·{" "}
                    {conn.lastSync.status === "success"
                      ? `${conn.lastSync.recordsSynced} records`
                      : conn.lastSync.errorMessage ?? "Error"}
                  </div>
                )}
              </div>

              <div className="mt-4 rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[11px] leading-relaxed text-[var(--ink-secondary)]">
                {c.setupHint}
                {c.authKind === "oauth" && (
                  <div className="mt-1.5 font-mono text-[11px] text-[var(--ink-muted)]">
                    Callback: {baseUrl}/api/integrations/{c.id}/callback
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Universal GPX / TCX Workout File Importer */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-4 rounded-[7px] p-5">
        <div>
          <h3 className="text-[14px] font-medium text-[var(--ink-primary)]">
            Import workout files (.gpx, .tcx)
          </h3>
          <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)]">
            Drop exports from Garmin Connect, Amazfit Zepp, Polar Flow, Suunto, or Coros. Auto-deduplicates within ±15 min.
          </p>
        </div>
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".gpx,.tcx"
            multiple
            className="hidden"
            onChange={(e) => void handleWorkoutFiles(e.target.files)}
          />
          <button
            type="button"
            disabled={busy === "file-import"}
            onClick={() => fileInputRef.current?.click()}
            className="btn-tactile inline-flex h-9 items-center gap-2 rounded-[5px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.7} aria-hidden="true" />
            {busy === "file-import" ? "Importing..." : "Upload GPX / TCX"}
          </button>
        </div>
      </div>
    </section>
  );
}
