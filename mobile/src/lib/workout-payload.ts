import { getActivity } from "./catalog";
import { localDate } from "./dates";
import type { HrRecorder } from "./session-hr";
import type { PayloadSet, PayloadSplit, WorkoutPayload } from "./types";

const DAY_MS = 86_400_000;
const clip = (s: string | undefined, max: number) => s?.trim().slice(0, max).trim() || undefined;
const inRange = (n: number | null, lo: number, hi: number) =>
  n !== null && Number.isFinite(n) && n >= lo && n <= hi ? n : null;

export interface PayloadInput {
  clientId: string;
  activityType: string;
  title: string;
  startedAt: number;
  endedAt: number;
  /** Time actually spent, pauses excluded */
  activeMs: number;
  hr: HrRecorder;
  /** False when the recording is simulated and the workout goes to a real server */
  includeHr: boolean;
  exercises?: { title: string; notes?: string; sets: PayloadSet[] }[];
  distanceKm?: number | null;
  splits?: PayloadSplit[];
  notes?: string;
}

/** Whole minutes, the way the server stores a duration. Use it for strain without heart rate. */
export const storedDurationMin = (minutes: number): number => Math.max(1, Math.round(minutes));

/** Builds a request the server's strict schema accepts, or the sync would stall on a 400. */
export function buildWorkoutPayload(input: PayloadInput): WorkoutPayload {
  const activity = getActivity(input.activityType);
  // A session forgotten overnight would be refused, so it is capped at the 24 h limit
  const endedAt = Math.min(Math.max(input.endedAt, input.startedAt + 1000), input.startedAt + DAY_MS);
  const elapsedMin = (endedAt - input.startedAt) / 60_000;
  const durationMin = Math.round(Math.max(0.1, Math.min(input.activeMs / 60_000, elapsedMin)) * 100) / 100;

  const exercises = (activity.category === "strength" ? (input.exercises ?? []) : [])
    .map((ex) => ({
      title: clip(ex.title, 120) ?? "Exercise",
      ...(clip(ex.notes, 500) ? { notes: clip(ex.notes, 500) } : {}),
      sets: ex.sets
        .filter((s) => (s.reps ?? 0) > 0 || (s.durationSec ?? 0) > 0)
        .slice(0, 50)
        .map((s) => ({
          type: s.type,
          weightKg: inRange(s.weightKg, 0, 1000),
          reps: s.reps === null ? null : Math.min(1000, Math.round(s.reps)),
          ...(s.durationSec ? { durationSec: Math.min(86_400, Math.round(s.durationSec)) } : {}),
          ...(s.rpe ? { rpe: s.rpe } : {}),
        })),
    }))
    .filter((ex) => ex.sets.length > 0)
    .slice(0, 50);

  const payload: WorkoutPayload = {
    clientId: input.clientId,
    activityType: activity.id,
    title: clip(input.title, 120) ?? activity.label,
    date: localDate(input.startedAt),
    startedAt: new Date(input.startedAt).toISOString(),
    endedAt: new Date(endedAt).toISOString(),
    durationMin,
    exercises,
  };

  if (input.includeHr && input.hr.avg !== null) {
    payload.avgHrBpm = input.hr.avg;
    payload.maxHrBpm = Math.max(input.hr.avg, input.hr.max!);
    const zones = input.hr.zonesFor(durationMin);
    // Without usable zones the server would stretch a few seconds of data over the whole
    // session, so a fragment is sent as average and maximum only.
    if (zones || activity.isRecoveryModality) {
      payload.hrStream = input.hr.stream().filter((p) => p.min <= 1440);
      if (zones) payload.hrZones = zones;
    }
  }

  const distanceKm = inRange(input.distanceKm ?? null, 0.01, 1000);
  if (distanceKm !== null) payload.distanceKm = Math.round(distanceKm * 1000) / 1000;
  const splits = (input.splits ?? [])
    .filter((s) => s.durationSec > 0 && s.paceMinPerKm <= 200)
    .map((s) => (input.includeHr ? s : { ...s, avgHrBpm: null }));
  if (splits.length > 0) payload.splits = splits.slice(0, 500);
  const notes = clip(input.notes, 2000);
  if (notes) payload.notes = notes;
  return payload;
}
