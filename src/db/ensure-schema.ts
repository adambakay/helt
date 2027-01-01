import { sql } from "drizzle-orm";
import { getDb, isPostgresConfigured } from "@/db";

let schemaPromise: Promise<void> | null = null;

export function ensurePostgresSchema(): Promise<void> {
  if (!isPostgresConfigured()) return Promise.resolve();
  if (schemaPromise) return schemaPromise;

  schemaPromise = (async () => {
    const db = getDb();
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS daily_vitals (
        date TEXT PRIMARY KEY,
        hrv_rmssd_ms REAL,
        resting_hr_bpm REAL,
        sleep_duration_min INTEGER,
        sleep_deep_min INTEGER,
        sleep_rem_min INTEGER,
        sleep_light_min INTEGER,
        sleep_awake_min INTEGER,
        sleep_efficiency_pct REAL,
        bedtime_min_from_midnight INTEGER,
        wake_min_from_midnight INTEGER,
        spo2_pct REAL,
        respiratory_rate_rpm REAL,
        skin_temp_delta_c REAL,
        vo2_max REAL,
        weight_kg REAL,
        steps INTEGER,
        active_zone_min INTEGER,
        active_kcal INTEGER,
        source TEXT NOT NULL DEFAULT 'google_health',
        synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await db.execute(sql`
      ALTER TABLE daily_vitals ADD COLUMN IF NOT EXISTS weight_kg REAL;
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS workouts (
        id TEXT PRIMARY KEY,
        external_id TEXT NOT NULL UNIQUE,
        source TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'other',
        title TEXT NOT NULL,
        started_at TIMESTAMPTZ NOT NULL,
        ended_at TIMESTAMPTZ NOT NULL,
        date TEXT NOT NULL,
        duration_min INTEGER NOT NULL,
        volume_kg REAL,
        total_sets INTEGER,
        distance_km REAL,
        avg_pace_min_per_km REAL,
        avg_hr_bpm INTEGER,
        max_hr_bpm INTEGER,
        active_kcal INTEGER,
        hr_zones JSONB,
        cardio_details JSONB,
        exercises JSONB NOT NULL DEFAULT '[]'::jsonb,
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await db.execute(sql`
      ALTER TABLE workouts
        ADD COLUMN IF NOT EXISTS cardio_details JSONB,
        ADD COLUMN IF NOT EXISTS activity_type TEXT,
        ADD COLUMN IF NOT EXISTS user_overridden BOOLEAN NOT NULL DEFAULT FALSE;
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS workout_routines (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        notes TEXT,
        exercises JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS food_logs (
        id TEXT PRIMARY KEY,
        logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        date TEXT NOT NULL,
        meal_type TEXT NOT NULL,
        description TEXT NOT NULL,
        calories INTEGER NOT NULL,
        protein_g REAL NOT NULL,
        carbs_g REAL NOT NULL,
        fat_g REAL NOT NULL,
        fiber_g REAL,
        source TEXT NOT NULL DEFAULT 'ui',
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS oauth_tokens (
        provider TEXT PRIMARY KEY,
        access_token TEXT NOT NULL,
        refresh_token TEXT,
        expires_at TIMESTAMPTZ,
        scope TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS sync_runs (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        status TEXT NOT NULL,
        records_synced INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        started_at TIMESTAMPTZ NOT NULL,
        finished_at TIMESTAMPTZ NOT NULL
      );
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS user_status (
        id TEXT PRIMARY KEY DEFAULT 'default',
        status TEXT NOT NULL DEFAULT 'active',
        expires_at TEXT,
        note TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS user_profile (
        id TEXT PRIMARY KEY DEFAULT 'default',
        birth_date TEXT NOT NULL DEFAULT '1996-01-01',
        chronological_age INTEGER NOT NULL DEFAULT 30,
        sex TEXT NOT NULL DEFAULT 'not_specified',
        height_cm INTEGER NOT NULL DEFAULT 175,
        sleep_target_hours REAL NOT NULL DEFAULT 8,
        units TEXT NOT NULL DEFAULT 'metric',
        calorie_target INTEGER NOT NULL DEFAULT 2200,
        protein_target_g INTEGER NOT NULL DEFAULT 165,
        carbs_target_g INTEGER NOT NULL DEFAULT 248,
        fat_target_g INTEGER NOT NULL DEFAULT 61,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await db.execute(sql`
      ALTER TABLE user_profile
        ADD COLUMN IF NOT EXISTS birth_date TEXT NOT NULL DEFAULT '1996-01-01',
        ADD COLUMN IF NOT EXISTS calorie_target INTEGER NOT NULL DEFAULT 2200,
        ADD COLUMN IF NOT EXISTS protein_target_g INTEGER NOT NULL DEFAULT 165,
        ADD COLUMN IF NOT EXISTS carbs_target_g INTEGER NOT NULL DEFAULT 248,
        ADD COLUMN IF NOT EXISTS fat_target_g INTEGER NOT NULL DEFAULT 61;
    `);
  })().catch((err) => {
    schemaPromise = null;
    throw err;
  });

  return schemaPromise;
}
