export type TimeRangeKey = "30d" | "90d" | "180d" | "365d" | "all";

export type VitalSource =
  | "google_health"
  | "apple_health"
  | "oura"
  | "whoop"
  | "polar"
  | "withings"
  | "ultrahuman"
  | "garmin"
  | "amazfit"
  | "seed"
  | "manual";

export type WorkoutSource =
  | "hevy"
  | "google_health"
  | "apple_health"
  | "strava"
  | "oura"
  | "whoop"
  | "polar"
  | "withings"
  | "garmin"
  | "amazfit"
  | "file_import"
  | "helt_mobile"
  | "seed"
  | "manual";

export type IntegrationProviderId =
  | "google_health"
  | "apple_health"
  | "hevy"
  | "oura"
  | "whoop"
  | "polar"
  | "withings"
  | "strava"
  | "ultrahuman";

export interface DailyVital {
  date: string; // YYYY-MM-DD
  hrvRmssdMs: number | null;
  restingHrBpm: number | null;
  sleepDurationMin: number | null;
  sleepDeepMin: number | null;
  sleepRemMin: number | null;
  sleepLightMin: number | null;
  sleepAwakeMin: number | null;
  sleepEfficiencyPct: number | null;
  /** Bedtime as minutes from midnight (can be negative for before midnight, e.g. -45 = 23:15) */
  bedtimeMinFromMidnight: number | null;
  /** Wake time as minutes from midnight (e.g. 420 = 07:00) */
  wakeMinFromMidnight: number | null;
  spo2Pct: number | null;
  respiratoryRateRpm: number | null;
  skinTempDeltaC: number | null;
  vo2Max: number | null;
  weightKg?: number | null;
  steps: number | null;
  activeZoneMin: number | null;
  activeKcal: number | null;
  source: VitalSource;
  syncedAt: string;
}

export interface WorkoutSet {
  index: number;
  type: "warmup" | "normal" | "dropset" | "failure";
  weightKg: number | null;
  reps: number | null;
  durationSec?: number | null;
  distanceMeters?: number | null;
  rpe: number | null;
}

export interface WorkoutExercise {
  title: string;
  exerciseTemplateId?: string;
  /** `externalId` of the workout this was copied from when a mobile session absorbed it */
  importedFrom?: string;
  notes?: string;
  sets: WorkoutSet[];
}

export interface HrZonesMinutes {
  z1: number;
  z2: number;
  z3: number;
  z4: number;
  z5: number;
}

export interface WorkoutHrPoint {
  min: number;
  bpm: number;
}

export interface WorkoutSplit {
  index: number;
  durationSec: number;
  paceMinPerKm: number | null;
  avgHrBpm: number | null;
}

export interface WorkoutCardioDetails {
  elevationGainM?: number | null;
  avgCadenceSpm?: number | null;
  avgPowerW?: number | null;
  totalKcal?: number | null;
  temperatureC?: number | null;
  humidityPct?: number | null;
  pacePer100mSec?: number | null;
  hrSeries?: WorkoutHrPoint[];
  splits?: WorkoutSplit[];
}

export interface Workout {
  id: string;
  externalId: string;
  source: WorkoutSource;
  category: "strength" | "cardio" | "recovery" | "other";
  /** Optional catalog activity ID (e.g. "sauna", "cold_plunge", "stretching", "running") */
  activityType?: string | null;
  /** True when the user manually reclassified a synced workout so future syncs preserve the label */
  userOverridden?: boolean;
  title: string;
  startedAt: string; // ISO timestamp
  endedAt: string; // ISO timestamp
  date: string; // YYYY-MM-DD
  durationMin: number;
  volumeKg: number | null;
  totalSets: number | null;
  distanceKm: number | null;
  avgPaceMinPerKm: number | null;
  avgHrBpm: number | null;
  maxHrBpm: number | null;
  activeKcal: number | null;
  hrZones: HrZonesMinutes | null;
  cardioDetails?: WorkoutCardioDetails | null;
  exercises: WorkoutExercise[];
  notes: string | null;
}

export interface WorkoutRoutineExercise {
  /** Matches `WorkoutExercise.title` so previous sets can be looked up by name */
  name: string;
  muscleGroup?: string;
  targetSets: number;
  /** Free-form rep target, e.g. "6-8", "AMRAP", "30s" */
  targetReps: string;
  restSec?: number;
}

export interface WorkoutRoutine {
  id: string;
  name: string;
  notes?: string;
  exercises: WorkoutRoutineExercise[];
  updatedAt: string; // ISO timestamp
}

export type MealType = "breakfast" | "lunch" | "dinner" | "snack";

export interface FoodLog {
  id: string;
  loggedAt: string; // ISO timestamp
  date: string; // YYYY-MM-DD
  mealType: MealType;
  description: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number | null;
  source: "mcp" | "ui" | "google_health" | "seed";
  notes: string | null;
}

export interface OAuthTokenRecord {
  provider: IntegrationProviderId;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: string | null;
  scope: string | null;
  updatedAt: string;
}

export interface SyncRun {
  id: string;
  provider: IntegrationProviderId | "file_import";
  status: "success" | "error";
  recordsSynced: number;
  errorMessage: string | null;
  startedAt: string;
  finishedAt: string;
}

export interface MetricTrendStats {
  metric: string;
  unit: string;
  latest: number | null;
  avg7d: number | null;
  avg30d: number | null;
  avg90d: number | null;
  baselineP10: number | null;
  baselineMedian: number | null;
  baselineP90: number | null;
  delta30dVsPrior30d: number | null;
  deltaPct: number | null;
}

export type UserHealthStatusKind = "active" | "sick" | "injured" | "on_break";

export interface UserHealthStatus {
  status: UserHealthStatusKind;
  /** YYYY-MM-DD date after which status automatically reverts to "active", or null for no expiry */
  expiresAt: string | null;
  note: string | null;
  updatedAt: string;
}

export type BiologicalSex = "male" | "female" | "not_specified";

export interface UserProfile {
  birthDate: string; // YYYY-MM-DD
  chronologicalAge: number; // auto-derived from birthDate
  sex: BiologicalSex;
  heightCm: number;
  units: "metric" | "imperial";
  calorieTarget: number;
  proteinTargetG: number;
  carbsTargetG: number;
  fatTargetG: number;
  updatedAt: string;
}

export interface ProviderConnectionState {
  configured: boolean;
  connected: boolean;
  expiresAt: string | null;
  lastSync: SyncRun | null;
}

export interface IntegrationStatus {
  storageMode: "postgres" | "local_demo";
  googleHealth: ProviderConnectionState;
  hevy: {
    configured: boolean;
    connected: boolean;
    lastSync: SyncRun | null;
  };
  appleHealth: {
    endpointPath: string;
    lastSync: SyncRun | null;
  };
  oura: ProviderConnectionState;
  whoop: ProviderConnectionState;
  polar: ProviderConnectionState;
  withings: ProviderConnectionState;
  strava: ProviderConnectionState;
  ultrahuman: ProviderConnectionState;
  mcp: {
    endpointPath: string;
    authRequired: boolean;
  };
}
