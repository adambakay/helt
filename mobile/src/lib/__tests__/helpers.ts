import type { KeyValueStorage } from "../offline-queue";
import { workoutFromPayload } from "../demo";
import type { WorkoutPayload } from "../types";

export class MemoryStorage implements KeyValueStorage {
  readonly map = new Map<string, string>();
  async getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  async setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  async removeItem(key: string) {
    this.map.delete(key);
  }
}

export const payload = (clientId: string, title = "Upper A"): WorkoutPayload => ({
  clientId,
  activityType: "weightlifting",
  title,
  date: "2026-12-30",
  startedAt: "2026-12-30T17:00:00.000Z",
  endedAt: "2026-12-30T18:00:00.000Z",
  durationMin: 60,
  exercises: [{ title: "Barbell Row", sets: [{ type: "normal", weightKg: 70, reps: 8 }] }],
});

/** A server answer that confirms the workout */
export const ack = async (p: WorkoutPayload) => workoutFromPayload(p);

export const base64 = (...bytes: number[]) => Buffer.from(bytes).toString("base64");
