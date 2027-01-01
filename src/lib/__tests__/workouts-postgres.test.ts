import { inArray } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Workout } from "@/types/health";

/**
 * Needs a disposable database, because it writes workouts (dated 1990) and removes them:
 * TEST_DATABASE_URL=postgres://... npm test
 */
const url = await vi.hoisted(async () => {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "";
  return process.env.TEST_DATABASE_URL;
});

describe.skipIf(!url)("workouts in Postgres", async () => {
  const { getDb } = await import("@/db");
  const { ensurePostgresSchema } = await import("@/db/ensure-schema");
  const { workouts } = await import("@/db/schema");
  const { getWorkouts, saveMobileWorkout, upsertWorkouts } = await import("@/lib/store");

  const ids = ["pg:m", "pg:w", "pg:g", "pg:x"];
  const workout = (id: string, overrides: Partial<Workout>): Workout => ({
    id,
    externalId: id,
    source: "helt_mobile",
    category: "strength",
    title: id,
    startedAt: "1990-01-01T18:00:00.000Z",
    endedAt: "1990-01-01T19:00:00.000Z",
    date: "1990-01-01",
    durationMin: 60,
    volumeKg: null,
    totalSets: null,
    distanceKm: null,
    avgPaceMinPerKm: null,
    avgHrBpm: null,
    maxHrBpm: null,
    activeKcal: null,
    hrZones: null,
    exercises: [],
    notes: null,
    ...overrides,
  });
  const mobile = workout("pg:m", {});
  const watch = workout("pg:w", { source: "apple_health", avgHrBpm: 124 });
  const wrist = workout("pg:g", { source: "google_health", activeKcal: 300 });
  const stored = () => getWorkouts({ startDate: "1990-01-01", endDate: "1990-01-01" });
  const insertRaw = (w: Workout) =>
    getDb().insert(workouts).values({ ...w, startedAt: new Date(w.startedAt), endedAt: new Date(w.endedAt) });

  afterEach(async () => {
    await getDb().delete(workouts).where(inArray(workouts.externalId, ids));
  });

  it("ends with one row when the phone and two devices save at the same time", async () => {
    for (let round = 0; round < 15; round++) {
      await Promise.all([upsertWorkouts([watch]), saveMobileWorkout(mobile), upsertWorkouts([wrist]), saveMobileWorkout(mobile)]);
      expect(await stored()).toMatchObject([{ id: "pg:m", avgHrBpm: 124, activeKcal: 300 }]);
      await getDb().delete(workouts).where(inArray(workouts.externalId, ids));
    }
  });

  it("absorbs rows left behind by an interrupted save when the phone retries", async () => {
    await ensurePostgresSchema();
    await insertRaw(mobile);
    await insertRaw(watch);
    await insertRaw(wrist);
    expect(await saveMobileWorkout(mobile)).toMatchObject({ id: "pg:m", avgHrBpm: 124, activeKcal: 300 });
    expect(await stored()).toHaveLength(1);
  });

  it("changes nothing when any write fails", async () => {
    await upsertWorkouts([watch]);
    const broken = workout("pg:x", {
      title: null as unknown as string,
      startedAt: "1990-01-01T05:00:00.000Z",
      endedAt: "1990-01-01T06:00:00.000Z",
    });
    await expect(upsertWorkouts([mobile, broken])).rejects.toThrow();
    expect(await stored()).toMatchObject([{ id: "pg:w", avgHrBpm: 124 }]);
  });
});
