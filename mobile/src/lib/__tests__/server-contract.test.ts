import { existsSync } from "node:fs";
import path from "node:path";
import { createServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ACTIVITY_CATALOG, CARDIO_OPTIONS, computeStrain, HR_ZONES, RECOVERY_OPTIONS } from "../catalog";
import { workoutFromPayload } from "../demo";
import { HrRecorder } from "../session-hr";
import { STARTER_ROUTINES } from "../starter-routines";
import { buildWorkoutPayload, type PayloadInput, storedDurationMin } from "../workout-payload";

/**
 * Runs the web app's own schema, catalog and strain code against what this app sends and
 * shows. Skipped when the web app is not next to this folder or has no dependencies installed.
 */
const webRoot = path.resolve(__dirname, "../../../..");
const available = existsSync(path.join(webRoot, "src/lib/mobile-workout.ts")) && existsSync(path.join(webRoot, "node_modules/zod"));

const START = Date.parse("2026-12-30T17:00:00Z");
const MIN = 60_000;

describe.skipIf(!available)("contract with the Helt server", () => {
  // The web source is loaded untyped on purpose: its tsconfig and aliases differ from ours
  let web: { workout: any; catalog: any; analytics: any; zones: any; starters: any };
  let close = async () => {};

  beforeAll(async () => {
    const server = await createServer({
      root: webRoot,
      configFile: false,
      logLevel: "error",
      server: { middlewareMode: true, hmr: false, watch: null },
      optimizeDeps: { noDiscovery: true },
      resolve: { alias: { "@": path.join(webRoot, "src") } },
    });
    close = () => server.close();
    const load = (f: string) => server.ssrLoadModule(path.join(webRoot, "src/lib", f));
    web = {
      workout: await load("mobile-workout.ts"),
      catalog: await load("activity-catalog.ts"),
      analytics: await load("analytics.ts"),
      zones: await load("hr-zones.ts"),
      starters: await load("starter-routines.ts"),
    };
  }, 60_000);
  afterAll(() => close());

  const recording = (bpm: (sec: number) => number, seconds: number) => {
    const hr = new HrRecorder();
    for (let s = 0; s <= seconds; s++) hr.add({ bpm: bpm(s), at: START + s * 1000, source: "sensor" }, s * 1000);
    return hr;
  };
  const input = (over: Partial<PayloadInput>): PayloadInput => ({
    clientId: "m_test_1",
    activityType: "weightlifting",
    title: "Upper A",
    startedAt: START,
    endedAt: START + 60 * MIN,
    activeMs: 60 * MIN,
    hr: new HrRecorder(),
    includeHr: true,
    ...over,
  });
  /** Validates and stores like the server, then compares its strain with the one shown here. */
  const roundTrip = (over: Partial<PayloadInput>) => {
    const payload = buildWorkoutPayload(input(over));
    const stored = web.workout.buildMobileWorkout(web.workout.mobileWorkoutSchema.parse(JSON.parse(JSON.stringify(payload))));
    const mine = computeStrain({
      activityType: payload.activityType,
      durationMin: storedDurationMin(payload.durationMin),
      zones: payload.hrZones ?? null,
      workingSets: payload.exercises.reduce((n, e) => n + e.sets.filter((s) => s.type !== "warmup").length, 0),
    });
    return { payload, stored, mine, theirs: web.analytics.computeSingleWorkoutStrain(stored) };
  };

  it("mirrors the activity catalog, zones and starter routines", () => {
    const pick = (a: any) => [a.id, a.label, a.group, a.category, a.strainMultiplier, a.isRecoveryModality];
    expect(ACTIVITY_CATALOG.map(pick)).toEqual(web.catalog.ACTIVITY_CATALOG.map(pick));
    expect(HR_ZONES.map((z) => [z.key, z.color])).toEqual(web.zones.HR_ZONES.map((z: any) => [z.key, z.color]));
    expect(STARTER_ROUTINES.map(({ updatedAt: _u, ...r }) => r)).toEqual(web.starters.STARTER_ROUTINES);
    const ids = new Set(web.catalog.ACTIVITY_CATALOG.map((a: any) => a.id));
    for (const o of [...CARDIO_OPTIONS, ...RECOVERY_OPTIONS]) expect(ids.has(o.activityType), o.title).toBe(true);
  });

  it("accepts a strength workout with warm-ups, holds and heart rate", () => {
    const { stored, mine, theirs } = roundTrip({
      hr: recording((s) => 110 + (s % 120) / 3, 3600),
      exercises: [
        {
          title: "Barbell Bench Press",
          sets: [
            { type: "warmup", weightKg: 50, reps: 8 },
            { type: "normal", weightKg: 82.5, reps: 5 },
            { type: "failure", weightKg: 82.5, reps: 5, rpe: 10 },
          ],
        },
        { title: "Plank", sets: [{ type: "normal", weightKg: null, reps: null, durationSec: 50 }] },
      ],
    });
    expect(stored).toMatchObject({ id: "mob_m_test_1", category: "strength", totalSets: 4, volumeKg: 1225 });
    expect(mine).toBe(theirs);
  });

  it("shows the strain the server computes, with full, partial and no heart rate", () => {
    const ramp = (s: number) => 120 + Math.min(60, s / 30);
    for (const [hr, minutes] of [
      [recording(ramp, 2400), 40],
      [recording(ramp, 900), 40],
      [recording(ramp, 60), 40],
      [new HrRecorder(), 40],
      [new HrRecorder(), 10.5],
      [recording(ramp, 620), 10.4],
    ] as const) {
      const { mine, theirs } = roundTrip({
        activityType: "running",
        hr,
        endedAt: START + minutes * MIN,
        activeMs: minutes * MIN,
      });
      expect(mine).toBe(theirs);
    }
  });

  it("accepts cardio with splits, and recovery with zero strain", () => {
    const run = roundTrip({
      activityType: "running",
      endedAt: START + 30 * MIN,
      activeMs: 25 * MIN,
      distanceKm: 5.1234,
      splits: [{ index: 1, durationSec: 300, paceMinPerKm: 5, avgHrBpm: 150 }],
      notes: "Windy",
    });
    expect(run.stored).toMatchObject({ durationMin: 25, distanceKm: 5.12, avgPaceMinPerKm: 4.88 });
    const sauna = roundTrip({ activityType: "sauna", hr: recording(() => 118, 1200), endedAt: START + 20 * MIN, activeMs: 20 * MIN });
    expect(sauna).toMatchObject({ mine: 0, theirs: 0 });
    expect(sauna.stored.cardioDetails.hrSeries.length).toBeGreaterThan(30);
  });

  it("stays valid at the extremes", () => {
    const forgotten = roundTrip({ endedAt: START + 30 * 60 * MIN, activeMs: 30 * 60 * MIN, exercises: [{ title: "Row", sets: [{ type: "normal", weightKg: 5000, reps: 8 }] }] });
    expect(forgotten.stored.durationMin).toBe(1440);
    roundTrip({ endedAt: START, activeMs: 0, activityType: "hiit", title: "  " });
    roundTrip({ title: "x".repeat(500), notes: "y".repeat(5000), exercises: [{ title: "", sets: [{ type: "normal", weightKg: null, reps: 0 }] }] });
  });

  it("leaves simulated heart rate out", () => {
    const { payload } = roundTrip({ hr: recording(() => 150, 600), includeHr: false });
    expect(Object.keys(payload).filter((k) => /hr/i.test(k))).toEqual([]);
  });

  it("previews a queued workout the way the server stores it", () => {
    const { payload, stored } = roundTrip({ hr: recording(() => 125, 3600), exercises: [{ title: "Barbell Row", sets: [{ type: "normal", weightKg: 70, reps: 8 }] }] });
    const local = workoutFromPayload(payload);
    for (const key of ["id", "category", "date", "durationMin", "volumeKg", "totalSets", "avgHrBpm", "maxHrBpm", "hrZones"] as const) {
      expect(local[key], key).toEqual(stored[key]);
    }
  });
});
