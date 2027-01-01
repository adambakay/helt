import { NextRequest, NextResponse } from "next/server";
import { getIntegrationStatus } from "@/lib/store";
import { syncGoogleHealth } from "@/lib/integrations/google-health";
import { syncHevyWorkouts } from "@/lib/integrations/hevy";
import { syncWearableProvider } from "@/lib/integrations/wearables";
import type { DirectWearableProvider } from "@/lib/integrations/providers";

const STALE_THRESHOLD_MS = 5 * 60_000;

interface QuickSyncResult {
  synced: boolean;
  skipped?: boolean;
  syncedAt: string;
  googleRecords?: number;
  hevyRecords?: number;
  wearableRecords?: Record<string, number>;
}

let inFlight: Promise<QuickSyncResult> | null = null;

async function runQuickSync(force: boolean): Promise<QuickSyncResult> {
  const status = await getIntegrationStatus();

  if (!force) {
    const allLastSyncs = [
      status.googleHealth.lastSync,
      status.hevy.lastSync,
      status.oura.lastSync,
      status.whoop.lastSync,
      status.polar.lastSync,
      status.withings.lastSync,
      status.strava.lastSync,
      status.ultrahuman.lastSync,
    ];
    const lastSuccessMs = allLastSyncs
      .map((s) => (s?.status === "success" ? Date.parse(s.finishedAt) : 0))
      .filter((t) => Number.isFinite(t) && t > 0);

    const mostRecent = lastSuccessMs.length > 0 ? Math.max(...lastSuccessMs) : 0;
    if (mostRecent > 0 && Date.now() - mostRecent < STALE_THRESHOLD_MS) {
      return {
        synced: false,
        skipped: true,
        syncedAt: new Date(mostRecent).toISOString(),
      };
    }
  }

  const tasks: Promise<unknown>[] = [];
  let googleRecords = 0;
  let hevyRecords = 0;
  const wearableRecords: Record<string, number> = {};

  if (status.googleHealth.connected) {
    tasks.push(
      syncGoogleHealth(3).then((r) => {
        googleRecords = r.recordsSynced;
      }),
    );
  }
  if (status.hevy.connected) {
    tasks.push(
      syncHevyWorkouts(1).then((r) => {
        hevyRecords = r.recordsSynced;
      }),
    );
  }

  const directProviders: Array<[DirectWearableProvider, boolean]> = [
    ["oura", status.oura.connected],
    ["whoop", status.whoop.connected],
    ["polar", status.polar.connected],
    ["withings", status.withings.connected],
    ["strava", status.strava.connected],
    ["ultrahuman", status.ultrahuman.connected],
  ];

  for (const [provider, connected] of directProviders) {
    if (connected) {
      tasks.push(
        syncWearableProvider(provider, 3).then((r) => {
          wearableRecords[provider] = r.recordsSynced;
        }),
      );
    }
  }

  if (tasks.length === 0) {
    return {
      synced: false,
      skipped: true,
      syncedAt: new Date().toISOString(),
    };
  }

  await Promise.allSettled(tasks);
  return {
    synced: true,
    syncedAt: new Date().toISOString(),
    googleRecords,
    hevyRecords,
    wearableRecords,
  };
}

export async function POST(req: NextRequest) {
  let force = false;
  try {
    const body = (await req.json()) as { force?: boolean };
    force = Boolean(body?.force);
  } catch {
    // empty body is fine
  }

  if (!inFlight) {
    inFlight = runQuickSync(force).finally(() => {
      inFlight = null;
    });
  }

  try {
    const result = await inFlight;
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        synced: false,
        error: err instanceof Error ? err.message : "Sync failed",
      },
      { status: 500 },
    );
  }
}
