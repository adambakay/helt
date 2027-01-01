import type { HrSample } from "./session-hr";
import type { PayloadSplit } from "./types";

export interface GpsFix {
  latitude: number;
  longitude: number;
  /** Horizontal accuracy radius in metres */
  accuracy: number | null;
  /** Epoch ms */
  at: number;
}

const MAX_ACCURACY_M = 35;
const MIN_STEP_M = 4;
const PACE_WINDOW_MS = 30_000;

export function haversineMeters(a: GpsFix, b: GpsFix): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface GpsState {
  meters: number;
  splits: PayloadSplit[];
  splitStartMs: number;
  splitHr: { sum: number; count: number };
}

export const emptyGps = (): GpsState => ({
  meters: 0,
  splits: [],
  splitStartMs: 0,
  splitHr: { sum: 0, count: 0 },
});

/** Distance, 1 km splits and rolling pace from raw location fixes. */
export class GpsTracker {
  private state: GpsState;
  private last: { fix: GpsFix; elapsedMs: number } | null = null;
  private window: { elapsedMs: number; meters: number }[] = [];

  constructor(
    /** Faster than this between two fixes is a GPS jump, not movement */
    private readonly maxSpeedMps: number,
    restored?: GpsState,
  ) {
    this.state = restored ?? emptyGps();
  }

  addFix(fix: GpsFix, elapsedMs: number): void {
    if (fix.accuracy !== null && fix.accuracy > MAX_ACCURACY_M) return;
    if (!this.last) {
      this.last = { fix, elapsedMs };
      return;
    }
    const dt = (fix.at - this.last.fix.at) / 1000;
    if (dt <= 0) return;
    const step = haversineMeters(this.last.fix, fix);
    // Standing still, fixes wander inside their accuracy radius. Wait for real displacement.
    if (step < Math.max(MIN_STEP_M, (fix.accuracy ?? 0) * 0.4)) return;
    if (step / dt > this.maxSpeedMps) {
      // Re-anchor only after a while, so one wild fix does not drag the track with it
      if (dt > 15) this.last = { fix, elapsedMs };
      return;
    }
    this.advance(step, this.last.elapsedMs, elapsedMs);
    this.last = { fix, elapsedMs };
  }

  private advance(step: number, fromMs: number, toMs: number): void {
    const before = this.state.meters;
    this.state.meters += step;
    let nextKm = (this.state.splits.length + 1) * 1000;
    while (this.state.meters >= nextKm) {
      // Interpolate the moment the kilometre mark was crossed
      const crossedMs = fromMs + ((nextKm - before) / step) * (toMs - fromMs);
      const durationSec = Math.max(1, (crossedMs - this.state.splitStartMs) / 1000);
      const { sum, count } = this.state.splitHr;
      this.state.splits.push({
        index: this.state.splits.length + 1,
        durationSec: Math.round(durationSec),
        paceMinPerKm: Math.round((durationSec / 60) * 100) / 100,
        avgHrBpm: count > 0 ? Math.round(sum / count) : null,
      });
      this.state.splitStartMs = crossedMs;
      this.state.splitHr = { sum: 0, count: 0 };
      nextKm += 1000;
    }
    this.window.push({ elapsedMs: toMs, meters: this.state.meters });
    this.window = this.window.filter((p) => toMs - p.elapsedMs <= PACE_WINDOW_MS);
  }

  /** Split averages can be uploaded, so simulated readings never enter them. */
  addHr({ bpm, source }: Pick<HrSample, "bpm" | "source">): void {
    if (source !== "sensor") return;
    this.state.splitHr.sum += bpm;
    this.state.splitHr.count += 1;
  }

  /** Call on pause: movement during the pause must not count. */
  breakContinuity(): void {
    this.last = null;
    this.window = [];
  }

  get distanceKm(): number {
    return this.state.meters / 1000;
  }

  get splits(): PayloadSplit[] {
    return this.state.splits;
  }

  /** min/km over the last ~30 s, or null while there is no recent movement. */
  currentPace(elapsedMs: number): number | null {
    const recent = this.window.filter((p) => elapsedMs - p.elapsedMs <= PACE_WINDOW_MS);
    if (recent.length < 2) return null;
    const first = recent[0];
    const last = recent[recent.length - 1];
    const meters = last.meters - first.meters;
    if (meters < 10) return null;
    return (last.elapsedMs - first.elapsedMs) / 60_000 / (meters / 1000);
  }

  snapshot(): GpsState {
    return this.state;
  }
}

/** Plausible top speed per GPS activity, in m/s. */
export function maxSpeedFor(activityType: string): number {
  if (activityType === "cycling") return 28;
  if (activityType === "walking" || activityType === "hiking") return 5;
  return 10;
}
