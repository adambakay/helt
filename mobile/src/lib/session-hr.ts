import { classifyHrZone, type ZoneKey } from "./catalog";
import type { HrPoint, HrZones } from "./types";

export type HrSource = "sensor" | "simulator";

export interface HrSample {
  bpm: number;
  /** Epoch ms */
  at: number;
  source: HrSource;
}

/** Silence longer than this counts as signal loss, and no zone time is credited for it. */
const MAX_GAP_MS = 10_000;
/** Samples are averaged into 5 s points: 24 h stays under the server's 20,000-point limit. */
const BUCKET_MS = 5_000;
/** With less heart-rate coverage than this, strain is estimated from duration instead. */
export const MIN_HR_COVERAGE = 0.1;

export interface HrRecording {
  source: HrSource | null;
  zoneMs: HrZones;
  coveredMs: number;
  sum: number;
  count: number;
  max: number;
  points: HrPoint[];
  bucket: { index: number; sum: number; count: number } | null;
}

export const emptyRecording = (): HrRecording => ({
  source: null,
  zoneMs: { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 },
  coveredMs: 0,
  sum: 0,
  count: 0,
  max: 0,
  points: [],
  bucket: null,
});

/** Builds the heart-rate record of one session from live samples. */
export class HrRecorder {
  private data: HrRecording;
  private last: { at: number; zone: ZoneKey } | null = null;

  constructor(restored?: HrRecording) {
    this.data = restored ?? emptyRecording();
  }

  /** `elapsedMs` is session time (pauses excluded). Returns false when the sample is ignored. */
  add(sample: HrSample, elapsedMs: number): boolean {
    if (!Number.isFinite(sample.bpm) || sample.bpm < 25 || sample.bpm > 250 || elapsedMs < 0) return false;
    // One recording never mixes real and simulated data, and real data wins.
    if (this.data.source === "sensor" && sample.source === "simulator") return false;
    if (this.data.source === "simulator" && sample.source === "sensor") {
      this.data = emptyRecording();
      this.last = null;
    }
    const d = this.data;
    d.source = sample.source;

    if (this.last) {
      const gap = sample.at - this.last.at;
      if (gap > 0 && gap <= MAX_GAP_MS) {
        d.zoneMs[this.last.zone] += gap;
        d.coveredMs += gap;
      }
    }
    this.last = { at: sample.at, zone: classifyHrZone(sample.bpm) };

    d.sum += sample.bpm;
    d.count += 1;
    d.max = Math.max(d.max, sample.bpm);

    const index = Math.floor(elapsedMs / BUCKET_MS);
    if (d.bucket && d.bucket.index !== index) this.closeBucket();
    if (!d.bucket) d.bucket = { index, sum: 0, count: 0 };
    d.bucket.sum += sample.bpm;
    d.bucket.count += 1;
    return true;
  }

  /** Call when the session pauses, so the pause is not credited as zone time. */
  breakContinuity(): void {
    this.last = null;
  }

  private closeBucket(): void {
    const b = this.data.bucket;
    if (!b) return;
    this.data.points.push(toPoint(b));
    this.data.bucket = null;
  }

  get source(): HrSource | null {
    return this.data.source;
  }

  get avg(): number | null {
    return this.data.count > 0 ? Math.round(this.data.sum / this.data.count) : null;
  }

  get max(): number | null {
    return this.data.count > 0 ? Math.round(this.data.max) : null;
  }

  /** Measured time per zone in minutes. */
  get zoneMinutes(): HrZones {
    const z = this.data.zoneMs;
    return { z1: z.z1 / 6e4, z2: z.z2 / 6e4, z3: z.z3 / 6e4, z4: z.z4 / 6e4, z5: z.z5 / 6e4 };
  }

  /** Recorded points including the one still being averaged. */
  stream(): HrPoint[] {
    return this.data.bucket ? [...this.data.points, toPoint(this.data.bucket)] : [...this.data.points];
  }

  /**
   * Zone minutes scaled to the full session, the way the server treats a stream: gaps are
   * assumed to look like the measured part. Null when too little was measured to say.
   */
  zonesFor(durationMin: number): HrZones | null {
    const covered = this.data.coveredMs / 60_000;
    if (covered <= 0 || durationMin <= 0 || covered / durationMin < MIN_HR_COVERAGE) return null;
    const scale = durationMin / covered;
    const z = this.zoneMinutes;
    const at = (key: ZoneKey) => Math.round(z[key] * scale * 100) / 100;
    return { z1: at("z1"), z2: at("z2"), z3: at("z3"), z4: at("z4"), z5: at("z5") };
  }

  snapshot(): HrRecording {
    return this.data;
  }
}

function toPoint(b: { index: number; sum: number; count: number }): HrPoint {
  return {
    min: Math.round(((b.index + 0.5) * BUCKET_MS) / 600) / 100,
    bpm: Math.round(b.sum / b.count),
  };
}

/**
 * Next second of the simulated heart rate: eases toward an intensity-dependent target with
 * slow drift and small beat-to-beat noise.
 */
export function nextSimulatedBpm(previous: number | null, tick: number, intensity: HrIntensity): number {
  const base = { rest: 64, recovery: 78, strength: 122, cardio: 152 }[intensity];
  const swing = { rest: 3, recovery: 7, strength: 20, cardio: 16 }[intensity];
  const target = base + Math.sin(tick / 45) * swing + Math.sin(tick / 13) * swing * 0.25;
  const from = previous ?? (intensity === "rest" ? 64 : 72);
  const next = from + (target - from) * 0.06 + (Math.random() - 0.5) * 2.4;
  return Math.max(48, Math.min(196, next));
}

export type HrIntensity = "rest" | "recovery" | "strength" | "cardio";
