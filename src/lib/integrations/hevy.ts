import {
  getOAuthToken,
  recordSyncRun,
  saveOAuthToken,
  upsertWorkouts,
} from "@/lib/store";
import type { SyncRun, Workout, WorkoutExercise, WorkoutSet } from "@/types/health";

const HEVY_BASE_URL = "https://api.hevyapp.com/v1";

interface HevySetPayload {
  index?: number;
  type?: string;
  weight_kg?: number | null;
  reps?: number | null;
  duration_seconds?: number | null;
  distance_meters?: number | null;
  rpe?: number | null;
}

interface HevyExercisePayload {
  title?: string;
  exercise_template_id?: string;
  notes?: string;
  sets?: HevySetPayload[];
}

interface HevyWorkoutPayload {
  id: string;
  title?: string;
  description?: string | null;
  start_time: string;
  end_time: string;
  exercises?: HevyExercisePayload[];
}

interface HevyWorkoutsResponse {
  page: number;
  page_count: number;
  workouts: HevyWorkoutPayload[];
}

export async function saveHevyApiKey(apiKey: string): Promise<void> {
  await saveOAuthToken({
    provider: "hevy",
    accessToken: apiKey.trim(),
    refreshToken: null,
    expiresAt: null,
    scope: "hevy:workouts:read",
    updatedAt: new Date().toISOString(),
  });
}

async function resolveHevyApiKey(): Promise<string> {
  if (process.env.HEVY_API_KEY && process.env.HEVY_API_KEY.trim().length > 0) {
    return process.env.HEVY_API_KEY.trim();
  }
  const stored = await getOAuthToken("hevy");
  if (stored?.accessToken) {
    return stored.accessToken;
  }
  throw new Error("Hevy API key is not configured. Add HEVY_API_KEY or save it in Connections.");
}

function normalizeSetType(type?: string): WorkoutSet["type"] {
  if (type === "warmup" || type === "dropset" || type === "failure") {
    return type;
  }
  return "normal";
}

export function mapHevyWorkout(raw: HevyWorkoutPayload): Workout {
  const startedAt = new Date(raw.start_time).toISOString();
  const endedAt = new Date(raw.end_time).toISOString();
  const durationMin = Math.max(
    1,
    Math.round((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 60_000),
  );

  let volumeKg = 0;
  let totalSets = 0;

  const exercises: WorkoutExercise[] = (raw.exercises ?? []).map((ex) => {
    const sets: WorkoutSet[] = (ex.sets ?? []).map((s, idx) => {
      totalSets += 1;
      if (typeof s.weight_kg === "number" && typeof s.reps === "number") {
        volumeKg += s.weight_kg * s.reps;
      }
      return {
        index: s.index ?? idx,
        type: normalizeSetType(s.type),
        weightKg: typeof s.weight_kg === "number" ? s.weight_kg : null,
        reps: typeof s.reps === "number" ? s.reps : null,
        durationSec: typeof s.duration_seconds === "number" ? s.duration_seconds : null,
        distanceMeters: typeof s.distance_meters === "number" ? s.distance_meters : null,
        rpe: typeof s.rpe === "number" ? s.rpe : null,
      };
    });

    return {
      title: ex.title ?? "Untitled Exercise",
      exerciseTemplateId: ex.exercise_template_id,
      notes: ex.notes,
      sets,
    };
  });

  return {
    id: `hevy_${raw.id}`,
    externalId: `hevy:${raw.id}`,
    source: "hevy",
    category: "strength",
    title: raw.title || "Strength Session",
    startedAt,
    endedAt,
    date: startedAt.slice(0, 10),
    durationMin,
    volumeKg: Math.round(volumeKg),
    totalSets,
    distanceKm: null,
    avgPaceMinPerKm: null,
    avgHrBpm: null,
    maxHrBpm: null,
    activeKcal: null,
    hrZones: null,
    exercises,
    notes: raw.description ?? null,
  };
}

export async function syncHevyWorkouts(maxPages = 10): Promise<SyncRun> {
  const startedAt = new Date().toISOString();
  try {
    const apiKey = await resolveHevyApiKey();
    const collected: Workout[] = [];

    for (let page = 1; page <= maxPages; page++) {
      const res = await fetch(`${HEVY_BASE_URL}/workouts?page=${page}&pageSize=10`, {
        headers: {
          "api-key": apiKey,
          Accept: "application/json",
        },
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Hevy API error (${res.status}): ${text}`);
      }

      const body = (await res.json()) as HevyWorkoutsResponse;
      for (const w of body.workouts ?? []) {
        collected.push(mapHevyWorkout(w));
      }

      if (!body.page_count || page >= body.page_count) {
        break;
      }
    }

    const synced = await upsertWorkouts(collected);
    try {
      const { enrichWorkoutsWithGoogleHeartRate } = await import(
        "@/lib/integrations/google-health"
      );
      await enrichWorkoutsWithGoogleHeartRate();
    } catch {
      // Google Health may not be connected; skip HR enrichment gracefully
    }
    return await recordSyncRun({
      provider: "hevy",
      status: "success",
      recordsSynced: synced,
      errorMessage: null,
      startedAt,
      finishedAt: new Date().toISOString(),
    });
  } catch (err) {
    return await recordSyncRun({
      provider: "hevy",
      status: "error",
      recordsSynced: 0,
      errorMessage: err instanceof Error ? err.message : String(err),
      startedAt,
      finishedAt: new Date().toISOString(),
    });
  }
}
