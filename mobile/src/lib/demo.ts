import { computeStrain, getActivity } from "./catalog";
import { localDate } from "./dates";
import { STARTER_ROUTINES } from "./starter-routines";
import type {
  Bootstrap,
  HrZones,
  Routine,
  SetType,
  TodayActivity,
  VitalOutlier,
  Workout,
  WorkoutPayload,
} from "./types";

/** Synthetic data for Demo Mode. Nothing here comes from a real person. */
type Lift = [title: string, sets: [weight: number | null, reps: number, type?: SetType][]];

const UPPER: Lift[][] = [
  [
    ["Barbell Bench Press", [[50, 8, "warmup"], [80, 8], [80, 8], [80, 8], [80, 8]]],
    ["Weighted Pull-Up", [[12.5, 7], [12.5, 7], [12.5, 6], [12.5, 6]]],
    ["Overhead Press", [[47.5, 8], [47.5, 8], [47.5, 7]]],
    ["Chest-Supported Row", [[30, 12], [30, 12], [30, 12]]],
    ["Lateral Raise", [[10, 14], [10, 13], [10, 12]]],
    ["Triceps Pushdown", [[27.5, 15], [27.5, 15], [27.5, 15]]],
  ],
  [
    ["Barbell Bench Press", [[50, 8, "warmup"], [80, 8], [80, 7], [80, 7], [80, 6]]],
    ["Weighted Pull-Up", [[12.5, 6], [12.5, 6], [12.5, 6], [12.5, 5]]],
    ["Overhead Press", [[47.5, 8], [47.5, 7], [47.5, 6]]],
    ["Chest-Supported Row", [[30, 11], [30, 10], [30, 10]]],
    ["Lateral Raise", [[10, 14], [10, 13], [10, 12]]],
    ["Triceps Pushdown", [[27.5, 13], [27.5, 12], [27.5, 12]]],
  ],
];

const LOWER: Lift[][] = [
  [
    ["Barbell Back Squat", [[60, 6, "warmup"], [107.5, 6], [107.5, 6], [107.5, 5], [107.5, 5]]],
    ["Romanian Deadlift", [[100, 10], [100, 10], [100, 10]]],
    ["Bulgarian Split Squat", [[24, 10], [24, 10], [24, 9]]],
    ["Lying Leg Curl", [[40, 13], [40, 12], [40, 11]]],
    ["Standing Calf Raise", [[90, 15], [90, 15], [90, 15], [90, 15]]],
  ],
  [
    ["Barbell Back Squat", [[60, 6, "warmup"], [107.5, 5], [107.5, 5], [107.5, 5], [107.5, 4]]],
    ["Romanian Deadlift", [[100, 9], [100, 8], [100, 8]]],
    ["Bulgarian Split Squat", [[24, 9], [24, 9], [24, 8]]],
    ["Lying Leg Curl", [[40, 12], [40, 11], [40, 10]]],
    ["Standing Calf Raise", [[90, 14], [90, 13], [90, 13], [90, 12]]],
  ],
];

const daysAgo = (n: number, hour = 7): Date => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 30, 0, 0);
  return d;
};

function strengthSession(title: string, lifts: Lift[], ago: number): Workout {
  const start = daysAgo(ago);
  const exercises = lifts.map(([name, sets]) => ({
    title: name,
    sets: sets.map(([weightKg, reps, type = "normal"], index) => ({ index, type, weightKg, reps, rpe: null })),
  }));
  const all = exercises.flatMap((e) => e.sets);
  return {
    id: `demo_${title.replace(/\W+/g, "_")}_${ago}`,
    source: "seed",
    category: "strength",
    activityType: "weightlifting",
    title,
    startedAt: start.toISOString(),
    endedAt: new Date(start.getTime() + 62 * 60_000).toISOString(),
    date: localDate(start),
    durationMin: 62,
    volumeKg: Math.round(all.reduce((n, s) => n + (s.weightKg ?? 0) * (s.reps ?? 0), 0)),
    totalSets: all.length,
    distanceKm: null,
    avgHrBpm: 121,
    maxHrBpm: 158,
    hrZones: null,
    exercises,
    notes: null,
  };
}

export function demoWorkouts(): Workout[] {
  return [
    strengthSession("Upper A", UPPER[0], 2),
    strengthSession("Lower A", LOWER[0], 3),
    strengthSession("Upper A", UPPER[1], 6),
    strengthSession("Lower A", LOWER[1], 7),
  ];
}

/** The record the server would return for a payload. */
export function workoutFromPayload(p: WorkoutPayload): Workout {
  const sets = p.exercises.flatMap((e) => e.sets);
  return {
    id: `mob_${p.clientId}`,
    source: "helt_mobile",
    category: getActivity(p.activityType).category,
    activityType: p.activityType,
    title: p.title,
    startedAt: p.startedAt,
    endedAt: p.endedAt,
    date: p.date,
    durationMin: Math.max(1, Math.round(p.durationMin)),
    volumeKg: sets.length ? Math.round(sets.reduce((n, s) => n + (s.weightKg ?? 0) * (s.reps ?? 0), 0)) : null,
    totalSets: sets.length || null,
    distanceKm: p.distanceKm ?? null,
    avgHrBpm: p.avgHrBpm ?? null,
    maxHrBpm: p.maxHrBpm ?? null,
    hrZones: p.hrZones ?? null,
    exercises: p.exercises.map((e) => ({
      title: e.title,
      sets: e.sets.map((s, index) => ({
        index,
        type: s.type,
        weightKg: s.weightKg,
        reps: s.reps,
        durationSec: s.durationSec ?? null,
        rpe: s.rpe ?? null,
      })),
    })),
    notes: p.notes ?? null,
  };
}

export function toActivity(w: Workout): TodayActivity {
  const activity = getActivity(w.activityType ?? "weightlifting");
  return {
    ...w,
    activityLabel: activity.label,
    isRecoveryModality: activity.isRecoveryModality,
    strain: computeStrain({
      activityType: activity.id,
      durationMin: w.durationMin,
      zones: w.hrZones,
      workingSets: w.exercises.reduce((n, e) => n + e.sets.filter((s) => s.type !== "warmup").length, 0),
    }),
  };
}

function demoActivity(
  activityType: string,
  title: string,
  hour: number,
  durationMin: number,
  avgHrBpm: number,
  hrZones: HrZones | null,
): TodayActivity {
  const start = daysAgo(0, hour);
  return toActivity({
    id: `demo_${activityType}`,
    source: "seed",
    category: getActivity(activityType).category,
    activityType,
    title,
    startedAt: start.toISOString(),
    endedAt: new Date(start.getTime() + durationMin * 60_000).toISOString(),
    date: localDate(start),
    durationMin,
    volumeKg: null,
    totalSets: null,
    distanceKm: activityType === "running" ? 7.2 : null,
    avgHrBpm,
    maxHrBpm: avgHrBpm + 18,
    hrZones,
    exercises: [],
    notes: null,
  });
}

const vital = (
  key: string,
  label: string,
  unit: string,
  latest: number,
  baselineMean: number,
  zScore: number,
  isOutlier = false,
): VitalOutlier => ({
  key,
  label,
  unit,
  latest,
  baselineMean,
  zScore,
  isOutlier,
  direction: zScore >= 1.5 ? "high" : zScore <= -1.5 ? "low" : "normal",
});

export function demoBootstrap(date: string, routines: Routine[] | null, logged: Workout[]): Bootstrap {
  const activities = [
    demoActivity("running", "Morning Run", 7, 41, 146, { z1: 8, z2: 24, z3: 7, z4: 2, z5: 0 }),
    demoActivity("sauna", "Sauna", 9, 20, 104, { z1: 20, z2: 0, z3: 0, z4: 0, z5: 0 }),
    ...logged.filter((w) => w.date === date).map(toActivity),
  ];
  // Loads add up, strain does not: convert back through 21 * (1 - exp(-load / 160))
  const load = activities.reduce((n, a) => n - 160 * Math.log(1 - Math.min(0.99, a.strain / 21)), 0);
  return {
    date,
    latestDate: date,
    userStatus: { status: "active", note: null },
    storageMode: "local_demo",
    todayScores: {
      sleepPct: 86,
      recoveryPct: 71,
      strain: Math.round(210 * (1 - Math.exp(-load / 160))) / 10,
      banisterTarget: { recommendedStrainMin: 13, recommendedStrainMax: 17.5, readinessState: "primed" },
    },
    earlyWarning: {
      date,
      outlierCount: 1,
      outliers: [
        vital("hrv", "HRV", "ms", 64, 61.2, 0.42),
        vital("rhr", "Resting HR", "bpm", 57, 52.1, 1.84, true),
        vital("temp", "Skin temp", "°C", 0.2, 0, 0.61),
        vital("rr", "Resp. rate", "rpm", 14.3, 14.1, 0.28),
        vital("spo2", "SpO2", "%", 97, 96.8, 0.19),
      ],
      consecutiveElevatedRhrNights: 1,
      nightSignalStatus: "watch",
      alertLevel: "watch",
    },
    todayVital: { date },
    todayActivities: activities,
    todayNutrition: {
      calories: 1480,
      proteinG: 112,
      carbsG: 148,
      fatG: 46,
      mealCount: 3,
      targets: { calories: 2600, proteinG: 170, carbsG: 290, fatG: 80 },
    },
    routines: routines ?? STARTER_ROUTINES,
    recentWorkouts: [...logged, ...demoWorkouts()],
  };
}
