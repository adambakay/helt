import crypto from "node:crypto";
import { z } from "zod";
import { ACTIVITY_CATALOG, resolveActivityProfile } from "@/lib/activity-catalog";
import { round1, round2 } from "@/lib/analytics";
import {
  calendarDateSchema,
  idSchema,
  optionalText,
  requiredText,
} from "@/lib/api-validation";
import { computeZonesFromHrSeries } from "@/lib/hr-zones";
import type { Workout, WorkoutCardioDetails, WorkoutHrPoint } from "@/types/health";

const MAX_DURATION_MIN = 24 * 60;
const DAY_MS = 86_400_000;
const CLOCK_SKEW_MS = 5 * 60_000;
/** Same resolution the Apple Health importer stores for the HR timeline chart */
const MAX_HR_POINTS = 72;

const activityIds = new Set(ACTIVITY_CATALOG.map((a) => a.id));

/** Epoch ms, or null when missing or not a real instant ("+99:99" passes the ISO pattern) */
const parseMs = (iso: string | undefined): number | null => {
  const ms = iso === undefined ? NaN : Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
};

const timestamp = z
  .string()
  .datetime({ offset: true })
  .refine((iso) => parseMs(iso) !== null, "must be a valid timestamp");
const bpm = z.number().min(25).max(250);
const minutes = z.number().min(0).max(MAX_DURATION_MIN);

const setSchema = z
  .object({
    index: z.number().int().min(0).optional(),
    type: z.enum(["warmup", "normal", "dropset", "failure"]).default("normal"),
    weightKg: z.number().min(0).max(1000).nullish(),
    reps: z.number().int().min(0).max(1000).nullish(),
    durationSec: z.number().min(0).max(86_400).nullish(),
    distanceMeters: z.number().min(0).max(500_000).nullish(),
    rpe: z.number().min(1).max(10).nullish(),
  })
  .strict()
  .refine(
    (s) => s.reps != null || s.durationSec != null || s.distanceMeters != null,
    "set needs reps, durationSec or distanceMeters",
  );

const exerciseSchema = z
  .object({
    title: requiredText(120),
    exerciseTemplateId: optionalText(64),
    notes: optionalText(500, true),
    sets: z.array(setSchema).min(1).max(50),
  })
  .strict();

const splitSchema = z
  .object({
    index: z.number().int().min(0).optional(),
    durationSec: z.number().positive().max(86_400),
    paceMinPerKm: z.number().positive().max(200).nullish(),
    avgHrBpm: bpm.nullish(),
  })
  .strict();

export const mobileWorkoutSchema = z
  .object({
    clientId: idSchema.optional(),
    activityType: z
      .string()
      .refine((id) => activityIds.has(id), "must be an activity id from the catalog")
      .optional(),
    title: optionalText(120),
    date: calendarDateSchema.optional(),
    startedAt: timestamp.optional(),
    endedAt: timestamp.optional(),
    durationMin: z.number().positive().max(MAX_DURATION_MIN).optional(),
    exercises: z.array(exerciseSchema).max(50).default([]),
    avgHrBpm: bpm.nullish(),
    maxHrBpm: bpm.nullish(),
    hrZones: z
      .object({ z1: minutes, z2: minutes, z3: minutes, z4: minutes, z5: minutes })
      .strict()
      .nullish(),
    hrStream: z
      .array(z.object({ min: minutes, bpm }).strict())
      .max(20_000)
      .nullish(),
    distanceKm: z.number().min(0).max(1000).nullish(),
    splits: z.array(splitSchema).max(500).nullish(),
    activeKcal: z.number().min(0).max(20_000).nullish(),
    notes: optionalText(2000, true),
  })
  .strict()
  .superRefine((w, ctx) => {
    const fail = (path: string, message: string) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });

    if (!w.activityType && w.exercises.length === 0) {
      fail("activityType", "required unless exercises are provided");
    }
    const activity = ACTIVITY_CATALOG.find((a) => a.id === w.activityType);
    if (activity && activity.category !== "strength" && w.exercises.length > 0) {
      fail("exercises", `not allowed for ${activity.id}`);
    }

    const startMs = parseMs(w.startedAt);
    const endMs = parseMs(w.endedAt);
    // Already reported by the field itself; the checks below need real instants
    if ((w.startedAt !== undefined && startMs === null) || (w.endedAt !== undefined && endMs === null)) return;
    if (w.durationMin === undefined && (startMs === null || endMs === null)) {
      fail("durationMin", "required unless both startedAt and endedAt are provided");
    }
    if (endMs !== null && startMs === null) fail("startedAt", "required with endedAt");

    const latestAllowed = Date.now() + CLOCK_SKEW_MS;
    if (startMs !== null && startMs > latestAllowed) fail("startedAt", "is in the future");
    if (endMs !== null && endMs > latestAllowed) fail("endedAt", "is in the future");
    if (startMs !== null && endMs !== null) {
      if (endMs <= startMs) fail("endedAt", "must be after startedAt");
      if (endMs - startMs > DAY_MS) fail("endedAt", "session is longer than 24 hours");
      if ((w.durationMin ?? 0) > ((endMs - startMs) / 60_000) * 1.05 + 2) {
        fail("durationMin", "is longer than startedAt to endedAt");
      }
    }

    if (w.date) {
      // The local day can differ from the UTC day by at most one
      const reference = startMs ?? Date.now();
      const utcDay = Date.parse(new Date(reference).toISOString().slice(0, 10));
      const offsetDays = (Date.parse(w.date) - utcDay) / DAY_MS;
      if (startMs !== null && Math.abs(offsetDays) > 1) fail("date", "does not match startedAt");
      if (startMs === null && offsetDays > 1) fail("date", "is in the future");
    }

    if (w.avgHrBpm != null && w.maxHrBpm != null && w.maxHrBpm < w.avgHrBpm) {
      fail("maxHrBpm", "must be at least avgHrBpm");
    }
    // Zone minutes drive strain directly, so catch seconds sent as minutes
    if (w.hrZones) {
      const elapsed = startMs !== null && endMs !== null ? (endMs - startMs) / 60_000 : 0;
      const total = Object.values(w.hrZones).reduce((a, b) => a + b, 0);
      if (total > Math.max(w.durationMin ?? 0, elapsed) * 1.05 + 2) {
        fail("hrZones", "zone minutes add up to more than the session duration");
      }
    }
  });

export type MobileWorkoutInput = z.infer<typeof mobileWorkoutSchema>;

function downsampleHr(stream: WorkoutHrPoint[]): WorkoutHrPoint[] {
  const step = Math.max(1, Math.ceil(stream.length / MAX_HR_POINTS));
  const points: WorkoutHrPoint[] = [];
  for (let i = 0; i < stream.length; i += step) {
    const slice = stream.slice(i, i + step);
    points.push({
      min: round1(slice[Math.floor(slice.length / 2)].min),
      bpm: Math.round(slice.reduce((sum, p) => sum + p.bpm, 0) / slice.length),
    });
  }
  return points;
}

const roundOrNull = (n: number | null | undefined) => (n == null ? null : Math.round(n));

/** Turns a validated mobile payload into the canonical `Workout` record. */
export function buildMobileWorkout(input: MobileWorkoutInput, now = new Date()): Workout {
  const startMs = parseMs(input.startedAt);
  const endMs = parseMs(input.endedAt);
  // Stored as whole minutes. Pace and zones are derived from the exact time.
  const exactMin = input.durationMin ?? (endMs! - startMs!) / 60_000;
  const durationMin = Math.max(1, Math.round(exactMin));
  const started = new Date(
    startMs ??
      (input.date
        ? Date.parse(`${input.date}T12:00:00Z`)
        : now.getTime() - exactMin * 60_000),
  );
  const ended = new Date(endMs ?? started.getTime() + exactMin * 60_000);

  const activityType = input.activityType ?? "weightlifting";
  const profile = resolveActivityProfile({
    activityType,
    title: input.title ?? "",
    category: "other",
  });

  // Totals count every logged set, matching the Hevy importer so charts stay comparable
  let volumeKg = 0;
  let totalSets = 0;
  const exercises: Workout["exercises"] = input.exercises.map((ex) => ({
    title: ex.title,
    ...(ex.exerciseTemplateId ? { exerciseTemplateId: ex.exerciseTemplateId } : {}),
    ...(ex.notes ? { notes: ex.notes } : {}),
    sets: ex.sets.map((s, index) => {
      totalSets += 1;
      volumeKg += (s.weightKg ?? 0) * (s.reps ?? 0);
      return {
        index,
        type: s.type,
        weightKg: s.weightKg ?? null,
        reps: s.reps ?? null,
        durationSec: s.durationSec ?? null,
        distanceMeters: s.distanceMeters ?? null,
        rpe: s.rpe ?? null,
      };
    }),
  }));

  const stream = [...(input.hrStream ?? [])].sort((a, b) => a.min - b.min);
  const hasStream = stream.length > 0;
  const streamAvg = hasStream
    ? stream.reduce((sum, p) => sum + p.bpm, 0) / stream.length
    : null;
  const streamMax = stream.reduce<number | null>(
    (max, p) => (max === null || p.bpm > max ? p.bpm : max),
    null,
  );

  const splits = (input.splits ?? []).map((s, idx) => ({
    index: idx + 1,
    durationSec: Math.round(s.durationSec),
    paceMinPerKm: s.paceMinPerKm != null ? round2(s.paceMinPerKm) : null,
    avgHrBpm: roundOrNull(s.avgHrBpm),
  }));
  const cardioDetails: WorkoutCardioDetails | null =
    hasStream || splits.length > 0
      ? {
          ...(hasStream ? { hrSeries: downsampleHr(stream) } : {}),
          ...(splits.length > 0 ? { splits } : {}),
        }
      : null;

  const distanceKm = input.distanceKm ? round2(input.distanceKm) || null : null;
  const clientId = input.clientId ?? crypto.randomUUID();

  return {
    id: `mob_${clientId}`,
    externalId: `helt_mobile:${clientId}`,
    source: "helt_mobile",
    category: profile.category,
    activityType,
    userOverridden: true,
    title: input.title ?? profile.label,
    startedAt: started.toISOString(),
    endedAt: ended.toISOString(),
    // An ISO string with an offset starts with the user's local day
    date: input.date ?? input.startedAt?.slice(0, 10) ?? started.toISOString().slice(0, 10),
    durationMin,
    volumeKg: totalSets > 0 ? Math.round(volumeKg) : null,
    totalSets: totalSets > 0 ? totalSets : null,
    distanceKm,
    avgPaceMinPerKm:
      profile.category === "cardio" && input.distanceKm && input.distanceKm > 0.2
        ? round2(exactMin / input.distanceKm)
        : null,
    avgHrBpm: roundOrNull(input.avgHrBpm ?? streamAvg),
    maxHrBpm: roundOrNull(input.maxHrBpm ?? streamMax),
    activeKcal: roundOrNull(input.activeKcal),
    hrZones:
      input.hrZones ?? (hasStream ? computeZonesFromHrSeries(stream, exactMin) : null),
    cardioDetails,
    exercises,
    notes: input.notes ?? null,
  };
}
