import { expect, it, vi } from "vitest";
import type { Workout } from "@/types/health";

/** Records the order of statements. workouts-postgres.test.ts runs the same code on a real database. */
const log = vi.hoisted(() => [] as string[]);
const rows = vi.hoisted(() => [] as unknown[]);

vi.mock("@/db/ensure-schema", () => ({ ensurePostgresSchema: async () => {} }));
vi.mock("@/db", () => {
  const say = <T>(what: string, result?: T) => (log.push(what), result);
  const tx = {
    execute: async () => say("lock"),
    select: () => ({ from: () => ({ orderBy: async () => say("read", rows) }) }),
    delete: () => ({ where: async () => say("delete") }),
    insert: () => ({
      values: (v: { externalId: string }) => ({ onConflictDoUpdate: async () => say(`write ${v.externalId}`) }),
    }),
  };
  // Only `transaction` exists here, so any statement outside of one throws
  const transaction = async (work: (t: typeof tx) => Promise<unknown>) => {
    log.push("begin");
    const result = await work(tx);
    log.push("commit");
    return result;
  };
  return { isPostgresConfigured: () => true, getDb: () => ({ transaction }) };
});

it("locks, reads, deletes and writes workouts inside one transaction", async () => {
  const { upsertWorkouts } = await import("@/lib/store");
  const workout: Workout = {
    id: "m",
    externalId: "m",
    source: "helt_mobile",
    category: "strength",
    title: "Upper A",
    startedAt: "2026-12-29T18:00:00.000Z",
    endedAt: "2026-12-29T19:00:00.000Z",
    date: "2026-12-29",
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
  };
  const row = (id: string, source: string) => ({
    ...workout,
    id,
    externalId: id,
    source,
    startedAt: new Date(workout.startedAt),
    endedAt: new Date(workout.endedAt),
  });
  // A retry: the session is stored, and so is a device row it should have absorbed
  rows.push(row("m", "helt_mobile"), row("w", "apple_health"));
  await upsertWorkouts([workout]);
  expect(log).toEqual(["begin", "lock", "read", "delete", "write m", "commit"]);
});
