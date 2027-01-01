/** Wire types for the Helt mobile API. Mirrors `src/types/health.ts` in the web app. */
export type SetType = "warmup" | "normal" | "dropset" | "failure";
export type WorkoutCategory = "strength" | "cardio" | "recovery" | "other";

export interface WorkoutSet {
  index: number;
  type: SetType;
  weightKg: number | null;
  reps: number | null;
  durationSec?: number | null;
  distanceMeters?: number | null;
  rpe: number | null;
}

export interface WorkoutExercise {
  title: string;
  notes?: string;
  sets: WorkoutSet[];
}

export interface HrZones {
  z1: number;
  z2: number;
  z3: number;
  z4: number;
  z5: number;
}

export interface HrPoint {
  min: number;
  bpm: number;
}

export interface Workout {
  id: string;
  source: string;
  category: WorkoutCategory;
  activityType?: string | null;
  title: string;
  startedAt: string;
  endedAt: string;
  date: string;
  durationMin: number;
  volumeKg: number | null;
  totalSets: number | null;
  distanceKm: number | null;
  avgHrBpm: number | null;
  maxHrBpm: number | null;
  hrZones: HrZones | null;
  exercises: WorkoutExercise[];
  notes: string | null;
}

export interface TodayActivity extends Workout {
  strain: number;
  activityLabel: string;
  isRecoveryModality: boolean;
}

export interface RoutineExercise {
  name: string;
  muscleGroup?: string;
  targetSets: number;
  targetReps: string;
  restSec?: number;
}

export interface Routine {
  id: string;
  name: string;
  notes?: string;
  exercises: RoutineExercise[];
  updatedAt: string;
}

export interface VitalOutlier {
  key: string;
  label: string;
  unit: string;
  latest: number | null;
  baselineMean: number | null;
  zScore: number | null;
  isOutlier: boolean;
  direction: "high" | "low" | "normal";
}

export interface EarlyWarning {
  date: string | null;
  outlierCount: number;
  outliers: VitalOutlier[];
  consecutiveElevatedRhrNights: number;
  nightSignalStatus: "clear" | "watch" | "alert";
  alertLevel: "normal" | "watch" | "warning";
}

export interface Bootstrap {
  date: string;
  latestDate: string;
  userStatus: { status: "active" | "sick" | "injured" | "on_break"; note: string | null };
  storageMode: "postgres" | "local_demo";
  todayScores: {
    sleepPct: number | null;
    recoveryPct: number | null;
    strain: number | null;
    banisterTarget: {
      recommendedStrainMin: number;
      recommendedStrainMax: number;
      readinessState: "primed" | "balanced" | "fatigued" | "recover";
    } | null;
  };
  earlyWarning: EarlyWarning;
  todayVital: { date: string } | null;
  todayActivities: TodayActivity[];
  todayNutrition: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    mealCount: number;
    targets: { calories: number; proteinG: number; carbsG: number; fatG: number };
  };
  routines: Routine[];
  recentWorkouts: Workout[];
}

export interface PayloadSet {
  type: SetType;
  weightKg: number | null;
  reps: number | null;
  durationSec?: number;
  rpe?: number;
}

export interface PayloadSplit {
  index: number;
  durationSec: number;
  paceMinPerKm: number;
  avgHrBpm: number | null;
}

/** Body of POST /api/workouts. The server rejects unknown keys. */
export interface WorkoutPayload {
  clientId: string;
  activityType: string;
  title: string;
  date: string;
  startedAt: string;
  endedAt: string;
  durationMin: number;
  exercises: { title: string; notes?: string; sets: PayloadSet[] }[];
  hrStream?: HrPoint[];
  avgHrBpm?: number;
  maxHrBpm?: number;
  hrZones?: HrZones;
  distanceKm?: number;
  splits?: PayloadSplit[];
  notes?: string;
}
