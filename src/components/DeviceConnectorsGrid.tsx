"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ExternalLink,
  RefreshCw,
  Upload,
  Unplug,
} from "lucide-react";
import { CardTitle } from "@/components/CardTitle";
import { SegmentedControl } from "@/components/SegmentedControl";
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

  const connectedCount = DEVICE_CONNECTORS.filter(
    (c) => c.authKind !== "bridge" && getState(c.id as DirectWearableProvider)?.connected,
  ).length;

  const visible =
    filter === "all"
      ? DEVICE_CONNECTORS
      : DEVICE_CONNECTORS.filter((c) => c.category === filter);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle pip="var(--cobalt)" variant="section-title">
            Wearables &amp; device connectors
          </CardTitle>
          <span className={`badge tabular-nums ${connectedCount > 0 ? "badge-positive" : ""}`}>
            {connectedCount} connected
          </span>
        </div>

        <SegmentedControl
          label="Device category"
          options={FILTER_TABS}
          value={filter}
          onChange={setFilter}
        />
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
              className="glass-card flex flex-col justify-between p-4 sm:p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle
                      as="h3"
                      pip={connected ? "var(--accent-olive)" : "var(--chart-neutral)"}
                    >
                      {c.name}
                    </CardTitle>
                    <div className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
                      {c.subtitle}
                    </div>
                  </div>
                  <span
                    className={`badge ${connected ? "badge-positive" : ""}`}
                  >
                    {connected
                      ? "Connected"
                      : c.authKind === "bridge"
                        ? "Bridge / Import"
                        : "Not connected"}
                  </span>
                </div>

                {/* Data badges */}
                <div className="mt-3 flex flex-wrap gap-2">
                  {c.dataTypes.map((dt) => (
                    <span
                      key={dt}
                      className="badge"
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
                          aria-label={`${c.name} account email`}
                          value={emailInputs[c.id] ?? ""}
                          onChange={(e) =>
                            setEmailInputs((p) => ({ ...p, [c.id]: e.target.value }))
                          }
                          className="field"
                        />
                      )}
                      <div className="flex gap-2">
                        <input
                          type="password"
                          placeholder={c.tokenPlaceholder ?? "API token"}
                          aria-label={`${c.name} API token`}
                          value={tokenInputs[c.id] ?? ""}
                          onChange={(e) =>
                            setTokenInputs((p) => ({ ...p, [c.id]: e.target.value }))
                          }
                          className="field flex-1"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void handleSaveToken(c.id as "oura" | "ultrahuman")
                          }
                          disabled={busy === `save-${c.id}`}
                          aria-busy={busy === `save-${c.id}`}
                          className="btn-tactile btn btn-primary"
                        >
                          {busy === `save-${c.id}` ? "Saving…" : "Connect"}
                        </button>
                      </div>
                    </div>
                  )}

                {/* OAuth Actions (WHOOP, Polar, Strava, Withings) */}
                {c.authKind === "oauth" && (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <a
                      href={`/api/integrations/${c.id}/connect`}
                      className="btn-tactile btn btn-primary btn-sm"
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
                          aria-busy={busy === `sync-${c.id}`}
                          className="btn-tactile btn btn-secondary btn-sm"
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
                          aria-busy={busy === `disconnect-${c.id}`}
                          title={`Disconnect ${c.name}`}
                        aria-label={`Disconnect ${c.name}`}
                          className="btn-tactile btn-icon btn-secondary hover:text-[var(--accent-danger)]"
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
                          aria-busy={busy === `sync-${c.id}`}
                        className="btn-tactile btn btn-primary btn-sm"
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
                        className="btn-tactile btn btn-secondary btn-sm"
                      >
                        Replace key
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDisconnect(c.id as DirectWearableProvider)}
                        disabled={busy === `disconnect-${c.id}`}
                          aria-busy={busy === `disconnect-${c.id}`}
                        title={`Disconnect ${c.name}`}
                        aria-label={`Disconnect ${c.name}`}
                        className="btn-tactile btn-icon btn-secondary hover:text-[var(--accent-danger)]"
                      >
                        <Unplug className="h-3.5 w-3.5" strokeWidth={1.6} />
                      </button>
                    </div>
                  )}

                {conn?.lastSync && (
                  <div className="mt-3 text-[11px] tabular-nums text-[var(--ink-muted)]">
                    Last sync: {conn.lastSync.finishedAt.slice(0, 16).replace("T", " ")} UTC ·{" "}
                    {conn.lastSync.status === "success"
                      ? `${conn.lastSync.recordsSynced} records`
                      : conn.lastSync.errorMessage ?? "Error"}
                  </div>
                )}
              </div>

              <div className="mt-4 inset">
                {c.setupHint}
                {c.authKind === "oauth" && (
                  <div className="mt-2 break-all font-mono text-[11px]">
                    Callback: {baseUrl}/api/integrations/{c.id}/callback
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Universal GPX / TCX Workout File Importer */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div>
          <CardTitle as="h3" pip="var(--solar)">Import workout files (.gpx, .tcx)</CardTitle>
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
            aria-busy={busy === "file-import"}
            onClick={() => fileInputRef.current?.click()}
            className="btn-tactile btn btn-secondary"
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.7} aria-hidden="true" />
            {busy === "file-import" ? "Importing…" : "Upload GPX / TCX"}
          </button>
        </div>
      </div>
    </section>
  );
}
