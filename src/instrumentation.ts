export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.DISABLE_AUTO_SYNC === "true") return;

    const FIFTEEN_MIN_MS = 15 * 60 * 1000;
    let running = false;
    let tickCount = 0;

    const runScheduledSync = async (deep = false) => {
      if (running) return;
      running = true;
      try {
        const { getIntegrationStatus } = await import("@/lib/store");
        const status = await getIntegrationStatus();

        const syncDays = deep ? 14 : 3;
        const hevyPages = deep ? 2 : 1;

        if (status.googleHealth.connected) {
          const { syncGoogleHealth } = await import("@/lib/integrations/google-health");
          await syncGoogleHealth(syncDays);
        }
        if (status.hevy.connected) {
          const { syncHevyWorkouts } = await import("@/lib/integrations/hevy");
          await syncHevyWorkouts(hevyPages);
        }

        const directWearables = [
          ["oura", status.oura.connected],
          ["whoop", status.whoop.connected],
          ["polar", status.polar.connected],
          ["withings", status.withings.connected],
          ["strava", status.strava.connected],
          ["ultrahuman", status.ultrahuman.connected],
        ] as const;

        const connectedWearables = directWearables
          .filter(([, ok]) => ok)
          .map(([id]) => id);

        if (connectedWearables.length > 0) {
          const { syncWearableProvider } = await import("@/lib/integrations/wearables");
          await Promise.allSettled(
            connectedWearables.map((id) => syncWearableProvider(id, syncDays)),
          );
        }
      } catch (err) {
        console.error("[auto-sync] background sync error:", err);
      } finally {
        running = false;
      }
    };

    const bootTimer = setTimeout(() => {
      void runScheduledSync(true);
      const interval = setInterval(() => {
        tickCount += 1;
        // Deep 14-day backfill every 6 hours (24 × 15 min), fast 3-day sync every 15 min
        void runScheduledSync(tickCount % 24 === 0);
      }, FIFTEEN_MIN_MS);
      interval.unref?.();
    }, 30_000);
    bootTimer.unref?.();
  }
}
