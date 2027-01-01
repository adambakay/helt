import {
  boolean,
  pgTable,
  text,
  real,
  integer,
  timestamp,
  jsonb,
} from "drizzle-orm/pg-core";
import type {
  HrZonesMinutes,
  WorkoutCardioDetails,
  WorkoutExercise,
  WorkoutRoutineExercise,
} from "@/types/health";

export const dailyVitals = pgTable("daily_vitals", {
  date: text("date").primaryKey(), // YYYY-MM-DD
  hrvRmssdMs: real("hrv_rmssd_ms"),
  restingHrBpm: real("resting_hr_bpm"),
  sleepDurationMin: integer("sleep_duration_min"),
  sleepDeepMin: integer("sleep_deep_min"),
  sleepRemMin: integer("sleep_rem_min"),
  sleepLightMin: integer("sleep_light_min"),
  sleepAwakeMin: integer("sleep_awake_min"),
  sleepEfficiencyPct: real("sleep_efficiency_pct"),
  bedtimeMinFromMidnight: integer("bedtime_min_from_midnight"),
  wakeMinFromMidnight: integer("wake_min_from_midnight"),
  spo2Pct: real("spo2_pct"),
  respiratoryRateRpm: real("respiratory_rate_rpm"),
  skinTempDeltaC: real("skin_temp_delta_c"),
  vo2Max: real("vo2_max"),
  weightKg: real("weight_kg"),
  steps: integer("steps"),
  activeZoneMin: integer("active_zone_min"),
  activeKcal: integer("active_kcal"),
  source: text("source").notNull().default("google_health"),
  syncedAt: timestamp("synced_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const workouts = pgTable("workouts", {
  id: text("id").primaryKey(),
  externalId: text("external_id").notNull().unique(),
  source: text("source").notNull(), // hevy | google_health | apple_health | helt_mobile | seed | manual
  category: text("category").notNull().default("other"), // strength | cardio | other
  title: text("title").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  endedAt: timestamp("ended_at", { withTimezone: true }).notNull(),
  date: text("date").notNull(), // YYYY-MM-DD
  durationMin: integer("duration_min").notNull(),
  volumeKg: real("volume_kg"),
  totalSets: integer("total_sets"),
  distanceKm: real("distance_km"),
  avgPaceMinPerKm: real("avg_pace_min_per_km"),
  avgHrBpm: integer("avg_hr_bpm"),
  maxHrBpm: integer("max_hr_bpm"),
  activeKcal: integer("active_kcal"),
  hrZones: jsonb("hr_zones").$type<HrZonesMinutes | null>().default(null),
  cardioDetails: jsonb("cardio_details").$type<WorkoutCardioDetails | null>().default(null),
  exercises: jsonb("exercises").$type<WorkoutExercise[]>().notNull().default([]),
  activityType: text("activity_type"),
  userOverridden: boolean("user_overridden").notNull().default(false),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const workoutRoutines = pgTable("workout_routines", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  notes: text("notes"),
  exercises: jsonb("exercises").$type<WorkoutRoutineExercise[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const foodLogs = pgTable("food_logs", {
  id: text("id").primaryKey(),
  loggedAt: timestamp("logged_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  date: text("date").notNull(), // YYYY-MM-DD
  mealType: text("meal_type").notNull(), // breakfast | lunch | dinner | snack
  description: text("description").notNull(),
  calories: integer("calories").notNull(),
  proteinG: real("protein_g").notNull(),
  carbsG: real("carbs_g").notNull(),
  fatG: real("fat_g").notNull(),
  fiberG: real("fiber_g"),
  source: text("source").notNull().default("ui"), // mcp | ui | google_health | seed
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const oauthTokens = pgTable("oauth_tokens", {
  provider: text("provider").primaryKey(), // google_health | hevy
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  scope: text("scope"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const syncRuns = pgTable("sync_runs", {
  id: text("id").primaryKey(),
  provider: text("provider").notNull(),
  status: text("status").notNull(), // success | error
  recordsSynced: integer("records_synced").notNull().default(0),
  errorMessage: text("error_message"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }).notNull(),
});

export const userStatus = pgTable("user_status", {
  id: text("id").primaryKey().default("default"),
  status: text("status").notNull().default("active"), // active | sick | injured | on_break
  expiresAt: text("expires_at"), // YYYY-MM-DD or null
  note: text("note"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const userProfile = pgTable("user_profile", {
  id: text("id").primaryKey().default("default"),
  birthDate: text("birth_date").notNull().default("1996-01-01"),
  chronologicalAge: integer("chronological_age").notNull().default(30),
  sex: text("sex").notNull().default("not_specified"), // male | female | not_specified
  heightCm: integer("height_cm").notNull().default(175),
  sleepTargetHours: real("sleep_target_hours").notNull().default(8),
  units: text("units").notNull().default("metric"), // metric | imperial
  calorieTarget: integer("calorie_target").notNull().default(2200),
  proteinTargetG: integer("protein_target_g").notNull().default(165),
  carbsTargetG: integer("carbs_target_g").notNull().default(248),
  fatTargetG: integer("fat_target_g").notNull().default(61),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
